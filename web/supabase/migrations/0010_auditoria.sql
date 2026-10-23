-- ═══════════════════════════════════════════════════════════════
-- Registro de auditoria — quem criou, alterou ou excluiu o quê, e quando. Rode depois da 0008. Numa
-- transação. Tudo aditivo: não muda nenhuma tabela existente, só acrescenta um gatilho em cada uma.
--
-- O que garante:
--  • o registro é gravado pelo BANCO (gatilho), não pelo app: nenhuma tela, rota ou chamada à API em
--    nome de um usuário mexe nas tabelas abaixo sem deixar rastro, e `ator_id` vem do login (auth.uid()),
--    não do pedido;
--  • só acrescenta: o app, a API e o service role não têm permissão de escrita na tabela, e um gatilho
--    recusa update/delete/truncate (inclusive no modo de importação em massa, `enable always`);
--  • excluir o lançamento, o usuário ou a família NÃO apaga o registro (nenhuma chave estrangeira);
--  • mesma privacidade do resto: o que é individual só aparece para o dono, o do casal para os dois.
--    Se uma edição torna a linha individual, vale o escopo novo (o que mudou junto era o que se quis esconder).
--
-- O que NÃO garante (leia antes de prometer "à prova de apagar" a alguém):
--  • quem administra o projeto no Supabase (papel postgres, SQL Editor, senha do banco) pode remover o
--    gatilho, trocar a função, apagar linhas, apagar a tabela e até forjar `ator_id` (set_config do JWT).
--    Num casal em que uma das pessoas administra o projeto, o registro protege cada um contra o app e a
--    API, não contra quem tem a chave do banco. Restaurar um backup também volta o registro no tempo;
--  • quem tem o segredo JWT do projeto assina qualquer `ator_id`;
--  • `ator_nome` é só o nome do perfil NA HORA (e perfil é editável): as telas usam `ator_id`;
--  • não cobre: Storage (apagar o arquivo de um comprovante direto na API do Storage), `profiles`,
--    `households`, `household_invites` (têm o código do convite) e `auth.users`;
--  • "append-only" não é hash encadeado: não há prova criptográfica contra adulteração por dono;
--  • texto livre é gravado truncado em 300 caracteres por campo (limita o tamanho do registro).
-- Para uma garantia contra o administrador, é preciso ter uma cópia fora do banco: a tela do histórico baixa
-- um CSV do que a pessoa enxerga; guardá-lo fora do alcance de quem administra é por conta de vocês.
--
-- Eliminação de dados (LGPD): o registro retém dado financeiro de quem saiu. Não há função de expurgo no
-- banco de propósito; o procedimento do dono está no README ("Eliminar o registro de uma família").
--
-- Tabela nova do app que guarde dado da família precisa receber o gatilho `auditar` (veja o laço no fim).
-- ═══════════════════════════════════════════════════════════════

begin;

do $$
declare
  faltam text;
begin
  select string_agg(t, ', ') into faltam
    from unnest(array[
      'lancamentos', 'contas', 'transferencias', 'recorrentes', 'provisoes', 'orcamentos',
      'projetos', 'projeto_etapas', 'projeto_fornecedores', 'metas', 'tarefas',
      'categorias', 'formas_pagamento', 'household_members'
    ]) as t
   where to_regclass('public.' || t) is null;
  if faltam is not null then
    raise exception 'A 0010 exige as migrations anteriores (0001–0008). Faltam as tabelas: %', faltam;
  end if;
  if to_regprocedure('public.can_see_resp(uuid,text,uuid)') is null then
    raise exception 'A 0010 exige a 0003 (can_see_resp). Aplique-a antes.';
  end if;
end
$$;

-- ── a tabela ─────────────────────────────────────────────────────
create table public.auditoria (
  id bigint generated always as identity primary key,
  em timestamptz not null default now(),
  household_id uuid not null,           -- sem FK: o registro sobrevive à exclusão da família
  ator_id uuid,                         -- sem FK: sobrevive ao usuário; nulo = o próprio banco (SQL, importação)
  ator_nome text,                       -- o nome do perfil na hora (editável: a tela usa ator_id)
  tabela text not null,
  registro_id uuid,                     -- id da linha afetada
  titulo text,                          -- o nome do registro na hora ("Mercado", "Nubank")
  acao text not null check (acao in ('INSERT', 'UPDATE', 'DELETE')),
  resp_type text not null check (resp_type in ('casal', 'member')),
  resp_member_id uuid,                  -- quem pode ver, quando é individual (sem FK)
  antes jsonb,                          -- UPDATE: só os campos que mudaram; DELETE: a linha inteira
  depois jsonb                          -- UPDATE: só os campos que mudaram; INSERT: a linha inteira
);
create index auditoria_household_id_idx on public.auditoria (household_id, id desc);

alter table public.auditoria enable row level security;
-- Só leitura, e só do que o usuário já poderia ver. Sem policy de insert/update/delete: ninguém escreve
-- por aqui (o gatilho abaixo roda como dono).
create policy "auditoria: casal ou dono" on public.auditoria
  for select
  using (public.can_see_resp(household_id, resp_type, resp_member_id));

revoke all on public.auditoria from public, anon, authenticated, service_role;
revoke all on sequence public.auditoria_id_seq from public, anon, authenticated, service_role;
grant select on public.auditoria to authenticated;

-- ── imutável ─────────────────────────────────────────────────────
create or replace function public.auditoria_imutavel()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  raise exception 'O registro de auditoria não pode ser alterado nem apagado.';
end;
$$;

create trigger auditoria_sem_alterar
  before update or delete on public.auditoria
  for each row execute function public.auditoria_imutavel();
create trigger auditoria_sem_esvaziar
  before truncate on public.auditoria
  for each statement execute function public.auditoria_imutavel();
-- "always": dispara também com session_replication_role = replica (o truque de importação em massa).
alter table public.auditoria enable always trigger auditoria_sem_alterar;
alter table public.auditoria enable always trigger auditoria_sem_esvaziar;

-- ── a cópia gravada ──────────────────────────────────────────────
-- Texto livre vai truncado (300 caracteres por campo): sem teto, uma linha com um campo gigante, inserida
-- e apagada em laço, encheria o disco de um registro que ninguém consegue limpar.
create or replace function public.auditoria_enxuta(j jsonb)
returns jsonb
language sql
immutable
set search_path = public
as $$
  select case when j is null then null else (
    select coalesce(jsonb_object_agg(
             e.key,
             case when jsonb_typeof(e.value) = 'string' then to_jsonb(left(e.value #>> '{}', 300)) else e.value end
           ), '{}'::jsonb)
      from jsonb_each(j) as e
  ) end;
$$;

-- ── o gatilho que grava ──────────────────────────────────────────
-- SECURITY DEFINER: grava como dono, porque ninguém mais tem permissão de escrita na tabela.
-- Falhar aqui desfaz a operação inteira: não existe alteração sem registro.
create or replace function public.auditar_alteracao()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  antigo jsonb := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
  novo jsonb := case when tg_op = 'DELETE' then null else to_jsonb(new) end;
  -- a visibilidade parte da linha como ela ERA (update/delete) ou como ficou (insert)
  linha jsonb := coalesce(antigo, novo);
  ator uuid := auth.uid();
  resp text := linha ->> 'resp_type';
  resp_membro uuid := nullif(linha ->> 'resp_member_id', '')::uuid;
  v_titulo text;
  v_antes jsonb;
  v_depois jsonb;
begin
  if tg_table_name in ('projeto_etapas', 'projeto_fornecedores') then
    -- herdam a visibilidade do projeto. Num UPDATE que muda o projeto, olha os dois (o de antes e o de
    -- depois) e, havendo um individual, vale ele: assim mover uma linha para o projeto pessoal de alguém
    -- não deixa o rastro visível ao outro.
    select p.resp_type, p.resp_member_id into resp, resp_membro
      from public.projetos p
     where p.id in ((antigo ->> 'projeto_id')::uuid, (novo ->> 'projeto_id')::uuid)
     order by (p.resp_type = 'member') desc
     limit 1;
    if resp is null then
      -- exclusão em cascata: o projeto já não existe. O rastro fica para quem apagou (o projeto em si
      -- aparece para quem podia vê-lo); sem usuário (SQL, importação), fica sem dono visível.
      select m.id into resp_membro
        from public.household_members m
       where m.household_id = (linha ->> 'household_id')::uuid and m.user_id = ator;
      resp := 'member';
    end if;
  elsif tg_table_name = 'transferencias' then
    -- é de quem enxerga as duas pontas: se uma delas é conta pessoal, é dessa pessoa. Num UPDATE que troca
    -- uma conta, olha as pontas de antes e de depois (a conta nova pessoal também esconde o rastro).
    select c.resp_type, c.resp_member_id into resp, resp_membro
      from public.contas c
     where c.id in ((antigo ->> 'conta_origem')::uuid, (antigo ->> 'conta_destino')::uuid,
                    (novo ->> 'conta_origem')::uuid, (novo ->> 'conta_destino')::uuid)
       and c.resp_type = 'member'
     limit 1;
  end if;

  -- A edição que torna a linha individual vale pelo escopo NOVO: o que mudou junto (descrição, valor,
  -- observação) é justamente o que a pessoa quis esconder do parceiro.
  if tg_op = 'UPDATE' and novo ->> 'resp_type' = 'member' then
    resp := 'member';
    resp_membro := nullif(novo ->> 'resp_member_id', '')::uuid;
  end if;
  resp := coalesce(resp, 'casal');

  if tg_op = 'UPDATE' then
    -- só o que mudou de verdade (updated_at não conta); nada mudou = nada a registrar
    select jsonb_object_agg(k, antigo -> k), jsonb_object_agg(k, novo -> k)
      into v_antes, v_depois
      from jsonb_object_keys(novo) as k
     where k <> 'updated_at' and (antigo -> k) is distinct from (novo -> k);
    if v_antes is null then
      return null;
    end if;
  else
    v_antes := antigo;
    v_depois := novo;
  end if;

  if tg_table_name = 'household_members' then
    v_titulo := (select pr.display_name from public.profiles pr where pr.id = (linha ->> 'user_id')::uuid);
  else
    v_titulo := left(coalesce(linha ->> 'titulo', linha ->> 'nome', linha ->> 'item', linha ->> 'descricao'), 120);
  end if;

  insert into public.auditoria
    (household_id, ator_id, ator_nome, tabela, registro_id, titulo, acao, resp_type, resp_member_id, antes, depois)
  values (
    (linha ->> 'household_id')::uuid,
    ator,
    (select pr.display_name from public.profiles pr where pr.id = ator),
    tg_table_name,
    nullif(linha ->> 'id', '')::uuid,
    v_titulo,
    tg_op,
    resp,
    resp_membro,
    public.auditoria_enxuta(v_antes),
    public.auditoria_enxuta(v_depois)
  );
  return null;
end;
$$;

revoke execute on function public.auditar_alteracao() from public, anon, authenticated, service_role;
revoke execute on function public.auditoria_imutavel() from public, anon, authenticated, service_role;
revoke execute on function public.auditoria_enxuta(jsonb) from public, anon, authenticated, service_role;

-- ── onde vale ────────────────────────────────────────────────────
do $$
declare
  t text;
begin
  foreach t in array array[
    'lancamentos', 'contas', 'transferencias', 'recorrentes', 'provisoes', 'orcamentos',
    'projetos', 'projeto_etapas', 'projeto_fornecedores', 'metas', 'tarefas',
    'categorias', 'formas_pagamento', 'household_members'
  ]
  loop
    execute format('drop trigger if exists auditar on public.%I', t);
    execute format(
      'create trigger auditar after insert or update or delete on public.%I
         for each row execute function public.auditar_alteracao()', t);
    execute format('alter table public.%I enable always trigger auditar', t);
  end loop;
end
$$;

commit;
