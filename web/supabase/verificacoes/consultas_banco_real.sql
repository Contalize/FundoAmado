-- SOMENTE LEITURA (apenas SELECT). Rode no SQL Editor do painel (ou no MCP) DEPOIS de restaurar o projeto FundoAmado
-- (rbgqwkzutixygbuwzcpa, hoje INACTIVE/pausado: o MCP respondeu "Database is possibly not accessible at the moment").
-- Cada bloco "-- Q<n>" e uma consulta independente. Foram testadas no Postgres local (estado pos-0015) para checar sintaxe.
-- Como ler: Q2 deve listar os 7 nomes (EXISTE); Q3 deve mostrar 1 FK por par; Q5/Q6/Q7 devem ser tudo 0;
-- Q9 nao pode listar nada em "perde_acesso_ao_aplicar_0016".

-- Q1: TODAS as chaves estrangeiras de public (nome, colunas, destino, ON DELETE/UPDATE, validada)
select c.conrelid::regclass::text as origem, c.conname,
       (select string_agg(a.attname, ',' order by k.ord) from unnest(c.conkey) with ordinality k(attnum, ord)
          join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum) as colunas,
       c.confrelid::regclass::text as destino,
       case c.confdeltype when 'a' then 'NO ACTION' when 'r' then 'RESTRICT' when 'c' then 'CASCADE' when 'n' then 'SET NULL' when 'd' then 'SET DEFAULT' end as on_delete,
       case c.confupdtype when 'a' then 'NO ACTION' when 'r' then 'RESTRICT' when 'c' then 'CASCADE' when 'n' then 'SET NULL' when 'd' then 'SET DEFAULT' end as on_update,
       c.convalidated as validada, c.confdelsetcols is not null as set_null_com_colunas
from pg_constraint c where c.contype = 'f' and c.connamespace = 'public'::regnamespace
order by 1, 2;

-- Q2: os 7 nomes que a 0017 derruba (deve voltar 7 linhas com existe=true) + os 7 nomes novos (devem NAO existir ainda)
select n as nome, exists (select 1 from pg_constraint c where c.conname = n and c.connamespace = 'public'::regnamespace) as existe,
       (select case c.confdeltype when 'a' then 'NO ACTION' when 'c' then 'CASCADE' when 'n' then 'SET NULL' else c.confdeltype::text end
          from pg_constraint c where c.conname = n and c.connamespace = 'public'::regnamespace) as on_delete_atual
from unnest(array['lancamentos_categoria_id_fkey','lancamentos_forma_pagamento_id_fkey','lancamentos_recorrente_id_fkey',
                  'recorrentes_categoria_id_fkey','recorrentes_forma_pagamento_id_fkey','provisoes_categoria_id_fkey',
                  'orcamentos_categoria_id_fkey',
                  'lancamentos_categoria_familia_fk','lancamentos_forma_familia_fk','lancamentos_recorrente_familia_fk',
                  'recorrentes_categoria_familia_fk','recorrentes_forma_familia_fk','provisoes_categoria_familia_fk',
                  'orcamentos_categoria_familia_fk',
                  'categorias_id_household_uk','formas_pagamento_id_household_uk','recorrentes_id_household_uk',
                  'households_name_ck','profiles_nome_ck','lancamentos_textos_ck','lancamentos_datas_ck','lancamentos_parcelas_ck',
                  'categorias_nomes_ck','formas_pagamento_nome_ck','recorrentes_textos_ck','provisoes_textos_ck','provisoes_datas_ck']) as n;

-- Q3: contagem de FKs por PAR de tabelas (qualquer sentido) entre as tabelas tocadas e as dos embeds do app.
--     Depois da 0017 nenhuma linha pode ter n > 1 nos pares embutidos (recorrentes/formas_pagamento, household_members/households,
--     household_members/profiles). O par household_members/tarefas tem 2 desde sempre e o app nao o embute.
select least(c.conrelid::regclass::text, c.confrelid::regclass::text) as tabela_a,
       greatest(c.conrelid::regclass::text, c.confrelid::regclass::text) as tabela_b, count(*) as n,
       string_agg(c.conname, ', ' order by c.conname) as chaves
from pg_constraint c where c.contype = 'f' and c.connamespace = 'public'::regnamespace
group by 1, 2 having count(*) > 1 or (least(c.conrelid::regclass::text, c.confrelid::regclass::text),
      greatest(c.conrelid::regclass::text, c.confrelid::regclass::text)) in
  (('formas_pagamento','recorrentes'),('household_members','households'),('household_members','profiles'))
order by 1, 2;

-- Q4: tabelas com PK composta (candidatas a juncao N:N para o PostgREST). Esperado: so recorrentes_pulados.
select conrelid::regclass::text as tabela, pg_get_constraintdef(oid) as pk
from pg_constraint where contype = 'p' and connamespace = 'public'::regnamespace and array_length(conkey, 1) > 1;

-- Q5: preflight da 0016 e da 0017 (tudo deve ser 0 / false)
select
  (select count(*) from (select 1 from public.household_members group by user_id having count(*) > 1) x) as usuarios_em_2_familias,
  (select count(*) from public.lancamentos l join public.categorias c on c.id = l.categoria_id where c.household_id <> l.household_id) as lanc_categoria_cruzada,
  (select count(*) from public.lancamentos l join public.formas_pagamento f on f.id = l.forma_pagamento_id where f.household_id <> l.household_id) as lanc_forma_cruzada,
  (select count(*) from public.lancamentos l join public.recorrentes r on r.id = l.recorrente_id where r.household_id <> l.household_id) as lanc_fixo_cruzado,
  (select count(*) from public.recorrentes r join public.categorias c on c.id = r.categoria_id where c.household_id <> r.household_id) as rec_categoria_cruzada,
  (select count(*) from public.recorrentes r join public.formas_pagamento f on f.id = r.forma_pagamento_id where f.household_id <> r.household_id) as rec_forma_cruzada,
  (select count(*) from public.provisoes p join public.categorias c on c.id = p.categoria_id where c.household_id <> p.household_id) as prov_categoria_cruzada,
  (select count(*) from public.orcamentos o join public.categorias c on c.id = o.categoria_id where c.household_id <> o.household_id) as orc_categoria_cruzada,
  to_regclass('public.recorrentes_pulados') is not null as tem_0011;

-- Q6: violacoes dos checks da 0018 / 0016 sobre o dado ATUAL (cada coluna deve ser 0). "violar" = a expressao da check da FALSE (NULL passa).
select
  (select count(*) from public.households where (btrim(name) <> '' and char_length(name) <= 80) is false) as households_name,
  (select count(*) from public.profiles where (btrim(display_name) <> '' and char_length(display_name) <= 60) is false) as profiles_nome,
  (select count(*) from public.lancamentos where (btrim(descricao) <> '' and char_length(descricao) <= 200
      and (obs is null or char_length(obs) <= 2000) and (fornecedor is null or char_length(fornecedor) <= 200)
      and (conta is null or char_length(conta) <= 200)) is false) as lancamentos_textos,
  (select count(*) from public.lancamentos where (data between date '2000-01-01' and date '2100-12-31'
      and (data_pagamento is null or data_pagamento between date '2000-01-01' and date '2100-12-31')) is false) as lancamentos_datas,
  (select count(*) from public.lancamentos where ((parcela_num is null or parcela_num between 1 and 48)
      and (parcela_total is null or parcela_total between 1 and 48)) is false) as lancamentos_parcelas,
  (select count(*) from public.categorias where (btrim(nome) <> '' and char_length(nome) <= 80 and btrim(nivel1) <> ''
      and char_length(nivel1) <= 60 and btrim(nivel2) <> '' and char_length(nivel2) <= 60) is false) as categorias_nomes,
  (select count(*) from public.formas_pagamento where (btrim(nome) <> '' and char_length(nome) <= 60) is false) as formas_nome,
  (select count(*) from public.recorrentes where (btrim(descricao) <> '' and char_length(descricao) <= 200
      and (conta is null or char_length(conta) <= 200)) is false) as recorrentes_textos,
  (select count(*) from public.provisoes where (btrim(descricao) <> '' and char_length(descricao) <= 200
      and (obs is null or char_length(obs) <= 2000)) is false) as provisoes_textos,
  (select count(*) from public.provisoes where (data_prevista between date '2000-01-01' and date '2100-12-31') is false) as provisoes_datas;

-- Q7: faixas reais (para ver a folga dos limites) e contagem de linhas
select
  (select count(*) from public.lancamentos) as lancamentos, (select count(*) from public.provisoes) as provisoes,
  (select count(*) from public.recorrentes) as recorrentes, (select count(*) from public.orcamentos) as orcamentos,
  (select min(data_prevista) from public.provisoes) as prov_data_min, (select max(data_prevista) from public.provisoes) as prov_data_max,
  (select min(data) from public.lancamentos) as lanc_data_min, (select max(data) from public.lancamentos) as lanc_data_max,
  (select max(char_length(descricao)) from public.lancamentos) as lanc_descricao_max,
  (select max(char_length(obs)) from public.lancamentos) as lanc_obs_max,
  (select max(parcela_total) from public.lancamentos) as lanc_parcela_total_max;

-- Q8: anulabilidade REAL das colunas das checks (na migracao 0001/0002 todas as de texto obrigatorio sao NOT NULL)
select table_name, column_name, is_nullable, data_type
from information_schema.columns
where table_schema = 'public' and (table_name, column_name) in (
  ('lancamentos','descricao'),('lancamentos','obs'),('lancamentos','fornecedor'),('lancamentos','conta'),('lancamentos','data'),
  ('lancamentos','data_pagamento'),('lancamentos','parcela_num'),('lancamentos','parcela_total'),('categorias','nome'),
  ('categorias','nivel1'),('categorias','nivel2'),('formas_pagamento','nome'),('recorrentes','descricao'),('recorrentes','conta'),
  ('provisoes','descricao'),('provisoes','obs'),('provisoes','data_prevista'),('households','name'),('profiles','display_name'))
order by 1, 2;

-- Q9: 0016 — funcoes do schema public: dono, se pertencem a extensao, e QUEM perde acesso ao aplicar.
--     "perde_acesso_ao_aplicar_0016" = authenticated so tem EXECUTE por heranca de PUBLIC (o revoke do passo 1 o tira).
--     O autoteste da 0016 cobre as 10 funcoes do app e aborta (com rollback) se alguma ficar sem acesso; esta consulta antecipa isso.
select p.oid::regprocedure::text as funcao, pg_get_userbyid(p.proowner) as dono, p.prorettype::regtype::text = 'trigger' as e_gatilho,
       exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e') as de_extensao,
       exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.grantee = 'authenticated'::regrole and a.privilege_type = 'EXECUTE') as authenticated_explicito,
       exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.grantee = 0 and a.privilege_type = 'EXECUTE') as public_tem,
       exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.grantee = 'anon'::regrole and a.privilege_type = 'EXECUTE') as anon_explicito,
       (has_function_privilege('authenticated', p.oid, 'EXECUTE')
         and not exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.grantee = 'authenticated'::regrole and a.privilege_type = 'EXECUTE')
         and p.prorettype::regtype::text <> 'trigger') as perde_acesso_ao_aplicar_0016
from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' order by 1;

-- Q10: extensoes instaladas e em que schema (extensao com funcoes em public complicaria os revokes da 0016)
select e.extname, e.extversion, n.nspname as schema from pg_extension e join pg_namespace n on n.oid = e.extnamespace order by 1;

-- Q11: donos das tabelas de public (devem ser todos postgres; outro dono faria revoke/alter virar aviso ou erro)
select tableowner, count(*) from pg_tables where schemaname = 'public' group by 1;

-- Q12: privilegios padrao atuais (a 0016 muda os de postgres)
select defaclrole::regrole::text as papel, defaclnamespace::regnamespace::text as schema, defaclobjtype::text as tipo, defaclacl::text as acl from pg_default_acl order by 1, 2, 3;

-- Q13: a 0016/0017 ja foi (parcialmente) aplicada? (tudo deve ser false/0)
select to_regclass('public.household_members_user_uk') is not null as indice_0016,
       to_regprocedure('public.exigir_autor()') is not null as funcao_0017,
       (select count(*) from pg_trigger where tgname = 'exigir_autor' and not tgisinternal) as gatilhos_exigir_autor;

-- Q14: conexoes/transacoes que poderiam segurar lock (so informativo)
select state, count(*), max(now() - xact_start) as transacao_mais_antiga from pg_stat_activity where datname = current_database() group by 1;

-- Q15: versao
select version(), current_user, (select rolsuper from pg_roles where rolname = current_user) as e_superuser;
