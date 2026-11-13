-- ═══════════════════════════════════════════════════════════════
-- auth.uid() uma vez por consulta nas policies de profiles e termos_aceites (aviso auth_rls_initplan do
-- Performance Advisor, 13/11/2026). Exige a 0019 e independe da 0023–0026. Numa transação.
--
--  • `id = auth.uid()` chama a função a cada linha; `id = (select auth.uid())` vira um InitPlan: roda uma vez por
--    consulta. A regra é a mesma, linha a linha: só muda quantas vezes a função roda.
--  • alter policy, não drop/create: troca só a expressão e mantém nome, comando e papéis. A tabela não fica um
--    instante sem policy.
--  • "profiles: self update" continua sem WITH CHECK, como na 0001: aí o Postgres usa o USING também para conferir
--    a linha nova.
--  • "profiles: household select" (0003) já usa (select auth.uid()): não muda.
-- ═══════════════════════════════════════════════════════════════

begin;

alter policy "profiles: self select" on public.profiles using (id = (select auth.uid()));
alter policy "profiles: self insert" on public.profiles with check (id = (select auth.uid()));
alter policy "profiles: self update" on public.profiles using (id = (select auth.uid()));
alter policy "termos_aceites: ver os próprios" on public.termos_aceites using (user_id = (select auth.uid()));

-- Conferência: nenhuma policy das duas tabelas chama auth.uid() fora de um select.
do $$
begin
  if exists (select 1 from pg_policies
              where schemaname = 'public' and tablename in ('profiles', 'termos_aceites')
                and (replace(coalesce(qual, ''), 'SELECT auth.uid()', '') like '%auth.uid()%'
                     or replace(coalesce(with_check, ''), 'SELECT auth.uid()', '') like '%auth.uid()%')) then
    raise exception 'Ainda há policy em profiles ou termos_aceites chamando auth.uid() a cada linha.';
  end if;
end
$$;

commit;
