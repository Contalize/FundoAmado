# FundoAmado — Leis de UX: o que dizem, o que a evidência sustenta e como aplicar

> **O que é:** as 18 Leis de UX do catálogo *Laws of UX* (Jon Yablonski), aprofundadas nas fontes e nas
> críticas, cada uma com a **força da evidência** e a **regra** que vira no Fundo!. Criado em 06/11/2026 a
> pedido do Afonso (*"aprofundar as 18 leis, com pesquisa, para aplicar no sistema"*).
> **Para que serve:** (1) **régua de revisão de tela** (§1); (2) base da **auditoria do app** (§7).
> **O que não é:** não muda código nem decide produto. Toda regra aqui é **proposta** até o Afonso aprovar.
> Complementa `NAVEGACAO_E_EXPERIENCIA.md` (telas, sistema visual) e `MOTOR_E_PSICOLOGIA.md` (Ψ1–Ψ12, R1–R12);
> aqui só se **liga** a eles, não se repete.
>
> **Marcas:** **[C]** página aberta e lida · **[busca]** só o resumo do resultado de busca (mesma convenção de
> `VISAO_PRODUTO.md` §8) · **[M]** citação de memória, não reconferida agora · **[feito]** confirmado no
> código em 06/11/2026.
> **Força da evidência:** **Forte** (fenômeno replicado ou meta-análise) · **Moderada** (boa base, extrapolada
> para interface) · **Fraca** (não replica, ou só observação) · **Heurística** (princípio de projeto, sem teste direto).

---

## 1. A régua (uma pergunta por lei)

Percorra ao criar ou mudar uma tela. Se uma resposta for "não", leia o bloco da lei em §3. Se duas leis
discordarem, §4.

| # | Lei | Evidência | Passa se… |
|---|---|---|---|
| L1 | Hick | Forte no laboratório · fraca como "menos é mais" | cada decisão mostra opções de um nível só, ordenadas, com a recomendada marcada, e nada foi escondido em nível extra só por parecer muito |
| L2 | Fitts | Forte | a ação principal está ao alcance do polegar, com alvo ≥ 44 px (principal 48) e folga ≥ 8 px |
| L3 | Jakob | Moderada | nenhum padrão conhecido foi reinventado sem um ganho que se possa dizer em uma frase |
| L4 | Proximidade | Forte | cada rótulo está mais perto do seu campo que do vizinho, e a folga entre grupos é maior que dentro deles |
| L5 | Semelhança | Forte | mesma função = mesma aparência; função diferente = aparência diferente; cor nunca é o único sinal |
| L6 | Conectividade uniforme | Moderada a forte | o que precisa parecer junto está no mesmo container ou ligado por linha, sem caixa dentro de caixa |
| L7 | Miller | Forte, mas o número é ≈ 4 | a pessoa não precisa lembrar nada de outra tela; ≤ ~4 informações novas por passo; números longos em grupos |
| L8 | Doherty | Moderada (1982) · limites de Nielsen são mais firmes | há sinal em 0,1 s, resultado ou progresso em ~0,4 s, "trabalhando" após 1 s, % e cancelar após 10 s |
| L9 | Von Restorff | Forte (memória) | só **uma** coisa chama atenção na tela, e não só pela cor |
| L10 | Posição serial | Forte (recordação) · hipótese em navegação | o mais importante está no começo ou no fim da lista/barra, nunca no meio |
| L11 | Pico-fim | Forte (meta-análise) | sei qual é o pior e o melhor momento do fluxo; o fim confirma o resultado e oferece desfazer |
| L12 | Zeigarnik | Fraca para memória · retomada e progresso vêm de outras leis | o progresso é visível e o que ficou pela metade se retoma sem cobrança |
| L13 | Prägnanz | Heurística | há uma leitura óbvia; gráfico e ícone têm a forma mais simples que diz o mesmo |
| L14 | Tesler | Heurística | o sistema não poderia calcular ou sugerir isto em vez de perguntar |
| L15 | Postel | Heurística · crítica forte em protocolos | aceita formatos variados, devolve padronizado, valida no servidor e mostra o que descartou |
| L16 | Parkinson | Fraca em UI | a rotina tem tempo-alvo curto e declarado, e tem fim |
| L17 | Occam | Heurística | se eu tirar este elemento nada quebra? Então tira |
| L18 | Pareto | Heurística (lei de potência) | está otimizado para o uso frequente **medido**, e o raro-mas-crítico é achável |

---

## 2. Onde a lista inicial precisa de correção

A lista de 18 que abriu esta pesquisa resume o catálogo. Conferindo nas fontes, estes pontos mudam o que
fazemos no app:

| A lista dizia | A pesquisa mostrou | Efeito no app |
|---|---|---|
| **Hick:** reduza as opções; menos é mais | A lei dá o tempo de reação ao escolher entre alternativas (cresce com log₂(n+1), não com n). Liu et al. (CHI 2020) concluem que ela tem pouco a oferecer à IHC e que, lida direito, **não** defende "menos é melhor" [busca]. Mais níveis de menu pioraram a busca (Larson & Czerwinski 1998) [busca] | Não esconder opção em nível extra. Ordenar, destacar a recomendada, atalho para o frequente. "Poucas opções" vale onde a escolha é difícil e a pessoa quer esforço mínimo (Chernev 2015) |
| **Miller:** 7 ± 2 itens | Cowan (2001) reavaliou para ≈ 4 blocos quando não dá para agrupar; o número depende da tarefa e há debate (3 a 5) [busca]. O catálogo avisa: não usar o "sete mágico" para justificar limites de design [C] | ≈ 4 é o orçamento do que a pessoa tem de **segurar na cabeça**, não um teto de itens na tela |
| **Doherty:** < 400 ms garante produtividade | Na transcrição do relatório IBM de 1982 que li, a produtividade sobe **mais que proporcionalmente** quando o tempo de resposta cai (180 → 371 transações/h entre 3,0 s e 0,3 s, programadores). **Não encontrei "400 ms" nem "viciante"** nesse texto. Que tenha saído no IBM Systems Journal não se confirmou [C/busca] | 400 ms é **orçamento de projeto**, não lei. Os limites mais firmes são os de Nielsen: 0,1 s, 1 s, 10 s [C] |
| **Zeigarnik:** lembramos melhor das tarefas incompletas | A meta-análise de Ghibellini & Meier (2025) **não achou vantagem de memória** para tarefas inacabadas; achou uma tendência geral de **retomar** tarefas interrompidas (efeito Ovsiankina) [C, resumo] | Barra de progresso continua válida, mas pelo gradiente de meta e pelo progresso dado (Ψ7), não por "tensão de tarefa aberta". Retomar rascunho sim; cobrar não |
| **Parkinson:** autopreenchimento e padrões inteligentes | Isso é economia de esforço (L14), não Parkinson. A lei trata do **prazo disponível**: o trabalho se expande até ocupá-lo. Nasceu como sátira (The Economist, 1955), sem estudo original [C] | O que dela decorre é **tempo-alvo curto e declarado** para cada rotina |
| **Pico-fim:** julgam só pelo pico e pelo fim | A meta-análise (Alaybek et al. 2022) dá suporte forte, mas a **média** da experiência inteira previu a avaliação tão bem quanto pico-fim; o efeito é mais claro quando cada pessoa vive uma só experiência e em experiências desconhecidas [busca, Wikipedia] | Cuidar do pior momento e do final **sem abandonar a média**: um final bonito não salva um fluxo ruim |
| **Posição serial:** itens importantes nas pontas da barra | Efeito sólido em recordação de listas, e em cliques de links de página (Murphy et al. 2006) [busca]. Para barras de navegação **não achei teste direto**: é hipótese razoável | Desempate, não regra. A ordem do menu se decide pelo uso real (L18) |
| **Postel:** aceite qualquer entrada | O IETF revisou o princípio (RFC 9413, 2023): tolerância demais acumula incompatibilidades, esconde defeitos e abre brechas de segurança; recomenda "intolerância virtuosa", com erros explícitos [C] | Liberal no **formato** digitado; estrito no que o servidor aceita como verdade; visível no que foi descartado |
| **Fitts:** botões grandes perto do polegar | Bordas da tela são alvos "infinitos" só com mouse; em toque, alvos na borda levaram **mais** tempo (Avrahami 2015, via NN/g) [C] | Não encostar ação crítica na borda esperando que ajude |
| **Pareto:** 80/20 | Regra de bolso; a mesma distribuição pode ser 64/4 [busca]. Com 2 usuários não existe "80% dos usuários" | Contar **eventos de uso**, não pessoas; proteger a cauda crítica (LGPD, recuperar senha, desfazer) |

---

## 3. As 18 leis

Cada bloco: o que diz · o que a evidência sustenta · regra e teste no Fundo!. "Já existe" só traz o que foi
verificado no código ou está marcado como feito nos docs.

### A. Decisão, ação e padrões

#### L1 · Lei de Hick (Hick–Hyman) — forte no laboratório; fraca como "menos é mais"

**Diz:** o tempo de escolher entre alternativas cresce com o número delas, de forma **logarítmica**:
RT ≈ a + b·log₂(n+1) [M: Hick 1952; Hyman 1953]. O catálogo a resume como "o tempo de decisão cresce com o
número e a complexidade das opções" [C].
**Evidência e limites:**
- Já na psicologia: o efeito falha com prática, compatibilidade estímulo-resposta, conjuntos muito grandes e
  dependências sequenciais [busca: Proctor & Schneider 2018].
- Em interface: Liu et al. (CHI 2020) concluem que a lei tem pouco a oferecer à IHC, que reagir a um estímulo
  raramente descreve tarefas reais, e que ela não defende "menos é melhor" [busca]. Em menus, mais profundidade
  piorou a busca na web e uma estrutura intermediária bateu a mais larga e rasa [busca: Larson & Czerwinski 1998].
- "Excesso de escolha": efeito médio ≈ 0 em 63 condições (Scheibehenne et al. 2010; ver `[F53]`). Aparece
  quando o conjunto é complexo, a tarefa é difícil, a preferência é incerta e a pessoa quer o mínimo de esforço
  (Chernev et al. 2015, 99 observações) [busca].

**Leitura prática:** é direção, não calculadora. Registrar um gasto é o caso de "esforço mínimo + preferência
incerta": aí poucas opções ordenadas e uma recomendada ajudam. Fora disso, esconder opção em nível extra tem
custo próprio.
**No Fundo!**
- **Regra:** um nível de opções por ponto de decisão; frequentes à vista, o resto em busca; recomendada
  pré-marcada (categoria pela descrição, forma = a última usada). Não criar nível só para "reduzir itens" (Ψ9).
- **Já existe:** atalhos de categoria + folha com busca; forma de pagamento em botões [feito, segundo
  NAVEGACAO §3.3 e §4.9].
- **Olhar primeiro:** Lançar; blocos do Início; "Mais" e Escolher módulos; escolha do modelo de projeto; filtros
  do Extrato.
- **Teste:** nº de alternativas por passo; tempo até o 1º toque correto no teste de 5 min (§6).
- **Anti-padrão:** três níveis para esconder nove itens; escolha obrigatória sem sugestão.

#### L2 · Lei de Fitts — forte

**Diz:** o tempo para alcançar um alvo depende da distância e do tamanho dele: T = a + b·log₂(2D/W)
[C: NN/g; Fitts 1954]. A forma mais usada hoje é a de MacKenzie, log₂(D/W + 1) [M].
**Evidência e números:**
- Em toque, o que manda é o polegar: alvo mínimo ≈ **9,2 mm** (alvo único) e **9,6 mm** (sequência, como digitar)
  com uma mão [busca: Parhi, Karlson & Bederson 2006].
- Pisos de plataforma: Apple **44 pt**, Material **48 dp** (≈ 9 mm segundo o Material) [busca; páginas oficiais
  não lidas]. WCAG 2.2, critério 2.5.8 (AA): alvo ≥ **24×24 px** CSS, ou 24 px de folga até o vizinho [C];
  critério 2.5.5 (melhorado): 44×44 px [C].
- NN/g [C]: a borda da tela só é alvo "infinito" com mouse; área invisível só ajuda se a pessoa a percebe;
  controles usados em sequência ficam juntos (Enviar perto do último campo); menu contextual perto do gatilho;
  em menu linear, ordenar por frequência.

**No Fundo!**
- **Regra:** alvo ≥ 44 px (principal 48), folga ≥ 8 px; ação principal na base, ao alcance do polegar; linha
  inteira tocável; destrutivo longe do frequente e com Desfazer; controle de sequência junto ("Pago" na linha
  do vencimento). Alvos de 44 px são piso: no principal, com uma mão, manter 48 e conferir no aparelho real.
- **Já existe:** `min-height` 44/48 px em 20+ regras de `globals.css` [feito]; Salvar fixo na base [feito, segundo
  NAVEGACAO §3.3].
- **Olhar primeiro:** `TabBar`, ações da linha (`LancamentoActions`), `PagarEmLote`, chips, seletor de mês.
- **Teste:** uso com uma mão no iPhone real; toques errados em 5 min.
- **Anti-padrão:** ícone de 24 px sem área ampliada; "Excluir" colado em "Editar"; ação crítica na borda.

#### L3 · Lei de Jakob — moderada

**Diz:** "Usuários passam a maior parte do tempo em outros sites" e preferem que o seu funcione como os que já
conhecem [C: Nielsen, "End of Web Design", 22/07/2000].
**Evidência:** observação e prática, sem estudo único. A recomendação de Nielsen é reduzir a individualidade
visual, de rótulos, de interação e de arquitetura, e reservar a distinção às decisões específicas do serviço.
Exemplo do catálogo: o YouTube (2017) deixou voltar ao visual antigo durante a transição [C]. Limite: convenção
velha ou ruim não é razão para copiar; novidade vale quando o ganho é grande e o padrão é ensinado.
**No Fundo!**
- **Regra:** estrutura convencional (barra de baixo com "Mais" no fim, "+" para criar, R$ 1.234,56, dd/mm/aaaa,
  teclado numérico no valor, seletor de data nativo, vocabulário do dia a dia: Pix, boleto, fatura, vencimento);
  novidade só no que é do produto (projetos, sobra do mês, divisão). Mudou uma tela que a Mariana já usa? Avisar
  uma vez, ou manter o caminho antigo por um tempo.
- **Já existe:** barra de 4 + "+" com "Mais" no fim [feito, segundo o comentário de `TabBar.tsx`]; ícones lucide;
  números tabulares.
- **Olhar primeiro:** tipos de campo (`inputmode`), ordem Cancelar/Salvar, jargão contábil sem a palavra comum ao lado.
- **Teste:** primeira vez com alguém de fora (fase X1 do roteiro): onde hesita, a convenção quebrou.
- **Anti-padrão:** ícone inventado para função conhecida; gesto sem pista visual.

### B. Percepção visual (Gestalt)

#### L4 · Lei da Proximidade — forte

**Diz:** objetos próximos são vistos como parte do mesmo grupo [C].
**Evidência:** princípio da Gestalt, percepção bem estabelecida [M: Wertheimer 1923]. NN/g: a proximidade pode vencer
cor e forma; recomenda rótulo colado ao campo e margem maior antes do próximo par; erros típicos: agrupar o que
não se relaciona, isolar o importante (a pessoa conclui que é opcional), ignorar que o layout responsivo
reempilha colunas e separa o que estava junto, usar espaçamento uniforme, que apaga os grupos [C]. A comparação
"12 campos × 3 grupos de 4" do artigo é ilustração, sem dados.
**No Fundo!**
- **Regra** (valores = proposta, sobre a escala 4/8/12/16/20/24 de NAVEGACAO §5): dentro do grupo ≤ 8 px, entre
  grupos ≥ 16 px; título de seção mais perto do seu conteúdo que da seção anterior; botão encostado no objeto que
  afeta; revisar em 360 px e em ≥ 1024 px.
- **Olhar primeiro:** `LancamentoForm` (campos e "Mais detalhes"), cartões do Início, linha do Extrato (valor,
  data, status), páginas em duas colunas no desktop.
- **Teste:** olhos semicerrados: dá para ver os grupos sem ler?
- **Anti-padrão:** espaçamento igual entre tudo; rótulo mais perto do campo de cima que do seu.

#### L5 · Lei da Semelhança — forte

**Diz:** elementos parecidos (cor, forma, tamanho, orientação, movimento) são percebidos como relacionados [C].
**Evidência:** Gestalt. O catálogo manda diferenciar links e navegação do texto comum [C]. Risco inverso: parecer
igual sem ser igual em função engana. (O artigo da NN/g sobre o tema não abriu.)
**No Fundo!**
- **Regra:** um papel, uma aparência: botão primário/secundário/perigoso, link, chip, linha clicável. Cor com
  significado fixo (verde = receita/pago; âmbar = a pagar; vermelho = atrasado/erro; NAVEGACAO §5), nunca como
  único sinal (WCAG 1.4.1 [M]). Um tamanho de ícone por papel. O que parece clicável é clicável, e vice-versa.
- **Olhar primeiro:** `Chips.tsx` (filtro × ação), estados pago/a pagar/atrasado, variantes de botão no CSS.
- **Teste:** listar as variantes de cada papel em `globals.css`; mais de uma sem motivo = defeito.
- **Anti-padrão:** dois chips iguais, um filtra e outro executa; vermelho como decoração (gasta o vermelho do atraso).

#### L6 · Lei da Conectividade uniforme — moderada a forte

**Diz:** elementos visualmente conectados (cor, linha, moldura) parecem mais relacionados que os sem conexão [C].
**Evidência:** Palmer & Rock (1994) propõem que uma região conectada de propriedades uniformes é a unidade básica
da organização perceptiva; Palmer (1992) descreveu a "região comum" (o que está no mesmo contorno agrupa)
[busca]. Trabalho posterior contesta só a alegação de que isso vem antes de tudo (Kimchi 2000) [busca]; o efeito
prático de contorno, fundo e linha é sólido.
**No Fundo!**
- **Regra:** container ou linha quando a relação tem de ser mais forte que a proximidade: cada bloco do Início é
  um cartão; o grupo do dia no Extrato leva seu total; parcelas ligadas à compra; etapas do projeto numa linha
  do tempo; na divisão, ligar quem pagou às partes. Sem caixa dentro de caixa; se tudo tem borda, nada agrupa.
- **Já existe:** cartões sólidos sobre fundo neutro [feito, segundo NAVEGACAO §5].
- **Olhar primeiro:** detalhe do projeto (Etapas, Itens e cotações), divisão/acertos, parcelas.
- **Teste:** níveis de moldura aninhada ≤ 2.
- **Anti-padrão:** cartão dentro de cartão dentro de cartão.

### C. Carga cognitiva e desempenho

#### L7 · Lei de Miller — forte, mas o número é ≈ 4

**Diz:** a memória de trabalho segura poucos itens; o catálogo cita 7 ± 2 [C: Miller 1956].
**Evidência:** Miller tratou da amplitude de memória imediata e do julgamento absoluto, não de interface. Cowan
(2001) reavaliou a capacidade para ≈ **4 blocos** quando não se consegue agrupar; o número depende da tarefa e do
agrupamento, e o debate segue [busca]. O catálogo avisa: não usar o "sete mágico" para justificar limites de design [C].
**No Fundo!**
- **Regra:** o orçamento de ≈ 4 vale para o que a pessoa tem de **segurar entre telas e passos**: nunca depender de
  lembrar valor de outra tela (repetir o total na confirmação; mostrar o resumo das parcelas ao salvar); ≤ ~4
  informações novas por passo de assistente; números longos em grupos (R$ 12.345,67; linha digitável do boleto em
  blocos); reconhecer em vez de lembrar (cotações lado a lado). **Não** é teto de itens numa lista de consulta: o
  Extrato mostra tudo, agrupado por dia. A heurística "≤ ~4 itens por bloco" do Início (Ψ9) é para resumos.
- **Olhar primeiro:** `LancamentoForm` (parcelas), prévia do Importar, divisão, cotações do projeto.
- **Teste:** logo após uma tela, perguntar "qual valor você acabou de ver?"; se não sabe, a tela exigiu memória.
- **Anti-padrão:** confirmação que não repete o que confirma.

#### L8 · Limiar de Doherty — moderada; os limites de Nielsen são mais firmes

**Diz:** a interação flui quando computador e pessoa respondem rápido o bastante para ninguém esperar o outro;
o catálogo fixa o ritmo em < 400 ms [C].
**Evidência:**
- Fonte: relatório da IBM, Doherty & Thadhani (1982). "Resposta" = do comando até a resposta completa na tela, em
  terminais de 1982; dados de programadores, engenheiros e equipes de dados. O resultado é uma **curva**, não um
  degrau (ver §2). Kent Beck: 400 ms é limiar prático, não constante cognitiva [busca].
- Nielsen [C]: **0,1 s** = reação instantânea (basta mostrar o resultado); **1 s** = fluxo de pensamento
  (acima disso, mostrar que o computador está trabalhando); **10 s** = limite da atenção (acima, % concluído e
  como interromper). Base: Miller 1968, Card et al. 1991, Myers 1985.
- NN/g [C]: abaixo de 1 s não usar esqueleto nem spinner (piscar incomoda); 2–10 s, spinner para um módulo;
  esqueleto para carga de página abaixo de 10 s; acima de 10 s, barra de progresso com estimativa. Esqueleto
  não substitui otimizar.

**No Fundo!** (orçamento de tempo = proposta)

| Tempo | A pessoa precisa ver | Como |
|---|---|---|
| ≤ 0,1 s | que o toque foi recebido | estado pressionado em CSS, sem rede |
| ≤ ~0,4 s | o resultado ou progresso claro | atualização otimista (`useOptimistic`) nas ações rápidas |
| > 1 s | que o app está trabalhando | esqueleto (página) ou spinner (módulo) |
| > 10 s | % e como cancelar | barra de progresso (Importar extrato, leitor de cupom) |

- **Regra:** cumprir a tabela nas telas quentes (Lançar, Pago, Pagar em lote). **Sem atraso artificial** para
  "parecer que trabalhou": num app de dinheiro fere a confiança (R1) e a regra "sem urgência falsa".
- **Já existe** [feito, verificado]: esqueleto só após 300 ms, com `role="status"` (`(app)/loading.tsx` +
  `.carregando` em `globals.css`); atualização otimista na lista de compras (`ItemDaLista.tsx`,
  `AdicionarItem.tsx`); `useFormStatus` no botão de login (`BotaoEnviar.tsx`).
- **A conferir na auditoria:** se Salvar lançamento, Pago e Pagar em lote respondem em < 0,4 s percebidos.
- **Teste:** INP (Interaction to Next Paint) ≤ 200 ms é "bom" [M: web.dev]; medir no Chrome/Lighthouse com rede 4G.
- **Anti-padrão:** spinner para tudo; esqueleto que pisca em < 1 s; salvar sem nenhum sinal.

### D. Memória e atenção

#### L9 · Efeito Von Restorff (isolamento) — forte para memória

**Diz:** entre itens parecidos, o que difere é o mais lembrado [C: von Restorff 1933].
**Evidência:** efeito de memória de laboratório. Hunt (1995) mostra que "distintivo" é relativo ao contexto, não só
saliência perceptiva [busca]. Em interface o mecanismo mais relevante é a **saliência** (chama o olho), e a regra
prática é a mesma: contraste raro. O catálogo pede contenção, para os itens não competirem nem parecerem
anúncio, e atenção a daltonismo e a sensibilidade a movimento [C].
**No Fundo!**
- **Regra:** uma ênfase por tela: 1 botão preenchido (a ação principal), 1 número-herói ("Sobra do mês" no
  Início), 1 alerta por vez. Ênfase = tamanho, peso e forma, não só cor. O "+" isolado no centro da barra é o
  uso ideal. Destaque não é alarme (Ψ8).
- **Já existe:** cor nunca é o único sinal [feito, segundo NAVEGACAO §5]; `prefers-reduced-motion` em
  `globals.css:1189` [feito]. Selos de pendência só em Início e Projetos continuam **proposta** (NAVEGACAO §4.5).
- **Olhar primeiro:** Início (quantos cartões "gritam"?), Planejar, divisão.
- **Teste:** "o que você faria primeiro nesta tela?" → aponta um só alvo.
- **Anti-padrão:** três botões coloridos lado a lado; destaque em tudo.

#### L10 · Efeito de Posição Serial — forte em recordação; hipótese em navegação

**Diz:** lembramos melhor do primeiro (primazia) e do último (recência) item de uma série [C].
**Evidência:** recordação livre bem estabelecida [M: Murdock 1962]; um intervalo ocupado apaga a recência e
preserva a primazia [M: Glanzer & Cunitz 1966]. Em links de página há primazia no 1º e recência no último
(Murphy, Hofacker & Mizerski 2006), e a recência parece vir mais da memória de curto prazo que do olhar
(Hofacker & Murphy 2009, 40 mil visitantes) [busca]. Para barras de navegação não achei teste direto.
**No Fundo!**
- **Regra:** o mais importante nas pontas, o menos importante no meio, em listas, barras e resumos. Desempate,
  não dogma.
- **Já existe:** no celular, Início · Extrato · "+" · 1º módulo ativo · "Mais" [feito, segundo o comentário de
  `TabBar.tsx`]. Início ocupa a ponta de primazia; "Mais" ocupa a de recência por convenção (L3); o "+" se
  destaca por isolamento (L9), não por posição.
- **Pergunta aberta (D1, §7):** a 4ª aba é o 1º módulo ativo na ordem Planejar → Projetos → Tarefas → Mercado
  (`modulos.ts`). Quem tem Planejar e Mercado ativos fica com Mercado dentro do "Mais". Essa ordem segue o uso real?
- **Teste:** depois de uma semana, pedir de memória o que tem no menu; contar toques por aba.
- **Anti-padrão:** reordenar o menu a cada versão (quebra a memória motora, L3).

#### L11 · Regra do Pico-Fim — forte (meta-análise)

**Diz:** a experiência é julgada principalmente pelo momento mais intenso e pelo final [C].
**Evidência:** Kahneman, Fredrickson, Schreiber & Redelmeier (1993): mão em água a 14 °C por 60 s; na 2ª rodada
mais 30 s a 15 °C; 80% escolheram repetir a mais longa, porque terminava menos mal (segundo a NN/g) [C]. Meta-análise de
Alaybek et al. (2022, *OBHDP* 170:104149): efeito pico-fim grande (r ≈ 0,57; 85 e 95 estudos) e duração pouco
influente [busca]; mas a média da experiência inteira previu a avaliação tão bem quanto pico-fim, e o efeito é
mais confiável entre sujeitos e em experiências desconhecidas [busca, Wikipedia]. NN/g: memória é um
"conjunto de retratos", não um registro fiel; terminar o fluxo em tom positivo; falha inevitável (queda,
erro): explicar, estimar quando volta, nunca culpar [C].
**No Fundo!** (mapa = proposta, a validar no teste de 5 min)

| Momento | Tipo | O que fazer |
|---|---|---|
| 1º lançamento salvo | pico positivo | mostrar o efeito no que importa ("Sobra do mês: R$ X"), sem festa |
| número que não bate com o banco | pico negativo (o pior) | R1/R7; mostrar como o número foi calculado |
| fim do Importar extrato | final | "N novos, M duplicados ignorados" + Desfazer o lote |
| erro ao salvar | pico negativo | dizer o que houve, que o digitado foi mantido e o que fazer; nunca culpar |
| orçamento estourado | pico negativo | tom neutro + o que dá para fazer agora (Ψ8) |
| meta atingida · mês fechado em dia | pico positivo | reconhecimento sóbrio; sem urgência falsa |
| fim de cada fluxo (Lançar, Pagar, Convidar) | final | confirmar o resultado + próxima ação + Desfazer |

- **Teste:** ao fim da sessão de 5 min: "o que foi pior? e como terminou?".
- **Anti-padrão:** pop-up "tem certeza que quer sair?" no final; fluxo que acaba sem confirmação.

#### L12 · Efeito Zeigarnik — fraco para memória

**Diz:** lembramos melhor de tarefas incompletas que das concluídas [C: Zeigarnik, anos 1920].
**Evidência:** a meta-análise de 2025 (Ghibellini & Meier, 12(1), *Humanities and Social Sciences Communications*)
**não achou vantagem de memória** para tarefas inacabadas e conclui que o efeito não tem validade universal;
achou uma **tendência geral a retomar** tarefas interrompidas (Ovsiankina) [C, só o resumo]. O que sustenta barra
de progresso é outra pesquisa: gradiente de meta (`[F49]`) e progresso dado (`[F50]`), ambos já em Ψ7; e planejar
de forma específica reduz a intrusão de metas pendentes [M: Masicampo & Baumeister 2011].
**No Fundo!**
- **Regra:** (1) progresso visível em tudo que tem passos (meta: % e "faltam R$ X"; projeto; onboarding); (2) o que
  ficou pela metade pode ser retomado (rascunho do lançamento: **candidato**, D2); (3) sem cobrança: nada de ponto
  vermelho eterno nem sequência (anti-padrões de `MOTOR_E_PSICOLOGIA.md` §5); (4) onde há pendência, oferecer um
  plano ("no dia 5, pago a fatura", Ψ10) em vez de culpa.
- **Olhar primeiro:** Metas, Projetos, fluxo de Novo projeto, onboarding.
- **Teste:** fechar o Lançar no meio e voltar: o que a pessoa encontra?
- **Anti-padrão:** "perfil 70% completo" sem benefício claro; sequência que pune o dia perdido.

### E. Simplicidade, foco e arquitetura

#### L13 · Lei de Prägnanz (boa forma) — heurística

**Diz:** interpretamos imagens ambíguas ou complexas da forma mais simples possível, porque custa menos esforço [C].
**Evidência:** princípio descritivo da Gestalt (Wertheimer, Koffka, Köhler). O catálogo afirma que "pesquisas
confirmam" melhor processamento e memória de figuras simples; não verifiquei a fonte dessa frase.
**No Fundo!**
- **Regra:** cada gráfico responde **uma** pergunta na forma mais simples (barras para comparar categorias; barras
  ou linha para a tendência dos meses; sem 3D; poucas séries e "Outros"); ícone: lucide, traço, uma metáfora;
  alinhar a poucas bordas; números tabulares [feito, `globals.css`].
- **Olhar primeiro:** `GraficoMeses.tsx`, "Por categoria", ícones e ilustrações de estado vazio.
- **Teste:** 5 segundos olhando o gráfico: "o que ele diz?".
- **Anti-padrão:** rosca com 12 fatias; ilustração decorativa que compete com o texto.

#### L14 · Lei de Tesler (conservação da complexidade) — heurística

**Diz:** todo sistema tem uma complexidade que não dá para eliminar; ou o sistema a absorve, ou a pessoa [C].
**Evidência:** Larry Tesler, anos 1980, contada em Saffer, *Designing for Interaction* [C, via catálogo; a página do
próprio Tesler não abriu]. O catálogo situa a ideia no Xerox PARC, em meados dos anos 1980; outras fontes falam em
Apple, onde ele a refinou: **a data e o lugar não foram conferidos**. Exemplo dele: vale o engenheiro gastar uma semana a
mais para poupar um minuto a milhões de pessoas. Contraponto (Tognazzini): quando se simplifica, as pessoas
tentam tarefas mais complexas [C].
**No Fundo!**
- **Regra** (é a lei que **define o produto**, P1): para cada campo ou decisão, perguntar em ordem: (1) o sistema
  já sabe? derivar (saldo, sobra, fatura); (2) dá para sugerir pelo histórico? (categoria, forma, conta);
  (3) há um padrão sensato? (data = hoje, responsável = quem lança); (4) só então perguntar, e **uma vez**
  (regra de divisão combinada e executada sozinha, R12). A complexidade irredutível (competência × pagamento,
  rateio) fica no sistema e aparece na hora certa, em linguagem comum.
- **Já existe:** categoria sugerida pela descrição [feito, segundo NAVEGACAO §3.3]; fixos que entram sozinhos com
  Desfazer [feito no código, segundo MOTOR R5]; importação que entende formatos de banco [feito, L15].
- **Contraponto:** com lançar fácil, a pessoa lança mais (parcelas, rateios): lista e busca precisam aguentar.
- **Teste:** lançar uma despesa comum em ≤ 10 s e ≤ 4 toques além de valor e descrição (Q1).
- **Anti-padrão:** pedir de novo o fechamento da fatura a cada compra; pedir "competência" à pessoa.

#### L15 · Lei de Postel (robustez) — heurística; crítica forte em protocolos

**Diz:** "seja conservador no que envia e liberal no que aceita" [C]. A forma mais antiga que o IETF cita está na
especificação do IP (RFC 760, 1980): "conservadora no comportamento de envio e liberal no de recepção"; o RFC 1958
diz "seja estrito ao enviar e tolerante ao receber" [C].
**Evidência:** a RFC 9413 (2023) é a revisão do próprio IETF: tolerar entrada defeituosa acumula problemas,
implementações passam a copiar defeitos ("bug-for-bug"), e "esconder as consequências das variações incentiva
esconder problemas", com risco de segurança. Recomenda "intolerância virtuosa": tratamento explícito das
condições anormais, com erro claro. Vale onde as pontas podem ser atualizadas [C].
**No Fundo!** (formulário não é protocolo, mas a crítica vale para importação e segurança)
- **Regra:** **liberal na forma que a pessoa digita** (87,5 · 87.50 · R$ 87,50; 5/11 · 05/11/26 · hoje; CPF com ou
  sem pontos; busca sem acento e sem caixa); **conservador na saída** (R$ 1.234,56; dd/mm/aaaa; igual em toda
  tela); **estrito no que o servidor aceita como verdade** (revalidar tudo na server action; `household_id` e
  `created_by` vêm do contexto, nunca do formulário, como no CLAUDE.md); **devolver a interpretação** ("Entendi
  R$ 1.234,00") para o erro de leitura aparecer, sobretudo "1.234" (milhar ou decimal?). Importar: aceitar vários
  formatos, mas **mostrar na prévia** o que foi descartado ou ficou ambíguo.
- **Já existe:** `parseNumeroBR` e `parseData` em `web/src/lib/importar.ts` (linhas 80 e 95) aceitam "1.234,56",
  "-R$ 12,30", "(12,30)", "15/01/26", "20260115"; ponto único + 3 dígitos = milhar [feito].
- **A conferir:** se o campo de valor do Lançar usa o mesmo parser; texto livre ("mercado 87,50 pix") está na fila
  (NAVEGACAO §6).
- **Anti-padrão:** rejeitar "87,50" por ter vírgula; máscara que impede colar; aceitar qualquer coisa no servidor;
  descartar linha do extrato sem avisar.

#### L16 · Lei de Parkinson — fraca em UI

**Diz:** qualquer tarefa se expande até ocupar todo o tempo disponível [C].
**Evidência:** ensaio humorístico de C. Northcote Parkinson, *The Economist*, 1955; livro de 1958; **sem estudo
original** [C]. Formalizada em modelo teórico de comportamento de trabalhadores (Gutierrez & Kouvelis 1991,
*Management Science* 37(8)) [busca]; não é evidência empírica de interface. Efeito vizinho: a "síndrome do
estudante" (começar só perto do prazo). Prazos autoimpostos ajudam, mas menos que os externos [M: Ariely &
Wertenbroch 2002].
**No Fundo!**
- **Regra:** toda rotina tem tempo-alvo curto e **declarado** ("leva ~2 min"): no ato ≈ 10 s; semanal ≈ 1–2 min;
  mensal ≈ 10 min (MOTOR §4); Importar extrato < 2 min (I1). Rotina sem fim claro ("revise tudo") não entra.
  Cada ritmo termina com "feito". Prazo falso é anti-padrão.
- **Olhar primeiro:** "Fechar o mês" (proposta), onboarding, Importar.
- **Teste:** cronometrar os rituais com a Mariana a cada duas semanas (MOTOR §8).
- **Anti-padrão:** contagem regressiva falsa; tarefa aberta sem estimativa.

#### L17 · Navalha de Occam — heurística

**Diz:** entre hipóteses que predizem igualmente bem, escolher a de menos suposições [C: William of Ockham,
c. 1287–1347]. A fórmula latina famosa é posterior a ele [M].
**Evidência:** princípio filosófico de parcimônia; não é empírico para interface. O catálogo: remover o que for
possível sem comprometer a função; considerar pronto quando nada mais sai [C]. Limite: a mesma página de Hick
alerta contra simplificar até virar abstrato; Tesler lembra que a complexidade só muda de lugar.
**No Fundo!**
- **Regra:** antes de acrescentar campo, tela, configuração, borda, ícone ou texto: "o que quebra se eu tirar?".
  Um caminho em vez de três (salvo atalho de frequência); um número, um lugar (R1). Já é a regra do projeto:
  "poucas funções, mas muito bem feitas" (CLAUDE.md).
- **Olhar primeiro:** nº de seções em Configurações, nº de blocos do Início, textos de ajuda.
- **Teste da remoção:** tirar o elemento num protótipo e refazer a tarefa de 5 min.
- **Anti-padrão:** uma configuração para cada preferência; texto que explica o óbvio.

#### L18 · Princípio de Pareto (80/20) — heurística

**Diz:** para muitos eventos, ≈ 80% dos efeitos vêm de ≈ 20% das causas [C].
**Evidência:** Pareto notou ≈ 80% das terras da Itália nas mãos de ≈ 20% da população (a datação varia nas
fontes); Juran generalizou como "poucos vitais, muitos triviais" [busca, Wikipedia]. Liga-se à distribuição de
Pareto (lei de potência; Newman 2005 [M]). **80/20 é regra de bolso:** a razão muda com o recorte (64/4 é o mesmo
fenômeno).
**No Fundo!**
- **Regra:** (1) medir o uso real antes de polir: com 2 pessoas, contar **eventos** (quais telas e ações
  concentram o uso: lançar, marcar pago, ver a sobra) e pôr esses ≈ 20% na primeira tela, a ≤ 1 toque;
  (2) atalhos por frequência [feito: categorias mais usadas]; (3) auditoria ordenada por frequência × gravidade;
  (4) **cauda crítica:** raro não é sem importância; excluir meus dados (LGPD), recuperar senha e desfazer
  precisam ser achados (Configurações e busca) e funcionar sempre.
- **Teste:** contagem de toques por tela e ação por duas semanas (D3: como medir sem ferir a privacidade).
- **Anti-padrão:** polir a tela rara; esconder o raro-crítico.

---

## 4. Quando duas leis brigam

| Tensão | Desempate (proposta) |
|---|---|
| **L1 Hick × L14 Tesler × L17 Occam** (menos opções × não esconder × tirar elementos) | Padrão sensato + "Mais detalhes" sempre à vista. Nunca mover para outro nível o que é frequente |
| **L3 Jakob × L9 Von Restorff** (convenção × destaque) | Estrutura convencional, destaque único e próprio |
| **L8 Doherty × L11 Pico-fim** (rapidez × final percebido) | Responder rápido, mas deixar a confirmação na tela o tempo de ser lida |
| **L10 Posição serial × L3 Jakob** ("Mais" ocupa a ponta de recência) | Vale a convenção; reordenar o menu só com evidência de uso (L18) |
| **L15 Postel × segurança e R1** | Aceitar formas, não aceitar autoridade; nunca "adivinhar" valor em silêncio: ecoar a interpretação |
| **L12 Zeigarnik × anti-padrões** (sequência, urgência falsa) | Progresso sim; cobrança não |
| **L18 Pareto × cauda crítica** | Otimizar o frequente, garantir o mínimo no raro-crítico |
| **L2 Fitts × segurança** (frequente à mão × destrutivo longe) | Frequente na base; destrutivo afastado e com Desfazer |
| **L7 Miller × listas de consulta** | Blocos de resumo curtos; listas completas agrupadas (por dia, por mês) |

---

## 5. Para todos os usuários

As leis descrevem a pessoa média; o app tem de servir quem foge da média. Pontos que as leis, sozinhas, não cobrem:

- **Motor (L2):** uma mão, polegar, tremor: 44/48 px e folga de 8 px. O critério AA do WCAG (24 px) é piso, não meta.
- **Visão (L4, L5, L9):** cor nunca sozinha; contraste; texto ampliado a 200% sem quebrar os grupos (a proximidade
  muda quando o layout reempilha); tamanho do texto em Aparência (NAVEGACAO §3.6, **[novo]**).
- **Cognição (L1, L7, L14):** pouca coisa na cabeça, sem jargão, sem relógio contra a pessoa: L8 e L16 medem o
  **sistema**, não impõem pressa a quem usa.
- **Movimento (L9, L11):** `prefers-reduced-motion` [feito, `globals.css:1189`]; reconhecimentos sóbrios.
- **Leitor de tela:** `role="status"` no esqueleto [feito]; `aria-current` na aba [feito, segundo NAVEGACAO §4.4];
  rótulo nos ícones de ação ("Mais ações", `LancamentoActions`) [feito].
- **Quem entra depois (trisal, grupo, convidado):** rótulos neutros (NAVEGACAO §9.5: "Casal" × "Família"); L3 vale
  para quem nunca viu o app.
- **Aparelho de teste:** o celular real em uso, não só o emulador.

---

## 6. Como medir

O app tem 2 usuários: nada aqui é estatística, é observação honesta (`MOTOR_E_PSICOLOGIA.md` §8). O teste de
5 minutos de lá ("anota este gasto · quanto posso gastar · o que vence esta semana") ganha três perguntas:

| Teste | Como | Leis |
|---|---|---|
| **"O que você faria primeiro?"** | mostrar a tela 5 s e pedir o primeiro toque | L9, L13 |
| **"Qual valor você acabou de ver?"** | logo depois de uma tela de confirmação | L7 |
| **"O que foi pior? Como terminou?"** | ao fim da sessão | L11 |
| **Uma mão, no celular real** | executar Lançar e Pago com o polegar | L2 |
| **Olhos semicerrados** | os grupos aparecem sem ler? | L4, L5, L6, L9 |
| **Cronômetro e INP** | tempo até o sinal; INP ≤ 200 ms nas telas quentes | L8, L16 |
| **Contagem** | opções por passo; elementos removíveis; toques por tarefa | L1, L17, L18 |
| **Primeira vez, alguém de fora** | observar onde hesita (fase X1) | L3 |

---

## 7. Próximos passos e decisões em aberto

**Auditoria feita em 06/11/2026:** o app foi lido contra a régua do §1 por quatro instâncias do `avaliador-produto`
(só leitura). O resultado, ordenado por **frequência × gravidade** (L18), está em `AUDITORIA_LEIS_UX.md`
(35 achados, lotes de correção e as decisões D6–D10). Falta o Afonso escolher o que corrigir. Nada foi mudado no
código por esta pesquisa nem pela auditoria.

**Decisões em aberto (do Afonso):**
- **D1 · Ordem do menu (L10, L18):** manter "1º módulo ativo na ordem Planejar → Projetos → Tarefas → Mercado" na
  barra ou ordenar pelo uso real?
- **D2 · Rascunho de lançamento retomável (L12):** vale a pena? É candidato, não pedido.
- **D3 · Medir o uso (L18):** contagem mínima de ações (onde guardar, à luz da LGPD) ou só observação com o casal?
- **D4 · Orçamento de resposta (L8):** adotar 0,1 / ~0,4 / 1 / 10 s e INP ≤ 200 ms como critério de aceite das
  telas quentes?
- **D5 · Régua como rotina:** incluir o §1 no agente `avaliador-produto` (`.claude/agents/`) e usá-lo como
  checklist de tela nova? Exige editar o agente.

**Limites desta pesquisa:**
- **Não abriram:** o texto do próprio Tesler (nomodes.com), os artigos da NN/g sobre Semelhança e Zeigarnik, o texto
  completo do CHI 2020 (bloqueio anti-robô) e o da meta-análise de 2025 (só o resumo). Esses pontos vêm de resumos.
- **Papers originais** (1912–1966) não foram lidos; as referências **[M]** são de memória e devem ser conferidas
  antes de uso fora do produto (mesma regra de `MOTOR_E_PSICOLOGIA.md` §9).
- **Evidência emprestada:** estudos de laboratório e de outros contextos; a medida real é o uso do casal.

---

## 8. Fontes

Consultadas em 06/11/2026.

**[C] Abertas e lidas**
- Yablonski, *Laws of UX*, uma página por lei: [Hick](https://lawsofux.com/hicks-law/) ·
  [Fitts](https://lawsofux.com/fittss-law/) · [Jakob](https://lawsofux.com/jakobs-law/) ·
  [Proximidade](https://lawsofux.com/law-of-proximity/) · [Semelhança](https://lawsofux.com/law-of-similarity/) ·
  [Conectividade uniforme](https://lawsofux.com/law-of-uniform-connectedness/) ·
  [Miller](https://lawsofux.com/millers-law/) · [Doherty](https://lawsofux.com/doherty-threshold/) ·
  [Von Restorff](https://lawsofux.com/von-restorff-effect/) · [Posição serial](https://lawsofux.com/serial-position-effect/) ·
  [Pico-fim](https://lawsofux.com/peak-end-rule/) · [Zeigarnik](https://lawsofux.com/zeigarnik-effect/) ·
  [Prägnanz](https://lawsofux.com/law-of-pr%C3%A4gnanz/) · [Tesler](https://lawsofux.com/teslers-law/) ·
  [Postel](https://lawsofux.com/postels-law/) · [Parkinson](https://lawsofux.com/parkinsons-law/) ·
  [Occam](https://lawsofux.com/occams-razor/) · [Pareto](https://lawsofux.com/pareto-principle/)
- NN/g, [Fitts's Law and Its Applications in UX](https://www.nngroup.com/articles/fitts-law/)
- NN/g, [The Peak–End Rule](https://www.nngroup.com/articles/peak-end-rule/)
- Nielsen, [Response Times: The 3 Important Limits](https://www.nngroup.com/articles/response-times-3-important-limits/)
- NN/g, [Skeleton Screens 101](https://www.nngroup.com/articles/skeleton-screens/)
- Nielsen, [End of Web Design](https://www.nngroup.com/articles/end-of-web-design/) (22/07/2000; Lei de Jakob)
- NN/g, [Proximity Principle in Visual Design](https://www.nngroup.com/articles/gestalt-proximity/)
- W3C, [WCAG 2.2 — Target Size (Minimum)](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)
- IETF, [RFC 9413 — Maintaining Robust Protocols](https://www.rfc-editor.org/rfc/rfc9413.html)
- Doherty & Thadhani (1982), *The Economic Value of Rapid Response Time*, IBM — [transcrição de terceiro](https://jlelliotton.blogspot.com/p/the-economic-value-of-rapid-response.html)
- Ghibellini & Meier (2025), [Interruption, recall and resumption](https://ideas.repec.org/a/pal/palcom/v12y2025i1d10.1057_s41599-025-05000-w.html) (só o resumo)
- Wikipedia, [Duration neglect](https://en.wikipedia.org/wiki/Duration_neglect) (secundária; sobre Alaybek 2022)

**[busca] Só o resumo do resultado de busca**
- Alaybek et al. (2022), *OBHDP* 170:104149, doi 10.1016/j.obhdp.2022.104149
- Cowan (2001), *Behavioral and Brain Sciences* 24(1): [PubMed](https://pubmed.ncbi.nlm.nih.gov/11515286/)
- Proctor & Schneider (2018), *QJEP* 71(6):1281–1299: [PubMed](https://www.pubmed.gov/28434379/)
- Liu, Gori, Rioul, Beaudouin-Lafon & Guiard (2020), [How Relevant is Hick's Law for HCI?](https://researchportal.ip-paris.fr/en/publications/how-relevant-is-hicks-law-for-hci/), CHI 2020
- Larson & Czerwinski (1998), [Web Page Design: Implications of Memory, Structure and Scent](https://www.microsoft.com/en-us/research/publication/web-page-design-implications-memory-structure-scent-information-retrieval/), CHI '98
- Scheibehenne, Greifeneder & Todd (2010), *Journal of Consumer Research* (ver `[F53]` em `VISAO_PRODUTO.md`); Chernev, Böckenholt & Goodman (2015), *J. Consumer Psychology* 25(2):333–358: [Kellogg](https://www.kellogg.northwestern.edu/faculty/research/detail/2015/when-product-assortment-leads-to-choice-overload-a-conceptual)
- Parhi, Karlson & Bederson (2006), [Target Size Study for One-Handed Thumb Use](https://www.microsoft.com/en-us/research/?p=155150), MobileHCI 2006
- Apple 44 pt e Material 48 dp, em resumo secundário: [OpenReplay](https://blog.openreplay.com/improving-tap-targets-mobile-ux/) (páginas oficiais não lidas)
- Palmer & Rock (1994), *Psychonomic Bulletin & Review* 1(1):29–55: [PDF](https://link.springer.com/content/pdf/10.3758/BF03200760.pdf)
- Hunt (1995), *Psychonomic Bulletin & Review* 2(1):105–112, doi 10.3758/BF03214414
- Murphy, Hofacker & Mizerski (2006), *JCMC* 11(2):522–535: [dblp](https://dblp.org/rec/journals/jcmc/MurphyHM06.html); Hofacker & Murphy (2009), *Direct Marketing: An International Journal*
- Gutierrez & Kouvelis (1991), *Management Science* 37(8):990–1001: [IDEAS](https://ideas.repec.org/a/inm/ormnsc/v37y1991i8p990-1001.html)
- Wikipedia, [Pareto principle](https://en.wikipedia.org/wiki/Pareto_principle) (secundária)
- Kent Beck, [The Precious Eyeblink](https://newsletter.kentbeck.com/p/the-precious-eyeblink)

**[M] De memória, a conferir**
Hick (1952), *QJEP* 4(1):11–26 · Hyman (1953), *J Exp Psychol* 45(3):188–196 · Fitts (1954), *J Exp Psychol*
47(6):381–391 · MacKenzie (1992) · Miller (1956), *Psychological Review* 63(2):81–97 · Wertheimer (1923),
*Psychologische Forschung* 4:301–350 · von Restorff (1933), *Psychologische Forschung* 18:299–342 · Murdock
(1962), *J Exp Psychol* 64(5):482–488 · Glanzer & Cunitz (1966), *JVLVB* 5(4):351–360 · Zeigarnik (1927),
*Psychologische Forschung* 9:1–85 · Masicampo & Baumeister (2011), *JPSP* 101(4):667–683 · Ariely &
Wertenbroch (2002), *Psychological Science* 13(3):219–224 · Newman (2005), *Contemporary Physics* 46(5):323–351 ·
WCAG 1.4.1 (Use of Color) · INP ≤ 200 ms (web.dev).
