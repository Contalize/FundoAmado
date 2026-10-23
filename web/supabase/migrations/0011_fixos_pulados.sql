-- ═══════════════════════════════════════════════════════════════
-- Fixos pulados — lembra "não vou pagar este fixo neste mês". Sem isso, excluir um lançamento de fixo (pelo
-- Desfazer do Início ou pelo Extrato) faria o app lançá-lo de novo na próxima vez que alguém abrisse o
-- aplicativo. Rode depois da 0004. Numa transação. Aditivo: uma restrição de unicidade em `recorrentes`,
-- uma tabela nova e a trava de escopo (Casal/individual) em `recorrentes` e `provisoes`, que a 0003 deixou
-- sem (só um PATCH direto na API trocaria o responsável; o app nunca troca).
--
-- Privacidade: a linha herda a do fixo (a policy olha `recorrentes` pelo RLS de quem consulta): fixo do
-- casal, os dois veem; fixo individual, só o dono.
-- Sem gatilho de auditoria de propósito: a exclusão do lançamento já é registrada (0010) com o escopo certo,
-- e o gatilho padrão herda o escopo da própria linha — esta tabela não tem `resp_type`, então ele a trataria
-- como "casal" e mostraria ao parceiro a existência de um fixo individual.
-- ═══════════════════════════════════════════════════════════════

begin;

do $$
begin
  if to_regclass('public.recorrentes') is null
     or to_regclass('public.provisoes') is null
     or to_regprocedure('public.can_see_resp(uuid,text,uuid)') is null
     or to_regprocedure('public.projetos_guard_escopo()') is null then
    raise exception 'A 0011 exige as migrations 0002 (recorrentes, provisoes), 0003 (can_see_resp) e 0004 (projetos_guard_escopo). Aplique-as antes.';
  end if;
end
$$;

-- Alvo da chave estrangeira composta (a família da linha tem que ser a do fixo).
alter table public.recorrentes
  add constraint recorrentes_id_household_uk unique (id, household_id);

create table public.recorrentes_pulados (
  recorrente_id uuid not null,
  household_id uuid not null,
  -- primeiro dia do mês pulado, na mesma faixa de datas do resto do app
  competencia date not null
    check (extract(day from competencia) = 1 and competencia between date '2000-01-01' and date '2100-12-31'),
  created_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now(),
  primary key (recorrente_id, competencia),
  foreign key (recorrente_id, household_id)
    references public.recorrentes (id, household_id) on delete cascade
);

alter table public.recorrentes_pulados enable row level security;
-- O exists passa pelo RLS de `recorrentes` (casal ou dono): fixo que o usuário não enxerga "não existe".
-- Sem update: um pulo só nasce e morre (desfazer o pulo = apagar a linha). `created_by` é de quem pulou.
create policy "recorrentes_pulados: ler" on public.recorrentes_pulados
  for select
  using (exists (select 1 from public.recorrentes r where r.id = recorrente_id));
create policy "recorrentes_pulados: criar" on public.recorrentes_pulados
  for insert
  with check (
    created_by = (select auth.uid())
    and exists (select 1 from public.recorrentes r where r.id = recorrente_id)
  );
create policy "recorrentes_pulados: apagar" on public.recorrentes_pulados
  for delete
  using (exists (select 1 from public.recorrentes r where r.id = recorrente_id));

-- Privilégios mínimos (o padrão do projeto dá tudo a quem está logado): ler, criar e apagar.
revoke all on public.recorrentes_pulados from public, anon, authenticated;
grant select, insert, delete on public.recorrentes_pulados to authenticated;

-- Escopo imutável também em fixos e provisões (o mesmo guard de projetos/metas/contas): sem isso um membro
-- tornaria "só dele" um fixo do casal por PATCH direto e o outro perderia a linha.
drop trigger if exists recorrentes_guard_escopo on public.recorrentes;
create trigger recorrentes_guard_escopo
  before update of household_id, resp_type, resp_member_id on public.recorrentes
  for each row
  when (new.household_id is distinct from old.household_id
     or new.resp_type is distinct from old.resp_type
     or new.resp_member_id is distinct from old.resp_member_id)
  execute function public.projetos_guard_escopo();

drop trigger if exists provisoes_guard_escopo on public.provisoes;
create trigger provisoes_guard_escopo
  before update of household_id, resp_type, resp_member_id on public.provisoes
  for each row
  when (new.household_id is distinct from old.household_id
     or new.resp_type is distinct from old.resp_type
     or new.resp_member_id is distinct from old.resp_member_id)
  execute function public.projetos_guard_escopo();

commit;
