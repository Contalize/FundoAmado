-- Tarefas que nasceram com o prazo do dia em que o modelo foi aplicado (regra antiga, trocada pela 0026 em 13/11/2026).
-- Rode no SQL Editor do painel, um passo de cada vez. Não é migração: corrige dados uma vez só.
--
-- O que havia em 13/11 (consulta só de leitura pela CLI): 15 tarefas abertas, todas do modelo Imóvel aplicado em
-- 10/11 às 20:11 num projeto que depois foi excluído. Por isso estão sem projeto e sem modelo_chave (a 0022 solta a
-- chave quando a tarefa sai do projeto). 8 delas, Pendente, ficaram com prazo 10/11 = o dia em que nasceram: são as
-- "Atrasada". A "Teste" (Em andamento, criada à mão às 19:38) e as 6 com prazo de 15/11 em diante não mudam.

-- Roda como postgres (sem RLS): o critério prende o lote de 10/11 — criadas nesse dia, sem projeto e sem modelo —
-- para não pegar tarefa nova com prazo "hoje" escolhido à mão.

-- Passo 1 (só leitura): as que vão mudar. Devem ser as 8.
select titulo, status, prazo, (created_at at time zone 'America/Sao_Paulo')::date as criada_em
  from public.tarefas
 where status = 'Pendente'
   and prazo = date '2026-11-10'
   and (created_at at time zone 'America/Sao_Paulo')::date = date '2026-11-10'
   and projeto_id is null
   and modelo_chave is null
 order by created_at;

-- Passo 2: tira o prazo delas (ficam em "Sem data", sem selo vermelho). Se não forem exatamente 8, nada muda.
-- Passa pelo gatilho auditar (0010): fica no histórico, com o prazo antigo.
do $$
declare
  n int;
begin
  update public.tarefas
     set prazo = null
   where status = 'Pendente'
     and prazo = date '2026-11-10'
     and (created_at at time zone 'America/Sao_Paulo')::date = date '2026-11-10'
     and projeto_id is null
     and modelo_chave is null;
  get diagnostics n = row_count;
  if n <> 8 then
    raise exception 'Em 13/11 eram 8 tarefas; agora são %. Nada mudou: rode o passo 1 e confira.', n;
  end if;
end
$$;
