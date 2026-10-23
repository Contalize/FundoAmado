-- ═══════════════════════════════════════════════════════════════
-- Comprovantes — o envio só aceita o nome no formato exato. Achado da revisão de segurança da 0007:
-- a policy de insert só olhava as duas primeiras pastas, então um membro podia gravar objetos com
-- qualquer nome embaixo do lançamento dele (sem como registrá-los nem limpá-los). Rode depois da 0007.
-- ═══════════════════════════════════════════════════════════════

begin;

drop policy if exists "comprovantes: enviar" on storage.objects;

create policy "comprovantes: enviar" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'comprovantes'
    and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|pdf)$'
    and public.pode_usar_comprovante(name)
  );

commit;
