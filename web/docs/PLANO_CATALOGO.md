# Plano: catálogo de itens do Mercado

Branch `claude/mercado-catalogo` (a partir do PR #3), na worktree `C:\FundoAmado-catalogo`.

## Feito (12/12/2026): pendências do teste da Prévia

| Tarefa | Verificação |
|---|---|
| Item igual ou parecido já na lista: "Somar à quantidade" ou "Adicionar separado" | testes de `ehMesmoProduto` e `somarQuantidades`; fluxo no banco de teste a 390 px |
| Quantidade legível na comparação (1000 g → 1 kg) | teste de `medidaLegivel`; conferido na tela |

Decisões: "parecido" ignora só embalagem, tamanho, acento, caixa e plural ("Leite condensado" não é "Leite"); ao somar, o preço digitado agora passa a valer (a folha avisa); item já no carrinho ou deixado de lado só permite adicionar separado; colar vários itens de uma vez continua pulando os repetidos.

## Catálogo: falta definir antes de codar

O pedido chegou sem os requisitos. Já existe `products_catalog` (0023), por família e **obrigatoriamente com código de barras**, alimentado pelo bipe e pelo Open Food Facts.

1. Item sem código de barras (banana, carne, pão) entra no catálogo?
2. Qual é a cascata por GTIN: catálogo da família → Open Food Facts → outra fonte (Cosmos é comercial) → digitar?
3. Tela própria de catálogo (listar, editar, juntar duplicados) ou só o catálogo alimentando a lista por baixo?
4. Histórico de preços: por mercado? Guardar cada compra ou só o último preço?
