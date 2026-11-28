---
name: financial-domain
description: Regras financeiras do FundoAmado: lançamentos, contas/saldos, transferências, parcelas, fixos, provisões, orçamento, divisão da casa/acertos, cartões/faturas, importação OFX/CSV, projeções, arredondamento. Use ao criar ou alterar qualquer cálculo ou operação com dinheiro.
---

# Domínio: finanças

Módulos de lógica (testados, em `src/lib/`): `lancamentos`, `contas`, `fixos`, `baldes` (3 baldes Fixos/Futuro/Flex), `divisao` (rateio + acertos mínimos), `cartoes`, `fluxo`, `importar`/`csv`, `analises`, `vencimentos`, `periodo`, `format`. SQL: `0002`, `0008_contas`, `0015_importacao_extrato`, `0020`, `0028_cartoes`, `0031_receitas_fixas`.

## Dinheiro
- Banco: `numeric(12,2)`; `valor > 0` (o sinal vem do tipo receita/despesa). **Nunca** `float` no SQL.
- TS: `number` vindo do banco serve para exibir; **somar/ratear** exige arredondar a centavos e **fechar a diferença** (sobra de centavo vai para um destinatário determinístico). Modelo: `divisao.ts` + `stress.test.ts` (2.000 cenários fecham 100% dos centavos).
- Formatação só em `format.ts`; datas/mês em `periodo.ts` (cuidado com fuso: data de lançamento é "dia civil", não instante).

## Invariantes (nenhuma mudança pode quebrá-las)
1. **Saldo = saldo inicial + receitas − despesas + transferências recebidas − enviadas**, calculado no banco (`contas_com_saldo`); não duplique a conta no cliente.
2. **Transferência** é uma linha em `transferencias` (origem ≠ destino, mesma família), não dois lançamentos; não entra em receita/despesa.
3. **Parcelamento** (`parcela_grupo_id` + `parcela_num` em `lancamentos`): N parcelas somam exatamente o total; editar/excluir parcela não deve deixar o grupo inconsistente.
4. **Fixos/recorrentes/receitas fixas:** gerar o mês não duplica (há `recorrentes_pulados` para "pular"); marcar pago não cria segundo lançamento.
5. **Cartão:** a fatura **não é tabela**, é a soma das compras do cartão; `pagar_fatura` (0028) marca a fatura inteira como paga na conta escolhida, sem criar nova despesa; cartão só recebe gasto, não receita (ver `PLANO_C1_CARTOES.md`). Cheque especial é saldo negativo permitido, não erro.
6. **Rateio/Divisão:** `parte_pct` dos membros soma 100%; acertos mínimos fecham saldo em 0.
7. **Importação OFX/CSV:** idempotente. Reimportar o mesmo extrato **não** duplica: `lancamentos_import_chave_uk` = `unique (household_id, created_by, import_chave)` (0015). O memo é texto não confiável.
8. **Auditoria:** criar/editar/excluir financeiro deixa rastro (gatilhos 0010/0024/0032). Exclusão em lote e restauração (`restaurar.ts`) respeitam isso.
9. **Individual × casal:** ver `household-domain`; total do casal não expõe linha individual alheia.

## Ao mexer
- Primeiro o teste que prova o invariante, depois a mudança. Lógica nova vai em `src/lib/*.ts` pura.
- Operação que muda mais de uma linha (transferência, parcelas, acerto) deve ser **atômica**: uma RPC/transação, não várias chamadas do cliente.
- Rode `financial-integrity` ao terminar.
