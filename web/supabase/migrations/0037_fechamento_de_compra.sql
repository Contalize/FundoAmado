-- ═══════════════════════════════════════════════════════════════
-- Fechamento de compra sem gasto em dobro, com Desfazer de verdade.
-- Exige a 0012 (lista de compras), a 0028 (cartões) e a 0030 (listas restritas). Numa transação. Tudo aditivo:
-- nenhuma linha existente muda.
--
--  • itens_compra.lancamento_id: em qual gasto o item saiu da lista. Chave composta com a família; apagar o gasto só
--    solta o vínculo (set null só em lancamento_id: sem citar a coluna, o banco tentaria anular também household_id).
--  • fechar_compra: grava o gasto e arquiva os itens numa transação só. O valor vale para o conjunto que a pessoa viu:
--    se algum item não puder sair (já fechado ou desmarcado, por outra tela ou pela outra pessoa), nada é gravado.
--  • O mesmo cupom fiscal não entra duas vezes na família, mesmo lido por duas pessoas (o índice da 0015 é por autor).
--  • desfazer_compra: devolve os itens ao carrinho e apaga o gasto, também numa transação só.
-- As duas são INVOKER: lista, itens, gasto, cartão e conta passam pela RLS e pelos gatilhos de quem chama.
-- ═══════════════════════════════════════════════════════════════

begin;

do $$
begin
  if to_regclass('public.itens_compra') is null
     or to_regclass('public.cartoes') is null
     or to_regprocedure('public.can_see_lista(uuid,uuid,uuid[])') is null then
    raise exception 'A 0037 exige as migrations 0012, 0028 e 0030 aplicadas antes.';
  end if;
end
$$;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'lancamentos_id_household_uk') then
    alter table public.lancamentos add constraint lancamentos_id_household_uk unique (id, household_id);
  end if;
end
$$;

alter table public.itens_compra add column if not exists lancamento_id uuid;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'itens_compra_lancamento_fk') then
    alter table public.itens_compra
      add constraint itens_compra_lancamento_fk foreign key (lancamento_id, household_id)
      references public.lancamentos (id, household_id) on delete set null (lancamento_id);
  end if;
end
$$;

create index if not exists itens_compra_lancamento_idx
  on public.itens_compra (lancamento_id) where lancamento_id is not null;

grant update (lancamento_id) on public.itens_compra to authenticated;

create unique index if not exists lancamentos_cupom_uk
  on public.lancamentos (household_id, import_chave) where import_chave like 'nfce:%';

create or replace function public.fechar_compra(p_lista uuid, p_itens uuid[], p_lancamento jsonb)
returns uuid
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_familia uuid;
  v_id uuid;
  n integer;
begin
  if (select auth.uid()) is null then
    raise exception 'Sessão inválida.';
  end if;
  select household_id into v_familia from public.listas_compras where id = p_lista;
  if v_familia is null then
    raise exception 'Lista inválida.';
  end if;

  -- Família, autor e tipo não vêm do pedido.
  insert into public.lancamentos (
    household_id, created_by, tipo, data, data_pagamento, descricao, categoria_id, forma_pagamento_id,
    resp_type, resp_member_id, split_pct, pago_por, valor, status_pagamento, fornecedor, obs, import_chave,
    cartao_id, conta_id
  )
  select
    v_familia, (select auth.uid()), 'Despesa', r.data, r.data_pagamento, r.descricao, r.categoria_id,
    r.forma_pagamento_id, r.resp_type, r.resp_member_id, r.split_pct, r.pago_por, r.valor, r.status_pagamento,
    r.fornecedor, r.obs, r.import_chave, r.cartao_id, r.conta_id
  from jsonb_populate_record(null::public.lancamentos, p_lancamento) r
  returning id into v_id;

  -- Só o que a pessoa viu no carrinho e ainda está nele.
  update public.itens_compra
     set arquivado_em = now(), lancamento_id = v_id
   where household_id = v_familia
     and lista_id = p_lista
     and id = any (p_itens)
     and comprado_em is not null
     and arquivado_em is null;
  get diagnostics n = row_count;
  if n = 0 then
    raise exception 'Esta compra já foi finalizada. Recarregue a página.';
  end if;
  if n <> (select count(distinct x) from unnest(p_itens) x) then
    raise exception 'O carrinho mudou. Recarregue a página e confira o valor.';
  end if;
  return v_id;
end;
$$;

create or replace function public.desfazer_compra(p_lancamento uuid)
returns setof public.itens_compra
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Sessão inválida.';
  end if;

  return query
    update public.itens_compra
       set arquivado_em = null, lancamento_id = null
     where lancamento_id = p_lancamento
    returning *;
  if not found then
    raise exception 'Esta compra não pode mais ser desfeita.';
  end if;

  -- Quem não enxerga o gasto não o apaga: a RLS devolve zero linhas e a transação inteira volta.
  delete from public.lancamentos where id = p_lancamento;
  if not found then
    raise exception 'Esta compra não pode mais ser desfeita.';
  end if;
end;
$$;

revoke execute on function public.fechar_compra(uuid, uuid[], jsonb) from public, anon;
revoke execute on function public.desfazer_compra(uuid) from public, anon;
grant execute on function public.fechar_compra(uuid, uuid[], jsonb) to authenticated;
grant execute on function public.desfazer_compra(uuid) to authenticated;

notify pgrst, 'reload schema';

commit;
