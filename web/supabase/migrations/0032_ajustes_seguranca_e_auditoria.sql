begin;

alter function public.can_see_lista(uuid, uuid, uuid[])
  set search_path = public, pg_temp;

-- Receitas fixas são sempre individuais (member_id); sem este ramo o gatilho cairia em 'casal'.
create or replace function public.auditar_alteracao()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  antigo jsonb := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
  novo jsonb := case when tg_op = 'DELETE' then null else to_jsonb(new) end;
  linha jsonb := coalesce(antigo, novo);
  ator uuid := auth.uid();
  resp text := linha ->> 'resp_type';
  resp_membro uuid := nullif(linha ->> 'resp_member_id', '')::uuid;
  v_titulo text;
  v_antes jsonb;
  v_depois jsonb;
begin
  if tg_table_name in ('projeto_etapas', 'projeto_fornecedores', 'wedding_guests') then
    select p.resp_type, p.resp_member_id into resp, resp_membro
      from public.projetos p
     where p.id in ((antigo ->> 'projeto_id')::uuid, (novo ->> 'projeto_id')::uuid)
     order by (p.resp_type = 'member') desc
     limit 1;
    if resp is null then
      select m.id into resp_membro
        from public.household_members m
       where m.household_id = (linha ->> 'household_id')::uuid and m.user_id = ator;
      resp := 'member';
    end if;
  elsif tg_table_name = 'transferencias' then
    select c.resp_type, c.resp_member_id into resp, resp_membro
      from public.contas c
     where c.id in ((antigo ->> 'conta_origem')::uuid, (antigo ->> 'conta_destino')::uuid,
                    (novo ->> 'conta_origem')::uuid, (novo ->> 'conta_destino')::uuid)
       and c.resp_type = 'member'
     limit 1;
  elsif tg_table_name = 'receitas_fixas' then
    resp := 'member';
    resp_membro := nullif(linha ->> 'member_id', '')::uuid;
  end if;

  if tg_op = 'UPDATE' and novo ->> 'resp_type' = 'member' then
    resp := 'member';
    resp_membro := nullif(novo ->> 'resp_member_id', '')::uuid;
  end if;
  resp := coalesce(resp, 'casal');

  if tg_op = 'UPDATE' then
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
    v_titulo := left(
      coalesce(
        linha ->> 'titulo',
        linha ->> 'nome',
        linha ->> 'item',
        linha ->> 'descricao',
        linha ->> 'name',
        linha ->> 'title',
        linha ->> 'group_name'
      ),
      120
    );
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

create or replace trigger auditar after insert or update or delete on public.receitas_fixas
  for each row execute function public.auditar_alteracao();
alter table public.receitas_fixas enable always trigger auditar;

notify pgrst, 'reload schema';

commit;
