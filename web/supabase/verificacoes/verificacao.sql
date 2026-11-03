-- ═══════════════════════════════════════════════════════════════════════════
-- verificacao.sql — confere o banco do FundoAmado (migrações 0001 a 0018). SOMENTE LEITURA: um único SELECT,
-- não altera dado, estrutura nem permissão. Pode rodar quantas vezes quiser, ANTES e DEPOIS das 0016/0017/0018.
--
-- Como usar: Supabase → SQL Editor → New query → colar TUDO → Run. Aparece uma tabela:
--   verificacao | esperado | obtido | ok
--   ok = "ok"     → está como deveria
--   ok = "FALHOU" → o banco não está como deveria (a coluna "obtido" mostra o que foi achado)
--   ok = "info"   → só informativo
-- A última linha ("99 TOTAL") soma tudo (51 verificações; as "info" não entram na conta). Antes de aplicar a
-- 0016/0017/0018 é NORMAL falharem as linhas 01.16 a 01.18 e as dos grupos 03, 04 e 05 (e a 06.04): é a lista do
-- que ainda falta. As linhas 02.xx ("Dados") têm de estar "ok" ANTES de aplicar: se uma falhar, a migração
-- correspondente aborta. Depois de aplicar as três, as 51 têm de ser "ok".
-- Linhas "0" em "esperado" querem dizer "nenhum problema"; o que foi achado aparece entre parênteses em "obtido".
-- Funciona em Postgres 15 a 17 (o privilégio MAINTAIN só é conferido no 17, que é a versão do banco real).
-- Fontes: web/docs/SEGURANCA.md §8, consulta "quais migrations já rodaram" do web/README.md e os nomes de
-- restrição/chave/gatilho que estão nos arquivos 0016, 0017 e 0018.
-- ═══════════════════════════════════════════════════════════════════════════
with
-- privilégios conferidos (MAINTAIN só existe a partir do Postgres 17)
vers as (
  select current_setting('server_version_num')::int >= 170000 as pg17,
         case when current_setting('server_version_num')::int >= 170000
              then 'TRUNCATE,REFERENCES,TRIGGER,MAINTAIN' else 'TRUNCATE,REFERENCES,TRIGGER' end as estrutura,
         case when current_setting('server_version_num')::int >= 170000
              then 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN'
              else 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER' end as tudo
),
tabs as materialized (
  select c.oid, c.relname, c.relkind, c.relrowsecurity
    from pg_class c
   where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm', 'f')
),
seqs as materialized (
  select c.oid, c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'S'
),
fns as materialized (
  select p.oid, p.oid::regprocedure::text as assinatura, p.proname, p.prorettype = 'trigger'::regtype as gatilho,
         p.proconfig, coalesce(p.proacl, acldefault('f', p.proowner)) as acl
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace
),
-- as 10 funções que o app chama (as mesmas do autoteste da 0016)
app_fn(assinatura) as (
  values ('public.is_household_member(uuid)'), ('public.can_see_resp(uuid,text,uuid)'),
         ('public.pode_usar_comprovante(text)'), ('public.create_household(text)'), ('public.create_invite(uuid)'),
         ('public.accept_invite(text)'), ('public.revoke_invite(uuid,uuid)'), ('public.contas_com_saldo()'),
         ('public.ajustar_saldo_conta(uuid,numeric)'), ('public.aprovar_fornecedor(uuid,uuid)')
),
app as (select assinatura, to_regprocedure(assinatura) as fn from app_fn),

-- ── verificações do tipo "tem de dar 0 problemas": cada linha de `ruins` é um problema achado ──────────────
zero(id, verificacao) as (
  values
  ('02.01', 'Dados · pessoas em mais de uma família (a 0016 recusa e não muda nada)'),
  ('02.02', 'Dados · registros ligados a categoria, forma de pagamento ou fixo de OUTRA família (a 0017 recusa)'),
  ('02.03', 'Dados · linhas que violam os limites de texto/data (as 0016 e 0018 recusam)'),
  ('03.01', '0016 · tabelas de public onde o anon (visitante) ainda tem algum privilégio'),
  ('03.02', '0016 · sequências de public onde o anon ainda tem privilégio'),
  ('03.03', '0016 · funções de public executáveis pelo anon (inclui o que vem de PUBLIC)'),
  ('03.04', '0016 · funções de public com EXECUTE concedido a PUBLIC (todo mundo)'),
  ('03.05', '0016 · tabelas onde o authenticated ainda tem TRUNCATE/REFERENCES/TRIGGER' || (select case when pg17 then '/MAINTAIN' else '' end from vers)),
  ('03.06', '0016 · tabelas households, household_members, household_invites com escrita direta (INSERT/UPDATE/DELETE) do authenticated'),
  ('03.07', '0016 · funções de gatilho (trigger) ainda executáveis pelo authenticated'),
  ('03.08', '0016 · funções de public executáveis pelo authenticated fora das 10 do app (aviso)'),
  ('03.09', '0016 · privilégios padrão do papel postgres que ainda dão algo ao anon (tabelas, sequências, funções)'),
  ('03.10', '0016 · privilégio padrão de tabelas nova ainda dando TRUNCATE/REFERENCES/TRIGGER/MAINTAIN ao authenticated'),
  ('03.11', '0016 · tabelas de public onde o authenticated PERDEU o SELECT (o app pararia de ler)'),
  ('03.12', '0016 · tabelas de dados onde o authenticated PERDEU SELECT, INSERT, UPDATE ou DELETE (o app pararia de gravar)'),
  ('03.13', '0016 · restrições de nome (households_name_ck, profiles_nome_ck) ausentes ou não validadas'),
  ('04.01', '0017 · as 7 chaves compostas *_familia_fk ausentes, mal definidas ou não validadas'),
  ('04.02', '0017 · alvos únicos (id, household_id) de categorias e formas_pagamento ausentes'),
  ('04.03', '0017 · chaves SIMPLES antigas que a 0017 remove e ainda existem (causam o erro PGRST201 em Fixos)'),
  ('04.04', '0017 · pares de tabelas com mais de uma chave estrangeira entre os que o app embute (PGRST201): os 7 da 0017 + membros/famílias/perfis'),
  ('04.05', '0017 · gatilhos exigir_autor ausentes, desligados ou diferentes do esperado (6 tabelas)'),
  ('05.01', '0018 · restrições de limite (8) ausentes ou não validadas, inclusive provisoes_datas_ck'),
  ('06.01', 'Geral · tabelas de public com RLS (segurança por linha) DESLIGADA'),
  ('06.02', 'Geral · tabelas de public com RLS ligada e nenhuma policy (ninguém acessaria)'),
  ('06.03', 'Geral · policies esperadas do Storage (comprovantes: ler, enviar, apagar) ausentes ou fora de authenticated'),
  ('06.04', 'Geral · funções de public sem search_path = public, pg_temp')
),
ruins(id, quem) as (
  -- 02.xx: dados que fariam uma migração abortar (conferidos antes de aplicar)
  select '02.01', user_id::text from public.household_members group by user_id having count(*) > 1
  union all select '02.02', 'lancamentos→categoria' from public.lancamentos l join public.categorias c on c.id = l.categoria_id where c.household_id <> l.household_id
  union all select '02.02', 'lancamentos→forma' from public.lancamentos l join public.formas_pagamento f on f.id = l.forma_pagamento_id where f.household_id <> l.household_id
  union all select '02.02', 'lancamentos→fixo' from public.lancamentos l join public.recorrentes r on r.id = l.recorrente_id where r.household_id <> l.household_id
  union all select '02.02', 'fixos→categoria' from public.recorrentes r join public.categorias c on c.id = r.categoria_id where c.household_id <> r.household_id
  union all select '02.02', 'fixos→forma' from public.recorrentes r join public.formas_pagamento f on f.id = r.forma_pagamento_id where f.household_id <> r.household_id
  union all select '02.02', 'provisões→categoria' from public.provisoes p join public.categorias c on c.id = p.categoria_id where c.household_id <> p.household_id
  union all select '02.02', 'orçamentos→categoria' from public.orcamentos o join public.categorias c on c.id = o.categoria_id where c.household_id <> o.household_id
  union all select '02.03', 'households' from public.households where (btrim(name) <> '' and char_length(name) <= 80) is false
  union all select '02.03', 'profiles' from public.profiles where (btrim(display_name) <> '' and char_length(display_name) <= 60) is false
  union all select '02.03', 'lancamentos' from public.lancamentos
    where (btrim(descricao) <> '' and char_length(descricao) <= 200 and (obs is null or char_length(obs) <= 2000)
           and (fornecedor is null or char_length(fornecedor) <= 200) and (conta is null or char_length(conta) <= 200)) is false
       or (data between date '2000-01-01' and date '2100-12-31'
           and (data_pagamento is null or data_pagamento between date '2000-01-01' and date '2100-12-31')) is false
       or ((parcela_num is null or parcela_num between 1 and 48) and (parcela_total is null or parcela_total between 1 and 48)) is false
  union all select '02.03', 'categorias' from public.categorias
    where (btrim(nome) <> '' and char_length(nome) <= 80 and btrim(nivel1) <> '' and char_length(nivel1) <= 60
           and btrim(nivel2) <> '' and char_length(nivel2) <= 60) is false
  union all select '02.03', 'formas_pagamento' from public.formas_pagamento where (btrim(nome) <> '' and char_length(nome) <= 60) is false
  union all select '02.03', 'recorrentes' from public.recorrentes
    where (btrim(descricao) <> '' and char_length(descricao) <= 200 and (conta is null or char_length(conta) <= 200)) is false
  union all select '02.03', 'provisoes' from public.provisoes
    where (btrim(descricao) <> '' and char_length(descricao) <= 200 and (obs is null or char_length(obs) <= 2000)) is false
       or (data_prevista between date '2000-01-01' and date '2100-12-31') is false

  -- 03.xx: acesso mínimo (0016)
  union all select '03.01', t.relname from tabs t, vers v where has_table_privilege('anon', t.oid, v.tudo)
  union all select '03.02', s.relname from seqs s where has_sequence_privilege('anon', s.oid, 'USAGE,SELECT,UPDATE')
  union all select '03.03', f.assinatura from fns f where has_function_privilege('anon', f.oid, 'EXECUTE')
  union all select '03.04', f.assinatura from fns f, aclexplode(f.acl) a where a.grantee = 0 and a.privilege_type = 'EXECUTE'
  union all select '03.05', t.relname from tabs t, vers v where t.relkind in ('r', 'p') and has_table_privilege('authenticated', t.oid, v.estrutura)
  union all select '03.06', t.relname from tabs t
    where t.relname in ('households', 'household_members', 'household_invites') and has_table_privilege('authenticated', t.oid, 'INSERT,UPDATE,DELETE')
  union all select '03.07', f.assinatura from fns f where f.gatilho and has_function_privilege('authenticated', f.oid, 'EXECUTE')
  union all select '03.08', f.assinatura from fns f
    where not f.gatilho and has_function_privilege('authenticated', f.oid, 'EXECUTE')
      and f.oid not in (select a.fn::oid from app a where a.fn is not null)
      and f.oid is distinct from to_regprocedure('public.registrar_aceite(text)')  -- 0019, chamada pelo app
  union all select '03.09', case d.defaclobjtype when 'r' then 'tabelas' when 'S' then 'sequências' else 'funções' end
    from pg_default_acl d, aclexplode(d.defaclacl) a
   where d.defaclrole = 'postgres'::regrole and d.defaclobjtype in ('r', 'S', 'f')
     and a.grantee = (select oid from pg_roles where rolname = 'anon')
  union all select '03.10', a.privilege_type
    from pg_default_acl d, aclexplode(d.defaclacl) a
   where d.defaclrole = 'postgres'::regrole and d.defaclobjtype = 'r'
     and a.grantee = (select oid from pg_roles where rolname = 'authenticated')
     and a.privilege_type in ('TRUNCATE', 'REFERENCES', 'TRIGGER', 'MAINTAIN')
  union all select '03.11', t.relname from tabs t where t.relkind in ('r', 'p') and not has_table_privilege('authenticated', t.oid, 'SELECT')
  union all select '03.12', t.relname from tabs t
    where t.relname in ('lancamentos', 'categorias', 'formas_pagamento', 'orcamentos', 'recorrentes', 'provisoes', 'tarefas', 'projetos', 'metas', 'contas')
      and not (has_table_privilege('authenticated', t.oid, 'SELECT') and has_table_privilege('authenticated', t.oid, 'INSERT')
               and has_table_privilege('authenticated', t.oid, 'UPDATE') and has_table_privilege('authenticated', t.oid, 'DELETE'))
  union all select '03.13', v.nome
    from (values ('households', 'households_name_ck'), ('profiles', 'profiles_nome_ck')) v(tabela, nome)
   where not exists (select 1 from pg_constraint k where k.conname = v.nome and k.contype = 'c' and k.convalidated
                        and k.conrelid = to_regclass('public.' || v.tabela))

  -- 04.xx: integridade entre famílias e autoria (0017)
  union all select '04.01', v.nome
    from (values
      ('lancamentos', 'lancamentos_categoria_familia_fk', 'FOREIGN KEY (categoria_id, household_id) REFERENCES %categorias(id, household_id)'),
      ('lancamentos', 'lancamentos_forma_familia_fk', 'FOREIGN KEY (forma_pagamento_id, household_id) REFERENCES %formas_pagamento(id, household_id)'),
      ('lancamentos', 'lancamentos_recorrente_familia_fk', 'FOREIGN KEY (recorrente_id, household_id) REFERENCES %recorrentes(id, household_id) ON DELETE SET NULL (recorrente_id)'),
      ('recorrentes', 'recorrentes_categoria_familia_fk', 'FOREIGN KEY (categoria_id, household_id) REFERENCES %categorias(id, household_id)'),
      ('recorrentes', 'recorrentes_forma_familia_fk', 'FOREIGN KEY (forma_pagamento_id, household_id) REFERENCES %formas_pagamento(id, household_id)'),
      ('provisoes', 'provisoes_categoria_familia_fk', 'FOREIGN KEY (categoria_id, household_id) REFERENCES %categorias(id, household_id)'),
      ('orcamentos', 'orcamentos_categoria_familia_fk', 'FOREIGN KEY (categoria_id, household_id) REFERENCES %categorias(id, household_id) ON DELETE CASCADE')
    ) v(tabela, nome, definicao)
   where not exists (select 1 from pg_constraint k
                      where k.conname = v.nome and k.contype = 'f' and k.convalidated
                        and k.conrelid = to_regclass('public.' || v.tabela)
                        and pg_get_constraintdef(k.oid) like v.definicao)
  union all select '04.02', v.nome
    from (values ('categorias', 'categorias_id_household_uk'), ('formas_pagamento', 'formas_pagamento_id_household_uk')) v(tabela, nome)
   where not exists (select 1 from pg_constraint k
                      where k.conname = v.nome and k.contype = 'u' and k.conrelid = to_regclass('public.' || v.tabela))
  union all select '04.03', k.conname
    from pg_constraint k
   where k.contype = 'f' and k.connamespace = 'public'::regnamespace
     and k.conname in ('lancamentos_categoria_id_fkey', 'lancamentos_forma_pagamento_id_fkey', 'lancamentos_recorrente_id_fkey',
                       'recorrentes_categoria_id_fkey', 'recorrentes_forma_pagamento_id_fkey', 'provisoes_categoria_id_fkey',
                       'orcamentos_categoria_id_fkey')
  union all select '04.04', least(a.relname, b.relname) || '↔' || greatest(a.relname, b.relname)
    from pg_constraint k
    join pg_class a on a.oid = k.conrelid and a.relnamespace = 'public'::regnamespace
    join pg_class b on b.oid = k.confrelid and b.relnamespace = 'public'::regnamespace
   where k.contype = 'f'
     and (least(a.relname, b.relname), greatest(a.relname, b.relname)) in (
           ('categorias', 'lancamentos'), ('formas_pagamento', 'lancamentos'), ('lancamentos', 'recorrentes'),
           ('categorias', 'recorrentes'), ('formas_pagamento', 'recorrentes'), ('categorias', 'provisoes'),
           ('categorias', 'orcamentos'), ('household_members', 'households'), ('household_members', 'profiles'))
   group by least(a.relname, b.relname), greatest(a.relname, b.relname) having count(*) > 1
  union all select '04.05', v.tabela
    from (values ('lancamentos'), ('projetos'), ('metas'), ('tarefas'), ('contas'), ('transferencias')) v(tabela)
   where not exists (select 1 from pg_trigger t
                      where t.tgrelid = to_regclass('public.' || v.tabela) and t.tgname = 'exigir_autor' and not t.tgisinternal
                        and t.tgenabled = 'O' and t.tgfoid = to_regprocedure('public.exigir_autor()')
                        and pg_get_triggerdef(t.oid) like 'CREATE TRIGGER exigir_autor BEFORE INSERT OR UPDATE OF created_by ON %')

  -- 05.xx: limites de texto e de datas (0018)
  union all select '05.01', v.nome
    from (values
      ('lancamentos', 'lancamentos_textos_ck'), ('lancamentos', 'lancamentos_datas_ck'), ('lancamentos', 'lancamentos_parcelas_ck'),
      ('categorias', 'categorias_nomes_ck'), ('formas_pagamento', 'formas_pagamento_nome_ck'),
      ('recorrentes', 'recorrentes_textos_ck'), ('provisoes', 'provisoes_textos_ck'), ('provisoes', 'provisoes_datas_ck')
    ) v(tabela, nome)
   where not exists (select 1 from pg_constraint k where k.conname = v.nome and k.contype = 'c' and k.convalidated
                        and k.conrelid = to_regclass('public.' || v.tabela))

  -- 06.xx: geral
  union all select '06.01', t.relname from tabs t where t.relkind in ('r', 'p') and not t.relrowsecurity
  union all select '06.02', t.relname from tabs t
    where t.relkind in ('r', 'p') and t.relrowsecurity
      and not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = t.relname)
  union all select '06.03', v.nome
    from (values ('comprovantes: ler'), ('comprovantes: enviar'), ('comprovantes: apagar')) v(nome)
   where not exists (select 1 from pg_policies p
                      where p.schemaname = 'storage' and p.tablename = 'objects' and p.policyname = v.nome
                        and p.roles = array['authenticated']::name[])
  union all select '06.04', f.assinatura from fns f
    where not exists (select 1 from unnest(coalesce(f.proconfig, '{}'::text[])) c where replace(c, ' ', '') = 'search_path=public,pg_temp')
),
zeros as (
  select z.id, z.verificacao, '0' as esperado,
         count(r.id) || coalesce(' (' || left(string_agg(distinct r.quem, ', '), 110) || ')', '') as obtido,
         case when count(r.id) = 0 then 'ok' else 'FALHOU' end as ok
    from zero z left join ruins r on r.id = z.id
   group by z.id, z.verificacao
),

-- ── migrações presentes (consulta "quais migrations já rodaram" do README) ───────────────────────────────────
mig(id, verificacao, presente) as (
  select '01.01', '0001 · households e lançamentos', to_regclass('public.lancamentos') is not null
  union all select '01.02', '0002 · planejamento (orçamento, fixos, provisões)',
    to_regclass('public.orcamentos') is not null and to_regclass('public.recorrentes') is not null and to_regclass('public.provisoes') is not null
  union all select '01.03', '0003 · privacidade (Só eu)', to_regprocedure('public.can_see_resp(uuid, text, uuid)') is not null
  union all select '01.04', '0004 · projetos',
    to_regclass('public.projetos') is not null and to_regclass('public.projeto_etapas') is not null and to_regclass('public.metas') is not null
  union all select '01.05', '0005 · tarefas', to_regclass('public.tarefas') is not null
  union all select '01.06', '0006 · convites', to_regprocedure('public.revoke_invite(uuid, uuid)') is not null
  union all select '01.07', '0007 · comprovantes', to_regprocedure('public.pode_usar_comprovante(text)') is not null
  union all select '01.08', '0008 · contas e transferências',
    to_regclass('public.contas') is not null and to_regclass('public.transferencias') is not null
    and to_regprocedure('public.contas_com_saldo()') is not null
  union all select '01.09', '0009 · formato do comprovante',
    exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects'
              and policyname = 'comprovantes: enviar' and with_check like '%(jpg|png|webp|pdf)%')
  union all select '01.10', '0010 · auditoria', to_regclass('public.auditoria') is not null
  union all select '01.11', '0011 · fixos pulados', to_regclass('public.recorrentes_pulados') is not null
  union all select '01.12', '0012 · lista de compras',
    to_regclass('public.listas_compras') is not null and to_regclass('public.itens_compra') is not null
  union all select '01.13', '0013 · preço por item',
    exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'itens_compra' and column_name = 'preco')
  union all select '01.14', '0014 · editar item da lista',
    case when to_regclass('public.itens_compra') is not null
         then has_column_privilege('authenticated', 'public.itens_compra', 'nome', 'update') else false end
  union all select '01.15', '0015 · importação de extrato',
    exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'lancamentos' and column_name = 'import_chave')
  union all select '01.16', '0016 · acesso mínimo (índice único + anon sem acesso)',
    to_regclass('public.household_members_user_uk') is not null
    and case when to_regclass('public.lancamentos') is not null
             then not has_table_privilege('anon', 'public.lancamentos', 'SELECT') else false end
  union all select '01.17', '0017 · integridade e autoria',
    exists (select 1 from pg_constraint where conname = 'lancamentos_categoria_familia_fk')
  union all select '01.18', '0018 · limites de texto e datas',
    exists (select 1 from pg_constraint where conname = 'lancamentos_textos_ck')
),

-- ── demais verificações (valor exato, não "0 problemas") ─────────────────────────────────────────────────────
outras(id, verificacao, esperado, obtido, ok) as (
  select id, verificacao, 'sim', case when coalesce(presente, false) then 'sim' else 'não' end,
         case when coalesce(presente, false) then 'ok' else 'FALHOU' end
    from mig
  union all
  select '03.14', '0016 · as 10 funções do app continuam executáveis pelo authenticated', '10 de 10',
         n || ' de 10', case when n = 10 then 'ok' else 'FALHOU' end
    from (select count(*) filter (where a.fn is not null and has_function_privilege('authenticated', a.fn, 'EXECUTE')) as n from app a) x
  union all
  select '03.15', '0016 · padrão global do papel postgres tira o EXECUTE de PUBLIC das funções novas', 'sim',
         case when e then 'sim' else 'não' end, case when e then 'ok' else 'FALHOU' end
    from (select exists (select 1 from pg_default_acl d
                          where d.defaclrole = 'postgres'::regrole and d.defaclnamespace = 0 and d.defaclobjtype = 'f'
                            and not exists (select 1 from aclexplode(d.defaclacl) a where a.grantee = 0)) as e) x
  union all
  select '03.16', '0016 · índice household_members_user_uk: único, válido, só em user_id (uma família por pessoa)', 'único e válido',
         case when e then 'único e válido' else 'ausente ou diferente' end, case when e then 'ok' else 'FALHOU' end
    from (select exists (select 1 from pg_index i
                          where i.indexrelid = to_regclass('public.household_members_user_uk')
                            and i.indrelid = to_regclass('public.household_members')
                            and i.indisunique and i.indisvalid
                            and pg_get_indexdef(i.indexrelid) like '%(user_id)') as e) x
  union all
  select '04.06', '0017 · quantas chaves *_familia_fk existem (nome termina em familia_fk)', '7',
         n::text, case when n = 7 then 'ok' else 'FALHOU' end
    from (select count(*) as n from pg_constraint where conname like '%familia_fk') x
  union all
  select '04.07', '0017 · quantos gatilhos exigir_autor existem', '6',
         n::text, case when n = 6 then 'ok' else 'FALHOU' end
    from (select count(*) as n from pg_trigger where tgname = 'exigir_autor' and not tgisinternal) x
  union all
  select '06.05', 'Geral · bucket comprovantes: privado, 5 MB, 4 tipos de arquivo', 'privado; 5242880 bytes; 4 tipos',
         coalesce((select case when public then 'público' else 'privado' end || '; ' || coalesce(file_size_limit::text, 'sem limite')
                          || ' bytes; ' || coalesce(cardinality(allowed_mime_types), 0) || ' tipos'
                     from storage.buckets where id = 'comprovantes'), 'não existe'),
         case when exists (select 1 from storage.buckets where id = 'comprovantes' and not public
                              and file_size_limit = 5242880 and cardinality(allowed_mime_types) = 4)
              then 'ok' else 'FALHOU' end
  union all
  select '06.06', 'Geral · storage.objects com RLS ligada', 'sim',
         case when e then 'sim' else 'não' end, case when e then 'ok' else 'FALHOU' end
    from (select coalesce((select relrowsecurity from pg_class where oid = 'storage.objects'::regclass), false) as e) x
  union all
  select '06.07', 'Geral · policies em public (31 no banco real em 27/10/2026)', '31',
         (select count(*) from pg_policies where schemaname = 'public')::text, 'info'
  union all
  select '06.08', 'Geral · versão do Postgres (o banco real é 17.6)', '17.x',
         current_setting('server_version'), 'info'
),
tudo as (
  select id, verificacao, esperado, obtido, ok from zeros
  union all
  select id, verificacao, esperado, obtido, ok from outras
),
resultado as (
  select id || '  ' || verificacao as verificacao, esperado, obtido, ok
    from tudo
  union all
  select '99  TOTAL', (count(*) filter (where ok in ('ok', 'FALHOU')))::text || ' de ' || (count(*) filter (where ok in ('ok', 'FALHOU')))::text,
         (count(*) filter (where ok = 'ok'))::text || ' de ' || (count(*) filter (where ok in ('ok', 'FALHOU')))::text
           || coalesce(' (falham: ' || string_agg(id, ', ' order by id) filter (where ok = 'FALHOU') || ')', ''),
         case when count(*) filter (where ok = 'FALHOU') = 0 then 'ok' else 'FALHOU' end
    from tudo
)
select verificacao, esperado, obtido, ok
  from resultado
 order by verificacao collate "C";
