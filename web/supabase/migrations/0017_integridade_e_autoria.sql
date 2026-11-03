-- ═══════════════════════════════════════════════════════════════
-- Integridade entre famílias e autoria — rode depois da 0016. Numa transação. Origem: auditoria de 27/10/2026.
--
--  • Referências entre famílias: hoje categoria e forma de pagamento de um lançamento (e de fixos, provisões e
--    orçamentos) são chaves simples para o `id`: quem conhecesse o UUID de uma categoria de OUTRA família poderia
--    ligar um registro seu a ela (e travar a exclusão dela). O app confere em quase todo lugar; agora o banco também.
--    As chaves passam a ser compostas (id, household_id), como já são em etapas, fornecedores, transferências,
--    itens de compra e fixos pulados. Conferido no banco real antes: 0 linhas cruzando famílias.
--  • Autoria: `created_by` não era exigido no INSERT (só congelado no UPDATE de lançamentos). Alguém logado podia
--    gravar uma linha em nome de outro membro da família (e, junto com a chave de importação da 0015, sondar a
--    existência de linhas privadas). O gatilho `exigir_autor` exige created_by = quem grava e o congela no UPDATE.
--    Sem login (SQL Editor, importação com a chave de serviço) o gatilho não interfere.
-- ═══════════════════════════════════════════════════════════════

begin;

do $$
begin
  if to_regclass('public.recorrentes_pulados') is null then
    raise exception 'A 0017 exige a 0011 (recorrentes, com unique (id, household_id)). Aplique as anteriores antes.';
  end if;
  -- Se já houver linha cruzando famílias, as chaves novas não validam: aborta antes, sem mudar nada.
  if exists (select 1 from public.lancamentos l join public.categorias c on c.id = l.categoria_id where c.household_id <> l.household_id)
     or exists (select 1 from public.lancamentos l join public.formas_pagamento f on f.id = l.forma_pagamento_id where f.household_id <> l.household_id)
     or exists (select 1 from public.lancamentos l join public.recorrentes r on r.id = l.recorrente_id where r.household_id <> l.household_id)
     or exists (select 1 from public.recorrentes r join public.categorias c on c.id = r.categoria_id where c.household_id <> r.household_id)
     or exists (select 1 from public.recorrentes r join public.formas_pagamento f on f.id = r.forma_pagamento_id where f.household_id <> r.household_id)
     or exists (select 1 from public.provisoes p join public.categorias c on c.id = p.categoria_id where c.household_id <> p.household_id)
     or exists (select 1 from public.orcamentos o join public.categorias c on c.id = o.categoria_id where c.household_id <> o.household_id) then
    raise exception 'Há registro ligado a categoria, forma ou fixo de outra família. Corrija antes de aplicar a 0017.';
  end if;
end
$$;

-- ── alvos das chaves compostas ───────────────────────────────────
alter table public.categorias add constraint categorias_id_household_uk unique (id, household_id);
alter table public.formas_pagamento add constraint formas_pagamento_id_household_uk unique (id, household_id);

-- ── chaves compostas (substituem as simples para o PostgREST não ver duas FKs para a mesma tabela) ──
alter table public.lancamentos
  drop constraint if exists lancamentos_categoria_id_fkey,
  drop constraint if exists lancamentos_forma_pagamento_id_fkey,
  drop constraint if exists lancamentos_recorrente_id_fkey,
  add constraint lancamentos_categoria_familia_fk
    foreign key (categoria_id, household_id) references public.categorias (id, household_id),
  add constraint lancamentos_forma_familia_fk
    foreign key (forma_pagamento_id, household_id) references public.formas_pagamento (id, household_id),
  -- apagar o fixo só solta o vínculo (set null só da coluna recorrente_id, nunca da família)
  add constraint lancamentos_recorrente_familia_fk
    foreign key (recorrente_id, household_id) references public.recorrentes (id, household_id)
    on delete set null (recorrente_id);

alter table public.recorrentes
  drop constraint if exists recorrentes_categoria_id_fkey,
  drop constraint if exists recorrentes_forma_pagamento_id_fkey,
  add constraint recorrentes_categoria_familia_fk
    foreign key (categoria_id, household_id) references public.categorias (id, household_id),
  add constraint recorrentes_forma_familia_fk
    foreign key (forma_pagamento_id, household_id) references public.formas_pagamento (id, household_id);

alter table public.provisoes
  drop constraint if exists provisoes_categoria_id_fkey,
  add constraint provisoes_categoria_familia_fk
    foreign key (categoria_id, household_id) references public.categorias (id, household_id);

alter table public.orcamentos
  drop constraint if exists orcamentos_categoria_id_fkey,
  add constraint orcamentos_categoria_familia_fk
    foreign key (categoria_id, household_id) references public.categorias (id, household_id) on delete cascade;

-- ── autoria ──────────────────────────────────────────────────────
create or replace function public.exigir_autor()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null and new.created_by is distinct from auth.uid() then
      raise exception 'O autor do registro é quem o grava.';
    end if;
  elsif auth.uid() is not null and new.created_by is distinct from old.created_by then
    raise exception 'O autor de um registro não pode ser alterado.';
  end if;
  return new;
end;
$$;
revoke execute on function public.exigir_autor() from public, anon, authenticated;

do $$
declare
  t text;
begin
  foreach t in array array['lancamentos', 'projetos', 'metas', 'tarefas', 'contas', 'transferencias']
  loop
    execute format('drop trigger if exists exigir_autor on public.%I', t);
    execute format(
      'create trigger exigir_autor before insert or update of created_by on public.%I
         for each row execute function public.exigir_autor()', t);
  end loop;
end
$$;

-- Autoteste: o `drop constraint if exists` acima é silencioso. Se o nome real de alguma chave simples fosse diferente
-- do esperado, ela sobraria ao lado da composta e o PostgREST ficaria em dúvida (PGRST201) nas consultas com relação
-- embutida (ex.: `.select("*, formas_pagamento(nome)")` dos fixos). Aqui a transação inteira volta atrás em vez disso.
do $$
begin
  if exists (
    select 1 from pg_constraint c
     where c.contype = 'f'
       and c.conrelid in ('public.lancamentos'::regclass, 'public.recorrentes'::regclass, 'public.provisoes'::regclass, 'public.orcamentos'::regclass)
       and c.confrelid in ('public.categorias'::regclass, 'public.formas_pagamento'::regclass, 'public.recorrentes'::regclass)
       and array_length(c.conkey, 1) = 1) then
    raise exception 'Sobrou chave estrangeira simples para categorias, formas_pagamento ou recorrentes: o PostgREST ficaria ambíguo (PGRST201). Derrube-a pelo nome real e reaplique.';
  end if;
end
$$;

notify pgrst, 'reload schema';

commit;
