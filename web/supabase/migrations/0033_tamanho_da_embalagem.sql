-- Tamanho da embalagem (Fase 2 de compras). Rode depois da 0023 (products_catalog, itens_compra.ean). Numa transacao.
-- Aditiva e idempotente: so colunas novas, todas nulas. Nada existente muda de significado.
--
-- pack_size + pack_unit = tamanho DA UNIDADE (400 g, 1,5 l, 30 m), como a pessoa digitou; pack_count = quantas
-- unidades vem no pacote (12 rolos de 30 m: size 30, unit m, count 12; nulo = 1). Nunca multiplica pela quantidade
-- COMPRADA (itens_compra.quantidade); a conta (g/kg, ml/l, N x tamanho) fica so em src/lib/embalagem.ts.
-- Unidades: g, kg (massa), ml, l (volume), m (comprimento, ex.: papel higienico) e un.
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
  add column if not exists pack_unit text,
  add column if not exists pack_count smallint;

alter table public.itens_compra
  add column if not exists pack_size numeric(10, 3),
  add column if not exists pack_unit text,
  add column if not exists pack_count smallint;

-- Os tres andam juntos: ou nenhum, ou tamanho e unidade validos (e, se houver, unidades no pacote de 1 a 999).
-- A regra e (re)criada sempre: se uma versao anterior desta migracao ja tiver rodado (sem a unidade 'm' e sem pack_count),
-- ela e trocada pela atual. So relaxa uma regra criada por esta propria migracao; nenhum dado e tocado.
do $$
declare t text;
begin
  foreach t in array array['products_catalog', 'itens_compra'] loop
    execute format('alter table public.%I drop constraint if exists %I', t, t || '_pack_ck');
    execute format(
      'alter table public.%I add constraint %I check (
         (pack_size is null and pack_unit is null and pack_count is null)
         or (pack_size is not null and pack_unit is not null
             and pack_size > 0 and pack_size < 10000000
             and pack_unit in (''g'', ''kg'', ''ml'', ''l'', ''m'', ''un'')
             and (pack_count is null or pack_count between 1 and 999))
       )',
      t, t || '_pack_ck'
    );
  end loop;
end
$$;

-- Privilegios por coluna, como no resto do schema (o padrao do projeto nao da update na tabela toda).
-- (o insert de itens_compra ja e da tabela toda desde a 0012; so o update e por coluna)
grant update (pack_size, pack_unit, pack_count) on public.products_catalog to authenticated;
grant update (pack_size, pack_unit, pack_count) on public.itens_compra to authenticated;

notify pgrst, 'reload schema';

commit;
