-- ═══════════════════════════════════════════════════════════════
-- Editar item da lista de compras (nome, quantidade e seção). Rode depois da 0012. Numa transação.
-- Aditivo: só um privilégio de coluna; os CHECKs de tamanho e de seção da 0012 continuam valendo.
--
-- Até aqui o update do item alcançava comprado_em, arquivado_em (0012) e preco (0013). Agora também nome,
-- quantidade e seção. Lista, família e autor do item continuam imutáveis (sem privilégio de update).
-- ═══════════════════════════════════════════════════════════════

begin;

do $$
begin
  if to_regclass('public.itens_compra') is null then
    raise exception 'A 0014 exige a 0012 (itens_compra). Aplique-a antes.';
  end if;
end
$$;

grant update (nome, quantidade, secao) on public.itens_compra to authenticated;

notify pgrst, 'reload schema';

commit;
