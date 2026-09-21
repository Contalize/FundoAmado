-- ═══════════════════════════════════════════════════════════════
-- Convites — limite de pessoas por família em households.max_members
-- (padrão 2; mudar o limite é um UPDATE, não reescrever função), um convite
-- ativo por vez, código de 12 hex (48 bits), revogação, e accept_invite sob lock.
-- Só depende da 0001 (recria create_invite/accept_invite, sem mudar a
-- assinatura). Numa transação.
--
-- Antes de rodar, confira no SQL Editor (esperado: 0 linhas nas duas):
--   select household_id, count(*) from household_members group by 1 having count(*) > 2;
--   select user_id, count(*) from household_members group by 1 having count(*) > 1;
-- ═══════════════════════════════════════════════════════════════

begin;

-- Convites pendentes da 0001 têm 8 hex (32 bits) e podiam ser vários por família:
-- descartar (gere um novo depois) e accept_invite passa a exigir 12 caracteres.
delete from household_invites where used_at is null;

-- A família é a unidade de privacidade: todo membro vê tudo o que é "Casal". Por isso o
-- limite mora aqui (2 = casal; um trisal seria 3), e colaborador externo (cerimonialista,
-- pais, empreiteiro) NÃO entra como membro: acesso por projeto, numa migration futura.
alter table public.households
  add column if not exists max_members int not null default 2
  check (max_members between 2 and 10);

-- Ordem de lock em TODAS as funções: households -> household_invites.
create or replace function public.create_invite(target_household_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  new_code text;
  max_m int;
begin
  if auth.uid() is null then
    raise exception 'Não autenticado.';
  end if;
  if not is_household_member(target_household_id) then
    raise exception 'Sem permissão para convidar nesta família.';
  end if;

  perform 1 from households where id = target_household_id for no key update;
  select max_members into max_m from households where id = target_household_id;

  if (select count(*) from household_members
        where household_id = target_household_id) >= max_m then
    raise exception 'Esta família já tem % pessoas. Não é possível gerar novos convites.', max_m;
  end if;

  -- só há uma vaga: o convite novo invalida os não usados (pendentes ou expirados)
  delete from household_invites
    where household_id = target_household_id and used_at is null;

  -- 12 hex = 48 bits (gen_random_uuid é CSPRNG; posições 1-12 são todas aleatórias)
  new_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));

  insert into household_invites (household_id, code, created_by)
    values (target_household_id, new_code, auth.uid());

  return new_code;
end;
$$;

create or replace function public.accept_invite(invite_code text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  code_norm text := upper(trim(invite_code));
  hid uuid;
  max_m int;
  inv record;
begin
  if auth.uid() is null then
    raise exception 'Não autenticado.';
  end if;

  -- pré-checagem sem lock só para descobrir a família
  select household_id into hid from household_invites
    where code = code_norm and length(code) = 12
      and used_at is null and expires_at > now();
  if hid is null then
    raise exception 'Convite inválido ou expirado.';
  end if;

  perform 1 from households where id = hid for no key update;

  -- reverifica sob o lock: uso único mesmo com dois aceites simultâneos
  select * into inv from household_invites
    where code = code_norm and length(code) = 12
      and used_at is null and expires_at > now()
    for update;
  if not found then
    raise exception 'Convite inválido ou expirado.';
  end if;

  -- getHouseholdContext só enxerga a família mais antiga; entrar numa segunda
  -- deixaria a pessoa "fantasma" (lê os dados por RLS sem ver o app).
  if exists (select 1 from household_members where user_id = auth.uid()) then
    raise exception 'Você já pertence a uma família.';
  end if;

  select max_members into max_m from households where id = hid;
  if (select count(*) from household_members where household_id = hid) >= max_m then
    raise exception 'Esta família já tem % pessoas.', max_m;
  end if;

  insert into household_members (household_id, user_id, role)
    values (hid, auth.uid(), 'member');
  update household_invites set used_by = auth.uid(), used_at = now() where id = inv.id;

  return hid;
end;
$$;

-- Revogar: RPC, sem policy de delete (household_invites não tem policy de escrita
-- de propósito). Só apaga convite não usado da própria família.
create or replace function public.revoke_invite(target_household_id uuid, invite_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Não autenticado.';
  end if;
  if not is_household_member(target_household_id) then
    raise exception 'Sem permissão para gerenciar convites desta família.';
  end if;

  perform 1 from households where id = target_household_id for no key update;

  delete from household_invites
    where id = invite_id
      and household_id = target_household_id
      and used_at is null;
  if not found then
    raise exception 'Convite não encontrado ou já utilizado.';
  end if;
end;
$$;

revoke execute on function public.create_invite(uuid) from public, anon;
revoke execute on function public.accept_invite(text) from public, anon;
revoke execute on function public.revoke_invite(uuid, uuid) from public, anon;
grant execute on function public.create_invite(uuid) to authenticated;
grant execute on function public.accept_invite(text) to authenticated;
grant execute on function public.revoke_invite(uuid, uuid) to authenticated;

commit;
