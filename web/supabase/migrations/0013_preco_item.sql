-- ═══════════════════════════════════════════════════════════════
-- Preço por item da lista de compras — degrau K4 de docs/VISAO_PRODUTO.md §3.9. Rode depois da 0012.
-- Numa transação. Aditivo: uma coluna opcional e um privilégio de coluna.
--
-- O preço é opcional e é "o último preço conhecido": ao adicionar um item que já foi comprado, o app
-- preenche com o último preço registrado (a pessoa corrige no mercado). Soma o total da lista e, ao
-- fechar a compra com todos os itens do carrinho precificados, sugere o valor do lançamento.
-- Mesma privacidade da 0012 (a família toda). Sem auditoria, pelo mesmo motivo.
-- ═══════════════════════════════════════════════════════════════

begin;

do $$
begin
  if to_regclass('public.itens_compra') is null then
    raise exception 'A 0013 exige a 0012 (itens_compra). Aplique-a antes.';
  end if;
end
$$;

alter table public.itens_compra
  add column preco numeric(12, 2) check (preco is null or (preco > 0 and preco < 1000000));

-- O update continua restrito a colunas: agora comprado_em, arquivado_em e preco (nome, seção, lista e família
-- do item não se alteram depois de criado). O insert já é da tabela toda (0012).
grant update (preco) on public.itens_compra to authenticated;

notify pgrst, 'reload schema';

commit;
