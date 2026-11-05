-- ═══════════════════════════════════════════════════════════════
-- Modelos de projeto — Fase 2 do motor de projeto (docs/PLANO_MOTOR_DE_PROJETO.md).
-- Rode depois da 0021 (exige a 0021). Numa transação. Três colunas que nascem nulas, dois índices e duas funções
-- novas; o app de antes segue igual. **O app depois dela chama aplicar_modelo: aplique antes de publicar o código.**
--
--  • Aplicar um modelo (aplicar_modelo) grava, de uma vez, as etapas e as tarefas que o app calculou a partir do
--    prazo do projeto (o conteúdo fica em lib/modelos.ts; o banco confere e grava) e marca o projeto com o modelo.
--    Projeto que já tem modelo recusa outro: desfaz-se antes. Até 20 etapas e 80 tarefas.
--  • Cada etapa e tarefa gerada leva a chave dela no modelo (modelo_chave, única por projeto). Aplicar de novo nunca
--    duplica: chave que já existe no projeto fica como está (on conflict do nothing).
--  • Desfazer (desfazer_modelo) apaga só o que ninguém mexeu: tarefas geradas ainda Pendente e etapas geradas sem
--    avanço (pct_fisico 0), sem orçado, sem cotação e sem tarefa ligada. O resto fica no projeto COM a chave:
--    reaplicar não duplica a etapa nem recria a tarefa já concluída. O projeto volta a "sem modelo".
--  • Escopo (Casal ou individual) das tarefas copiado do PROJETO; os guardas da 0004/0005 conferem. As duas funções
--    são INVOKER, como as da 0021: o RLS vale dentro delas e projeto que a pessoa não enxerga "não existe". Por isso
--    a tarefa individual do outro membro, ligada a uma etapa gerada, não segura a etapa: ela só perde a etapa, como
--    quando se exclui a etapa pela tela.
--  • Tudo passa pelo gatilho auditar (0010) de projetos, projeto_etapas e tarefas: fica no histórico.
-- ═══════════════════════════════════════════════════════════════

begin;

do $$
begin
  if to_regprocedure('public.escolher_cotacao(uuid,uuid,uuid,uuid,uuid,jsonb)') is null then
    raise exception 'A 0022 exige a 0021. Aplique as anteriores antes.';
  end if;
end
$$;

-- ── o modelo do projeto e a chave de cada etapa e tarefa gerada ──
alter table public.projetos
  add column modelo text,
  add constraint projetos_modelo_ck
    check (modelo is null or modelo in ('casamento', 'reforma', 'imovel', 'viagem'));

alter table public.projeto_etapas
  add column modelo_chave text,
  add constraint projeto_etapas_modelo_chave_ck
    check (modelo_chave is null or (btrim(modelo_chave) <> '' and char_length(modelo_chave) <= 60));
create unique index projeto_etapas_modelo_chave_uk
  on public.projeto_etapas (projeto_id, modelo_chave) where modelo_chave is not null;

alter table public.tarefas
  add column modelo_chave text,
  add constraint tarefas_modelo_chave_ck
    check (modelo_chave is null or (btrim(modelo_chave) <> '' and char_length(modelo_chave) <= 60));
create unique index tarefas_modelo_chave_uk
  on public.tarefas (projeto_id, modelo_chave) where modelo_chave is not null;

-- ── aplicar o modelo ─────────────────────────────────────────────
-- p_etapas:  [{"chave": "...", "nome": "...", "prazo": "aaaa-mm-dd"}, ...]
-- p_tarefas: [{"chave": "...", "titulo": "...", "prazo": "aaaa-mm-dd", "etapa_chave": "..." | null}, ...]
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
                 or jsonb_typeof(t.obj -> 'prazo') is distinct from 'string'
                 or coalesce(jsonb_typeof(t.obj -> 'etapa_chave'), 'null') not in ('null', 'string')
                 or btrim(t.obj ->> 'chave') = '' or char_length(t.obj ->> 'chave') > 60
                 or btrim(t.obj ->> 'titulo') = '' or char_length(t.obj ->> 'titulo') > 120 -- limite da 0005
                 or t.obj ->> 'prazo' !~ '^\d{4}-\d{2}-\d{2}$') then
    raise exception 'Confira as tarefas do modelo: chave (até 60 caracteres), título (até 120), prazo aaaa-mm-dd e etapa do modelo ou nenhuma.';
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

-- ── desfazer o modelo ────────────────────────────────────────────
-- Apaga o que ninguém mexeu; o resto fica com a chave (reaplicar não duplica). Lançamento não tem etapa: a etapa
-- do gasto vem da cotação (decisão 1 do plano), conferida abaixo.
create or replace function public.desfazer_modelo(p_projeto_id uuid, p_household_id uuid)
returns void
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_projeto public.projetos%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Sessão inválida.';
  end if;
  if p_household_id is null or not public.is_household_member(p_household_id) then
    raise exception 'Família inválida.';
  end if;

  -- mesma trava de aplicar_modelo
  select * into v_projeto from public.projetos
   where id = p_projeto_id and household_id = p_household_id
     for no key update;
  if not found then
    raise exception 'Projeto não encontrado.';
  end if;
  if v_projeto.modelo is null then
    raise exception 'Este projeto não tem modelo para desfazer.';
  end if;

  delete from public.tarefas
   where projeto_id = p_projeto_id and household_id = p_household_id
     and modelo_chave is not null and status = 'Pendente';

  -- Trava as etapas geradas antes de conferir as ligações: quem está ligando uma cotação ou tarefa a uma delas
  -- termina antes, e a conferência abaixo (outro comando, outro retrato) já vê a ligação. Depois do delete das
  -- tarefas, não antes: quem edita uma tarefa gerada segura a tarefa e depois pede a etapa (FK); travar a etapa
  -- primeiro inverteria a ordem e daria deadlock.
  perform 1 from public.projeto_etapas
   where projeto_id = p_projeto_id and modelo_chave is not null
   order by id for update;

  -- Sobra etapa com qualquer tarefa ligada (manual, ou gerada que alguém já mexeu): ela não perde a etapa.
  delete from public.projeto_etapas e
   where e.projeto_id = p_projeto_id and e.household_id = p_household_id
     and e.modelo_chave is not null
     and e.pct_fisico = 0 and e.orcado = 0
     and not exists (select 1 from public.projeto_fornecedores f where f.etapa_id = e.id)
     and not exists (select 1 from public.tarefas t where t.etapa_id = e.id);

  update public.projetos set modelo = null where id = p_projeto_id;
end;
$$;

revoke execute on function public.aplicar_modelo(uuid, uuid, text, jsonb, jsonb) from public, anon;
grant execute on function public.aplicar_modelo(uuid, uuid, text, jsonb, jsonb) to authenticated;
revoke execute on function public.desfazer_modelo(uuid, uuid) from public, anon;
grant execute on function public.desfazer_modelo(uuid, uuid) to authenticated;

-- ── tarefa que muda de projeto deixa de ser "gerada" ─────────────
-- Sem isto, a tarefa movida levaria a chave: o Desfazer do projeto novo a apagaria (foi mexida à mão), reaplicar o
-- modelo no antigo a duplicaria e, se o novo já tiver a mesma chave, a edição falharia no índice único.
create or replace function public.tarefas_solta_modelo()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.modelo_chave := null;
  return new;
end;
$$;
revoke execute on function public.tarefas_solta_modelo() from public, anon, authenticated;

drop trigger if exists tarefas_solta_modelo on public.tarefas;
create trigger tarefas_solta_modelo
  before update of projeto_id on public.tarefas
  for each row
  when (new.projeto_id is distinct from old.projeto_id and new.modelo_chave is not null)
  execute function public.tarefas_solta_modelo();

-- Autoteste: permissões, colunas e índices como o cabeçalho promete, senão volta tudo.
do $$
begin
  if has_function_privilege('anon', 'public.aplicar_modelo(uuid,uuid,text,jsonb,jsonb)', 'EXECUTE')
     or has_function_privilege('anon', 'public.desfazer_modelo(uuid,uuid)', 'EXECUTE')
     or not has_function_privilege('authenticated', 'public.aplicar_modelo(uuid,uuid,text,jsonb,jsonb)', 'EXECUTE')
     or not has_function_privilege('authenticated', 'public.desfazer_modelo(uuid,uuid)', 'EXECUTE') then
    raise exception 'aplicar_modelo ou desfazer_modelo ficou com o EXECUTE errado.';
  end if;
  -- INVOKER: o RLS precisa valer dentro delas
  if exists (select 1 from pg_proc
              where oid in ('public.aplicar_modelo(uuid,uuid,text,jsonb,jsonb)'::regprocedure,
                            'public.desfazer_modelo(uuid,uuid)'::regprocedure)
                and prosecdef) then
    raise exception 'aplicar_modelo e desfazer_modelo têm de ser INVOKER.';
  end if;
  if (select count(*) from information_schema.columns
       where table_schema = 'public'
         and (table_name, column_name) in (('projetos', 'modelo'), ('projeto_etapas', 'modelo_chave'),
                                           ('tarefas', 'modelo_chave'))) <> 3 then
    raise exception 'Faltou coluna nova (modelo ou modelo_chave).';
  end if;
  -- únicos e parciais: é o que o on conflict das funções usa
  if (select count(*) from pg_index
       where indexrelid in (to_regclass('public.projeto_etapas_modelo_chave_uk'),
                            to_regclass('public.tarefas_modelo_chave_uk'))
         and indisunique and indpred is not null) <> 2 then
    raise exception 'Faltou índice único parcial de modelo_chave em projeto_etapas ou tarefas.';
  end if;
  if not exists (select 1 from pg_trigger
                  where tgname = 'tarefas_solta_modelo' and tgrelid = 'public.tarefas'::regclass) then
    raise exception 'Faltou o gatilho tarefas_solta_modelo.';
  end if;
end
$$;

notify pgrst, 'reload schema';

commit;
