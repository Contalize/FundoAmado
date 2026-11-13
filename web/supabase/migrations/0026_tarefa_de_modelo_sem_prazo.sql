-- ═══════════════════════════════════════════════════════════════
-- Tarefa de modelo sem prazo (decisão de 13/11/2026). Exige a 0022 e independe da 0023–0025. Numa transação.
--
--  • Antes, a tarefa cujo prazo caía antes do dia de aplicar o modelo nascia com o prazo desse dia: dezenas de
--    tarefas no mesmo dia, todas "Atrasada" no dia seguinte. Agora o app manda essa tarefa sem prazo (null) e
--    aplicar_modelo aceita: o modelo não sabe quando fazê-la, então não inventa uma data. A etapa continua com prazo.
--  • A função é a mesma da 0022, linha a linha, menos a conferência do prazo da TAREFA: string aaaa-mm-dd ou null
--    (como etapa_chave). Mesma assinatura: create or replace mantém os grants da 0022 (EXECUTE só para authenticated).
--  • As tarefas que já nasceram assim não mudam aqui: ver supabase/verificacoes/tarefas_de_modelo_sem_prazo.sql.
-- ═══════════════════════════════════════════════════════════════

begin;

do $$
begin
  if to_regprocedure('public.aplicar_modelo(uuid,uuid,text,jsonb,jsonb)') is null then
    raise exception 'A 0026 exige a 0022. Aplique as anteriores antes.';
  end if;
end
$$;

-- p_etapas:  [{"chave": "...", "nome": "...", "prazo": "aaaa-mm-dd"}, ...]
-- p_tarefas: [{"chave": "...", "titulo": "...", "prazo": "aaaa-mm-dd" | null, "etapa_chave": "..." | null}, ...]
create or replace function public.aplicar_modelo(
  p_projeto_id uuid,
  p_household_id uuid,
  p_modelo text,
  p_etapas jsonb,
  p_tarefas jsonb
)
returns void
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_projeto public.projetos%rowtype;
  v_n_etapas int;
  v_n_tarefas int;
begin
  if auth.uid() is null then
    raise exception 'Sessão inválida.';
  end if;
  if p_household_id is null or not public.is_household_member(p_household_id) then
    raise exception 'Família inválida.';
  end if;
  if p_modelo is null or p_modelo not in ('casamento', 'reforma', 'imovel', 'viagem') then
    raise exception 'Modelo inválido.';
  end if;

  -- ── o conteúdo (antes de travar qualquer linha) ──
  if jsonb_typeof(p_etapas) is distinct from 'array' or jsonb_typeof(p_tarefas) is distinct from 'array' then
    raise exception 'O modelo precisa de uma lista de etapas e uma de tarefas.';
  end if;
  v_n_etapas := jsonb_array_length(p_etapas);
  v_n_tarefas := jsonb_array_length(p_tarefas);
  if v_n_etapas > 20 or v_n_tarefas > 80 or v_n_etapas + v_n_tarefas = 0 then
    raise exception 'Um modelo tem até 20 etapas e até 80 tarefas, e não vem vazio.';
  end if;
  -- `->` em algo que não é objeto dá nulo (sem erro): a ordem do OR não importa aqui.
  if exists (select 1 from jsonb_array_elements(p_etapas) as e(obj)
              where jsonb_typeof(e.obj) is distinct from 'object'
                 or jsonb_typeof(e.obj -> 'chave') is distinct from 'string'
                 or jsonb_typeof(e.obj -> 'nome') is distinct from 'string'
                 or jsonb_typeof(e.obj -> 'prazo') is distinct from 'string'
                 or btrim(e.obj ->> 'chave') = '' or char_length(e.obj ->> 'chave') > 60
                 or btrim(e.obj ->> 'nome') = '' or char_length(e.obj ->> 'nome') > 80    -- limite da 0004
                 or e.obj ->> 'prazo' !~ '^\d{4}-\d{2}-\d{2}$') then
    raise exception 'Confira as etapas do modelo: chave (até 60 caracteres), nome (até 80) e prazo aaaa-mm-dd.';
  end if;
  if exists (select 1 from jsonb_array_elements(p_tarefas) as t(obj)
              where jsonb_typeof(t.obj) is distinct from 'object'
                 or jsonb_typeof(t.obj -> 'chave') is distinct from 'string'
                 or jsonb_typeof(t.obj -> 'titulo') is distinct from 'string'
                 or coalesce(jsonb_typeof(t.obj -> 'prazo'), 'null') not in ('null', 'string')         -- 0026
                 or coalesce(jsonb_typeof(t.obj -> 'etapa_chave'), 'null') not in ('null', 'string')
                 or btrim(t.obj ->> 'chave') = '' or char_length(t.obj ->> 'chave') > 60
                 or btrim(t.obj ->> 'titulo') = '' or char_length(t.obj ->> 'titulo') > 120 -- limite da 0005
                 or (t.obj ->> 'prazo' is not null and t.obj ->> 'prazo' !~ '^\d{4}-\d{2}-\d{2}$')) then -- 0026
    raise exception 'Confira as tarefas do modelo: chave (até 60 caracteres), título (até 120), prazo aaaa-mm-dd ou nenhum e etapa do modelo ou nenhuma.';
  end if;
  if (select count(distinct e.obj ->> 'chave') from jsonb_array_elements(p_etapas) as e(obj)) <> v_n_etapas
     or (select count(distinct t.obj ->> 'chave') from jsonb_array_elements(p_tarefas) as t(obj)) <> v_n_tarefas then
    raise exception 'Chave repetida no modelo.';
  end if;
  if exists (select 1 from jsonb_array_elements(p_tarefas) as t(obj)
              where t.obj ->> 'etapa_chave' is not null
                and not exists (select 1 from jsonb_array_elements(p_etapas) as e(obj)
                                 where e.obj ->> 'chave' = t.obj ->> 'etapa_chave')) then
    raise exception 'Há tarefa ligada a uma etapa que não está no modelo.';
  end if;
  begin
    -- prazo nulo (tarefa sem prazo) dá "null not between", que não é verdadeiro: passa.
    if exists (select 1
                 from (select (e.obj ->> 'prazo')::date as d from jsonb_array_elements(p_etapas) as e(obj)
                       union all
                       select (t.obj ->> 'prazo')::date from jsonb_array_elements(p_tarefas) as t(obj)) x
                where x.d not between date '2000-01-01' and date '2100-12-31') then
      raise exception 'Os prazos do modelo precisam ficar entre os anos 2000 e 2100.';
    end if;
  exception when data_exception then -- data que passa no formato mas não existe (2026-02-30)
    raise exception 'Confira os prazos do modelo.';
  end;

  -- ── o projeto, travado ──
  -- for no key update (a trava de um update comum): serializa aplicar, desfazer e a exclusão do projeto sem barrar
  -- quem grava tarefa ou gasto no projeto ao mesmo tempo (a FK só pede KEY SHARE). Com for update, a trava das
  -- etapas no desfazer podia dar deadlock contra uma tarefa nova ligada a projeto e etapa.
  select * into v_projeto from public.projetos
   where id = p_projeto_id and household_id = p_household_id
     for no key update;
  if not found then
    raise exception 'Projeto não encontrado.';
  end if;
  if v_projeto.modelo is not null then
    raise exception 'Este projeto já tem um modelo: desfaça antes de aplicar outro.';
  end if;

  -- Chave que já existe (etapa ou tarefa que ficou de um desfazer) fica como está: nada duplica.
  insert into public.projeto_etapas (household_id, projeto_id, nome, prazo, modelo_chave)
  select p_household_id, p_projeto_id, e.obj ->> 'nome', (e.obj ->> 'prazo')::date, e.obj ->> 'chave'
    from jsonb_array_elements(p_etapas) as e(obj)
  on conflict (projeto_id, modelo_chave) where modelo_chave is not null do nothing;

  -- a etapa vem pela chave (a recém-criada ou a que ficou); o escopo vem do projeto
  insert into public.tarefas (
    household_id, titulo, resp_type, resp_member_id, projeto_id, etapa_id, prazo, modelo_chave, created_by
  )
  select p_household_id, t.obj ->> 'titulo', v_projeto.resp_type, v_projeto.resp_member_id, p_projeto_id,
         e.id, (t.obj ->> 'prazo')::date, t.obj ->> 'chave', auth.uid()
    from jsonb_array_elements(p_tarefas) as t(obj)
    left join public.projeto_etapas e
      on e.projeto_id = p_projeto_id and e.modelo_chave = t.obj ->> 'etapa_chave'
  on conflict (projeto_id, modelo_chave) where modelo_chave is not null do nothing;

  update public.projetos set modelo = p_modelo where id = p_projeto_id;
end;
$$;

-- create or replace não mexe nos grants; a conferência é a mesma da 0022.
do $$
begin
  if has_function_privilege('anon', 'public.aplicar_modelo(uuid,uuid,text,jsonb,jsonb)', 'EXECUTE')
     or not has_function_privilege('authenticated', 'public.aplicar_modelo(uuid,uuid,text,jsonb,jsonb)', 'EXECUTE') then
    raise exception 'aplicar_modelo ficou com o EXECUTE errado.';
  end if;
  -- INVOKER: o RLS precisa valer dentro dela
  if exists (select 1 from pg_proc
              where oid = 'public.aplicar_modelo(uuid,uuid,text,jsonb,jsonb)'::regprocedure and prosecdef) then
    raise exception 'aplicar_modelo tem de ser INVOKER.';
  end if;
end
$$;

commit;
