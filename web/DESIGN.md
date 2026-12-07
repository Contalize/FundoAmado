# DESIGN.md — FundoAmado

Fonte de verdade da identidade visual. Os valores abaixo foram **lidos de `src/app/globals.css`** em 26/11/2026; se o CSS mudar, atualize este arquivo (e não o contrário sem decisão do dono). A skill `frontend-design` manda ler este documento antes de qualquer tela.

## 1. Identidade

Visual **limpo e claro**: cartões **sólidos** sobre fundo neutro quente, contraste alto, **sem blur, sem vidro e sem fundo animado** (mais leve no celular e mais legível; comentário de abertura do `globals.css`). Rosé como marca, grafite como texto, neutros quentes como base. Tom: calmo, acolhedor, direto; português do Brasil.

> **Divergência registrada:** conversas anteriores chamam a identidade de "Liquid Glass". O código **não** usa `backdrop-filter` (0 ocorrências) nem translucidez de superfície. A identidade vigente é a descrita aqui. Adotar vidro seria mudança de identidade: só com pedido explícito do dono.

Rejeitado, não repetir: par índigo × verde em gráficos (reprovou daltonismo/contraste); cinza-roxo `#7c75a0` para texto secundário (contraste 3,4:1).

## 2. Cores (tokens `:root`)

| Token | Valor | Uso |
|---|---|---|
| `--ink` | `#22211f` | Texto principal (grafite) |
| `--ink-2` | `#4a4441` | Texto de apoio (9,6:1) |
| `--ink-3` / `--grey` | `#5f5753` | Rótulos, legendas (7,1:1 no branco, 6,4:1 no `--surface`). **Não clarear.** |
| `--teal` | `#ab817c` | Rosé da marca. *(O nome `teal` é legado; a cor é rosé.)* |
| `--teal-dk` | `#8f5f5a` | Rosé escuro: botão primário, foco, item ativo |
| `--teal-lt` | `rgba(171,129,124,.13)` | Fundo de destaque/seleção |
| `--surface` | `#f6f3f2` | Fundo da página |
| `--card-bg` | `#ffffff` | Cartões, cabeçalho |
| `--card-bd` | `#e9e4e2` | Borda de cartão |
| `--field-bd` | `#8f8884` | Borda de campo (3,2:1, WCAG 1.4.11) |
| `--nav-idle` | `#6e6763` | Item de menu inativo (5,3:1) |
| `--afonso` / `--mariana` | `#2563eb` / `#db2777` | Identidade de cada pessoa (+ `-bg` a 9%) |
| `--casal` | `#047857` | Compartilhado/casal (5,5:1) |
| `--amber` | `#b45309` | Atenção (5,0:1) |
| `--red` / `--red-bg` | `#dc2626` / 9% | Erro, destrutivo |
| `--purple` | `#7c3aed` | Acento pontual |
| Série **despesa** | `#b0645a` terracota | Gráficos (`.barra.despesa`, `.amostra.despesa`) |
| Série **receita** | `#2a78d6` azul | Gráficos (`.barra.receita`) |

Regras: use sempre `var(--token)`; hex novo só com contraste medido (AA: 4,5:1 texto, 3:1 componente) e registrado aqui. Cor nunca é o único sinal (acompanha ícone, sinal +/−, rótulo). Despesa × receita = terracota × azul, nunca vermelho × verde.

**Divergência aberta (07/12):** `.tipo-btn.active-receita` (`globals.css`) ainda é **verde** (`#d1fae5`/`#047857`), contra a regra acima. Usado no formulário completo e no "+" (`FabAcoesRapidas`). Ajuste separado: trocar para o azul de receita, medindo o contraste. `.active-receita` também marca "Já paguei/recebi" no formulário; conferir esse uso antes.

## 3. Tipografia

- Família: **Inter** (`next/font/google`, pesos 300–900), fallback `-apple-system, BlinkMacSystemFont, sans-serif`. Uma só família.
- Botão primário: 16 px / 700. Corpo e rótulos 12–16 px; texto secundário pequeno exige `--ink-3`.
- Linhas de leitura longa (`.legal`): coluna de 720 px. Valores monetários em destaque usam peso 700+ e formatação de `src/lib/format.ts` (pt-BR).

## 4. Espaço, borda, raio, sombra

- Raio: `--radius: 18px` (cartões) · `--radius-sm: 12px` (botões, campos, sheets) · 8 px (skeleton) · 50% (avatar). Não inventar outro raio.
- Espaço: múltiplos de 4 (8 · 12 · 16 · 20). Cartão: padding 16, `margin-bottom: 12`.
- Sombra única de cartão: `--card-shadow: 0 1px 2px rgba(34,33,31,.06), 0 2px 10px rgba(34,33,31,.04)`. Cabeçalho: `0 1px 2px rgba(34,33,31,.04)`. Sem sombra grande nem brilho.
- Borda: 1 px `--card-bd`.
- Layout: no celular, coluna `#app` de até 480 px com barra de abas inferior (`--tab-h: 72px`). **≥ 1024 px:** `#app` sem limite, barra lateral fixa (`--sidebar-w: 216px`), conteúdo de até `--content-w: 1120px` (todas as páginas usam a mesma largura; formulários ficam estreitos em `.form-estreito`), o documento rola (não um `.content` aninhado). Os cortes de 640 e 900 px valem só para a apresentação pública em "/" (`.vitrine-*`). Respeitar `--safe-t`/`--safe-b` (entalhe do iPhone).

## 5. Componentes (classes reais)

| Componente | Classe / arquivo | Regras |
|---|---|---|
| Cartão | `.card` | Fundo sólido, borda, sombra única, `overflow:hidden` |
| Cabeçalho | `.header`, `PageHead.tsx` | Sticky, fundo sólido, `min-height 68px + safe-t`; avatar `.avatar-btn` 44×44 |
| Botão primário | `.btn-submit` | Largura total no celular, `min-height 52px`, fundo `--teal-dk`, texto branco 16/700; hover escurece `#6e423d` só com `(hover:hover)`; auto-largura ≥ 640 px |
| Ação de linha | `.row-action-btn` | Secundária, discreta; destrutivas via `ConfirmButton` |
| Campo | `.form-group` + `.form-label` + `.form-control` (+ `.form-hint`) | Borda `--field-bd`, rótulo sempre visível, dica abaixo, foco com contorno `--teal-dk` |
| Valor | `.input-value` | Sem setas de número; teclado numérico no celular |
| Chips | `.chips` / `.chip` | Seleção por `aria-pressed`/`aria-current`; usar para opções curtas (categoria, pagador) |
| Tipo (receita/despesa) | `.tipo-btn` | Par exclusivo |
| Sheet/modal | `.sheet` (`<dialog>`) | Fecha com Esc e toque fora; foco volta ao gatilho |
| Navegação | `.tab-bar` + `.tab-item` (celular), barra lateral (≥ 1024 px) | Item ativo `--teal-dk`, inativo `--nav-idle`; ícones `lucide-react` + rótulo sempre |
| Ação rápida | `FabAcoesRapidas.tsx` | Um único acionador flutuante |
| Gráfico | `.grafico`, `GraficoMeses.tsx` | 6 meses em grade; despesa terracota, receita azul; sempre com legenda (`.amostra`) e valor acessível em texto |
| Tabela/lista | linhas em `.card`, `LinhaCadastro.tsx` | Mobile: lista empilhada, não tabela larga; sem rolagem horizontal |
| Avisos | `Avisos.tsx` | Mensagem curta com o que fazer |
| Monograma | `.monograma`, `Monograma.tsx`, `src/lib/monograma.ts` | Iniciais com a cor aproximada da marca (bancos, cartões e apps da lista em `monograma.ts`) ou cor estável da paleta para o resto. Só CSS e texto, nunca logo nem imagem externa. Decorativo (`aria-hidden`), sempre ao lado do nome. Texto branco ou `--ink` pelo maior contraste; o teste exige ≥ 4,5:1 em todas as cores (iFood escurecido para `#dc1e2b`; terracota fora da paleta, 4,4:1) |

Antes de criar componente: procure em `src/components/` e em `globals.css`. Estilo novo = classe em `globals.css` com tokens, junto da família similar.

## 6. Estados

- **Carregando:** `loading.tsx` + `.skeleton` (pulsa; vira estático com `prefers-reduced-motion`).
- **Vazio:** frase que diz o que falta e **uma ação** ("Nenhum lançamento neste mês. Adicione o primeiro"). Nunca tela em branco.
- **Erro:** diz o que houve e como resolver, sem culpar nem pedir desculpas; `error.tsx` com "tentar de novo". Erro de campo fica junto do campo e é lido por leitor de tela.
- **Sucesso:** confirmação com o mesmo verbo da ação ("Lançamento salvo"). Exclusão oferece "Desfazer" (janela de 2 min, `restaurar.ts`).
- **Desabilitado/enviando:** `ActionButton`/`ActionForm` bloqueiam duplo envio.

## 7. Acessibilidade (piso, não meta)

- Contraste AA nos tokens acima; não os altere sem medir.
- `:focus-visible { outline: 3px solid var(--teal-dk); outline-offset: 2px }` global; `.skip-link` presente. Nunca `outline: none` sem substituto.
- Alvo de toque ≥ 44 px. Todo campo com `label`. Ícone sozinho tem `aria-label`.
- `prefers-reduced-motion` respeitado. Movimento só responde a ação do usuário.
- Teclado completo em sheet, chips e menus.

## 8. Responsividade

Testar 360 · 768 · 1280 px (o corte do desktop é 1024 px). Sem rolagem horizontal. `viewport-fit=cover` + `--safe-*`. Hover só dentro de `@media (hover:hover)`.

## 9. Padrões de interação

Salvar sem recarregar página (server actions + `revalidatePath`); confirmar ação destrutiva; preferir "desfazer" a "tem certeza?" quando possível; mês atual lembrado no navegador (`MonthSelector`); poucas escolhas por tela, o mais comum já selecionado.

## 10. Escrita da interface

Sentença com inicial maiúscula, verbo claro ("Salvar", "Pagar fatura"), mesmo nome para a mesma ação em todo o fluxo, termos do usuário ("conta", "fatura"), sem jargão de sistema, sem exclamação em erro.
