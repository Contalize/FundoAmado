-- Desfaz a 0040. SÓ NO BANCO DE TESTE (em produção não se apaga tabela nem função: voltar é publicar o código
-- anterior). Apaga as divisões registradas; os gastos não mudam. Rode antes do 0039_rollback.
begin;
drop function if exists public.dividir_compra(uuid, uuid, jsonb);
drop table if exists public.lancamento_rateios;
notify pgrst, 'reload schema';
commit;
