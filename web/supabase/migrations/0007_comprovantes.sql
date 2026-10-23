-- ═══════════════════════════════════════════════════════════════
-- Comprovantes — foto ou PDF do recibo, guardado no Storage (bucket PRIVADO) e ligado ao
-- lançamento. Rode depois da 0001–0006. Numa transação; as policies ficam só em storage.objects.
--
-- Modelo de acesso: quem enxerga o lançamento (RLS de `lancamentos`, inclusive a privacidade do
-- que é individual) enxerga o arquivo dele; ninguém mais. O caminho é sempre
--   <household_id>/<lancamento_id>/<uuid>.<jpg|png|webp|pdf>
-- ═══════════════════════════════════════════════════════════════

begin;

alter table public.lancamentos add column anexo_path text;

-- Mesmo mexendo na API direto, um lançamento só consegue apontar para um arquivo da PRÓPRIA família
-- e do PRÓPRIO lançamento (o caminho é checado contra as colunas da linha).
alter table public.lancamentos add constraint lancamentos_anexo_path_ck check (
  anexo_path is null
  or anexo_path ~ (
    '^' || household_id::text || '/' || id::text
    || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|pdf)$'
  )
);

-- Bucket privado, 5 MB, só imagem e PDF (o tamanho e o tipo também são conferidos pelo servidor).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'comprovantes', 'comprovantes', false, 5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
on conflict (id) do nothing;

-- O caminho do arquivo aponta para um lançamento que o usuário enxerga? INVOKER: o select em
-- `lancamentos` passa pelo RLS de quem pergunta (individual do parceiro = "não existe"). O CASE
-- evita erro de cast quando o caminho vem torto.
create or replace function public.pode_usar_comprovante(caminho text)
returns boolean
language sql
stable
set search_path = public
as $$
  select exists (
    select 1
      from public.lancamentos l
     where l.household_id = case
             when (storage.foldername(caminho))[1] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
             then (storage.foldername(caminho))[1]::uuid end
       and l.id = case
             when (storage.foldername(caminho))[2] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
             then (storage.foldername(caminho))[2]::uuid end
  );
$$;

revoke execute on function public.pode_usar_comprovante(text) from public, anon;
grant execute on function public.pode_usar_comprovante(text) to authenticated;

-- SELECT precisa cobrir o arquivo recém-enviado: o Storage faz INSERT ... RETURNING, e sem a leitura
-- o envio falha com "violates row-level security". Não há policy de UPDATE: trocar o comprovante é
-- enviar um arquivo novo e apagar o antigo (sem upsert).
create policy "comprovantes: ler" on storage.objects
  for select to authenticated
  using (bucket_id = 'comprovantes' and public.pode_usar_comprovante(name));

create policy "comprovantes: enviar" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'comprovantes' and public.pode_usar_comprovante(name));

create policy "comprovantes: apagar" on storage.objects
  for delete to authenticated
  using (bucket_id = 'comprovantes' and public.pode_usar_comprovante(name));

commit;
