-- ═══════════════════════════════════════════════════════════════
-- Limites de texto e de datas — rode depois da 0017. Numa transação. Origem: auditoria de 27/10/2026.
--
-- Vários textos livres só tinham limite no HTML (`maxLength`): uma chamada direta à API gravava megabytes numa
-- descrição. Os limites abaixo são GENEROSOS (o maior valor real hoje é 58 caracteres) e o app passa a aplicar os
-- mesmos números com mensagem clara (lib/lancamentos.ts, actions de fixos e provisões).
-- Cada restrição entra como NOT VALID e é validada na hora: se alguma linha existente violasse, a validação
-- falharia e a transação inteira voltaria atrás, sem mudar nada.
-- ═══════════════════════════════════════════════════════════════

begin;

-- ── lançamentos ──────────────────────────────────────────────────
alter table public.lancamentos
  add constraint lancamentos_textos_ck check (
    btrim(descricao) <> '' and char_length(descricao) <= 200
    and (obs is null or char_length(obs) <= 2000)
    and (fornecedor is null or char_length(fornecedor) <= 200)
    and (conta is null or char_length(conta) <= 200)
  ) not valid,
  add constraint lancamentos_datas_ck check (
    data between date '2000-01-01' and date '2100-12-31'
    and (data_pagamento is null or data_pagamento between date '2000-01-01' and date '2100-12-31')
  ) not valid,
  add constraint lancamentos_parcelas_ck check (
    (parcela_num is null or parcela_num between 1 and 48)
    and (parcela_total is null or parcela_total between 1 and 48)
  ) not valid;
alter table public.lancamentos validate constraint lancamentos_textos_ck;
alter table public.lancamentos validate constraint lancamentos_datas_ck;
alter table public.lancamentos validate constraint lancamentos_parcelas_ck;

-- ── cadastros ────────────────────────────────────────────────────
alter table public.categorias
  add constraint categorias_nomes_ck check (
    btrim(nome) <> '' and char_length(nome) <= 80
    and btrim(nivel1) <> '' and char_length(nivel1) <= 60
    and btrim(nivel2) <> '' and char_length(nivel2) <= 60
  ) not valid;
alter table public.categorias validate constraint categorias_nomes_ck;

alter table public.formas_pagamento
  add constraint formas_pagamento_nome_ck check (btrim(nome) <> '' and char_length(nome) <= 60) not valid;
alter table public.formas_pagamento validate constraint formas_pagamento_nome_ck;

-- ── fixos e provisões ────────────────────────────────────────────
alter table public.recorrentes
  add constraint recorrentes_textos_ck check (
    btrim(descricao) <> '' and char_length(descricao) <= 200
    and (conta is null or char_length(conta) <= 200)
  ) not valid;
alter table public.recorrentes validate constraint recorrentes_textos_ck;

alter table public.provisoes
  add constraint provisoes_textos_ck check (
    btrim(descricao) <> '' and char_length(descricao) <= 200
    and (obs is null or char_length(obs) <= 2000)
  ) not valid,
  add constraint provisoes_datas_ck check (
    data_prevista between date '2000-01-01' and date '2100-12-31'
  ) not valid;
alter table public.provisoes validate constraint provisoes_textos_ck;
alter table public.provisoes validate constraint provisoes_datas_ck;

notify pgrst, 'reload schema';

commit;
