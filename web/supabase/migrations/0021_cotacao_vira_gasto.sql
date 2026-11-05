-- ═══════════════════════════════════════════════════════════════
-- A cotação vira gasto — Fase 1 do motor de projeto (docs/PLANO_MOTOR_DE_PROJETO.md, aprovada em 04/11/2026).
-- Rode depois da 0020 (exige 0010, 0017 e 0020). Numa transação. Colunas que nascem nulas, duas funções novas, um
-- gatilho e aprovar_fornecedor com uma trava a mais; o app de antes segue igual. **O app depois dela chama
-- escolher_cotacao: aplique antes de publicar o código.**
--
--  • Escolher a cotação de um item (escolher_cotacao) grava, de uma vez: os lançamentos "A Pagar" (um por parcela,
--    de 1 a 48, soma exata do valor da cotação), uma tarefa "Acompanhar o contrato" com prazo no 1º vencimento,
--    a cotação como Aprovada (com a etapa) e as outras do item como Recusadas. As parcelas nascem sem pagador
--    (pago_por nulo): a Divisão (0020) grava quem marcar como pago. Trocar de fornecedor exige desfazer antes,
--    mesmo com a escolhida já quitada.
--  • Desfazer (desfazer_escolha) apaga só o que ainda não aconteceu: parcelas "A Pagar" sem comprovante e a tarefa
--    não concluída. O que já foi pago fica no projeto, ligado à cotação; se ela era a escolhida, as cotações do
--    item voltam a Pendente.
--  • Item = lower(btrim(item)), como a tela agrupa ("Buffet" e "buffet " são o mesmo item).
--  • Cotação que virou gasto não muda de item, valor nem projeto (gatilho); status e etapa seguem livres.
--  • aprovar_fornecedor (0004, ainda usada pelo app de antes) passa a recusar item cuja cotação virou gasto: sem
--    isso ela trocaria a escolhida com parcelas a pagar por outra, passando por cima das travas acima.
--  • Escopo (Casal ou individual) copiado do PROJETO; os guardas da 0004/0005 conferem. As duas funções são INVOKER,
--    como aprovar_fornecedor (0004): o RLS vale dentro delas e cotação que a pessoa não enxerga "não existe".
--  • Ligações por família: lancamentos.cotacao_id e tarefas.cotacao_id apontam para (id, household_id) da cotação;
--    projeto_fornecedores.etapa_id para (id, projeto_id) da etapa (etapa de outro projeto não entra). Apagar a
--    cotação ou a etapa só solta o vínculo (set null só da coluna). Uma tarefa de acompanhamento por cotação.
--  • Tudo passa pelo gatilho auditar (0010) de lancamentos, tarefas e projeto_fornecedores: fica no histórico.
-- ═══════════════════════════════════════════════════════════════

begin;

do $$
begin
  if to_regprocedure('public.auditar_alteracao()') is null
     or to_regprocedure('public.exigir_autor()') is null
     or to_regclass('public.acertos') is null then
    raise exception 'A 0021 exige a 0010, a 0017 e a 0020. Aplique as anteriores antes.';
  end if;
  -- o histórico das escolhas depende do gatilho da 0010 nas três tabelas
  if (select count(*) from pg_trigger
       where tgname = 'auditar' and not tgisinternal
         and tgrelid in ('public.lancamentos'::regclass, 'public.tarefas'::regclass,
                         'public.projeto_fornecedores'::regclass)) <> 3 then
    raise exception 'Falta o gatilho auditar (0010) em lancamentos, tarefas ou projeto_fornecedores. Reaplique a 0010.';
  end if;
end
$$;

-- ── alvos das chaves compostas ───────────────────────────────────
alter table public.projeto_fornecedores
  add constraint projeto_fornecedores_id_household_uk unique (id, household_id);
alter table public.projeto_etapas
  add constraint projeto_etapas_id_projeto_uk unique (id, projeto_id);

-- ── a etapa da cotação (do mesmo projeto) ────────────────────────
alter table public.projeto_fornecedores
  add column etapa_id uuid,
  add constraint projeto_fornecedores_etapa_fk
    foreign key (etapa_id, projeto_id) references public.projeto_etapas (id, projeto_id)
    on delete set null (etapa_id);

-- ── o gasto e a tarefa que vieram da cotação ─────────────────────
alter table public.lancamentos
  add column cotacao_id uuid,
  add constraint lancamentos_cotacao_familia_fk
    foreign key (cotacao_id, household_id) references public.projeto_fornecedores (id, household_id)
    on delete set null (cotacao_id);
create index lancamentos_cotacao_idx on public.lancamentos (cotacao_id) where cotacao_id is not null;

alter table public.tarefas
  add column cotacao_id uuid,
  add constraint tarefas_cotacao_familia_fk
    foreign key (cotacao_id, household_id) references public.projeto_fornecedores (id, household_id)
    on delete set null (cotacao_id);
create unique index tarefas_cotacao_uk on public.tarefas (cotacao_id) where cotacao_id is not null;

-- ── escolher a cotação ───────────────────────────────────────────
-- p_parcelas: [{"data": "aaaa-mm-dd", "valor": 1234.56}, ...]. A ordem das parcelas é a das datas.
create or replace function public.escolher_cotacao(
  p_id uuid,
  p_household_id uuid,
  p_categoria_id uuid,
  p_forma_id uuid,
  p_etapa_id uuid,
  p_parcelas jsonb
)
returns int
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_cotacao public.projeto_fornecedores%rowtype;
  v_resp_type text;
  v_resp_member uuid;
  v_datas date[];
  v_valores numeric[];
  v_n int;
  v_grupo uuid;
  v_split numeric(5, 2);
  v_desfazer_resolve boolean;
begin
  if auth.uid() is null then
    raise exception 'Sessão inválida.';
  end if;
  if p_household_id is null or not public.is_household_member(p_household_id) then
    raise exception 'Família inválida.';
  end if;

  -- ── as parcelas (antes de travar qualquer linha) ──
  -- CASE: jsonb_array_length só roda em array (o OR não garante a ordem de avaliação). Entre parênteses: sem
  -- eles o PL/pgSQL encerra a condição do IF no primeiro THEN, o de dentro do CASE (erro 42601 em 05/11).
  if (case when jsonb_typeof(p_parcelas) = 'array' then jsonb_array_length(p_parcelas) not between 1 and 48
           else true end) then
    raise exception 'Informe de 1 a 48 parcelas.';
  end if;
  begin
    select array_agg(x.data order by x.data, x.ord), array_agg(x.valor order by x.data, x.ord)
      into v_datas, v_valores
      from (
        select e.ord,
               case when e.obj ->> 'data' ~ '^\d{4}-\d{2}-\d{2}$' then (e.obj ->> 'data')::date end as data,
               case when jsonb_typeof(e.obj -> 'valor') = 'number' then (e.obj ->> 'valor')::numeric end as valor
          from jsonb_array_elements(p_parcelas) with ordinality as e(obj, ord)
      ) x;
  exception when data_exception then -- data que passa no formato mas não existe (2026-02-30)
    raise exception 'Confira as datas e os valores das parcelas.';
  end;
  v_n := cardinality(v_datas);
  if exists (select 1 from unnest(v_valores) v where v is null or v <= 0 or v <> round(v, 2)) then
    raise exception 'Cada parcela precisa de um valor maior que zero, com até 2 casas decimais.';
  end if;
  if exists (select 1 from unnest(v_datas) d
              where d is null or d not between date '2000-01-01' and date '2100-12-31') then
    raise exception 'As datas das parcelas precisam ficar entre os anos 2000 e 2100.';
  end if;

  -- ── a cotação e as outras do item ──
  select * into v_cotacao from public.projeto_fornecedores
   where id = p_id and household_id = p_household_id;
  if not found then
    raise exception 'Cotação não encontrada.';
  end if;
  -- Trava as cotações do item numa ordem fixa, como aprovar_fornecedor (0004): duas escolhas simultâneas se
  -- serializam em vez de dar deadlock (travar a escolhida antes das outras inverteria a ordem). Depois relê a
  -- escolhida, já travada: o que mudou durante a espera vale.
  perform 1 from public.projeto_fornecedores
   where projeto_id = v_cotacao.projeto_id and lower(btrim(item)) = lower(btrim(v_cotacao.item))
   order by id for update;
  select * into v_cotacao from public.projeto_fornecedores
   where id = p_id and household_id = p_household_id
     for update;
  if not found then
    raise exception 'Cotação não encontrada.';
  end if;

  if exists (select 1 from public.lancamentos where cotacao_id = p_id) then
    raise exception 'Esta cotação já virou gasto.';
  end if;
  -- Outra cotação do item virou gasto e ainda vale: é a escolhida (mesmo quitada) ou tem parcela a pagar.
  -- Nulo = nada bloqueia; verdadeiro = desfazer aquela resolve; falso = só sobrou parcela a pagar com comprovante
  -- numa cotação já desfeita, que o desfazer não apaga.
  select bool_or(f.status = 'Aprovada' or l.anexo_path is null) into v_desfazer_resolve
    from public.lancamentos l
    join public.projeto_fornecedores f on f.id = l.cotacao_id
   where f.projeto_id = v_cotacao.projeto_id and lower(btrim(f.item)) = lower(btrim(v_cotacao.item))
     and f.id <> p_id
     and (l.status_pagamento = 'A Pagar' or f.status = 'Aprovada');
  if v_desfazer_resolve then
    raise exception 'Desfaça aquela escolha antes.';
  elsif not v_desfazer_resolve then
    raise exception 'Há parcela a pagar com comprovante nesta escolha: marque como paga ou exclua a parcela no Extrato.';
  end if;

  if (select sum(v) from unnest(v_valores) v) <> v_cotacao.valor then
    raise exception 'A soma das parcelas precisa ser igual ao valor da cotação.';
  end if;
  if not exists (select 1 from public.categorias
                  where id = p_categoria_id and household_id = p_household_id and nivel1 <> 'Receita') then
    raise exception 'Categoria inválida.';
  end if;
  if not exists (select 1 from public.formas_pagamento
                  where id = p_forma_id and household_id = p_household_id) then
    raise exception 'Forma de pagamento inválida.';
  end if;
  if p_etapa_id is not null and not exists (
       select 1 from public.projeto_etapas where id = p_etapa_id and projeto_id = v_cotacao.projeto_id) then
    raise exception 'A etapa não pertence ao projeto informado.';
  end if;

  -- ── o escopo vem do projeto (visível: o RLS da cotação já exige enxergá-lo) ──
  select p.resp_type, p.resp_member_id into v_resp_type, v_resp_member
    from public.projetos p where p.id = v_cotacao.projeto_id;
  -- Sozinho na família, "casal" é 100% de quem grava (mesma regra do formulário e da importação).
  v_split := case
    when v_resp_type = 'member' then null
    when (select count(*) from public.household_members where household_id = p_household_id) > 1 then 50
    else 100
  end;
  v_grupo := case when v_n > 1 then gen_random_uuid() end; -- um só para todas as parcelas

  insert into public.lancamentos (
    household_id, data, data_pagamento, descricao, categoria_id, forma_pagamento_id, tipo,
    resp_type, resp_member_id, split_pct, valor, fornecedor, status_pagamento,
    parcela_grupo_id, parcela_num, parcela_total, projeto_id, cotacao_id, created_by
  )
  select p_household_id, p.data, p.data,
         left(v_cotacao.item || ' — ' || v_cotacao.fornecedor, 200), -- limite da 0018
         p_categoria_id, p_forma_id, 'Despesa',
         v_resp_type, v_resp_member, v_split, p.valor, v_cotacao.fornecedor, 'A Pagar',
         v_grupo, case when v_n > 1 then p.num::int end, case when v_n > 1 then v_n end,
         v_cotacao.projeto_id, p_id, auth.uid()
    from unnest(v_datas, v_valores) with ordinality as p(data, valor, num);

  insert into public.tarefas (
    household_id, titulo, resp_type, resp_member_id, projeto_id, etapa_id, prazo, cotacao_id, created_by
  )
  values (
    p_household_id,
    left('Acompanhar o contrato: ' || v_cotacao.item || ' (' || v_cotacao.fornecedor || ')', 120), -- limite da 0005
    v_resp_type, v_resp_member, v_cotacao.projeto_id, p_etapa_id, v_datas[1], p_id, auth.uid()
  )
  on conflict (cotacao_id) where cotacao_id is not null do nothing; -- a de uma escolha anterior (concluída) fica

  update public.projeto_fornecedores set status = 'Recusada'
   where projeto_id = v_cotacao.projeto_id
     and lower(btrim(item)) = lower(btrim(v_cotacao.item))
     and id <> p_id
     and status <> 'Recusada';
  update public.projeto_fornecedores set status = 'Aprovada', etapa_id = p_etapa_id where id = p_id;

  return v_n;
end;
$$;

-- ── desfazer a escolha ───────────────────────────────────────────
-- Devolve quantos lançamentos apagou. Parcela paga ou com comprovante fica (e continua ligada à cotação).
create or replace function public.desfazer_escolha(p_id uuid, p_household_id uuid)
returns int
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_cotacao public.projeto_fornecedores%rowtype;
  v_apagados int;
begin
  if auth.uid() is null then
    raise exception 'Sessão inválida.';
  end if;
  if p_household_id is null or not public.is_household_member(p_household_id) then
    raise exception 'Família inválida.';
  end if;

  select * into v_cotacao from public.projeto_fornecedores
   where id = p_id and household_id = p_household_id;
  if not found then
    raise exception 'Cotação não encontrada.';
  end if;
  -- mesma ordem de trava de escolher_cotacao
  perform 1 from public.projeto_fornecedores
   where projeto_id = v_cotacao.projeto_id and lower(btrim(item)) = lower(btrim(v_cotacao.item))
   order by id for update;
  select * into v_cotacao from public.projeto_fornecedores
   where id = p_id and household_id = p_household_id
     for update;
  if not found then
    raise exception 'Cotação não encontrada.';
  end if;

  -- Sem isto, "Desfazer" numa tela velha (o outro já desfez e escolheu outra cotação do item) voltaria a escolha
  -- nova a Pendente, com as parcelas dela ainda a pagar.
  if v_cotacao.status <> 'Aprovada'
     and not exists (select 1 from public.lancamentos
                      where cotacao_id = p_id and status_pagamento = 'A Pagar') then
    raise exception 'Esta cotação não está escolhida.';
  end if;

  delete from public.lancamentos
   where cotacao_id = p_id and household_id = p_household_id
     and status_pagamento = 'A Pagar' and anexo_path is null;
  get diagnostics v_apagados = row_count;

  delete from public.tarefas
   where cotacao_id = p_id and household_id = p_household_id and status <> 'Concluída';

  -- Só a escolhida devolve o item a Pendente; numa cotação já desfeita, o desfazer só limpa as sobras dela.
  if v_cotacao.status = 'Aprovada' then
    update public.projeto_fornecedores set status = 'Pendente'
     where projeto_id = v_cotacao.projeto_id
       and lower(btrim(item)) = lower(btrim(v_cotacao.item))
       and status <> 'Pendente';
  end if;

  return v_apagados;
end;
$$;

-- ── cotação que virou gasto não muda de item, valor nem projeto ──
-- As parcelas foram calculadas sobre esses três; status e etapa_id (o que as RPCs mudam) seguem livres.
-- INVOKER, como os guardas da 0004/0005: o select passa pelo RLS de quem altera.
create or replace function public.projeto_fornecedores_guard_gasto()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if exists (select 1 from public.lancamentos where cotacao_id = old.id) then
    raise exception 'Esta cotação já virou gasto: desfaça a escolha para alterá-la.';
  end if;
  return new;
end;
$$;
revoke execute on function public.projeto_fornecedores_guard_gasto() from public, anon, authenticated;

drop trigger if exists projeto_fornecedores_guard_gasto on public.projeto_fornecedores;
create trigger projeto_fornecedores_guard_gasto
  before update of item, valor, projeto_id on public.projeto_fornecedores
  for each row
  when (new.item is distinct from old.item
     or new.valor is distinct from old.valor
     or new.projeto_id is distinct from old.projeto_id)
  execute function public.projeto_fornecedores_guard_gasto();

-- ── aprovar_fornecedor (0004) com a trava da 0021 ────────────────
-- O app de antes ainda a chama ("Aprovar"): fica, com o mesmo corpo, as mesmas travas e a mesma ordem de lock da
-- 0004, mais a recusa quando alguma cotação do item já virou gasto. search_path com pg_temp, como a 0016 deixou.
-- Os privilégios (EXECUTE só para authenticated) ficam: create or replace não os muda.
create or replace function public.aprovar_fornecedor(p_id uuid, p_household_id uuid)
returns void
language plpgsql
set search_path = public, pg_temp
as $$
declare
  alvo public.projeto_fornecedores%rowtype;
begin
  select * into alvo from public.projeto_fornecedores
   where id = p_id and household_id = p_household_id;
  if not found then
    raise exception 'Cotação não encontrada.';
  end if;

  -- trava as cotações do item numa ordem fixa: duas aprovações simultâneas
  -- se serializam em vez de dar deadlock.
  perform 1 from public.projeto_fornecedores
   where projeto_id = alvo.projeto_id and lower(btrim(item)) = lower(btrim(alvo.item))
   order by id for update;

  if exists (select 1 from public.lancamentos l
               join public.projeto_fornecedores f on f.id = l.cotacao_id
              where f.projeto_id = alvo.projeto_id and lower(btrim(f.item)) = lower(btrim(alvo.item))) then
    raise exception 'Esta cotação já virou gasto: use Desfazer antes de trocar.';
  end if;

  update public.projeto_fornecedores set status = 'Recusada'
   where projeto_id = alvo.projeto_id
     and lower(btrim(item)) = lower(btrim(alvo.item))
     and id <> alvo.id
     and status <> 'Recusada';
  update public.projeto_fornecedores set status = 'Aprovada' where id = alvo.id;
end;
$$;

revoke execute on function public.escolher_cotacao(uuid, uuid, uuid, uuid, uuid, jsonb) from public, anon;
grant execute on function public.escolher_cotacao(uuid, uuid, uuid, uuid, uuid, jsonb) to authenticated;
revoke execute on function public.desfazer_escolha(uuid, uuid) from public, anon;
grant execute on function public.desfazer_escolha(uuid, uuid) to authenticated;

-- Autoteste: permissões e colunas como o cabeçalho promete, senão volta tudo.
do $$
begin
  if has_function_privilege('anon', 'public.escolher_cotacao(uuid,uuid,uuid,uuid,uuid,jsonb)', 'EXECUTE')
     or has_function_privilege('anon', 'public.desfazer_escolha(uuid,uuid)', 'EXECUTE')
     or not has_function_privilege('authenticated', 'public.escolher_cotacao(uuid,uuid,uuid,uuid,uuid,jsonb)', 'EXECUTE')
     or not has_function_privilege('authenticated', 'public.desfazer_escolha(uuid,uuid)', 'EXECUTE')
     or has_function_privilege('anon', 'public.aprovar_fornecedor(uuid,uuid)', 'EXECUTE')
     or not has_function_privilege('authenticated', 'public.aprovar_fornecedor(uuid,uuid)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.projeto_fornecedores_guard_gasto()', 'EXECUTE') then
    raise exception 'escolher_cotacao, desfazer_escolha, aprovar_fornecedor ou o gatilho novo ficou com o EXECUTE errado.';
  end if;
  -- INVOKER: o RLS precisa valer dentro delas
  if exists (select 1 from pg_proc
              where oid in ('public.escolher_cotacao(uuid,uuid,uuid,uuid,uuid,jsonb)'::regprocedure,
                            'public.desfazer_escolha(uuid,uuid)'::regprocedure,
                            'public.aprovar_fornecedor(uuid,uuid)'::regprocedure)
                and prosecdef) then
    raise exception 'escolher_cotacao, desfazer_escolha e aprovar_fornecedor têm de ser INVOKER.';
  end if;
  if not exists (select 1 from pg_trigger
                  where tgname = 'projeto_fornecedores_guard_gasto'
                    and tgrelid = 'public.projeto_fornecedores'::regclass) then
    raise exception 'Faltou o gatilho projeto_fornecedores_guard_gasto.';
  end if;
  if (select count(*) from information_schema.columns
       where table_schema = 'public'
         and (table_name, column_name) in (('lancamentos', 'cotacao_id'), ('tarefas', 'cotacao_id'),
                                           ('projeto_fornecedores', 'etapa_id'))) <> 3 then
    raise exception 'Faltou coluna nova (cotacao_id ou etapa_id).';
  end if;
end
$$;

notify pgrst, 'reload schema';

commit;
