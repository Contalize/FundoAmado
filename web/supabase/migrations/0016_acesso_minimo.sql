-- ═══════════════════════════════════════════════════════════════
-- Acesso mínimo — privilégio mínimo para os papéis da API. Rode depois da 0015. Numa transação. Só RETIRA
-- privilégios que o app nunca usa e acrescenta duas travas de integridade; nenhum dado muda.
-- Origem: auditoria de 27/10/2026 (docs/SEGURANCA.md) e conferência no banco real.
--
--  1. O visitante sem login (`anon`) não usa nada de `public`: login e cadastro passam pelo serviço de Auth, não
--     por tabela. Hoje o `anon` tem privilégio de tabela em quase tudo (os padrões do Supabase); só o RLS o barra.
--  2. Ninguém logado precisa de TRUNCATE, REFERENCES, TRIGGER ou MAINTAIN nas tabelas do app. O TRUNCATE ignora o
--     RLS (e o gatilho de auditoria por linha).
--  3. `households`, `household_members` e `household_invites` só se escrevem pelas funções (security definer): o
--     app só LÊ essas tabelas. Tirar a escrita direta fecha o caminho caso uma policy errada apareça um dia.
--  4. Funções de gatilho não precisam de EXECUTE para ninguém (o privilégio só é checado ao criar o gatilho).
--     Elas tinham EXECUTE para PUBLIC, de onde o `anon` herdava: revogar só do `anon` não bastaria.
--  5. Todas as funções do app fixam `search_path = public, pg_temp` (pg_temp por último): sem isso o schema
--     temporário é consultado primeiro e poderia esconder uma tabela do app dentro de uma função definer.
--  6. Objetos NOVOS nascem sem `anon` e sem os privilégios acima (privilégios padrão do papel postgres). Em
--     funções há um detalhe: o EXECUTE para PUBLIC vem do padrão embutido do Postgres, e o `in schema public` só
--     desfaz o que foi concedido NESSE schema (o `anon` do Supabase). Para tirar o PUBLIC é preciso o revoke global
--     do papel postgres. Consequência: uma extensão criada depois pelo papel postgres não deixa suas funções
--     executáveis por `authenticated` sozinha; se o app precisar de alguma, conceda de forma explícita.
--  7. Uma pessoa pertence a uma só família (a regra já valia em accept_invite, mas não em create_household nem no
--     banco) e nomes têm tamanho máximo.
--
-- Toda migração que cria tabela deve terminar com GRANT explícito ao `authenticated` (o Supabase está tirando a
-- exposição automática de tabelas novas na API; as migrações 0010 a 0015 já fazem isso).
-- ═══════════════════════════════════════════════════════════════

begin;

-- Preflight: a unicidade abaixo só vale se hoje ninguém está em duas famílias. Se estiver, aborta sem mudar nada.
do $$
begin
  if exists (select 1 from public.household_members group by user_id having count(*) > 1) then
    raise exception 'Há usuário em mais de uma família: resolva antes de aplicar a 0016.';
  end if;
end
$$;

-- 1) visitante
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke execute on all functions in schema public from public, anon;

-- 2) ninguém logado precisa destes
revoke truncate, references, trigger, maintain on all tables in schema public from authenticated;

-- 3) escrita de identidade só por função
revoke insert, update, delete on public.households, public.household_members, public.household_invites from authenticated;

-- 4) funções de gatilho: sem EXECUTE para ninguém (já saíram de PUBLIC no passo 1; o authenticated só as tinha por herança)
do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as assinatura
      from pg_proc p
     where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.prorettype = 'trigger'::regtype
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.assinatura);
  end loop;
end
$$;

-- 5) search_path com pg_temp por último, em toda função do app que já fixava o search_path
do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as assinatura
      from pg_proc p
     where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'
       and p.proconfig is not null and exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%')
  loop
    execute format('alter function %s set search_path = public, pg_temp', f.assinatura);
  end loop;
end
$$;

-- 6) objetos novos
alter default privileges for role postgres in schema public revoke all on tables from anon;
alter default privileges for role postgres in schema public revoke truncate, references, trigger, maintain on tables from authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon;
alter default privileges for role postgres in schema public revoke execute on functions from anon;
alter default privileges for role postgres revoke execute on functions from public;

-- 7) uma família por pessoa; tamanho dos nomes
create unique index household_members_user_uk on public.household_members (user_id);

alter table public.households
  add constraint households_name_ck check (btrim(name) <> '' and char_length(name) <= 80) not valid;
alter table public.households validate constraint households_name_ck;

alter table public.profiles
  add constraint profiles_nome_ck check (btrim(display_name) <> '' and char_length(display_name) <= 60) not valid;
alter table public.profiles validate constraint profiles_nome_ck;

-- Autoteste: se qualquer função que o app usa tiver ficado sem EXECUTE para `authenticated` (por exemplo, se o
-- banco real divergir das migrações antigas e o acesso só viesse de PUBLIC), toda policy passaria a falhar com
-- "permission denied for function". Aqui a transação inteira volta atrás em vez de deixar o app fora do ar. O
-- inverso também: nenhuma função pode ter sobrado executável por `anon`.
do $$
declare
  assinatura text;
  f record;
begin
  foreach assinatura in array array[
    'public.is_household_member(uuid)', 'public.can_see_resp(uuid,text,uuid)', 'public.pode_usar_comprovante(text)',
    'public.create_household(text)', 'public.create_invite(uuid)', 'public.accept_invite(text)',
    'public.revoke_invite(uuid,uuid)', 'public.contas_com_saldo()', 'public.ajustar_saldo_conta(uuid,numeric)',
    'public.aprovar_fornecedor(uuid,uuid)'
  ]
  loop
    if to_regprocedure(assinatura) is null then
      raise exception 'A função % não existe: aplique as migrações anteriores antes da 0016.', assinatura;
    end if;
    if not has_function_privilege('authenticated', assinatura, 'execute') then
      raise exception 'A 0016 deixaria % sem EXECUTE para authenticated: conceda e reaplique.', assinatura;
    end if;
  end loop;

  for f in
    select p.oid::regprocedure as assinatura
      from pg_proc p
     where p.pronamespace = 'public'::regnamespace and has_function_privilege('anon', p.oid, 'execute')
  loop
    raise exception 'A função % continua executável por anon.', f.assinatura;
  end loop;
end
$$;

notify pgrst, 'reload schema';

commit;
