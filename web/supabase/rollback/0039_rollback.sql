-- Desfaz a 0039. SÓ NO BANCO DE TESTE. Em produção não se apaga coluna nem tabela (CLAUDE.md): voltar é publicar o
-- código anterior (vercel rollback); o app antigo ignora o que a 0039 criou. Apaga participantes, observações, tipo,
-- data e orçamento das listas.
begin;
drop table if exists public.lista_participantes;
alter table public.itens_compra drop column if exists obs;
alter table public.listas_compras
  drop column if exists tipo,
  drop column if exists data_evento,
  drop column if exists orcamento;
notify pgrst, 'reload schema';
commit;
