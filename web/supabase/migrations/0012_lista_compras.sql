-- ═══════════════════════════════════════════════════════════════
-- Lista de compras compartilhada (mercado, farmácia, casa…) — degrau K1 de docs/VISAO_PRODUTO.md §3.9.
-- Rode depois da 0001. Numa transação. Aditivo: duas tabelas novas, nada existente muda.
--
-- Privacidade: a lista é da FAMÍLIA inteira (todos os membros veem e mexem). Não há lista individual de
-- propósito: lista de mercado é de quem divide a casa, e escopo individual não tem uso aqui.
-- Itens comprados não são apagados: "Limpar comprados" só os arquiva (`arquivado_em`), e é dessa memória que
-- vêm as sugestões de itens frequentes.
-- Sem gatilho de auditoria (0010) de propósito: não é dado financeiro e cada marcar/desmarcar viraria uma
-- linha de um registro que não pode ser apagado. A lista esperada de tabelas sem o gatilho `auditar` (README)
-- passa a incluir `listas_compras` e `itens_compra`.
-- ═══════════════════════════════════════════════════════════════

begin;

do $$
begin
  if to_regprocedure('public.is_household_member(uuid)') is null then
    raise exception 'A 0012 exige a 0001 (is_household_member). Aplique-a antes.';
  end if;
end
$$;

-- ── listas ───────────────────────────────────────────────────────
create table public.listas_compras (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  nome text not null check (char_length(nome) between 1 and 60),
  created_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now(),
  unique (id, household_id), -- alvo da FK composta de itens_compra
  unique (household_id, nome)
);

alter table public.listas_compras enable row level security;
-- Sem update: a lista não é renomeada (some e nasce outra). `created_by` é de quem criou.
create policy "listas_compras: ler" on public.listas_compras
  for select using (public.is_household_member(household_id));
create policy "listas_compras: criar" on public.listas_compras
  for insert with check (
    public.is_household_member(household_id) and created_by = (select auth.uid())
  );
create policy "listas_compras: apagar" on public.listas_compras
  for delete using (public.is_household_member(household_id));

revoke all on public.listas_compras from public, anon, authenticated;
grant select, insert, delete on public.listas_compras to authenticated;

-- ── itens ────────────────────────────────────────────────────────
-- A lista de seções é a mesma de src/lib/compras.ts (SECOES): mudou uma, muda a outra.
create table public.itens_compra (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null,
  lista_id uuid not null,
  nome text not null check (char_length(nome) between 1 and 80),
  quantidade text check (quantidade is null or char_length(quantidade) between 1 and 30),
  secao text not null default 'Outros' check (secao in (
    'Hortifruti', 'Padaria', 'Açougue e peixes', 'Frios e laticínios', 'Mercearia',
    'Bebidas', 'Limpeza', 'Higiene', 'Pet', 'Outros'
  )),
  comprado_em timestamptz,    -- nulo = ainda a comprar
  arquivado_em timestamptz,   -- "Limpar comprados": some da lista, fica na memória das sugestões
  created_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now(),
  -- a lista é da mesma família do item; apagar a lista leva os itens junto
  foreign key (lista_id, household_id)
    references public.listas_compras (id, household_id) on delete cascade,
  check (arquivado_em is null or comprado_em is not null)
);
create index itens_compra_lista_idx on public.itens_compra (lista_id, household_id);
create index itens_compra_historico_idx on public.itens_compra (household_id, created_at desc);

alter table public.itens_compra enable row level security;
create policy "itens_compra: ler" on public.itens_compra
  for select using (public.is_household_member(household_id));
create policy "itens_compra: criar" on public.itens_compra
  for insert with check (
    public.is_household_member(household_id) and created_by = (select auth.uid())
  );
create policy "itens_compra: marcar" on public.itens_compra
  for update
  using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));
create policy "itens_compra: apagar" on public.itens_compra
  for delete using (public.is_household_member(household_id));

-- Privilégios mínimos (o padrão do projeto dá tudo a quem está logado): o update só alcança as duas colunas
-- que o app muda. Nome, seção, lista e família do item não se alteram depois de criado.
revoke all on public.itens_compra from public, anon, authenticated;
grant select, insert, delete on public.itens_compra to authenticated;
grant update (comprado_em, arquivado_em) on public.itens_compra to authenticated;

notify pgrst, 'reload schema';

commit;
