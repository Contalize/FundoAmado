-- ═══════════════════════════════════════════════════════════════════════════
-- Teste transacional de RLS com 2 usuários na mesma família (ROLLBACK no fim)
-- Rode no SQL Editor do Supabase. Cria 2 usuários de teste em memória na
-- transação, simula o JWT de cada um com `set local role authenticated` e
-- garante que o membro B NUNCA vê nem referencia dados "Só eu" (`member`)
-- do membro A, mas vê tudo o que é do casal (`casal`).
-- ═══════════════════════════════════════════════════════════════════════════

begin;

do $$
declare
  u1 uuid := gen_random_uuid();
  u2 uuid := gen_random_uuid();
  h1 uuid := gen_random_uuid();
  m1 uuid := gen_random_uuid();
  m2 uuid := gen_random_uuid();
  cat_id uuid := gen_random_uuid();
  fp_id uuid := gen_random_uuid();
  proj_priv uuid := gen_random_uuid();
  proj_casal uuid := gen_random_uuid();
  meta_priv uuid := gen_random_uuid();
  conta_priv uuid := gen_random_uuid();
  lanc_priv uuid := gen_random_uuid();
  lanc_casal uuid := gen_random_uuid();
  tarefa_priv uuid := gen_random_uuid();
  guest_priv uuid := gen_random_uuid();
  qtd int;
begin
  -- 1. Prepara usuários, família e os 2 membros (como superuser do SQL Editor)
  insert into auth.users (id, email, raw_user_meta_data, created_at, updated_at)
  values
    (u1, 'rls_u1_' || u1 || '@teste.local', '{"display_name":"Pessoa A"}'::jsonb, now(), now()),
    (u2, 'rls_u2_' || u2 || '@teste.local', '{"display_name":"Pessoa B"}'::jsonb, now(), now());

  insert into public.profiles (id, display_name)
  values (u1, 'Pessoa A'), (u2, 'Pessoa B')
  on conflict (id) do nothing;

  insert into public.households (id, name, max_members)
  values (h1, 'Família Teste RLS', 2);

  insert into public.household_members (id, household_id, user_id, role)
  values
    (m1, h1, u1, 'owner'),
    (m2, h1, u2, 'member');

  insert into public.categorias (id, household_id, nome, nivel1, nivel2)
  values (cat_id, h1, 'Teste RLS', 'Despesa Variável', 'Teste');

  insert into public.formas_pagamento (id, household_id, nome)
  values (fp_id, h1, 'Pix Teste');

  -- 2. Sessão autenticada como Pessoa A (u1)
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', u1, 'role', 'authenticated')::text, true);

  insert into public.projetos (id, household_id, nome, orcamento_total, resp_type, resp_member_id, created_by)
  values
    (proj_priv, h1, 'Surpresa Secreta A', 5000, 'member', m1, u1),
    (proj_casal, h1, 'Casamento Casal', 20000, 'casal', null, u1);

  insert into public.metas (id, household_id, titulo, valor_alvo, resp_type, resp_member_id, created_by)
  values (meta_priv, h1, 'Reserva Individual A', 3000, 'member', m1, u1);

  insert into public.contas (id, household_id, nome, tipo, saldo_inicial, resp_type, resp_member_id, created_by)
  values (conta_priv, h1, 'Conta Pessoal A', 'corrente', 1000, 'member', m1, u1);

  insert into public.lancamentos (
    id, household_id, data, descricao, categoria_id, forma_pagamento_id, tipo,
    resp_type, resp_member_id, split_pct, pago_por, valor, status_pagamento,
    projeto_id, conta_id, created_by
  ) values
    (lanc_priv, h1, current_date, 'Gasto Privado A', cat_id, fp_id, 'Despesa',
     'member', m1, null, null, 150, 'Pago', proj_priv, conta_priv, u1),
    (lanc_casal, h1, current_date, 'Mercado Casal', cat_id, fp_id, 'Despesa',
     'casal', null, 50, m1, 400, 'Pago', proj_casal, null, u1);

  insert into public.tarefas (id, household_id, titulo, resp_type, resp_member_id, created_by)
  values (tarefa_priv, h1, 'Tarefa Privada A', 'member', m1, u1);

  if to_regclass('public.wedding_guests') is not null then
    insert into public.wedding_guests (id, household_id, projeto_id, group_name, created_by)
    values (guest_priv, h1, proj_priv, 'Convidado de Projeto Privado', u1);
  end if;

  -- 3. Troca para a sessão autenticada da Pessoa B (u2)
  perform set_config('request.jwt.claims', json_build_object('sub', u2, 'role', 'authenticated')::text, true);

  -- 3a. Pessoa B DEVE ver o que é do casal
  select count(*) into qtd from public.lancamentos where id = lanc_casal;
  if qtd <> 1 then
    raise exception 'FALHA RLS: Pessoa B não enxergou lançamento do casal.';
  end if;

  select count(*) into qtd from public.projetos where id = proj_casal;
  if qtd <> 1 then
    raise exception 'FALHA RLS: Pessoa B não enxergou projeto do casal.';
  end if;

  -- 3b. Pessoa B NÃO PODE ver nada que é individual (member = m1) da Pessoa A
  select count(*) into qtd from public.lancamentos where id = lanc_priv;
  if qtd <> 0 then
    raise exception 'VAZAMENTO RLS: Pessoa B viu lançamento privado da Pessoa A!';
  end if;

  select count(*) into qtd from public.contas where id = conta_priv;
  if qtd <> 0 then
    raise exception 'VAZAMENTO RLS: Pessoa B viu conta privada da Pessoa A!';
  end if;

  select count(*) into qtd from public.metas where id = meta_priv;
  if qtd <> 0 then
    raise exception 'VAZAMENTO RLS: Pessoa B viu meta privada da Pessoa A!';
  end if;

  select count(*) into qtd from public.projetos where id = proj_priv;
  if qtd <> 0 then
    raise exception 'VAZAMENTO RLS: Pessoa B viu projeto privado da Pessoa A!';
  end if;

  select count(*) into qtd from public.tarefas where id = tarefa_priv;
  if qtd <> 0 then
    raise exception 'VAZAMENTO RLS: Pessoa B viu tarefa privada da Pessoa A!';
  end if;

  if to_regclass('public.wedding_guests') is not null then
    select count(*) into qtd from public.wedding_guests where id = guest_priv;
    if qtd <> 0 then
      raise exception 'VAZAMENTO RLS: Pessoa B viu convidado de projeto privado da Pessoa A!';
    end if;
  end if;

  select count(*) into qtd from public.auditoria where household_id = h1 and resp_type = 'member';
  if qtd <> 0 then
    raise exception 'VAZAMENTO RLS: Pessoa B viu auditoria de item privado da Pessoa A!';
  end if;

  raise notice 'OK: Isolamento RLS entre dois membros da mesma família verificado sem vazamentos.';
end
$$;

rollback;
