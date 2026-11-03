-- ═══════════════════════════════════════════════════════════════
-- Prova do aceite dos Termos de Uso e da Política de Privacidade. Rode depois da 0018. Numa transação.
-- Origem: revisão de segurança de 03/11/2026 (LGPD art. 8º, §2º: cabe a quem trata os dados provar o aceite).
--
--  • O app guarda o aceite nos metadados da conta (user_metadata), que o próprio usuário consegue reescrever pela API
--    de login. Lá ele fica só como atalho para o proxy decidir se mostra a tela de aceite. A PROVA fica aqui: uma linha
--    por pessoa e versão, com a hora do banco, gravada só pela função registrar_aceite. O app não tem insert, update
--    nem delete direto na tabela, então ninguém reescreve nem antedata o aceite.
--  • Por pessoa, não por família: o aceite é de quem usa. Por isso a regra de leitura é auth.uid(), não
--    is_household_member(household_id).
--  • Excluir o usuário apaga as linhas dele (on delete cascade), para não criar mais um bloqueio à exclusão de conta.
-- ═══════════════════════════════════════════════════════════════

begin;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'lancamentos_textos_ck') then
    raise exception 'A 0019 vem depois da 0016, 0017 e 0018. Aplique as anteriores antes.';
  end if;
end
$$;

create table public.termos_aceites (
  user_id uuid not null references auth.users (id) on delete cascade,
  versao text not null check (versao ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  aceito_em timestamptz not null default now(),
  primary key (user_id, versao)
);

alter table public.termos_aceites enable row level security;
create policy "termos_aceites: ver os próprios" on public.termos_aceites
  for select to authenticated using (user_id = auth.uid());

revoke all on public.termos_aceites from public, anon, authenticated;
grant select on public.termos_aceites to authenticated;

create or replace function public.registrar_aceite(p_versao text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then
    raise exception 'Sessão inválida.';
  end if;
  if p_versao is null or p_versao !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    raise exception 'Versão dos termos inválida.';
  end if;
  -- Vale a primeira vez: aceitar de novo a mesma versão não reescreve a hora registrada.
  insert into public.termos_aceites (user_id, versao) values (auth.uid(), p_versao)
  on conflict (user_id, versao) do nothing;
end;
$$;

revoke execute on function public.registrar_aceite(text) from public, anon;
grant execute on function public.registrar_aceite(text) to authenticated;

-- Autoteste: se as permissões não ficarem como o comentário do topo promete, a transação inteira volta atrás.
do $$
begin
  if has_function_privilege('anon', 'public.registrar_aceite(text)', 'EXECUTE') then
    raise exception 'registrar_aceite ficou executável pelo anon.';
  end if;
  if not has_function_privilege('authenticated', 'public.registrar_aceite(text)', 'EXECUTE') then
    raise exception 'registrar_aceite não ficou executável pelo authenticated.';
  end if;
  if has_table_privilege('authenticated', 'public.termos_aceites', 'INSERT,UPDATE,DELETE,TRUNCATE')
     or has_table_privilege('anon', 'public.termos_aceites', 'SELECT,INSERT,UPDATE,DELETE') then
    raise exception 'termos_aceites ficou com escrita direta (ou leitura pelo anon).';
  end if;
end
$$;

notify pgrst, 'reload schema';

commit;
