# Levantamento de melhoria contínua — 18–19/11/2026

Pedido: passar área por área procurando bug, erro, melhoria e o que deixa o app mais profissional e eficiente.

## Como foi feito

- **Coordenação:** uma sessão coordenadora dividiu o trabalho em 6 áreas e reuniu os resultados. O "modo de equipes" experimental não estava ligado nesta sessão, então a divisão foi feita com subagentes.
- **Áreas (todas somente leitura):** interface, lógica de negócio, segurança e banco, testes e qualidade, performance e infra, navegador real.
  - O agente de navegador usou o Playwright (Chromium), porque a extensão Claude in Chrome não estava conectada.
  - Os bugs de lógica marcados "provado" foram reproduzidos com script. As provas estão no scratchpad da sessão.
- **Verificadores automáticos:** Supabase Advisors (segurança e performance) no projeto de teste, que tem o mesmo schema do real, e `npm audit`.
- **Linha de base em 18/11:** `npm run check` verde (tsc, eslint sem avisos, 922 testes em 64 arquivos).

### Situação encontrada durante o levantamento

Outra sessão do Claude (`…-da`), aberta na mesma pasta quase ao mesmo tempo, deixou **42 arquivos alterados sem commit** e a migração nova `0032_ajustes_seguranca_e_auditoria.sql` (não aplicada). Foram feitos em 18/11 entre 19h17 e 19h25 e em 19/11 às 10h13.

Ela corrigiu parte do que este levantamento achou. A coluna **Status** de cada tabela diz o que essa alteração já cobre:

- **WIP ✔:** corrigido na alteração sem commit;
- **WIP ½:** corrigido em parte;
- **aberto:** ainda não foi corrigido.

Nada da alteração da outra sessão foi revisado ou testado por esta sessão.

Legenda das outras colunas:

- **Sev:** A = alto, M = médio, B = baixo.
- **Dec.:** "sim" quando a correção muda comportamento de produto ou exige migração SQL.
- **Esf.:** P = menos de 30 min, M = menos de 2 h, G = mais que isso.

---

## 1. O que corrigir primeiro (sem decisão sua)

Bugs com dinheiro ou dados errados, correção pequena e prova no código:

| # | Achado | Por que primeiro |
|---|---|---|
| 1 | LOG-05 | "Marcar todas como pagas" no Extrato também paga as compras do cartão. A fatura some do Início e o `pagar_fatura` depois diz "nada a pagar": o saldo da conta nunca desce. |
| 2 | LOG-02 | "500 g Café 18,90" vira R$ 9.450,00 no fechamento do Mercado (500 × preço). |
| 3 | LOG-03, LOG-01, LOG-11 | O cupom NFC-e é lido sem o valor da nota, arquiva itens que nem foram ao carrinho e pode gerar o mesmo gasto duas vezes. |
| 4 | LOG-04 | Fixos e salário com vencimento nos dias 1 a 7 não entram sozinhos na semana anterior. O de dia 1 só entra se o app abrir no próprio dia 1. |
| 5 | LOG-08 | Débito automático lançado antes do vencimento fica "A Pagar" para sempre e aparece como atrasado. |
| 6 | LOG-10 | Editar uma conta e tocar "Já paguei" grava o vencimento antigo como data de pagamento, que pode ser uma data futura. |
| 7 | LOG-12 | A projeção "Já comprometido" conta em dobro o fixo lançado à mão. |
| 8 | UI-05 | Digitar "farmacia" sem acento oferece criar uma categoria duplicada de "Farmácia". |
| 9 | UI-14 | "Lançar conta a pagar" abre o formulário em "Já paguei". |
| 10 | PERF-01, PERF-02 | O Mercado recarrega a tela inteira a cada 15 s. O Extrato baixa 66 kB (gzip) só para um envio de comprovante que quase nunca acontece. |

---

## 2. Lógica de negócio (LOG)

| ID | Sev | O que está errado | Onde | Status | Dec. | Esf. |
|---|---|---|---|---|---|---|
| LOG-01 | A | O cupom arquiva **todos** os itens abertos como comprados, inclusive os que não foram ao carrinho, e soma tudo na despensa. O Desfazer não devolve a lista. | `compras/actions.ts:795` | WIP ½: grava o gasto antes, mas ainda arquiva todos os abertos | não | M |
| LOG-02 | A | `multiplicadorQuantidade` trata "500 g" e "350 ml" como 500 e 350 unidades. **Provado.** | `lib/compras.ts:153` | aberto | não | P |
| LOG-03 | A | O QR v2 não traz `vNF` e, no v1, o `vNF` da URL é ignorado. Nos dois casos o gasto vira a soma dos preços da lista (incompleta). **Provado.** | `lib/cupom.ts:120`, `compras/actions.ts:897` | aberto | não | P |
| LOG-04 | A | A janela de 7 dias só olha o vencimento do mês corrente, então os fixos dos dias 1 a 7 não entram no fim do mês anterior. **Provado.** | `lib/fixos.ts:78`, `receitas-fixas-actions.ts:120` | aberto | não | M |
| LOG-05 | A | `pagar()` e o lote pagam as compras de cartão uma a uma (não filtra `cartao_id`). | `lancamentos/actions.ts:410` | aberto | não | P |
| LOG-06 | A | O atalho "+" diverge do formulário em 7 pontos. Os principais: abre em "casal"; com Crédito grava "Pago", sem cartão nem fatura; aceita Crédito em receita; adivinha a categoria e o valor sem mostrar. | `rapido-actions.ts:60`, `FabAcoesRapidas.tsx:53` | aberto | **sim** | M |
| LOG-07 | M | Qualquer gasto da mesma categoria e com o mesmo valor "cobre" o fixo (Farmácia 100 cobre Academia 100). **Provado.** | `lib/fixos.ts:51` | aberto | **sim** | P |
| LOG-08 | M | Débito automático lançado antes do vencimento nunca vira "Pago". | `lib/lancamentos.ts:94`, `orcamento/actions.ts:285` | aberto | não | P |
| LOG-09 | M | A competência da 1ª parcela é sempre o dia 1 do mês seguinte. A mesma compra à vista fica no mês da compra. **Provado.** | `lib/lancamentos.ts:42` | corrigido em 10/12 (D3: data da compra) | **sim** | P |
| LOG-10 | M | Editar e marcar "Já paguei" grava o vencimento antigo como data de pagamento. | `lancamentos/actions.ts:264` | aberto | não | P |
| LOG-11 | M | O mesmo cupom pode virar dois gastos: a chave fica só na `obs`. Usar `import_chave` (já tem índice único). | `compras/actions.ts:902` | aberto | não | P |
| LOG-12 | M | A projeção desconta o fixo só por `recorrente_id`, enquanto a Sobra usa `fixosJaCobertos`, e assim conta em dobro. **Provado.** | `lib/projecao.ts:118` | aberto | não | P |
| LOG-13 | M | Mudar o dia de vencimento do cartão deixa as parcelas futuras no dia antigo, e o mês passa a ter duas "faturas". | `conta/cartoes-actions.ts:56` | aberto | **sim** | M |
| LOG-14 | M | Erros do banco engolidos: na leitura do atalho, em `removerComprovante`, na `ultima_competencia` e no primeiro acesso, que pode duplicar fixos. | vários | WIP ½: Desfazer do "+" corrigido | não | P |
| LOG-15 | B | Trocar ou anexar o cartão na edição não recalcula o vencimento da fatura. | `lancamentos/actions.ts:248` | aberto (o WIP validou o cartão, mas não o vencimento) | não | P |
| LOG-16 | B | Código morto que diverge do vivo: `criarLancamentoRapido`, `fecharCompra` (soma sem a quantidade) e `calcularRateio`. | `lancamentos/actions.ts:539`, `compras/actions.ts:433`, `lib/lancamentos.ts:6` | WIP ½: `criarLancamentoRapido` removido | não | P |
| LOG-17 | B | O aporte sugerido da meta sai 1 centavo a mais (arredondamento em float). **Provado.** | `lib/metas.ts:26` | aberto | não | P |
| LOG-18 | B | Total pequeno em muitas parcelas deixa a última negativa (R$ 0,05 em 10x). **Provado.** | `lib/lancamentos.ts:34` | aberto | não | P |
| LOG-19 | B | Soma em float (0,1 + 0,2 = 0,30000000000000004). **Provado.** | `lib/vencimentos.ts:12` | aberto | não | P |
| LOG-20 | B | O texto livre pega o último número como valor ("Luz 120 dia 5" vira R$ 5). **Provado.** | `lib/lancamentos.ts:194` | aberto | não | P |
| LOG-21 | B | Três regras diferentes para "é Crédito?"; "Cartao de credito", sem acento, falha. | 5 arquivos | aberto | não | P |
| LOG-22 | B | `dataNaFaixa` aceita 30/02. **Provado.** | `lib/lancamentos.ts:283` | aberto | não | P |
| LOG-23 | B | `numero("1.250")` dá 1,25. Com centavos ("1.250,90") já funciona. **Provado.** | `lib/form.ts:6` | aberto (o WIP passou a usar `numero()` em mais campos, o que melhorou "1.250,90") | não | P |
| LOG-24 | B | `update` ou `delete` sem `.select()` devolve "salvo" com 0 linhas; ids sem `ehUuid` em projetos e metas. | projetos, orçamento, cartões | aberto | não | M |
| LOG-25 | B | `faturasAteData` e `historicoDosFixos` não paginam (corte silencioso em 1000 linhas). | `lib/consulta.ts:72` | aberto | não | P |

**Sólido (não mexer):** datas de cartão (29 a 31, fevereiro, virada de ano), `hojeSP` em todo lugar, centavos inteiros na Divisão, idempotência dos fixos, marcar pago e desfazer, exclusão e restauração, importação de extrato, `pagar_fatura` atômico, escopo `household_id` em todas as actions.

---

## 3. Interface e UX (UI)

| ID | Sev | O que está errado | Onde | Status | Dec. | Esf. |
|---|---|---|---|---|---|---|
| UI-01 | A | 17 chamadas de action sem `chamarAction`. Sem sinal, o Desfazer derruba a página; com erro no servidor, nada avisa. | FAB, Mercado, LancamentoActions, LinhaCadastro, InviteCard | WIP ½: faltam `LinhaCadastro.tsx:80` e `InviteCard.tsx:16` | não | M |
| UI-02 | A | Os avisos duram 4 s, mas o Desfazer promete 7 s e o servidor aceita por 2 min. Erro também some. | `Avisos.tsx:7` | WIP ½: voltou para 7 s; erro ainda some, sem pausa ao tocar | não | P |
| UI-03 | A | O "+" abre em "De todos (dividido)"; o formulário completo abre em "eu" (D6). | `FabAcoesRapidas.tsx:53` | aberto | **sim** | P |
| UI-04 | A | Excluir em Casa, Casal e Despensa e o "Só limpar" do Mercado agem com um toque, sem confirmação. | casa, casal, despensa, compras | WIP ✔ | não | P |
| UI-05 | A | A busca de categoria diferencia acento e oferece criar uma duplicata. | `CategoriaPicker.tsx:44` | aberto | não | P |
| UI-06 | A | 8 variáveis CSS inexistentes, então caixas aparecem sem borda nem fundo e cores saem fora da paleta. | Análises, Regime, simuladores, LancamentoForm, AbaMetas | WIP ½: 6 apelidos no `globals.css`; faltam `--brand` (teal fixo) e `--line` | não | P |
| UI-07 | A | Campos com fonte menor que 16 px fazem o iPhone dar zoom (preço no Mercado, NFC-e, leitor). | `ItemDaLista.tsx:158`, `FinalizarCompraModal.tsx:159`, `BarcodeScannerModal.tsx` | WIP ½: só o leitor | não | P |
| UI-08 | M | `style` inline derruba os alvos de toque para 32 a 38 px no Mercado e no Regime de bens. | Mercado, Regime | WIP ½: lixeira da despensa | não | P |
| UI-09 | M | Formulário com `useActionState` sem `onReset` apaga o que foi digitado quando dá erro. | Onboarding, PrimeiroAcesso, ContaForms | WIP ✔ | não | P |
| UI-10 | M | Gerar o convite esconde o botão "Copiar"; o campo do código não desliga a autocorreção. | `convites/page.tsx:77`, `OnboardingForm.tsx:120` | aberto | não | P |
| UI-11 | M | O mesmo escopo tem pelo menos 8 nomes ("De todos", "Da família", "Casal", "Só meu", "Só eu"…). | 8 arquivos | aberto | **sim** | P |
| UI-12 | M | A mesma tela se chama "Finanças", "Extrato" e "Lançamentos". | TabBar, AbasExtrato, page | aberto | **sim** | P |
| UI-13 | M | A regex de imóvel casa "casa" dentro de "Casamento", e o projeto ganha simulador de financiamento. | `projetos/[id]/page.tsx:294` | aberto (o rótulo da aba já mostra "Viagem") | não | P |
| UI-14 | M | "+ Lançar conta a pagar" abre em "Já paguei". | `pagar-receber/page.tsx:166` | aberto | não | P |
| UI-15 | M | Trocar de mês não mostra que está carregando, e dois toques rápidos repetem mês + 1. | `MonthSelector.tsx:138` | aberto | não | M |
| UI-16 | M | "Conta, família e privacidade" não tem link para Privacidade nem Termos. | `conta/page.tsx` | WIP ½: Privacidade entrou; Termos não | não | P |
| UI-17 | M | O microfone não reage sem suporte; "Parar" não para. | `BotaoMicrofone.tsx` | WIP ✔ (e o `Permissions-Policy` bloqueava o microfone: corrigido) | não | P |
| UI-18 | M | O leitor de código é `div role=dialog`: o foco não entra e o fundo não fica inerte. | `BarcodeScannerModal.tsx:181` | WIP ½: Esc fecha | não | M |
| UI-19 | M | Arrastar na despensa zera o estoque sem checar o deslocamento vertical. | `PainelDespensa.tsx:121` | aberto | não | P |
| UI-20 | M | Novo e Editar lançamento ignoram erro de leitura e abrem sem categorias. | `novo/page.tsx:24`, `editar/page.tsx:29` | aberto | não | P |
| UI-21 | M | A página de erro usa emoji; "Sessão inválida." não diz o que fazer. | `error.tsx`, 18 actions | aberto | não | P |
| UI-22 | M | Lista vazia esconde "Nova tarefa", "Novo projeto" etc. num `<details>` fechado. | tarefas, projetos | aberto | não | P |
| UI-23 | M | Estados vazios com 3 marcações diferentes; emojis lidos pelo VoiceOver. | 6 telas | aberto | não | M |
| UI-24 | M | Três aparências para "selecionado"; a regra `.chip:has(input:checked)` foi copiada 3 vezes e falta nos Filtros do Extrato. | Extrato, Análises, Casa, Casal, Mercado | aberto | não | P |
| UI-25 | M | Despesa/Receita e Eu/Família sem `aria-pressed` nem `role=group`. | `LancamentoForm.tsx:343` | aberto | não | P |
| UI-26 | M | 6 pílulas de aba numa faixa de 362 px: a ativa fica fora da vista. | `AbasExtrato.tsx`, `globals.css:1499` | aberto | não | P |
| UI-27 | M | Análises: o número grande é o mês inteiro, mas a frase compara só até hoje. | `analises/page.tsx:206` | aberto | não | P |
| UI-28 | M | "Desfazer" no fixo novo quer dizer "pular este mês". | `dashboard/page.tsx:448` | aberto | não | P |
| UI-29 | M | Estourado ou vencido indicado só pela cor vermelha (fere a regra Ψ8). | orçamento, casa, despensa, projetos | aberto | não | P |
| UI-30 | M | 10 campos sem rótulo acessível em Casa e Casal. | casa, casal | aberto | não | P |
| UI-31 | B | `ActionButton` com `confirmMsg` descarta o `ariaLabel`. | `ActionButton.tsx:80` | aberto | não | P |
| UI-32 | B | Os botões do Extrato têm o mesmo nome em todas as linhas ("Marcar pago" 30 vezes). | `LancamentoActions.tsx:104` | aberto | não | P |
| UI-33 | B | O menu "⋯" não fecha ao tocar fora; vários menus podem ficar abertos ao mesmo tempo. | `LancamentoActions.tsx:120` | aberto | não | P |
| UI-34 | B | Início: "Contas fixas" vem antes de "Vencimentos"; "e mais N" parece link e não é. | `dashboard/page.tsx:763` | aberto | **sim** | P |
| UI-35 | B | "Nova tarefa" com 7 campos no mesmo nível; a aba "Fornecedores" na verdade mostra cotações. | `TarefaCampos.tsx`, `projetos/[id]` | aberto | não | P |
| UI-36 | B | Telas de 09 e 10/11 fora da régua visual: textos de 10 e 11 px, Title Case, "(s)". | 6 arquivos | aberto | não | M |
| UI-37 | B | O chip "Quem pagou" copiado em 2 lugares com cores diferentes. | LancamentoForm, FinalizarCompraModal | aberto | não | P |
| UI-38 | B | Totais do Extrato a partir de R$ 10.000 podem quebrar no meio dos dígitos a 390 px. | `globals.css:1879` | aberto | não | P |
| UI-39 | B | Frases mal montadas: "Gasto ·  lançado", "Salário em Salário recebido". | `FabAcoesRapidas.tsx:99`, `lib/metas.ts:39` | aberto | não | P |

**Padrões repetidos que valem corrigir de uma vez:**
1. Actions chamadas sem `chamarAction`.
2. Estilo fora do sistema: 588 `style` inline, tokens inexistentes, alvos e fontes pequenos.
3. Vocabulário: uma tabela única de termos.
4. Ações destrutivas sem confirmação.
5. Formulários sem `onReset` e campos sem `id`/`htmlFor`.

**Sólido (não mexer):** `chamarAction` com `unstable_rethrow`, `ConfirmButton` em `<dialog>`, `ActionForm` com `fieldset disabled`, skip-link e foco visível, máscara de moeda, `hojeSP` sem hydration mismatch, `GraficoMeses` com tabela para leitor de tela.

---

## 4. Segurança e banco (SEG)

| ID | Sev | O que está errado | Onde | Status | Dec. | Esf. |
|---|---|---|---|---|---|---|
| SEG-01 | A | O `login` do GAS legado aceita tentativas sem limite (SHA-256 de uma rodada, web app aberto a qualquer pessoa, roda como o dono). Também: `sendMonthlyReport` e `sendWeeklySummary` sem `requireAuthorized_`, e `lucide@latest` sem `integrity`. | `Código.gs:187`, `appsscript.json` | aberto | **sim** (limitar tentativas ou desligar o legado) | P |
| SEG-02 | M | O mesmo problema do LOG-01, visto pela integridade do dinheiro e da lista. | `compras/actions.ts:794` | WIP ½ | não | M |
| SEG-03 | M | Login, cadastro e recuperação sem CAPTCHA; os limites por IP contam o IP da Vercel, e não o de quem tenta. | `(auth)/actions.ts:44` | aberto | **sim** (painel) | M |
| SEG-04 | B | `products_global_cache`: tabela global, gravável por qualquer conta e sem uso no app. | `0023:25` | aberto | **sim** (migração) | P |
| SEG-05 | B | A 0031 nasceu sem auditoria, e o check de `descricao` não tem `btrim`. | `0031:34` | WIP ½: a 0032 liga a auditoria; o `btrim` ficou de fora | **sim** | P |
| SEG-06 | B | `can_see_lista` com `search_path` sem `pg_temp`. | `0030:42` | WIP ✔ (na 0032, não aplicada) | **sim** | P |
| SEG-07 | B | A CSP em modo report não tem `report-uri`, então ninguém recebe as violações. | `next.config.ts` | aberto | não | P |
| SEG-08 | B | Open Food Facts sem cache nem limite por pessoa. Não há SSRF e o timeout de 4 s está ok. | `produto-actions.ts:15` | aberto | não | P |
| SEG-09 | B | O `upsert` em `products_catalog` tenta atualizar colunas sem grant e falha calado (42501). | `compras/actions.ts:844` | aberto | não | P |
| SEG-10 | B | Actions de projetos e tarefas sem `ehUuid` nem limite de texto. | projetos, tarefas | aberto | não | P |
| SEG-11 | B | Convite vale 7 dias, sem limite de tentativas nem e-mail. | `0006` | aberto | **sim** | P |
| SEG-12 | B | LGPD: o e-mail de privacidade ainda é marcador e não existe "excluir minha conta". | `lib/termos.ts:16` | aberto | **sim** | M/G |
| SEG-13 | B | `docs/SEGURANCA.md` está desatualizado (0016 a 0019 aparecem como não aplicadas; faltam 0020 a 0032). | `docs/SEGURANCA.md` | aberto | não | P |
| SEG-14 | M | Next 16.4.3 com 2 vulnerabilidades moderadas (`'use cache'`/`unstable_cache`). O app não usa esses recursos, então não é explorável aqui. | `package.json` | WIP ✔ (16.4.6) | não | P |
| SEG-15 | B | Supabase Advisor: proteção contra senha vazada desligada. | painel Auth | aberto | **sim** (painel) | P |

O Advisor também lista 9 funções `security definer` que um usuário logado pode chamar. São as RPCs do app (convite, criar família, saldo) e as auxiliares de RLS, que só respondem sobre o próprio usuário: é o esperado.

**Sólido:**
- RLS nas 35 tabelas, com `is_household_member`, `can_see_resp` ou `can_see_lista`.
- Referências entre famílias fechadas por FK composta ou gatilho.
- Funções definer com `search_path`, checagem de `auth.uid()` e EXECUTE revogado de `anon`.
- Todas as 27 actions com `getHouseholdContext` e `household_id`.
- `getClaims`, cookie de recuperação com HMAC, CSV com escape de fórmula, comprovantes em 3 camadas.
- Nenhum segredo no código.

---

## 5. Performance e infra (PERF)

| ID | Sev | O que está errado | Ganho | Status | Dec. | Esf. |
|---|---|---|---|---|---|---|
| PERF-01 | A | O Mercado faz `router.refresh()` a cada 15 s mesmo com o Realtime ligado, e mais um a cada evento, sem debounce. | cerca de 240 renderizações a menos por hora com a lista aberta | aberto | não | P |
| PERF-02 | A | O supabase-js inteiro entra no JS do Extrato e do A pagar e receber só por causa do comprovante. | −66 kB gz por tela | aberto | não | P |
| PERF-03 | M | Usuários no Brasil, servidor e banco na Virgínia. | −100 a −130 ms por requisição | aberto | **sim** (migrar para sa-east-1 quando houver uso real) | G |
| PERF-04 | M | `getHouseholdContext` faz 2 consultas em série; 3 telas reconsultam `parte_pct`. | 1 ida ao banco a menos por página e por action | aberto | não | P |
| PERF-05 | M | O Mercado faz 4 idas em série e relê `listas_compras`. | de 4 para 2 | aberto | não | M |
| PERF-06 | M | `FixosSozinhos` dispara 2 actions, que o Next executa em fila no cliente. | 1 ida de rede a menos ao abrir o app | aberto | não | P |
| PERF-07 | M | `staleTimes.dynamic` = 0: voltar para uma aba refaz tudo. | navegação instantânea por 30 s | aberto | **sim** (a mudança do parceiro pode levar até 30 s para aparecer) | P |
| PERF-08 | M | `contas_com_saldo()` varre todas as contas do banco e `transferencias` sem índice. | escala com o número de famílias | aberto | **sim** (migração) | P |
| PERF-09 | M | O acumulado da Divisão e dos projetos é somado linha a linha no JS. | cresce sem limite | aberto | **sim** | M |
| PERF-10 | M | `can_see_resp` roda uma vez por linha nas policies. | medir com EXPLAIN antes | aberto | **sim** | G |
| PERF-11 | B | O Início consulta projetos, metas, tarefas e pets mesmo com o módulo oculto. | até 5 consultas a menos | aberto (o WIP **acrescentou** uma consulta de pets) | não | P |
| PERF-12 a 16 | B | `await` em série que caberiam no lote: Extrato (mês anterior), Início, lançar no cartão, "Repetir", Pets. | 1 ida a menos em cada | aberto | não | P |
| PERF-17 | B | O `.wasm` do leitor (925 KiB) é servido sem cache longo. | evita baixar de novo no mercado | aberto | não | P |
| PERF-18 | B | O FAB e o leitor entram no JS de todas as telas. | −10 a −15 kB gz | aberto | não | M |
| PERF-19 | B | Consultas cujo resultado já está contido em outra do mesmo lote. | 1 a 2 consultas a menos | aberto | não | M |
| PERF-20 | B | "Em aberto até X" sem índice. | cresce com o histórico | aberto | **sim** (migração) | P |
| PERF-21 | B | `wedding_guests` na publicação do Realtime sem ninguém ouvindo. | pequeno | aberto | **sim** | P |

**Sólido:**
- `Promise.all` em quase todas as páginas e `cache()` no contexto.
- `getClaims` no proxy, com matcher restrito; páginas públicas pré-renderizadas.
- O ZXing só carrega quando necessário, com `.wasm` próprio.
- `lucide-react` otimizado; fonte com um arquivo só.
- `todasAsLinhas` contra o corte de 1000 linhas.
- RLS initplan resolvido (0027); `consultarCodigoBarras` já removido.

Advisor (FKs sem índice, índices "sem uso"): com o volume atual não pesa. Não apagar índices sem uso real.

---

## 6. Testes e qualidade (QUA)

**Medido em 19/11, com o WIP:** `npm run check` verde, com 927 testes.

- **Cobertura (v8):** 92% em `src/lib` e 70,8% somando lib, actions e routes. 17 arquivos de actions e lib estão com 0%.
- **Relógio e fuso:** a suíte passa em UTC, Tóquio e São Paulo, e também em 31/12 às 23h30. Com o relógio em 15/06/2027, 6 testes quebram.
- **Limpo, conferido:** nenhum `as any`, `@ts-ignore`, `eslint-disable`, TODO ou `shortcut:`. Nenhum lixo versionado no git.

| ID | Sev | O que está errado | Onde | Dec. | Esf. |
|---|---|---|---|---|---|
| QUA-01 | A | Sem CI: nada roda `check` ou `build` antes de publicar, e o deploy é feito pela CLI. | `.github/workflows` não existe | **sim** (bloquear o deploy?) | M |
| QUA-02 | A | `ANCORA = "2027-06-12"` sem relógio fixo: 6 testes quebram a partir de 12/06/2027. | `projetos/actions.test.ts:313` | não | P |
| QUA-03 | A | Cartões e `pagarFatura` sem teste; a regex aceita "2026-13-40". | `conta/cartoes-actions.ts` (0%) | não | M |
| QUA-04 | A | A transferência entre contas não tem nenhum teste. | `transferencia-actions.ts` (0%) | não | M |
| QUA-05 | A | Client do Supabase sem tipos gerados: um nome de coluna errado só aparece em produção (170 `.returns<T>()`). | `lib/supabase/*` | **sim** | G |
| QUA-06 | M | O cupom ignora o resultado do arquivamento e não tem compensação nem proteção contra duplo envio. | `compras/actions.ts:867` | não | P |
| QUA-07 | M | `listaId` informado e não encontrado cai na primeira lista e arquiva itens dela. | `compras/actions.ts:784` | não | P |
| QUA-08 | M | Item repetido na compra: a despensa sobrescreve em vez de somar. | `compras/actions.ts:603`, `:913` | não | P |
| QUA-09 | M | O bloco "abastecer despensa e catálogo" está copiado em 2 actions; o cupom faz `await` em fila. | `compras/actions.ts` | não | M |
| QUA-10 | M | O atalho "+" grava sem `validarLancamento` (sem teto nem arredondamento). | `rapido-actions.ts` (0%) | não | M |
| QUA-11 | M | `faturasAteData` e `diasNoVermelhoPorConta` sem teste. | `lib/consulta.ts` (42%) | não | M |
| QUA-12 | M | `editarConta` (acerto de saldo, cheque especial) sem teste. | `contas-actions.ts` (0%) | não | M |
| QUA-13 | M | Entrar por convite sem teste; o aceite dos termos e o nome são gravados antes de validar o código. | `onboarding/actions.ts:42`, `convite-actions.ts` | não | P |
| QUA-14 | M | O teste manual de RLS cobre 12 das 35 tabelas. | `verificacoes/teste_rls_dois_usuarios.sql` | **sim** (precisa do Docker) | M |
| QUA-15 | M | Teste de tempo instável: falhou em 2 de 9 rodadas; o título diz < 10 ms e o código confere < 25 ms. | `lib/stress.test.ts:252` | não | P |
| QUA-16 | M | Os testes de `hojeSP` e `periodoAtual` não conseguem falhar: "21h em Brasília" não é testado. | `lib/periodo.test.ts:18` | não | P |
| QUA-17 | M | Validação de data ISO em 8 lugares, com 3 regras; tarefas, casal e fatura aceitam 30/02. | 8 arquivos | não | P |
| QUA-18 | M | "É Crédito?" em 7 lugares, com 2 regras (o mesmo problema do LOG-21); a validação do cartão está duplicada. | lancamentos, receitas fixas, form, compras | não | P |
| QUA-19 | M | 4 parsers de número BR que discordam: "1.250" vira 1,25 no formulário e 1250 no "+". | `lib/form.ts`, `importar.ts`, `interpretarTextoLivre` | **sim** → adotado "1.250" = 1250 (convenção BR, confirmada pelo NAV-01) | M |
| QUA-20 | M | Duas `diasRestantesNoMes` com regras diferentes. | `baldes.ts:79`, `projecao.ts:127` | não | P |
| QUA-21 | M | O vencimento do fixo reescrito à mão em vez de `vencimentoDoFixo`. | `orcamento/actions.ts:268` | não | P |
| QUA-22 | M | Arredondamento de dinheiro reescrito 12 vezes, com nomes que se contradizem (`emCentavos` devolve reais). | 12 arquivos | não | M |
| QUA-23 | B | A regra "valor finito > 0 com teto" repetida cerca de 11 vezes, com 2 tetos (1e10 e 1e9). | vários | não | P |
| QUA-24 | B | Soma de dias em data ISO implementada 4 vezes. | casa, pets, `periodo.ts` | não | P |
| QUA-25 | M | Cada teste de action monta seu próprio mock do Supabase (60 a 80 linhas), por isso 17 actions ficaram sem teste. | 10 testes com `new Proxy` | não | M |
| QUA-26 | M | Arquivos grandes: Início com 1122 linhas e cerca de 150 de conta de dinheiro sem teste; `compras/actions.ts` com 14 actions. | 8 arquivos | **sim** | G |
| QUA-27 | B | Totais do Início e do Orçamento somados em float. | `dashboard/page.tsx`, `orcamento/page.tsx` | não | P |
| QUA-28 | M | Mais 8 arquivos de actions com 0%: `trocarSenha`, distribuir orçamento, excluir categoria ou forma. | 8 arquivos | não | G |
| QUA-29 | B | Código morto: `calcularRateio`, `fecharCompra`, `adicionarItem`, `LeitorCupom.tsx`, `formatarMoedaInput`, `valorParaenvio`, `CATEGORIAS_VIAGEM`. | vários | não | P |
| QUA-30 | B | `await (await import("@/lib/household"))` sem motivo; 10 arquivos sem `comContexto`. | `compras/actions.ts:647` | não | P |
| QUA-31 | B | Valor acima do teto recebe a mensagem "Informe um valor maior que zero". | `lib/lancamentos.ts:305` (WIP) | não | P |
| QUA-32 | B | A máscara de moeda não tem teste. | `lib/moeda.ts` (0%) | não | P |
| QUA-33 | M | Produção publicada com Next 16.4.3 (2 vulnerabilidades moderadas); o ambiente de dev tem 2 críticas no `tinypool`, que vem do vitest 3. | `package.json` | **sim** (vitest 5) | P |
| QUA-34 | B | Dependências atrasadas, eslint 9 sem suporte, sem `engines.node`. | `package.json` | **sim** | P |
| QUA-35 | B | A raiz declara `@supabase/*` sem usar; o lint da raiz falha (2 erros); o Jest cobre 2 funções do GAS. | `package.json` da raiz | **sim** | P |
| QUA-36 | B | Finais de linha misturados (5 migrações com CRLF): é a origem do ruído de `\r` no `db diff`. | falta `.gitattributes` | **sim** | P |

## 7. Navegador real (NAV)

O teste foi feito em 390 px, com as telas principais também em 1280 px, no banco de **teste** com o usuário `teste-a`.

- **Quando:** em 18/11 no Next 16.4.3; em 19/11 no 16.4.6, já com o WIP.
- **Console e rede:** console sem nenhum erro ou aviso, e nenhuma resposta 4xx ou 5xx.
- **Dados de teste:** todos os dados criados pelo teste levam o prefixo "NAV".
- **Sumiram no servidor novo:** a falha ao criar a lista do Mercado, a ausência de "Receitas fixas" e a diferença de valor por dia entre Início e Planejar.

| ID | Sev | O que acontece | Onde | Dec. |
|---|---|---|---|---|
| NAV-01 | A | Digitar "5.000" no limite do cartão grava **R$ 5,00**; "25.000" no orçamento do projeto grava R$ 25,00. Todos os campos de dinheiro com `type=number` têm o problema. | /cartoes, /projetos, /conta/contas, /orcamento | não |
| NAV-02 | A | A máscara do formulário completo enche pelos centavos ("100" vira 1,00); no "+", "100" vale R$ 100. | /lancamentos/novo × "+" | **sim** |
| NAV-03 | A | O "+" grava "Padaria", "Uber" e "café" na última categoria usada (Lazer), sem perguntar. | `rapido-actions.ts` | **sim** (parte do LOG-06) |
| NAV-04 | A | Para quem mora só, não existe campo Projeto no lançamento: o projeto nasce "da casa" e o lançamento "só meu". | LancamentoForm, /projetos/[id] | **sim** |
| NAV-05 | M | O fluxo de caixa não soma o fixo do mês já vencido e ainda não lançado, embora a tela diga que soma. | /lancamentos/fluxo-de-caixa | não |
| NAV-06 | M | A 1ª parcela no crédito perde a data da compra (vira 01/12) e sai do "gasto até hoje" (o mesmo problema do LOG-09). | criar e editar parcelado | **sim** |
| NAV-07 | M | O menu "⋯" do último lançamento abre atrás da barra inferior, e "Excluir" não pode ser tocado. | /lancamentos, 390 px | não |
| NAV-08 | M | Excluir uma parcela não pergunta se é só esta ou a compra inteira. | /lancamentos | **sim** |
| NAV-09 | M | A receita fixa criada hoje só vira "a receber" amanhã, porque a rotina do dia já rodou. | `FixosSozinhos` | não |
| NAV-10 | M | Em 390 px, o formulário de item da Casa passa da borda do card. | /casa | não |
| NAV-11 | M | Salvar leva de 4 a 13 s em modo dev (criar projeto, 7 s; item do Mercado, até 13 s), e vários botões só ficam desabilitados, sem trocar o texto. | geral | não (medir em produção) |
| NAV-12 | B | O botão do "+" mostra "Lançar R$ 5000" e "Registrar R$ 12,5", sem formatação. | "+" | não |
| NAV-13 | B | Editar a parcela e tocar "Já paguei" grava o vencimento futuro como data de pagamento (o mesmo problema do LOG-10). | editar | não |
| NAV-14 | B | Plurais com "(s)" e errados: "As outras 1 parcelas", "0 item(ns)". | Início, Planejar, formulário | não |
| NAV-15 | B | Com saldo negativo, o "-" fica sozinho numa linha nos totais do Extrato. | /lancamentos, 390 px | não |
| NAV-16 | B | Quem mora só vê "Espaço do Casal"; os convites mostram "Membros 1 de 2". | /casal, /casa, /convites | **sim** |
| NAV-17 | B | O rótulo do gráfico de 6 meses mostra só a despesa sobre a barra da receita. | Início | não |
| NAV-18 | B | "Lançar gasto do pet" abre sem a categoria Pets; a receita fixa não tem editar e oferece CDB, FII e Poupança como categoria. | /pets, /orcamento | não |
| NAV-19 | B | Todo erro que não é P0001 é escondido e não fica registrado no log do servidor. | `lib/erros.ts` | não |
| NAV-20 | B | Valor "0" esvazia o campo e mostra a mensagem genérica do navegador. | formulário | não |
| NAV-21 | B | O CSV do histórico vem com colunas técnicas (`ator_id`, JSON de antes e depois). | /conta/historico/exportar | **sim** |
| NAV-22 | B | O título da aba não bate com o h1 (Regime de bens; Análises, Divisão e Importar com h1 "Extrato"). | vários | não |

**Não testado:**
- cadastro, recuperação de senha e confirmação por e-mail;
- importar com arquivo;
- câmera e microfone: cupom, bipe e voz;
- convite e Divisão com 2 pessoas;
- transferência, porque só havia 1 conta;
- confirmar o pagamento da fatura.

---

## 8. Decisões que são suas

| # | Decisão | Achados | Opções |
|---|---|---|---|
| D1 | Escopo padrão do atalho "+" | UI-03, LOG-06a | "eu" (igual ao formulário, D6) ou manter "casal" |
| D2 | Atalho "+" com Crédito | LOG-06b,c | recusar e mandar para o formulário completo, ou gravar já na fatura |
| D3 | Competência da 1ª parcela | LOG-09 | data da compra, ou mês da fatura, para à vista e parcelado iguais. **Decidido em 10/12: data da compra**; as parcelas já gravadas não mudam |
| D4 | Quando um gasto solto "cobre" um fixo | LOG-07 | exigir a mesma descrição, ou categoria + valor + forma |
| D5 | Mudar o vencimento do cartão | LOG-13 | mover as parcelas futuras ou só avisar |
| D6 | Vocabulário | UI-11, UI-12 | 2 termos para escopo e 1 nome para a aba de Finanças |
| D7 | Ordem do Início | UI-34 | Vencimentos antes de Contas fixas |
| D8 | Cache de navegação de 30 s | PERF-07 | ligar ou não |
| D9 | Migrações de ajuste: btrim, índices, `products_global_cache`, Realtime de `wedding_guests` | SEG-04, SEG-05, PERF-08, PERF-20, PERF-21 | juntar numa migração depois da 0032 da outra sessão |
| D10 | GAS legado | SEG-01 | desligar a implantação (recomendado no próprio `SEGURANCA.md`) ou limitar tentativas |
| D11 | Painel: CAPTCHA, senha vazada, validade do convite, e-mail de privacidade, exclusão de conta | SEG-03, SEG-11, SEG-12, SEG-15 | já estavam pendentes |
| D12 | Região sa-east-1 | PERF-03 | só quando houver uso real |
| D13 | Agregações no banco (Divisão, projetos) e policy por initplan | PERF-09, PERF-10 | depois de medir |
| D14 | Máscara de valor: o formulário enche pelos centavos, o "+" não | NAV-02 | adotar um padrão nos dois |
| D15 | Quem mora só: projeto, "Espaço do Casal", "1 de 2" | NAV-04, NAV-16 | projeto padrão "só eu" ou tudo "da casa" |
| D16 | Excluir uma parcela | NAV-08 | perguntar "só esta" ou "a compra inteira" |
| D17 | CSV do histórico legível | NAV-21 | colunas em português, sem JSON |
| D18 | CI bloqueando o deploy | QUA-01 | só publicar o que passou, ou conectar a Vercel ao Git |
| D19 | Tipos gerados do Supabase, separar o Início e o Mercado | QUA-05, QUA-26 | refatoração grande: fazer aos poucos |
| D20 | Dependências: vitest 5, versões menores, `engines`, `.gitattributes`, limpeza da raiz | QUA-33 a QUA-36 | um lote de manutenção |
