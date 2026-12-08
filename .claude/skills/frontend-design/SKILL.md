---
name: frontend-design
description: Design de interface do FundoAmado (web/): tokens, componentes, hierarquia, acessibilidade, mobile. Baseada na skill oficial frontend-design da Anthropic, adaptada para respeitar a identidade já existente. Use ao criar ou alterar qualquer tela, componente, estado vazio/erro/carregando ou CSS.
---

# Frontend design — FundoAmado

Fonte de verdade visual: **`web/DESIGN.md`** (tokens reais de `src/app/globals.css`). Leia-o antes de desenhar. Base: [anthropics/skills · frontend-design](https://github.com/anthropics/skills/tree/main/skills/frontend-design) (licença no próprio repositório), com **uma inversão deliberada**:

> A skill oficial manda "assumir risco estético" e criar identidade distinta por projeto. Aqui a identidade **já existe e já foi decidida**. O risco criativo vai para a *qualidade de execução* (hierarquia, texto, ritmo, estados), não para trocar paleta, fonte ou estilo. Mudança de identidade só com pedido explícito do dono.

## O que aproveitamos da skill oficial
- Parta do conteúdo real e da tarefa da tela (o que a pessoa precisa decidir/fazer em 5 segundos), não de um template.
- **Plano curto antes do código:** tokens usados, hierarquia, wireframe ASCII da tela mobile e desktop. Revise contra o `DESIGN.md` e corte o genérico.
- Evite os "tiques de IA": rótulo CAIXA-ALTA espaçado acima de todo título, ícone/cartão idêntico repetido, gradiente decorativo, animação de entrada em tudo, numeração 01/02/03 em conteúdo que não é sequência.
- Estrutura visual carrega informação (borda, divisor, agrupamento significam algo).
- Movimento só em resposta a ação (abrir, confirmar, salvar), nunca decorativo. Respeite `prefers-reduced-motion`.
- **Texto é design:** verbos claros ("Salvar lançamento", não "Enviar"), frase com inicial maiúscula, erro diz o que houve e como resolver, vazio convida a agir. Mesmo nome para a mesma ação no fluxo todo. Português do Brasil.
- Uma coisa memorável por tela; o resto quieto.

## Regras do projeto (resumo; detalhes no DESIGN.md)
- Cartões **sólidos** sobre fundo neutro quente; **sem blur/vidro/fundo animado** (decisão registrada em `globals.css`; o "Liquid Glass" citado em conversas **não está no código**; se o dono quiser, é mudança de identidade e entra como pedido).
- Cores: rosé `--teal #ab817c` / `--teal-dk #8f5f5a` (o nome `teal` é legado), grafite `--ink #22211f`, neutros quentes. Despesa = terracota, receita = azul; **nunca** vermelho×verde nem índigo×verde (rejeitados). Antes de colorir qualquer valor, siga a tabela **"Semântica do dinheiro e tom"** do `DESIGN.md` §2: despesa em linha em `--ink` com "−", receita em `--receita-txt` com "+", totais de despesa em `--despesa-txt`, vermelho só para risco real (atraso, vencido, saldo negativo, erro), estouro de orçamento como texto neutro "acima do teto". Os hex dos gráficos (`#b0645a`, `#2a78d6`) não servem como texto. Semântica de significado não depende só de cor.
- Reutilize classes/componentes existentes (`.card`, `PageHead`, `ActionForm`, `ConfirmButton`, `Chips`…) antes de criar; novo estilo entra em `globals.css` com tokens `var(--…)`, nunca hex solto novo.
- Mobile primeiro: legível a 360 px, alvo de toque ≥ 44 px, `safe-area` (`--safe-t/--safe-b`), sem rolagem horizontal. Desktop: barra lateral (`--sidebar-w`) e conteúdo de até 1120 px a partir de 1024 px.
- Acessibilidade: contraste AA (os tokens já foram medidos; não clareie `--ink-3`), borda de campo `--field-bd` ≥ 3:1, foco visível, `label` em todo campo, erro ligado ao campo, semântica HTML.
- Estados obrigatórios em tela de dados: carregando (`loading.tsx`), vazio (com ação), erro (`error.tsx` com "tentar de novo").
- Para decisões de estilo além disto, a skill `ui-ux-pro-max` serve de consulta — sem importar paleta/fonte que contradiga o DESIGN.md.

## Verificação
Abrir no navegador (`npm run dev:staging`), 360/768/1280 px, teclado, estados vazio/erro. Ver `testing-qa`.
