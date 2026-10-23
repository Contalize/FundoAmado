# FundoAmado — O motor, as regras e a psicologia de uso

> Documento de **decisão de comportamento**. Responde: o que o app sabe, como ele calcula, que regras nunca
> quebra e por que a tela é do jeito que é para a cabeça de quem usa. Criado em 12/10/2026 a pedido do
> Afonso, **antes** de novas funções e dos ajustes pendentes. Regra de ouro herdada: **fatos têm fonte
> (`VISAO_PRODUTO.md` §8, `[F40]`–`[F57]`); decisões e hipóteses estão marcadas como tal.**
>
> Como ler: **R#** = regra do motor · **Ψ#** = princípio psicológico (com força da evidência) ·
> **hoje** = o que o código faz agora · **proposta** = ainda não decidido.

---

## 1. A ideia central

O app existe para responder três perguntas, **na ordem em que a cabeça as faz**:

1. **"Estou bem?"** — agora (o que entrou, o que saiu, o que falta pagar).
2. **"O que vem aí?"** — o futuro que já é conhecido (fixos, parcelas, provisões, fatura).
3. **"Estou chegando onde quero?"** — objetivos (metas, projetos, orçamento).

Tudo que o app tem (lançamento, orçamento, projeto…) é meio para responder essas três. E para a pessoa
fazer **o mínimo possível**: lançar em segundos, conferir em minutos, decidir uma vez por mês.

Duas frases que resolvem a maior parte das dúvidas de desenho:

- **O app trabalha para a pessoa, não o contrário.** Se o motor sabe, ele faz; se não sabe, ele sugere;
  só pergunta o que só a pessoa sabe.
- **O app nunca é um lugar de bronca.** Quem se sente julgado para de abrir (Ψ8).

---

## 2. O que o motor sabe (modelo mental)

**Uma verdade, o resto é derivado.**

| Camada | O que é | Exemplos |
|---|---|---|
| **Fato** | O que aconteceu (ou foi comprometido) | `lancamento` (gasto, receita, parcela), `transferencia` |
| **Plano** | O que se espera ou se quer | fixos, provisões, orçamento por categoria, metas, parcelas futuras |
| **Recipiente** | Onde está / por onde passa / para quê | conta (onde está o dinheiro), cartão (como se paga), projeto (por que se gasta), categoria (com o quê), responsável (de quem) |
| **Derivado** (nunca digitado) | Calculado de fato + plano | saldo, gasto do mês, sobra, fatura, % do projeto, "comprometido", atrasado |

Cada lançamento responde a seis perguntas: **o quê** (descrição, categoria) · **quanto** · **quando** (duas
datas, R2) · **de quem** (casal/pessoa, divisão) · **por onde** (forma, conta, cartão) · **para quê**
(projeto, meta).

---

## 3. As regras do motor (invariantes)

| # | Regra | Por quê | Hoje |
|---|---|---|---|
| **R1** | **Uma verdade só.** Saldo, gasto do mês, fatura, gasto do projeto e progresso da meta são **somas de lançamentos**, nunca números digitados em dois lugares. | Dois números para a mesma coisa sempre divergem, e a pessoa para de confiar no app. | ✓ saldo, projeto, mês · **✗ meta** (o "guardado" é digitado à mão) |
| **R2** | **Dois relógios, nunca misturados na mesma conta.** *Competência* (`data`: o mês a que o gasto pertence) responde "quanto gastei em outubro"; *pagamento* (`data_pagamento`: quando o dinheiro sai) responde "o que tenho de pagar e quanto sobra na conta". Cada número da tela diz de qual relógio é. | Uma mesma parcela de cartão pertence a um mês e sai em outro; misturar produz o "o card diz R$ 145 e a lista soma R$ 2.788" que já nos queimou. | ✓ mês por competência, vencimentos por pagamento · **parcial**: o Início mostra os dois lado a lado, rotulados |
| **R3** | **Três estados e um derivado.** *Previsto* → *A pagar* → *Pago*. *Atrasado* é **derivado** (a pagar com vencimento anterior a hoje), nunca gravado. | Estado gravado envelhece; derivado está sempre certo. | ✓ A pagar/Pago e atrasado derivado · **parcial**: "previsto" vive em tabelas separadas (fixos, provisões) |
| **R4** | **O futuro já conhecido entra na conta.** O mês mostra *pago + a pagar + previsto*. A **sobra projetada** = receitas (pagas + esperadas) − despesas (pagas + a pagar) − fixos ainda não lançados − provisões do mês. | A cabeça decide pelo que vem, não pelo que passou (Ψ1). Sem isso o app é um extrato bonito. | **✓ feito (13/10)** — o Início mostra a **Sobra do mês** projetada, com a premissa à vista; a receita esperada vem do lançado ou da média dos 3 meses anteriores. **Falta** o fixo de receita (salário), que exige migration |
| **R5** | **Automação por padrão, com desfazer.** O que é regra (fixo, parcela, aporte de meta) vira lançamento **sozinho**, avisando e permitindo desfazer; confirmação só para o que é irreversível. | O padrão decide mais que a intenção (Ψ2). | **✓ feito no código (13/10)**: entram sozinhos na janela (comum: 7 dias antes; débito automático: no vencimento), com etiqueta "Fixo novo" e **Desfazer**; **liga com a 0011** (lembra o pulo), até lá fica o botão manual |
| **R6** | **O comprometido é visível.** Parcelas + fixos + provisões dos próximos 3 a 6 meses somam "já comprometido". | No parcelado, o que dói chega meses depois da compra (Ψ4). | **✓ feito (13/10)** — card "Já comprometido" no Início (próximos 3 meses: lançado + fixos + provisões) |
| **R7** | **Centavos exatos.** Tudo em centavos; o resto da divisão vai para a última parcela/parte; as somas fecham ao centavo. | Confiança. | ✓ |
| **R8** | **Privacidade por escopo, em todo lugar.** Casal: os dois veem. Individual: só o dono. Vale para contas, saldos, histórico e exportação. | A pessoa só é transparente onde se sente segura (Ψ12). | ✓ (`can_see_resp`); auditoria na 0010 (pendente) |
| **R9** | **Nada some sem rastro.** Criar, alterar e excluir registram autor e hora, não se apagam; a exclusão pede confirmação. | Confiança entre duas pessoas que mexem nos mesmos dados (Ψ12). | ✓ código · **pendente** aplicar 0010; **✗ desfazer** |
| **R10** | **Orçamento é um teto por categoria, mês a mês, com ritmo.** Compara o gasto por competência (pago + a pagar) com o teto e avisa **em dois degraus** (ritmo e estouro). | Alerta só no estouro chega tarde; ritmo dá tempo de agir (Ψ7, hipótese). | **parcial**: um valor para todos os meses; só o aviso de estouro (>100%) |
| **R11** | **Meta é dinheiro com destino.** Guardar é um **lançamento** ligado à meta; a meta soma. O aporte mensal sugerido vem do prazo. | R1 + compromisso prévio (Ψ5). | **✗** guardado digitado; ✓ aporte sugerido |
| **R12** | **Dividir é dois fatos.** *Quem pagou* e *a parte de cada um* são campos diferentes; o **acerto** é derivado e se simplifica. | Sem pagador não há "quem deve a quem". | **✗** (`split_pct` guarda só a parte) |

---

## 4. Os ritmos de uso (cadência)

A cabeça aceita **rotinas curtas e previsíveis**; recusa longas e imprevisíveis. O app é desenhado em
quatro ritmos, cada um com um **teto de tempo** (se estourar, é defeito do app, não da pessoa).

| Ritmo | A pergunta | Teto | O que o app faz |
|---|---|---|---|
| **No ato** (ao gastar) | "Anotar isso." | **~10 s** | Valor primeiro; forma, categoria e responsável **já sugeridos**; "repetir"; texto livre *(proposta: "mercado 87,50 pix")* |
| **Semanal** | "Tem algo a pagar? Algo errado?" | **~1–2 min** | O Início mostra **no máximo ~4 itens por bloco**; "marcar pago" em 1 toque; nada a decidir |
| **Mensal** | "Como foi? O que muda?" | **~10 min** | **Fechar o mês** *(proposta)*: comparativo no mesmo período, categorias que estouraram, ajuste do orçamento, aportes das metas |
| **Anual / marcos** | "O que vem de grande?" | quando surgir | Provisões (13º, IPVA, IPTU, matrícula), projetos (casamento, reforma), metas com prazo |

Regras de cadência:

- **Nunca exigir ação diária.** O app funciona com a pessoa aparecendo 2 vezes por semana.
- **Silêncio não é falha.** Semanas sem lançar → um lembrete gentil e **um** só, nunca alarme (Ψ8, Ψ11).
- **Cada ritmo tem um "fim"**: ao terminar a semana/mês o app diz "feito" — a cabeça precisa saber que
  acabou (laço fechado).

---

## 5. Psicologia → regra de produto

> **Honestidade sobre a evidência.** Quase tudo vem de contextos diferentes do nosso (previdência nos EUA,
> cartões de fidelidade, laboratório). São **hipóteses de desenho bem fundamentadas**, não garantias. A
> coluna "Força" diz o quanto confiar; a única medida real será o uso do casal (§8).

| Ψ | O que o cérebro faz | Regra de produto (o que o app faz) | Força |
|---|---|---|---|
| **Ψ1** Fricção decide | Um comportamento acontece quando **motivação, capacidade e um gatilho** coincidem; reduzir esforço é a alavanca mais confiável porque motivação oscila (modelo de Fogg [F40]). | O **caminho curto é o padrão**: lançar em poucos toques, defaults inteligentes, repetir. Cada campo obrigatório justifica a existência. | Modelo de desenho útil, não lei; fonte primária não consultada |
| **Ψ2** O padrão vence a intenção | Com **inscrição automática** a participação em planos de poupança subiu muito e o padrão "grudou" [F41]; compromisso prévio com aumento futuro elevou a poupança [F42]. | Fixos, parcelas e aportes **entram sozinhos** (R5); o valor-padrão sempre é o último usado. **Cuidado:** padrão baixo vira teto (uma versão anterior do estudo simulou que o padrão pode render menos poupança total que a escolha ativa [F41]). | **Forte** para padrões; SMarT: causalidade avaliada como baixa pelo DOL [F42] |
| **Ψ3** Caixinhas mentais | Pessoas separam o dinheiro em "contas mentais" (aluguel, mercado, viagem) e aplicam regras diferentes a cada [F43]. | Projetos, metas e categorias têm **nome humano** ("Reforma", "Viagem"), são **caixinhas visíveis**, e o total geral fica sempre à vista (o dinheiro é um só). | **Forte**: replicação de 2025 sustentou 11 de 17 achados, com mais contexto do que se pensava [F43] |
| **Ψ4** A dor de pagar | Pagar dói **na hora**; cartão e crédito **desacoplam** consumo e pagamento e anestesiam a dor [F44]; escrever o valor pago e pagar na hora fazem o gasto passado pesar mais nas decisões seguintes [F45]. | O gasto no cartão **aparece enquanto cresce** ("fatura de novembro: R$ 1.840 até agora"); o parcelado mostra o **total e o comprometido futuro** (R6). | **Forte** em laboratório; tamanho do efeito varia por contexto |
| **Ψ5** Viés do presente e compromisso | Promessas futuras são quebradas; **amarrar antes** funciona (conta com bloqueio: saldo +81 p.p. em 12 meses, mas só 28,4% aceitaram) [F46][F47]. | "**Pague-se primeiro**": aporte da meta no dia do salário, **combinado uma vez**, executado sozinho. Provisões suavizam gastos grandes (13º, IPVA). | Boa, amostra filipina específica [F47]; teoria forte [F46] |
| **Ψ6** Marcos de recomeço | Comportamentos de meta (buscas por dieta, idas à academia, compromissos assumidos) **sobem** no começo da semana, do mês, do semestre e depois de aniversários [F48]. | **O dia 1 é o dia de planejar**: lembrete único, orçamento do mês copiado e editável, metas revisadas. Também no aniversário do casal/projeto. | Boa (3 estudos de campo, observacional) |
| **Ψ7** Gradiente de meta | Esforço **aumenta perto da meta** [F49]; começar com **progresso dado** aumentou a conclusão (34% vs 19%) [F50]. | A meta mostra **% e "faltam R$ X"**; nasce com um **primeiro marco** (25/50/75%); o orçamento avisa pelo **ritmo** do mês (R10). | Moderada: vem de cartões de fidelidade; extrapolação |
| **Ψ8** Evitar a notícia ruim | Investidores **olhavam menos** quando o mercado ia mal e mais quando ia bem [F51]; perdas pesam mais que ganhos (força discutida para perdas pequenas) [F57]. | **Tom neutro**, sem vermelho-alarme nem "você estourou"; sempre **o que dá para fazer agora**; a boa notícia aparece junto ("3 contas em dia"). Quem some depois de um mês ruim volta sem bronca. | Moderada; achado de investidores, **hipótese** para orçamento doméstico; estudo posterior viu comportamento diferente por indivíduo [F51] |
| **Ψ9** Pouco por vez | A memória de trabalho segura **~4 blocos** [F52]; porém "opções demais" **não** piora a escolha em média (efeito médio ≈ 0, depende do contexto) [F53]. | Heurística: **≤ ~4 itens por bloco** + "ver mais"; atalhos para o frequente, busca para o resto. **Não** esconder o que a pessoa precisa só por parecer "muito". | Moderada: o 4 é de memória, não de interface — é regra de bolso |
| **Ψ10** "Quando X, faço Y" | Planos **se–então** aumentam a execução (d ≈ 0,65 na meta-análise) [F54]. | Tarefas e metas pedem o **gatilho**: "quando o salário cair, guardo R$ 500", "no dia 5, pago a fatura". | Boa; tamanho do efeito de fonte secundária |
| **Ψ11** Hábito leva semanas e varia | Mediana de **66 dias** para automatizar, de 18 a 254 [F55]. | Desenhar as **primeiras 8–10 semanas**: onboarding mínimo, uma ação por vez, lembrete suave, **sem castigo por falhar**. | Fraca/moderada: amostra pequena e autorrelato |
| **Ψ12** Dinheiro é assunto de casal | Desacordos sobre dinheiro foram os que **mais previram divórcio** entre os tipos de desacordo analisados (4.574 casais, observacional) [F56]. | **Transparência com privacidade** (R8), **regra de divisão acordada uma vez** (R12), acerto automático **sem cobrança pessoal**, linguagem de "o app calcula" (não "você deve"). | Associação, não causa; um estudo relacionado achou menos poder para prever divórcio [F56] |

**Anti-padrões (decisão):** sem sequência/"streak" que pune dia perdido, sem urgência falsa, sem comparar
com outras famílias, sem notificação que não seja ligada a um fato (vencimento, meta, fechamento).

---

## 6. O que isso muda no comportamento do app (proposta)

### 6.1 O número que manda no Início
Hoje o card de cima diz o **gasto** (ou o saldo) do mês — um retrato do passado. **Proposta:**

- **"Sobra do mês"** (R4): o número principal, projetado, **sempre com a frase que o explica** ("receitas
  R$ X − o que já saiu e o que vem").
- **"Pode gastar R$ Y por dia até o fim do mês"** — a sobra dividida pelos dias restantes. **Secundário e
  opcional** (revisado em 13/10, `PESQUISA_APPS_FINANCAS.md` §4/§7): um estudo sugere que o feedback exato do
  orçamento pode **aumentar** o gasto no fim do período [F77]; atenuam rolar a sobra para uma meta, menos
  precisão e janelas curtas. Quando negativa, em tom neutro: **"o mês fecha R$ Z abaixo se nada mudar"**.
- Um relógio por número (R2): "Sobra do mês" é por competência; "A pagar" é por vencimento, e o rótulo
  diz qual.
- **Receita esperada:** os fixos são só despesa (`recorrentes` não tem tipo). Duas saídas (decidir):
  fixo de receita (salário) **ou** estimar pela média dos últimos meses.

### 6.2 Lançar — três níveis
1. **Rápido** (no ato): valor + descrição; o resto sugerido pelo histórico. *(já existe; falta texto livre)*
2. **Completo**: todos os campos, para o que merece detalhe (projeto, comprovante, parcelas).
3. **Em lote**: importar extrato OFX/CSV (fase I1) e fixos automáticos — para **não** digitar.

### 6.3 Planejar
- **Fixos** viram lançamentos *a pagar* sozinhos ~N dias antes do vencimento, com aviso e desfazer (R5).
- **Orçamento** por mês, copiado do anterior, com aviso de **ritmo** e de estouro (R10).
- **Provisões** (13º, IPVA, IPTU) aparecem na sobra do mês em que caem (R4) e no "comprometido" (R6).
- **Metas**: aporte como lançamento ligado (R11), marcos, "faltam R$ X", aporte sugerido (Ψ5, Ψ7, Ψ10).

### 6.4 Cartão
Fatura derivada de parcelas + dia de fechamento/vencimento, visível **enquanto cresce** (Ψ4) e paga em um
toque. Plano detalhado em `PLANO_C1_CARTOES.md`.

### 6.5 Casal
*Quem pagou* ≠ *parte de cada um* (R12); **acerto** mensal derivado, num número só, sem cobrança pessoal;
o individual segue só do dono (R8).

### 6.6 Avisos
Poucos, previsíveis e **sempre ligados a um fato**: vencimento chegando, fatura fechando, orçamento no
ritmo de estourar, mês para fechar. Um aviso por vez; nenhum às escondidas na tela sem ação possível.

---

## 7. Estado de hoje × alvo (e ordem sugerida)

> **Ordem revisada em 13/10** pela pesquisa de apps: ver `PESQUISA_APPS_FINANCAS.md` §8 (inclui fila de
> revisão, orçamento Simples/flex e "a sobra vira meta"). A tabela abaixo é o ponto de partida.

| Peça | Hoje | Lacuna | Precisa de migration? | Sugestão de ordem |
|---|---|---|---|---|
| Sobra projetada + "pode gastar/dia" (R4) | só realizado | cálculo + receita esperada | **não** (leitura) | **1º** |
| Comprometido dos próximos meses (R6) | não existe | cálculo sobre parcelas/fixos/provisões | **não** | **1º** (junto) |
| Fixos automáticos (R5) | 1 toque | gerar ao abrir/por agendador, com desfazer | não (idempotente por `recorrente_id`+`data`) | 2º |
| Ritmo no orçamento (R10) | só estouro | aviso por ritmo; orçamento por mês | pequena (orçamento por mês) | 3º |
| Aporte da meta como lançamento (R11) | digitado | liga lançamento→meta | **sim** (coluna) | 4º |
| Cartão e fatura (C1) | só "Crédito" | cartões, `cartao_id`, pagar fatura | **sim** (0011) | 5º |
| Pagador e acerto (R12) | só a parte | `pagador_id`, saldo, acerto | **sim** | 6º |
| Fechar o mês | não existe | fluxo de fechamento | não | 7º |
| Texto livre, importar extrato | não | parser / OFX-CSV | não (I1: lote desfazível) | 8º |

A razão da ordem: **os dois primeiros não precisam de banco novo e mudam o que a pessoa sente ao abrir o
app** (do "o que gastei" para "o que vem e quanto sobra") — o maior ganho por esforço. As migrations
0008–0010 ainda não estão aplicadas; os itens com migration entram **numa só leva** depois dos ajustes.

---

## 8. Como saber se está funcionando

Somos 2 usuários: nada aqui é estatística, é **observação honesta** ao longo de 8–10 semanas (Ψ11).

| Pergunta | Sinal | Meta de bolso |
|---|---|---|
| Lançar é leve? | tempo para registrar um gasto comum | **< 15 s** |
| O app é usado sem esforço? | semanas do mês com ≥ 1 acesso | **≥ 3 de 4** |
| Os números são confiáveis? | vezes que "não bate com o banco" | **0** por mês |
| O futuro está claro? | a pessoa sabe dizer "quanto sobra" sem fazer conta | **sim** |
| Ninguém foge? | voltou depois de um mês ruim? | **sim** |
| Casal em paz com o dinheiro? | discussões por "não sei onde foi" | **menos** (qualitativo) |

Teste de 5 minutos, a cada duas semanas: entregar o app à Mariana (ou ao Afonso) e pedir três coisas —
"anota este gasto", "quanto ainda posso gastar este mês?", "o que vence esta semana?". Onde travar é onde
o desenho falhou.

---

## 9. Limites deste documento

- **Evidência emprestada.** Pesquisas em outros países e contextos; tratar como hipótese e **medir** (§8).
- **Fontes secundárias.** Vários detalhes (tamanhos de efeito, cifras) vêm de resumos de busca, não do
  artigo completo; estão marcados em `VISAO_PRODUTO.md` §8 e devem ser conferidos antes de qualquer uso
  fora do produto (por exemplo, em texto de marketing).
- **Nada aqui é aconselhamento financeiro** nem promessa de resultado; o app organiza e mostra, quem
  decide é a pessoa.
- **Decisões de produto abertas** (receita esperada, orçamento por mês, desfazer, fechamento do mês) estão
  em §6 como **proposta**; nenhuma foi implementada.
