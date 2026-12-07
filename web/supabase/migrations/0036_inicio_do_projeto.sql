-- Início do projeto: com ele e o prazo (data_limite, 0004), o projeto tem um período, e o gasto feito nesse período
-- sugere o projeto no lançamento ("Faz parte da viagem?"). A sugestão é só um chip: o vínculo é sempre um toque da
-- pessoa, e o gatilho guard_projeto_escopo (0004) continua exigindo o mesmo escopo do lançamento.
-- Rode depois da 0004 (projetos). Numa transação. Só acrescenta: a coluna nasce nula em todos os projetos que já
-- existem, e projeto sem início nunca é sugerido. O código funciona antes e depois dela: antes, a tela de projetos não
-- mostra o campo de início e o lançamento não sugere nenhum projeto.

begin;

do $$
begin
  if to_regclass('public.projetos') is null then
    raise exception 'A 0036 exige a 0004 (projetos). Aplique as anteriores antes.';
  end if;
end
$$;

alter table public.projetos add column if not exists data_inicio date;

-- Início no máximo no fim (o mesmo dia vale). Com uma das datas vazia não há período a conferir. Mesma faixa de anos
-- das outras datas do app (0018): fora dela, "infinity" e afins.
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'projetos_periodo_ck') then
    alter table public.projetos
      add constraint projetos_periodo_ck
      check (data_inicio is null or data_limite is null or data_inicio <= data_limite);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'projetos_data_inicio_faixa_ck') then
    alter table public.projetos
      add constraint projetos_data_inicio_faixa_ck
      check (data_inicio is null or data_inicio between date '2000-01-01' and date '2100-12-31');
  end if;
end
$$;

notify pgrst, 'reload schema';

commit;
