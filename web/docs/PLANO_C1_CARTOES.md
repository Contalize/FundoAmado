# Plano C1 — Cartões e faturas

Status (13/11/2026): **implementado, sem commit, migration 0028 não aplicada no banco real.** Decisões do usuário em
13/11: cartão da família ou pessoal (como as contas); a conta da fatura é escolhida ao pagar; compras de crédito antigas
ficam sem cartão; fechamento e vencimento por cartão, com o app calculando a fatura; avisos só no Início. Entraram também,
a pedido, o **limite do cartão** (antes fora do escopo), **"De qual banco?"** no Pix/débito e o **cheque especial** com
dias sem juros por conta corrente. Onde ficou: `lib/cartoes.ts`, migration 0028, `conta/cartoes-actions.ts`,
`/cartoes`, formulário de lançamento, Início (linha por fatura e aviso de cheque especial), `conta/contas`.
Diferenças do plano abaixo: dias de fechamento e vencimento vão de 1 a 31 (mês curto usa o último dia); a compra feita
no próprio dia do fechamento já cai na fatura seguinte.

Decisão já tomada pelo usuário (09/10): cartão = **fatura de verdade**, não só a forma "Crédito".

## O problema de hoje
"Crédito" é só uma forma de pagamento. Uma compra parcelada vira N lançamentos "A Pagar", cada um com um
vencimento digitado à mão. Não existe "a fatura do Nubank de novembro: R$ 1.840,00, vence dia 10, fecha dia
3". O usuário não consegue conferir com o banco nem pagar a fatura de uma vez.

## Modelo proposto (o mínimo que resolve)
**Fatura não é tabela: é uma soma.** Cada parcela já tem `data_pagamento` (o vencimento da fatura em que
cai). A fatura de um cartão num vencimento é o conjunto dos lançamentos desse cartão com esse vencimento.
Nada para manter em sincronia.

| Peça | O quê |
|---|---|
| `cartoes` (nova) | `nome`, `dia_fechamento` (1–28), `dia_vencimento` (1–28), `arquivado`, escopo casal/individual (mesma regra e mesmo `can_see_resp` das contas), `created_by`. RLS e gatilho de escopo imutável como em `contas`. |
| `lancamentos.cartao_id` (nova coluna) | Compra no cartão. Obrigatória quando a forma é "Crédito" **e** a família tem cartão cadastrado. Gatilho confere família e escopo (cartão do casal só recebe lançamento do casal), como `lancamentos_guard_conta`. |
| Cálculo do vencimento | Compra até o dia de fechamento cai na fatura que fecha neste mês; depois, na seguinte. A parcela *k* cai *k* meses depois. Função pura em `lib/cartoes.ts`, a mesma que o formulário usa para mostrar "cai na fatura de 10/12", e a action grava `data_pagamento` com ela. |
| `pagar_fatura(cartao, vencimento, conta)` (função) | Atômica: marca todas as parcelas daquele cartão e vencimento como "Pago", `data_pagamento` = hoje e `conta_id` = a conta escolhida. O saldo da conta desce sozinho (o saldo já soma lançamentos pagos da conta). |
| Auditoria | `cartoes` entra no gatilho `auditar` (migration própria, porque a 0010 já terá sido aplicada). |

## Telas
- **Planejar → Cartões** (ou Extrato → Cartões): por cartão, a fatura aberta e a próxima a vencer, com total,
  fechamento, vencimento, os itens e **Pagar fatura**.
- **Início → Vencimentos**: as parcelas de cartão aparecem agrupadas em uma linha "Fatura Nubank · R$ X ·
  vence 10/11" com **Pagar fatura**, em vez de uma linha por parcela.
- **Conta → Cartões**: cadastrar, renomear, arquivar (excluir só sem lançamentos, como as contas).
- **Formulário de lançamento**: ao escolher "Crédito", aparecem os cartões em botões; a prévia das parcelas
  passa a dizer em qual fatura cada uma cai.

## Fora do escopo (de propósito)
- Importar fatura em CSV/OFX (está no roteiro da visão de produto, é outra fase).
- Limite do cartão, pontos, anuidade.
- Reatribuir em lote as compras de crédito antigas (ficam "sem cartão" e continuam funcionando como hoje).

## Ordem de execução (cada passo verificável)
1. `lib/cartoes.ts` com `faturaDaCompra(data, fechamento, vencimento)` e `vencimentosDasParcelas(...)` + testes
   (virada de ano, dia 28, compra no próprio dia do fechamento). Sem banco.
2. Migration 0011: `cartoes`, `lancamentos.cartao_id`, gatilho de escopo, `pagar_fatura`, `cartoes` na
   auditoria. Teste local com 2 usuários (mesma bateria das contas) e revisão de segurança.
3. Cadastro de cartões e formulário (escolha do cartão, prévia da fatura).
4. Tela de faturas e **Pagar fatura**; agrupamento no Início.
5. Verificação: typecheck, lint, testes, build, telas renderizadas no celular e no desktop.

## Decisões que só o usuário pode tomar
1. **De quem é o cartão?** Casal, individual, ou os dois tipos como nas contas? *(Recomendado: os dois.)*
2. **De qual conta sai a fatura?** Escolhida na hora de pagar *(recomendado)* ou fixa por cartão?
3. **As compras de crédito já lançadas** ficam "sem cartão" *(recomendado)* ou você quer atribuí-las a um
   cartão em lote?
4. **Fechamento e vencimento por cartão** informados por você (dia do mês), com o app calculando a fatura de
   cada compra *(recomendado)*; a alternativa é digitar o vencimento de cada compra, como hoje.
