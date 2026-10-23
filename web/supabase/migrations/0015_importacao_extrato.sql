-- ═══════════════════════════════════════════════════════════════
-- Importar extrato do banco (OFX/CSV) — fase I1 de docs/VISAO_PRODUTO.md §6. Rode depois da 0001. Numa
-- transação. Aditivo: duas colunas opcionais em `lancamentos`, uma restrição de unicidade e um índice.
--
--  • import_chave: identifica a linha do extrato (o FITID do banco, ou data+valor+descrição+ordem no arquivo).
--    Única por família E por quem importou (household_id, created_by, import_chave): importar o mesmo extrato (ou
--    um que se sobreponha ao anterior) de novo não duplica. Por quem importou porque as chaves não dizem de que
--    conta o extrato veio: a mesma corrida de Uber em dois cartões (um de cada pessoa) é duas despesas, e uma
--    linha "só minha" do parceiro, que o RLS esconde, não pode fazer a importação de outra pessoa pular linhas
--    em silêncio. É uma restrição comum (não índice parcial) porque o upsert do PostgREST (ON CONFLICT DO
--    NOTHING) só reconhece restrição; linhas sem chave (todo o resto do app) têm NULL, e NULLs nunca colidem.
--  • import_id: agrupa o que entrou numa mesma importação, para "Desfazer importação" apagar só aquele lote.
--
-- Privacidade e auditoria: nada muda. As linhas importadas são lançamentos comuns (mesma RLS da 0003, mesmo
-- gatilho de auditoria da 0010: cada linha importada, e cada uma apagada ao desfazer, fica no histórico).
-- ═══════════════════════════════════════════════════════════════

begin;

do $$
begin
  if to_regclass('public.lancamentos') is null then
    raise exception 'A 0015 exige a 0001 (lancamentos). Aplique-a antes.';
  end if;
end
$$;

alter table public.lancamentos
  add column import_id uuid,
  add column import_chave text check (import_chave is null or char_length(import_chave) between 1 and 200);

alter table public.lancamentos
  add constraint lancamentos_import_chave_uk unique (household_id, created_by, import_chave);

create index lancamentos_import_idx on public.lancamentos (import_id) where import_id is not null;

notify pgrst, 'reload schema';

commit;
