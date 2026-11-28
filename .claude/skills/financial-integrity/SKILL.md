---
name: financial-integrity
description: Revisão de consistência financeira após alterar valores, saldos, transferências, parcelas, rateios, receitas/despesas, provisões, importações ou projeções do FundoAmado. Use ao terminar mudança que toque dinheiro.
---

# Revisão: integridade financeira

Roteiro de **revisão** (as regras estão em `financial-domain`). Para cada operação alterada, responda com evidência (teste ou leitura de código), não por suposição.

## Perguntas obrigatórias
1. **Soma fecha?** Rateio/parcelas/acerto somam o total exato em centavos, inclusive com valores que não dividem (ex.: 100,00 ÷ 3)? Há teste com esse caso?
2. **Duplica?** Repetir a ação (duplo clique, retry, reimportar extrato, regenerar mês, reabrir tela) cria segundo lançamento? Existe chave de idempotência/dedupe ou `unique`?
3. **Perde?** Falha no meio da operação multi-linha deixa metade gravada? Está numa transação/RPC?
4. **Saldo muda certo?** Criar/editar/excluir lançamento e transferência move o saldo da conta certa, na direção certa, uma vez só? Editar troca de conta/valor/tipo corretamente?
5. **Sinal e tipo:** `valor > 0` com tipo receita/despesa; transferência não vira receita/despesa; pagamento de fatura não vira despesa nova.
6. **Arredondamento:** sem `float` acumulado; `toFixed`/`Math.round` só na borda de exibição ou com fechamento explícito.
7. **Período:** fronteira de mês (dia 31, fuso, fatura que vira o mês) cai no mês certo? Projeção/fluxo usa a mesma regra do extrato?
8. **Visibilidade:** o total respeita individual × casal (`household-domain`)?
9. **Auditoria:** a operação deixa rastro e a exclusão é recuperável quando prometido?
10. **Regressão:** `npm run check` verde, incluindo `stress.test.ts`, `fixos`, `fluxo`, `divisao`, `cartoes`, `importar`.

## Saída
Lista de achados `arquivo:linha` + entrada concreta que quebra (valores e passos) + correção mínima. Sem achado confirmado: uma linha dizendo o que foi verificado.
