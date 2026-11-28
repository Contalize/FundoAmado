-- Ração como tipo de cuidado de pet (compra recorrente: a data feita é a compra, o intervalo é quantos dias dura).
-- Rode depois da 0029. Numa transação. Só amplia a lista de tipos aceitos: nenhuma linha existente muda.
-- O código funciona antes e depois dela (antes, grava a ração como tipo "outro" com o nome "Ração").

begin;

do $$
begin
  if to_regclass('public.pet_cuidados') is null then
    raise exception 'A 0034 exige a 0029 (pet_cuidados). Aplique-a antes.';
  end if;
end
$$;

-- O check do tipo nasceu sem nome na 0029: acha-o pelo conteúdo (só ele cita "vermifugo") e o troca. Antes, confere que
-- existe EXATAMENTE um: se o banco real divergir do repositório, a migração para sem apagar nada.
do $$
declare n int;
begin
  select count(*) into n from pg_constraint
  where conrelid = 'public.pet_cuidados'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%vermifugo%';
  if n <> 1 then
    raise exception 'A 0034 espera exatamente 1 check do tipo em pet_cuidados (achou %). Confira o banco antes de aplicar.', n;
  end if;
end
$$;

do $$
declare c text;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.pet_cuidados'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%vermifugo%'
  loop
    execute format('alter table public.pet_cuidados drop constraint %I', c);
  end loop;
end
$$;

alter table public.pet_cuidados
  add constraint pet_cuidados_tipo_check
  check (tipo in ('vacina', 'vermifugo', 'antipulgas', 'banho_tosa', 'consulta', 'racao', 'outro'));

notify pgrst, 'reload schema';

commit;
