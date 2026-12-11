-- Situação do item na ida ao mercado: "Não tinha" ou "Depois". Rode depois da 0037. Numa transacao.
--
-- Por que: o item que não deu para levar ficava misturado com o que falta pegar e somava no total estimado. Nulo é o
-- normal (a comprar, ou no carrinho se comprado_em estiver preenchido; o carrinho vence). Depois de finalizar a compra, o
-- app volta esses itens a nulo. Só aditiva: o app antigo ignora a coluna.

begin;

alter table public.itens_compra
  add column if not exists situacao text check (situacao in ('nao_tinha', 'depois'));

-- O UPDATE de itens_compra é liberado coluna a coluna (0012); quem pode ver e marcar continua sendo a policy da 0030.
grant update (situacao) on public.itens_compra to authenticated;

notify pgrst, 'reload schema';

commit;
