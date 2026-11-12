# FundoAmado — Navegação, telas e experiência

> **O que é:** a arquitetura de navegação do app inteiro (o menu como espinha), o inventário de telas
> (o que cada uma contém e o que muda), as regras de comportamento e o sistema visual. Complementa
> `VISAO_PRODUTO.md` (intenção, pesquisa, módulos) e `PLANO_PROFISSIONALIZACAO.md` (qualidade técnica).
> A régua de revisão de tela pelas 18 Leis de UX, com fontes e crítica, está em `LEIS_UX.md`.
> Criado em 08/10/2026 a pedido do Afonso: *"pensar o menu como o uso da aplicação por completo — um app
> profissional, e ir além"*.
>
> **Regra deste documento:** tudo aqui é **proposta** salvo onde marcado **[feito]**. Padrões de interface
> citados vêm do guia de UX usado no projeto (skill `ui-ux-pro-max`: acessibilidade, alvos de toque,
> navegação, formulários); não há pesquisa de mercado com fonte nova aqui.

---

## 1. O que "profissional e melhor" significa aqui

Cinco qualidades, em ordem de importância. Toda tela é julgada por elas.

| # | Qualidade | Teste prático |
|---|---|---|
| Q1 | **Lançar é instantâneo** | Despesa comum em ≤ 10 s e ≤ 4 toques além de digitar valor e descrição |
| Q2 | **Sempre sei onde estou e o que falta** | Qualquer tela responde: qual período, o que vence, o que precisa de mim |
| Q3 | **Previsível** | Voltar volta; o período escolhido não "pula"; o mesmo gesto faz a mesma coisa em todas as telas |
| Q4 | **O app trabalha por mim** | Fixos viram lançamentos sozinhos; categoria vem sugerida; lembretes chegam sem eu pedir |
| Q5 | **Números em que confio** | Competência, parcelas, rateio e saldos conferem com o extrato real |

**Onde o FundoAmado pode ser melhor que os apps de finanças comuns** (diferenciais já decididos em
`VISAO_PRODUTO.md`): (1) serve **uma pessoa, um casal, um trisal ou um grupo**, com privacidade por item
(o que é do grupo todos veem, o que é individual só o dono vê); (2) **projetos de vida** (casamento, reforma,
imóvel, viagem) vivem **dentro** das finanças — orçamento, etapas, fornecedores, tarefas e lançamentos
conversam; (3) **automação** como princípio (P1), não como enfeite; (4) contexto brasileiro desde o
início (Pix, boleto, crédito parcelado, fatura do cartão); (5) privacidade/LGPD desde o desenho.

---

## 2. Mapa de navegação

### 2.1 Estrutura

```
Barra de baixo (celular)  /  barra lateral (desktop ≥ 1024 px)
  Início ── Extrato ── [ + Lançar ] ── Planejar ── Projetos

Cabeçalho:  nome da família  ·  botão Configurações (avatar)      em telas de fluxo: botão Fechar (X)

Início        resumo do mês · precisa de ação · projetos · metas · por categoria · atividade
Extrato       Lançamentos | Cartões | Análises
Planejar      Fixos | Orçamento | Provisões | Metas | Calendário
Projetos      Projetos | Tarefas | (Convidados, se houver casamento)
                └ dentro de um projeto: Resumo · Etapas · Itens e cotações · Lançamentos · (Convidados | Roteiro)
Configurações Meus dados · Família e convites · Categorias · Formas de pagamento e cartões ·
              Módulos visíveis · Privacidade e dados · Importar e exportar · Aparência · Sair
Fluxos (tela cheia, sem barra de baixo):  Novo lançamento · Editar lançamento · Novo projeto · Importar extrato
```

### 2.2 Por que assim

- **4 destinos + ação central** = no máximo 5 itens, simétrico (2 + "+" + 2). Cada destino é um
  **substantivo da vida financeira** (ver, planejar, projetos), a ação principal é um **verbo** (lançar).
- **Tarefas** pertencem a projetos → abas dentro de **Projetos**; **Metas** são planejamento → vão para
  **Planejar** (hoje moram em Projetos). **Configurações** não é aba: é raro e fica atrás do avatar.
- **Módulos ocultáveis (P7):** "Módulos visíveis" em Configurações decide o que aparece em Projetos/Início;
  a barra de baixo **não muda** (continua previsível).
- **Telas de fluxo** (formulários longos) escondem a barra de baixo: foco total, botão **Fechar** no
  cabeçalho e **Salvar** fixo na base (guia: *modal-escape*, *primary-action*).

---

## 3. Inventário de telas

Legenda de estado: **[feito]** existe e foi revisado · **[parcial]** existe, falta parte · **[novo]** não existe.

### 3.1 Início — *"como estamos e o que preciso fazer"*
| Bloco | Conteúdo | Estado |
|---|---|---|
| Resumo do mês | Gasto (ou saldo, se há receitas), a pagar; seletor de mês | [feito] |
| Precisa de ação | Vencimentos (atrasados + 7 dias) com **Pago** em 1 toque; tarefas da semana; convite pendente; **orçamento estourado**; **fatura do cartão a fechar** | [parcial] (faltam os 2 últimos) |
| Projetos ativos | Gasto × orçamento por projeto | [feito] |
| Metas | Valor guardado × alvo (destaque no Início, como no app antigo) | [novo] |
| Por categoria / por responsável | Barras; escondidos quando só há um item | [feito] |
| Atividade | Últimos lançamentos + "Ver todos" | [feito] |

### 3.2 Extrato — *"tudo que aconteceu, achável em segundos"*
| Aba | Conteúdo | Estado |
|---|---|---|
| Lançamentos | Lista **agrupada por dia** com total do dia; busca sempre visível; filtros como **chips** (categoria, responsável, status) em vez de painel recolhido; toque abre detalhe com Editar / Pago / Excluir; linha compacta (1–2 linhas) em vez de cartão alto; **Desfazer** após excluir | [parcial] |
| Cartões | Por cartão: fatura aberta, fechamento/vencimento, parcelas futuras, **Pagar fatura** (cria o lançamento e baixa as parcelas). Hoje "Crédito" é só uma forma de pagamento | [novo] |
| Análises | Por categoria (barras/rosca), tendência de 6 meses, **calendário financeiro**, **relatório anual**, exportar CSV | [novo] (existiam no app antigo) |

### 3.3 Lançar (fluxo, tela cheia) — *Q1*
Já refeito: valor em foco, descrição, **categoria por atalhos** (mais usadas) + folha com busca,
**categoria sugerida pela descrição**, "de quem é", **forma de pagamento em botões**, "Mais detalhes"
recolhido, **Salvar fixo**. **[feito]**. Falta: **texto livre** ("mercado 87,50 pix" preenche tudo),
forma/conta/fornecedor sugeridos pelo histórico. **[feito no código]**: **anexo de comprovante**
(0007), **repetir lançamento**, escolha da **conta do saldo** e **transferência** entre contas
(`/lancamentos/transferir`; a conta e a transferência dependem da migration 0008, ainda a aplicar).

### 3.4 Planejar — *"o que vem pela frente"*
| Aba | Conteúdo | Estado |
|---|---|---|
| Fixos | Compromissos mensais; **geram o lançamento "A Pagar" sozinhos** no vencimento (hoje é manual) | [parcial] |
| Orçamento | Meta por categoria × realizado, com alerta em 80% e 100% | [parcial] |
| Provisões | Gastos previstos (13º, IPVA, viagem) | [feito] |
| Metas | Valor alvo × guardado, prazo, aporte sugerido por mês | [parcial] (hoje dentro de Projetos) |
| Calendário | Vencimentos, salários, faturas e tarefas num só calendário | [novo] |

### 3.5 Projetos — *casamento, reforma, imóvel, viagem*
| Aba | Conteúdo | Estado |
|---|---|---|
| Projetos | Lista com progresso; **criar por template** (tipo + data-âncora gera etapas, tarefas e orçamento sugerido) | [parcial] (sem template) |
| Tarefas | Por fase e prazo, atribuídas a alguém, "aguardando de" | [parcial] (sem fase) |
| Dentro do projeto | Resumo (orçado × contratado × pago × falta pagar) · Etapas (% físico) · **Itens e cotações** (comparar 3 lojas, escolher, gerar parcelas) · Lançamentos do projeto | [parcial] |
| Convidados | Grupos, lado, adultos/crianças, status; totais alimentam o orçamento (aparece só em projeto de casamento) | [novo] |

### 3.6 Configurações — *tudo que é "de vez em quando"*
| Seção | Conteúdo | Estado |
|---|---|---|
| Meus dados | Nome, e-mail, senha | [feito] (hoje na página Conta) |
| Família e convites | Membros, convite (vagas), **papéis** (administrador / convidado de projeto, só leitura), renomear a família | [parcial] (renomear exige RPC nova) |
| **Categorias** | Criar, renomear, arquivar (o app antigo tinha; **o web não tem**) | [novo] — **lacuna básica** |
| **Formas de pagamento e cartões** | Criar/editar; cartão com fechamento e vencimento | [novo] — **lacuna básica** |
| Módulos visíveis | Ocultar reforma/imóvel/casamento/viagem sem apagar dados (P7) | [novo] |
| Privacidade e dados | Baixar/excluir meus dados, consentimentos (LGPD) | [novo] |
| Importar e exportar | Extrato OFX/CSV com prévia e **lote desfazível**; exportar CSV | [novo] |
| Aparência | Tema claro/escuro, tamanho do texto | [novo] |
| Sair | Botão claro, no fim da página | [feito] |

---

## 4. Regras de comportamento (valem para o app todo)

1. **Período persistente.** O mês escolhido vale para Início, Extrato e Planejar; trocar de aba **não volta**
   para o mês atual (o menu guarda o último mês visto e o leva nos links). **[feito]** *Limite:* recarregar a
   página (F5) esquece o mês, porque nada é gravado no aparelho.
2. **Modo foco nos fluxos.** Novo/Editar lançamento escondem a barra de baixo no celular, mostram **Fechar**
   no cabeçalho e mantêm **Salvar** visível. **[feito]** (Novo projeto e Importar entram quando existirem.)
3. **Voltar é previsível.** Fechar/voltar nunca joga para fora do app nem para o Início sem motivo.
4. **Aba atual inconfundível** (pílula + cor + peso + `aria-current`). **[feito]**
5. **Sinais de pendência com parcimônia:** selo numérico só em **Início** (atrasados) e **Projetos**
   (tarefas atrasadas), some ao resolver. *(guia: usar selos com moderação)* **[proposta]**
6. **Estado vazio ensina o próximo passo** (texto + um botão), nunca tela em branco.
7. **Carregamento com esqueleto**, nunca tela travada; erro sempre com caminho de recuperação.
8. **Excluir = confirmar + desfazer.** Ações em lote só com prévia.
9. **Escolha de poucas opções = botões à vista** (1 toque); lista longa = folha com busca. Menu suspenso nativo
   só para listas curtas e raras. **[feito no lançamento]**
10. **Desktop:** mesma estrutura em barra lateral; conteúdo até 1120 px em todas as telas (o mesmo do Início, para o título não mudar de lugar ao trocar de aba; decisão de 04/11, avaliação de UX no navegador); formulários e "Novo…" continuam estreitos (600 px).
11. **PWA instalável** (ícone, tela cheia, abre direto no Início). **Código [feito]** (manifesto, ícones, iPhone
    com entalhe/barra de início); **falta publicar** — o app ainda só roda em `localhost` (passo a passo no
    `README.md`, "Colocar no ar"). Sem modo offline de propósito (dados financeiros vêm sempre do servidor).

---

## 5. Sistema visual

Direção decidida (Afonso, 08/10/2026): **limpo e claro** — cartões sólidos sobre fundo neutro, contraste alto,
sem vidro/blur nem fundo animado. **[feito]**

| Item | Regra |
|---|---|
| Cor | Marca índigo (`--teal-dk`); verde = receita/pago; âmbar = a pagar; vermelho = atrasado/erro. **Cor nunca é o único sinal** (sempre texto ou ícone) |
| Tipografia | Inter; escala 12 · 14 · 15 · 17 · 22 · 34; números com `tabular-nums`; corpo ≥ 14 px, rótulos ≥ 12 px |
| Espaço | Escala 4/8/12/16/20/24; cartão 16, grupo de campos 16, linha de lista 10 |
| Toque | Alvos ≥ 44 px (campos e botões 48 px); espaço ≥ 8 px entre alvos |
| Ícones | Só **lucide** (traço), um tamanho por papel (16/18/22/26); emoji só em **conteúdo do usuário** (ícone de projeto) |
| Formas | Raios 12 e 18; uma elevação sutil; sem sombras coloridas |
| Estados | Foco visível 3 px; pressionado/desabilitado distintos; movimento ≤ 200 ms e respeita "reduzir movimento" |
| Escuro | Pares de tokens desenhados junto (não invertidos); entra na fase de Aparência |

---

## 6. Automação — o que o app faz sozinho (ordem por valor ÷ esforço)

1. **Fixos viram lançamentos "A Pagar" no vencimento.** O índice único `(recorrente_id, data)` já existe e impede
   duplicar, então dá para gerar **ao abrir o app** (sem agendador) e, depois, por rotina agendada.
2. **Sugestão pelo histórico:** categoria **[feito]**; forma de pagamento, conta e fornecedor.
3. **Texto livre** → lançamento preenchido, com confirmação.
4. **Importar extrato (OFX/CSV)** com categorização pelo histórico e deduplicação (fase I1 da visão de produto).
5. **Lembretes** (vencimentos, tarefas, orçamento perto do limite) e **resumo semanal/mensal** por e-mail
   (o app antigo já mandava).
6. **Detectar fixos** nos lançamentos repetidos e propor cadastrá-los.
7. **Fatura do cartão** calculada pelas parcelas; "Pagar fatura" baixa tudo de uma vez.
8. **Open Finance** só depois de validar o produto.

---

## 7. Lacunas

**Em relação ao app antigo (Apps Script):** convidados · calendário financeiro · tendências · relatório
anual · equidade/acertos (exige o conceito de *pagador*) · empréstimos · lua de mel · fases de reforma por
template · e-mails automáticos · **gerir categorias e formas de pagamento** · comentários de tarefa · anexo de
cotação. (Detalhe em `VISAO_PRODUTO.md` §2.)

**Em relação a um app profissional:** cartões e faturas · busca/filtros rápidos · desfazer · análises e
gráficos · lembretes · tema escuro · PWA/instalação · **estar no ar** (deploy) · log de auditoria · exportar
meus dados · papéis e convidados · testes de usabilidade com gente de fora.

---

## 8. Roteiro proposto (ordem de execução)

> Cada fase só fecha com **critério de aceite** verificado. Convive com o roteiro de `VISAO_PRODUTO.md` §6
> (Fase 0, I1, L1, P1–P6): as fases **N** abaixo são o pedaço de *navegação e experiência* e entram **antes**
> de I1/P1, porque tudo o que vem depois mora dentro deste esqueleto.

| Fase | Entrega | Critério de aceite |
|---|---|---|
| **N0** [feito] | Visual limpo; lançamento de despesa refeito; menu 4 + "+"; cabeçalho com Configurações | Lançar uma despesa sem rolar a tela até "Salvar"; menu simétrico |
| **N1 — Esqueleto de navegação** | ~~Período persistente; modo foco~~ **[feito]**; **Configurações como hub** (Meus dados, Família e convites, **Categorias**, **Formas de pagamento**); Metas em Planejar; selo de pendências | Trocar de aba mantém o mês **[ok]**; criar uma categoria nova e usá-la em 2 toques |
| **E0 — No ar** | **PWA [feito no código]**; deploy + domínio + e-mails do Supabase **[depende de conta: README]** (Fase 0 da visão) | A Mariana instala no iPhone e entra; os dois veem os mesmos dados |
| **A1 — Automação do dia a dia** | Fixos geram lançamentos; sugestões de forma/conta; texto livre; lembrete de vencimento | Mês de contas fixas fechado sem digitar nenhuma fixa |
| **C1 — Cartões e faturas** | Cartão com fechamento/vencimento; fatura; pagar fatura — plano em [`PLANO_C1_CARTOES.md`](PLANO_C1_CARTOES.md) | Fatura do mês confere com a do banco |
| **R1 — Análises** | Por categoria, tendência, calendário, relatório anual, exportar | Os números do mês conferem com a planilha do app antigo |
| **D1 — Divisão e acertos** | *Pagador* + rateio por valor; saldo; acertos (visão P4) | Trisal registra uma despesa e vê quem acerta com quem |
| **I1 — Importar extrato** | OFX/CSV com prévia, dedupe e lote desfazível | Extrato de um mês em < 2 min, sem duplicar |
| **P1–P3 — Projetos de vida** | Templates, itens e cotações, fornecedores/contratos, convidados | Criar "Casamento" com a data gera 30+ tarefas e orçamento sugerido |
| **L1/L2 — Privacidade** | Termos, consentimento, baixar/excluir dados, módulos visíveis, pré-lançamento | **Bloqueia abrir ao público** |
| **X1 — Escuro e polimento** | Tema escuro, ícones/ilustrações de estado vazio, teste de usabilidade com um casal novo | Casal novo conclui o 1º mês sem ajuda |

---

## 9. Decisões em aberto

1. **Ordem depois de N1:** *no ar (E0)* antes de *automação (A1)* ou o contrário? *(Sugestão: E0 primeiro —
   sem o app instalado no celular da Mariana não há uso real nem teste de verdade.)*
2. **Cartões (C1):** modelar **fatura** de verdade (fechamento/vencimento) ou manter "Crédito" como forma de
   pagamento com parcelas? *(Sugestão: fatura — é como o brasileiro pensa o cartão.)*
3. **Papéis:** "convidado de projeto, só leitura" já decidido; falta decidir se há **administrador secundário**.
4. **Selos de pendência:** aceitar só em Início e Projetos?
5. **Idioma de rótulos:** manter "Casal" ou trocar por "Família" quando há mais de duas pessoas? (P2)
