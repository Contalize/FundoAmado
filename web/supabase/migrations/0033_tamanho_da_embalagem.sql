-- Tamanho da embalagem (Fase 2 de compras). Rode depois da 0023 (products_catalog, itens_compra.ean). Numa transacao.
-- Aditiva e idempotente: so colunas novas, todas nulas. Nada existente muda de significado.
--
-- pack_size + pack_unit = tamanho DA UNIDADE (400 g, 1,5 l, 12 un), como a pessoa digitou. Nunca multiplica pela
-- quantidade comprada; a conversao g/kg e ml/l fica so em src/lib/embalagem.ts.
--   * itens_compra: o tamanho da compra, congelado. Corrigir o tamanho de um produto depois nao reescreve o historico.
--     Compras anteriores a esta migracao ficam sem tamanho e fora da comparacao (nao se infere nem se preenche).
--   * products_catalog: o ultimo tamanho informado, so como sugestao para a proxima compra do mesmo codigo.

begin;

do $$
begin
  if to_regclass('public.products_catalog') is null then
    raise exception 'A 0033 exige a 0023 (products_catalog). Aplique-a antes.';
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'itens_compra' and column_name = 'ean'
  ) then
    raise exception 'A 0033 exige a 0023 (itens_compra.ean). Aplique-a antes.';
  end if;
end
$$;

alter table public.products_catalog
  add column if not exists pack_size numeric(10, 3),
  add column if not exists pack_unit text;

alter table public.itens_compra
  add column if not exists pack_size numeric(10, 3),
  add column if not exists pack_unit text;

-- Tamanho e unidade andam juntos (os dois ou nenhum) e o tamanho e positivo.
do $$
declare t text;
begin
  foreach t in array array['products_catalog', 'itens_compra'] loop
    if not exists (
      select 1 from pg_constraint
      where conrelid = format('public.%I', t)::regclass and conname = t || '_pack_ck'
    ) then
      execute format(
        'alter table public.%I add constraint %I check (
           (pack_size is null and pack_unit is null)
           or (pack_size is not null and pack_unit is not null
               and pack_size > 0 and pack_size < 10000000 and pack_unit in (''g'', ''kg'', ''ml'', ''l'', ''un''))
         )',
        t, t || '_pack_ck'
      );
    end if;
  end loop;
end
$$;

-- Privilegios por coluna, como no resto do schema (o padrao do projeto nao da update na tabela toda).
-- (o insert de itens_compra ja e da tabela toda desde a 0012; so o update e por coluna)
grant update (pack_size, pack_unit) on public.products_catalog to authenticated;
grant update (pack_size, pack_unit) on public.itens_compra to authenticated;

notify pgrst, 'reload schema';

commit;
