-- ═══════════════════════════════════════════════════════════════════════════
-- Teste transacional de RLS com 2 usuários na mesma família (ROLLBACK no fim)
-- Rode no SQL Editor do Supabase. Cria 2 usuários de teste em memória na
-- transação, simula o JWT de cada um com `set local role authenticated` e
-- garante que o membro B NUNCA vê nem referencia dados "Só eu" (`member`)
-- do membro A, mas vê tudo o que é do casal (`casal`).
-- Também confere que B não grava nem apaga o que é só de A (update/delete
-- não alcançam a linha; insert em nome de A é barrado com 42501) e, para as
-- tabelas da família inteira (orçamento, pets, acertos, lista da família),
-- uma pessoa C de OUTRA família, que não lê nem grava nada da família de A e B.
-- receitas_fixas (0031) só entra se a tabela existir.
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
  -- pessoa C, de outra família
  u3 uuid := gen_random_uuid();
  h2 uuid := gen_random_uuid();
  m3 uuid := gen_random_uuid();
  cat2_id uuid := gen_random_uuid();
  conta_priv2 uuid := gen_random_uuid();
  conta_casal1 uuid := gen_random_uuid();
  conta_casal2 uuid := gen_random_uuid();
  transf_priv uuid := gen_random_uuid();
  transf_mista uuid := gen_random_uuid();
  transf_casal uuid := gen_random_uuid();
  cartao_priv uuid := gen_random_uuid();
  cartao_casal uuid := gen_random_uuid();
  rec_priv uuid := gen_random_uuid();
  prov_priv uuid := gen_random_uuid();
  rfixa_priv uuid := gen_random_uuid();
  lista_familia uuid := gen_random_uuid();
  lista_so_a uuid := gen_random_uuid();
  lista_com_b uuid := gen_random_uuid();
  item_so_a uuid := gen_random_uuid();
  item_com_b uuid := gen_random_uuid();
  pet_a uuid := gen_random_uuid();
  acerto_a uuid := gen_random_uuid();
  orc_a uuid := gen_random_uuid();
  qtd int;
  gravou boolean;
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

  -- Categoria sem orçamento, para a pessoa C tentar criar um (sem esbarrar no unique do orçamento de A).
  insert into public.categorias (id, household_id, nome, nivel1, nivel2)
  values (cat2_id, h1, 'Teste RLS 2', 'Despesa Variável', 'Teste');

  -- Pessoa C, sozinha em OUTRA família
  insert into auth.users (id, email, raw_user_meta_data, created_at, updated_at)
  values (u3, 'rls_u3_' || u3 || '@teste.local', '{"display_name":"Pessoa C"}'::jsonb, now(), now());

  insert into public.profiles (id, display_name)
  values (u3, 'Pessoa C')
  on conflict (id) do nothing;

  insert into public.households (id, name, max_members)
  values (h2, 'Outra Família Teste RLS', 2);

  insert into public.household_members (id, household_id, user_id, role)
  values (m3, h2, u3, 'owner');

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

  -- Mais contas: a transferência só aparece para quem enxerga AS DUAS contas.
  insert into public.contas (id, household_id, nome, tipo, saldo_inicial, resp_type, resp_member_id, created_by)
  values
    (conta_priv2, h1, 'Poupança Pessoal A', 'poupanca', 500, 'member', m1, u1),
    (conta_casal1, h1, 'Conta Casal RLS 1', 'corrente', 2000, 'casal', null, u1),
    (conta_casal2, h1, 'Conta Casal RLS 2', 'poupanca', 0, 'casal', null, u1);

  insert into public.transferencias (id, household_id, data, descricao, valor, conta_origem, conta_destino, created_by)
  values
    (transf_priv, h1, current_date, 'Entre contas pessoais de A', 100, conta_priv, conta_priv2, u1),
    (transf_mista, h1, current_date, 'Da conta pessoal de A para o casal', 50, conta_priv, conta_casal1, u1),
    (transf_casal, h1, current_date, 'Entre contas do casal', 70, conta_casal1, conta_casal2, u1);

  insert into public.cartoes (id, household_id, nome, dia_fechamento, dia_vencimento, limite, resp_type, resp_member_id, created_by)
  values
    (cartao_priv, h1, 'Cartão Pessoal A', 3, 10, 5000, 'member', m1, u1),
    (cartao_casal, h1, 'Cartão Casal', 25, 5, null, 'casal', null, u1);

  insert into public.recorrentes (
    id, household_id, descricao, categoria_id, forma_pagamento_id, valor, dia_vencimento,
    resp_type, resp_member_id, split_pct
  ) values (rec_priv, h1, 'Academia A', cat_id, fp_id, 120, 10, 'member', m1, null);

  insert into public.provisoes (
    id, household_id, descricao, valor, data_prevista, categoria_id, resp_type, resp_member_id, split_pct
  ) values (prov_priv, h1, 'Presente Surpresa A', 300, current_date, cat_id, 'member', m1, null);

  if to_regclass('public.receitas_fixas') is not null then
    insert into public.receitas_fixas (
      id, household_id, member_id, descricao, valor, dia_recebimento, categoria_id, forma_pagamento_id
    ) values (rfixa_priv, h1, m1, 'Salário A', 5000, 5, cat_id, fp_id);
  end if;

  -- Listas: NULL = família inteira; '{}' = só quem criou; {m2} = quem criou e B.
  insert into public.listas_compras (id, household_id, nome, compartilhada_com, created_by)
  values
    (lista_familia, h1, 'Mercado RLS', null, u1),
    (lista_so_a, h1, 'Presentes de A', '{}', u1),
    (lista_com_b, h1, 'Farmácia A e B', array[m2], u1);

  insert into public.itens_compra (id, household_id, lista_id, nome, created_by)
  values
    (item_so_a, h1, lista_so_a, 'Presente surpresa', u1),
    (item_com_b, h1, lista_com_b, 'Remédio', u1);

  -- Da família inteira: B vê; quem é de fora, não.
  insert into public.pets (id, household_id, nome, especie, created_by)
  values (pet_a, h1, 'Rex RLS', 'cao', u1);

  insert into public.acertos (id, household_id, de_membro, para_membro, valor, data, created_by)
  values (acerto_a, h1, m1, m2, 80, current_date, u1);

  insert into public.orcamentos (id, household_id, categoria_id, valor)
  values (orc_a, h1, cat_id, 900);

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

  -- 3c. Cartões, transferências, fixos, provisões e receitas fixas: o que é do casal B vê; o que é só de A, não.
  select count(*) into qtd from public.cartoes where id = cartao_casal;
  if qtd <> 1 then
    raise exception 'FALHA RLS: Pessoa B não enxergou cartão do casal.';
  end if;

  select count(*) into qtd from public.cartoes where id = cartao_priv;
  if qtd <> 0 then
    raise exception 'VAZAMENTO RLS: Pessoa B viu cartão privado da Pessoa A!';
  end if;

  select count(*) into qtd from public.transferencias where id = transf_casal;
  if qtd <> 1 then
    raise exception 'FALHA RLS: Pessoa B não enxergou transferência entre contas do casal.';
  end if;

  -- A transferência mista (conta pessoal de A → conta do casal) também é invisível: B não enxerga uma das contas.
  select count(*) into qtd from public.transferencias where id in (transf_priv, transf_mista);
  if qtd <> 0 then
    raise exception 'VAZAMENTO RLS: Pessoa B viu transferência de conta privada da Pessoa A!';
  end if;

  select count(*) into qtd from public.recorrentes where id = rec_priv;
  if qtd <> 0 then
    raise exception 'VAZAMENTO RLS: Pessoa B viu fixo privado da Pessoa A!';
  end if;

  select count(*) into qtd from public.provisoes where id = prov_priv;
  if qtd <> 0 then
    raise exception 'VAZAMENTO RLS: Pessoa B viu provisão privada da Pessoa A!';
  end if;

  if to_regclass('public.receitas_fixas') is not null then
    select count(*) into qtd from public.receitas_fixas where id = rfixa_priv;
    if qtd <> 0 then
      raise exception 'VAZAMENTO RLS: Pessoa B viu receita fixa (salário) da Pessoa A!';
    end if;
  end if;

  -- 3d. Listas: a da família e a compartilhada com B aparecem; a "só minha" de A, e os itens dela, não.
  select count(*) into qtd from public.listas_compras where id in (lista_familia, lista_com_b);
  if qtd <> 2 then
    raise exception 'FALHA RLS: Pessoa B não enxergou a lista da família ou a compartilhada com ela.';
  end if;

  select count(*) into qtd from public.itens_compra where id = item_com_b;
  if qtd <> 1 then
    raise exception 'FALHA RLS: Pessoa B não enxergou item da lista compartilhada com ela.';
  end if;

  select count(*) into qtd from public.listas_compras where id = lista_so_a;
  if qtd <> 0 then
    raise exception 'VAZAMENTO RLS: Pessoa B viu lista privada da Pessoa A!';
  end if;

  select count(*) into qtd from public.itens_compra where id = item_so_a;
  if qtd <> 0 then
    raise exception 'VAZAMENTO RLS: Pessoa B viu item de lista privada da Pessoa A!';
  end if;

  -- 3e. Pets, acertos e orçamento são da família inteira: B vê o que A cadastrou.
  select count(*) into qtd from public.pets where id = pet_a;
  if qtd <> 1 then
    raise exception 'FALHA RLS: Pessoa B não enxergou pet da família.';
  end if;

  select count(*) into qtd from public.acertos where id = acerto_a;
  if qtd <> 1 then
    raise exception 'FALHA RLS: Pessoa B não enxergou acerto da família.';
  end if;

  select count(*) into qtd from public.orcamentos where id = orc_a;
  if qtd <> 1 then
    raise exception 'FALHA RLS: Pessoa B não enxergou orçamento da família.';
  end if;

  -- 3f. Pessoa B NÃO PODE gravar no que é só de A. Update e delete passam pelo RLS sem erro, só não alcançam a linha
  -- (row_count 0); o insert em nome de A é barrado com 42501 (insufficient_privilege).
  update public.cartoes set nome = 'Invadido por B' where id = cartao_priv;
  get diagnostics qtd = row_count;
  if qtd <> 0 then
    raise exception 'VAZAMENTO RLS: Pessoa B alterou cartão privado da Pessoa A!';
  end if;

  delete from public.cartoes where id = cartao_priv;
  get diagnostics qtd = row_count;
  if qtd <> 0 then
    raise exception 'VAZAMENTO RLS: Pessoa B apagou cartão privado da Pessoa A!';
  end if;

  gravou := false;
  begin
    insert into public.cartoes (household_id, nome, dia_fechamento, dia_vencimento, resp_type, resp_member_id, created_by)
    values (h1, 'Cartão forjado por B', 3, 10, 'member', m1, u2);
    gravou := true;
  exception when insufficient_privilege then null;
  end;
  if gravou then
    raise exception 'VAZAMENTO RLS: Pessoa B criou cartão em nome da Pessoa A!';
  end if;

  update public.transferencias set descricao = 'Invadida por B' where id in (transf_priv, transf_mista);
  get diagnostics qtd = row_count;
  if qtd <> 0 then
    raise exception 'VAZAMENTO RLS: Pessoa B alterou transferência de conta privada da Pessoa A!';
  end if;

  delete from public.transferencias where id in (transf_priv, transf_mista);
  get diagnostics qtd = row_count;
  if qtd <> 0 then
    raise exception 'VAZAMENTO RLS: Pessoa B apagou transferência de conta privada da Pessoa A!';
  end if;

  -- A chave estrangeira não passa pelo RLS (as contas existem na família); quem barra é a policy.
  gravou := false;
  begin
    insert into public.transferencias (household_id, data, descricao, valor, conta_origem, conta_destino, created_by)
    values (h1, current_date, 'Forjada por B', 10, conta_priv, conta_priv2, u2);
    gravou := true;
  exception when insufficient_privilege then null;
  end;
  if gravou then
    raise exception 'VAZAMENTO RLS: Pessoa B movimentou as contas privadas da Pessoa A!';
  end if;

  update public.recorrentes set valor = 1 where id = rec_priv;
  get diagnostics qtd = row_count;
  if qtd <> 0 then
    raise exception 'VAZAMENTO RLS: Pessoa B alterou fixo privado da Pessoa A!';
  end if;

  delete from public.recorrentes where id = rec_priv;
  get diagnostics qtd = row_count;
  if qtd <> 0 then
    raise exception 'VAZAMENTO RLS: Pessoa B apagou fixo privado da Pessoa A!';
  end if;

  gravou := false;
  begin
    insert into public.recorrentes (
      household_id, descricao, categoria_id, forma_pagamento_id, valor, dia_vencimento, resp_type, resp_member_id, split_pct
    ) values (h1, 'Fixo forjado por B', cat_id, fp_id, 10, 10, 'member', m1, null);
    gravou := true;
  exception when insufficient_privilege then null;
  end;
  if gravou then
    raise exception 'VAZAMENTO RLS: Pessoa B criou fixo em nome da Pessoa A!';
  end if;

  update public.provisoes set valor = 1 where id = prov_priv;
  get diagnostics qtd = row_count;
  if qtd <> 0 then
    raise exception 'VAZAMENTO RLS: Pessoa B alterou provisão privada da Pessoa A!';
  end if;

  delete from public.provisoes where id = prov_priv;
  get diagnostics qtd = row_count;
  if qtd <> 0 then
    raise exception 'VAZAMENTO RLS: Pessoa B apagou provisão privada da Pessoa A!';
  end if;

  gravou := false;
  begin
    insert into public.provisoes (household_id, descricao, valor, data_prevista, categoria_id, resp_type, resp_member_id, split_pct)
    values (h1, 'Provisão forjada por B', 10, current_date, cat_id, 'member', m1, null);
    gravou := true;
  exception when insufficient_privilege then null;
  end;
  if gravou then
    raise exception 'VAZAMENTO RLS: Pessoa B criou provisão em nome da Pessoa A!';
  end if;

  if to_regclass('public.receitas_fixas') is not null then
    update public.receitas_fixas set valor = 1 where id = rfixa_priv;
    get diagnostics qtd = row_count;
    if qtd <> 0 then
      raise exception 'VAZAMENTO RLS: Pessoa B alterou receita fixa da Pessoa A!';
    end if;

    delete from public.receitas_fixas where id = rfixa_priv;
    get diagnostics qtd = row_count;
    if qtd <> 0 then
      raise exception 'VAZAMENTO RLS: Pessoa B apagou receita fixa da Pessoa A!';
    end if;

    gravou := false;
    begin
      insert into public.receitas_fixas (household_id, member_id, descricao, valor, dia_recebimento, categoria_id, forma_pagamento_id)
      values (h1, m1, 'Receita forjada por B', 10, 5, cat_id, fp_id);
      gravou := true;
    exception when insufficient_privilege then null;
    end;
    if gravou then
      raise exception 'VAZAMENTO RLS: Pessoa B criou receita fixa em nome da Pessoa A!';
    end if;
  end if;

  -- Só quem criou a lista muda com quem ela é compartilhada: B não abre a lista privada de A para si nem fecha a
  -- da família para só ela.
  update public.listas_compras set compartilhada_com = array[m2] where id = lista_so_a;
  get diagnostics qtd = row_count;
  if qtd <> 0 then
    raise exception 'VAZAMENTO RLS: Pessoa B se incluiu na lista privada da Pessoa A!';
  end if;

  update public.listas_compras set compartilhada_com = '{}' where id = lista_familia;
  get diagnostics qtd = row_count;
  if qtd <> 0 then
    raise exception 'FALHA RLS: Pessoa B mudou o compartilhamento de uma lista que não criou!';
  end if;

  -- Lista restrita só quem criou apaga, mesmo sendo compartilhada com B.
  delete from public.listas_compras where id in (lista_so_a, lista_com_b);
  get diagnostics qtd = row_count;
  if qtd <> 0 then
    raise exception 'VAZAMENTO RLS: Pessoa B apagou lista restrita criada pela Pessoa A!';
  end if;

  gravou := false;
  begin
    insert into public.listas_compras (household_id, nome, compartilhada_com, created_by)
    values (h1, 'Lista forjada por B', null, u1);
    gravou := true;
  exception when insufficient_privilege then null;
  end;
  if gravou then
    raise exception 'VAZAMENTO RLS: Pessoa B criou lista em nome da Pessoa A!';
  end if;

  update public.itens_compra set comprado_em = now() where id = item_so_a;
  get diagnostics qtd = row_count;
  if qtd <> 0 then
    raise exception 'VAZAMENTO RLS: Pessoa B marcou item de lista privada da Pessoa A!';
  end if;

  delete from public.itens_compra where id = item_so_a;
  get diagnostics qtd = row_count;
  if qtd <> 0 then
    raise exception 'VAZAMENTO RLS: Pessoa B apagou item de lista privada da Pessoa A!';
  end if;

  gravou := false;
  begin
    insert into public.itens_compra (household_id, lista_id, nome, created_by)
    values (h1, lista_so_a, 'Item forjado por B', u2);
    gravou := true;
  exception when insufficient_privilege then null;
  end;
  if gravou then
    raise exception 'VAZAMENTO RLS: Pessoa B pôs item na lista privada da Pessoa A!';
  end if;

  -- Acerto é da família, mas o autor é quem grava: B não registra um acerto como se fosse A.
  gravou := false;
  begin
    insert into public.acertos (household_id, de_membro, para_membro, valor, data, created_by)
    values (h1, m2, m1, 10, current_date, u1);
    gravou := true;
  exception when insufficient_privilege then null;
  end;
  if gravou then
    raise exception 'VAZAMENTO RLS: Pessoa B registrou acerto em nome da Pessoa A!';
  end if;

  select count(*) into qtd from public.auditoria where household_id = h1 and resp_type = 'member';
  if qtd <> 0 then
    raise exception 'VAZAMENTO RLS: Pessoa B viu auditoria de item privado da Pessoa A!';
  end if;

  -- 4. Pessoa C, de OUTRA família: não lê nem grava nada da família de A e B, nem o que é da família inteira.
  perform set_config('request.jwt.claims', json_build_object('sub', u3, 'role', 'authenticated')::text, true);

  select
    (select count(*) from public.orcamentos where household_id = h1)
    + (select count(*) from public.pets where household_id = h1)
    + (select count(*) from public.acertos where household_id = h1)
    + (select count(*) from public.listas_compras where household_id = h1)
    + (select count(*) from public.itens_compra where household_id = h1)
    + (select count(*) from public.cartoes where household_id = h1)
    + (select count(*) from public.contas where household_id = h1)
    + (select count(*) from public.transferencias where household_id = h1)
    + (select count(*) from public.recorrentes where household_id = h1)
    + (select count(*) from public.provisoes where household_id = h1)
    + (select count(*) from public.auditoria where household_id = h1)
  into qtd;
  if qtd <> 0 then
    raise exception 'VAZAMENTO RLS: Pessoa C, de outra família, viu % linha(s) da família de A e B!', qtd;
  end if;

  update public.orcamentos set valor = 1 where id = orc_a;
  get diagnostics qtd = row_count;
  if qtd <> 0 then
    raise exception 'VAZAMENTO RLS: Pessoa C alterou orçamento de outra família!';
  end if;

  update public.pets set nome = 'Invadido por C' where id = pet_a;
  get diagnostics qtd = row_count;
  if qtd <> 0 then
    raise exception 'VAZAMENTO RLS: Pessoa C alterou pet de outra família!';
  end if;

  delete from public.pets where id = pet_a;
  get diagnostics qtd = row_count;
  if qtd <> 0 then
    raise exception 'VAZAMENTO RLS: Pessoa C apagou pet de outra família!';
  end if;

  delete from public.acertos where id = acerto_a;
  get diagnostics qtd = row_count;
  if qtd <> 0 then
    raise exception 'VAZAMENTO RLS: Pessoa C apagou acerto de outra família!';
  end if;

  delete from public.listas_compras where id = lista_familia;
  get diagnostics qtd = row_count;
  if qtd <> 0 then
    raise exception 'VAZAMENTO RLS: Pessoa C apagou lista de outra família!';
  end if;

  gravou := false;
  begin
    insert into public.orcamentos (household_id, categoria_id, valor) values (h1, cat2_id, 10);
    gravou := true;
  exception when insufficient_privilege then null;
  end;
  if gravou then
    raise exception 'VAZAMENTO RLS: Pessoa C criou orçamento em outra família!';
  end if;

  gravou := false;
  begin
    insert into public.pets (household_id, nome, especie, created_by) values (h1, 'Pet forjado por C', 'gato', u3);
    gravou := true;
  exception when insufficient_privilege then null;
  end;
  if gravou then
    raise exception 'VAZAMENTO RLS: Pessoa C criou pet em outra família!';
  end if;

  gravou := false;
  begin
    insert into public.acertos (household_id, de_membro, para_membro, valor, data, created_by)
    values (h1, m1, m2, 10, current_date, u3);
    gravou := true;
  exception when insufficient_privilege then null;
  end;
  if gravou then
    raise exception 'VAZAMENTO RLS: Pessoa C registrou acerto em outra família!';
  end if;

  gravou := false;
  begin
    insert into public.listas_compras (household_id, nome, compartilhada_com, created_by)
    values (h1, 'Lista forjada por C', null, u3);
    gravou := true;
  exception when insufficient_privilege then null;
  end;
  if gravou then
    raise exception 'VAZAMENTO RLS: Pessoa C criou lista em outra família!';
  end if;

  raise notice 'OK: Isolamento RLS verificado sem vazamentos: entre os dois membros da mesma família (leitura e gravação) e com uma pessoa de outra família.';
end
$$;

rollback;
