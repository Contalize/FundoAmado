-- Conferência antes de colar a 0020_divisao_da_casa.sql (só lê; nada muda). Rode no SQL Editor e guarde a saída.
-- O que procurar está no comentário de cada bloco.

-- 1. Já aplicadas? Precisam vir true: 0010, 0011 e 0016 (a 0020 aborta sem elas). "0020" tem de vir false.
select
  to_regprocedure('public.auditar_alteracao()') is not null                 as "0010 auditoria",
  exists (select 1 from pg_constraint where conname = 'recorrentes_id_household_uk') as "0011 fixos",
  to_regclass('public.household_members_user_uk') is not null               as "0016 acesso mínimo",
  to_regclass('public.termos_aceites') is not null                          as "0019 aceite",
  to_regclass('public.acertos') is not null                                 as "0020 divisão";

-- 2. Nenhuma constraint com os nomes que a 0020 cria (deve voltar vazio).
select conrelid::regclass as tabela, conname
  from pg_constraint
 where conname in ('household_members_id_household_uk', 'lancamentos_pago_por_familia_fk', 'lancamentos_pago_por_ck',
                   'recorrentes_pago_por_familia_fk', 'recorrentes_pago_por_ck', 'household_members_parte_ck');

-- 3. Policies de household_members: nenhuma de insert/update criada pelo painel (só as do repositório).
select tablename, policyname, cmd from pg_policies
 where schemaname = 'public' and tablename in ('household_members', 'lancamentos', 'recorrentes')
 order by tablename, cmd;

-- 4. Gatilhos fora do repositório que possam esbarrar no CHECK novo (compare com as migrations 0003, 0008, 0010,
--    0011 e 0017).
select tgrelid::regclass as tabela, tgname from pg_trigger
 where tgrelid in ('public.lancamentos'::regclass, 'public.recorrentes'::regclass, 'public.household_members'::regclass)
   and not tgisinternal
 order by 1, 2;

-- 5. Dono das tabelas e FORCE RLS: definir_partes depende de dono postgres e de relforcerowsecurity = false.
select relname, relowner::regrole as dono, relforcerowsecurity
  from pg_class where relname in ('household_members', 'lancamentos', 'recorrentes');
