# FundoAmado — Visão de produto e pesquisa

> Documento vivo. Registra **a intenção do produto**, **o que a pesquisa encontrou** (com fonte) e **o que
> vem a seguir**, para que nada disso dependa de memória de conversa. Criado em 08/10/2026 a partir do
> pedido do Afonso. Plano técnico/fases: `README.md` e `PLANO_PROFISSIONALIZACAO.md` (esta pasta e a
> anterior). **Navegação, telas e design:** `NAVEGACAO_E_EXPERIENCIA.md` (esta pasta). **Motor, regras e psicologia de uso:** `MOTOR_E_PSICOLOGIA.md`. **Apps de finanças (o que fazem e o que a pesquisa diz):** `PESQUISA_APPS_FINANCAS.md`. **As 18 Leis de UX (régua de revisão de tela, com a força da evidência):** `LEIS_UX.md`. Regra de ouro: **fatos têm fonte; decisões e propostas são marcadas como tal.**

---

## 1. Intenção

O FundoAmado nasceu como o ERP financeiro de um casal (Apps Script + Sheets). **Plano (decidido em 08/10/2026):**
validar primeiro em uso real com o Afonso e a Mariana e, depois, **lançar no mercado** — por isso a
privacidade/LGPD entra desde o início (§3.6), não no fim. Ele vira um app para **qualquer
grupo de pessoas que compartilha vida e dinheiro** — casal, casal que está se casando, casais de qualquer
composição, trisais, quem divide moradia e projetos. Ele cobre:

1. **Finança do dia a dia** — pessoal, do casal, do grupo: lançamentos, fixos, orçamento, metas, quem deve
   a quem.
2. **Projetos de vida com início, meio e fim** — casamento (cerimônia, festa, buffet, cerimonialista,
   convidados, confirmações), reforma, compra de imóvel (financiamento), lua de mel/viagem. Cada projeto é
   financeiro **e** operacional: tem fases, tarefas, fornecedores, contratos, datas e confirmações.
3. **Valor sem esforço** — o usuário faz o mínimo possível; o app sugere, calcula, lembra e preenche.

### Princípios (guiam toda decisão de tela, dados e automação)

| # | Princípio | Na prática |
|---|---|---|
| P1 | **Menos ação, mais valor** | Sugerir antes de perguntar. Defaults inteligentes. Gerar sozinho o que dá para gerar (tarefas de um template, parcelas de um contrato, lançamentos previstos). Cada campo que o usuário precisa preencher tem de justificar a existência. |
| P2 | **Ninguém fica de fora** | "Família" com N membros (já existe: `households.max_members`, de 2 a 10). Sem campo de gênero, sem papéis fixos ("noiva/noivo", "marido/esposa"). Rótulos vêm dos **nomes** dos membros. Estado civil, regime de bens e tipo de cerimônia são **opcionais**. |
| P3 | **Assertivo** | Números que conferem (competência, parcelas, rateio) e avisos que importam (atrasado, estourou orçamento, falta confirmar). Melhor mostrar pouco e certo do que muito e ruidoso. |
| P4 | **Bonito e usável no celular** | Mobile-first (o uso real é no iPhone), poucos toques, estados vazios que ensinam o próximo passo, acessibilidade (contraste AA já aplicado). |
| P5 | **Transparente e privado** | O que é do grupo todos veem; o que é individual só o dono vê (já implementado: `can_see_resp`). |
| P6 | **Poucas funções, muito bem feitas** | Herdado do projeto: não adicionar o que não tem uso. Cada módulo entra completo ou não entra. |
| P7 | **Cada um vê só o que usa** | Todos os módulos (reforma, imóvel, casamento, viagem, convidados…) vêm **visíveis por padrão**, e cada pessoa pode **ocultar** os que não quer em Configurações. Ocultar não apaga nada; só tira da navegação e do Início. |
| P8 | **Privacidade desde o desenho (LGPD)** | Coletar o mínimo, explicar em linguagem clara, deixar a pessoa ver/exportar/corrigir/apagar os próprios dados, registrar consentimento com versão e data, e ter plano para incidente. Detalhes e fontes em §3.6. |

> **Nota jurídica (não é consultoria):** o app organiza **finanças e tarefas**; não produz efeito jurídico
> nem exige que a relação seja reconhecida por lei. Para referência de contexto: o casamento civil entre
> pessoas do mesmo sexo é garantido em cartório pela Resolução CNJ 175/2013 [F1]; já o CNJ decidiu em
> 26/06/2018 que cartórios não podem lavrar escritura pública de **união poliafetiva** (três ou mais
> pessoas) [F2]. Por isso o produto trata "casamento", "união estável" e "regime de bens" como **atributos
> opcionais de um projeto**, nunca como pré-requisito de uso, e o rateio financeiro funciona para N pessoas
> independentemente do status legal. Textos jurídicos exibidos ao usuário devem sempre sugerir confirmar com
> cartório/advogado.

---

## 2. O que o Apps Script já tinha (para trazer ao app novo)

Inventário do legado (`Código.gs`, `Scripts.html`, `View*.html`). Só o essencial; o código segue em raiz.

| Módulo legado | Detalhe | Estado no web |
|---|---|---|
| **Tarefas do casamento por fase** | `faseCasamento`: *Sem Fase · 12–9 meses · 6–3 meses · Mês do evento · Semana do evento*; + prioridade, "aguardando de", comentários, valor estimado | Tarefas existem (0005) **sem fase** e sem valor estimado/comentários |
| **Convidados** | Nome do grupo · **Lado** (Afonso/Mariana/Em comum) · Adultos · Crianças · Status (Confirmado/Recusado/…) | **Não existe**; os grupos da planilha de produção não foram importados |
| **Fases da reforma** (`FASES_REFORMA`) | Demolição · Elétrica/Hidráulica · Alvenaria/Revestimentos · Piso/Acabamentos · Marcenaria · Pintura · Limpeza/Entrega — com orçado, gasto real, **% físico alvo/atual**, status, datas | `projeto_etapas` (0004): nome, orçado, % físico, prazo. Faltam gasto por etapa, datas início/fim e o template |
| **Cotações / fornecedores** | Aprovar uma cotação recusa as concorrentes do mesmo item | `projeto_fornecedores` + RPC `aprovar_fornecedor` (0004). Falta upload do arquivo, contato, contrato |
| **Lua de mel** (`LUA_DE_MEL`) | Checklist: passaporte (por pessoa), seguro viagem, passagens, hospedagem, passeios, câmbio, chip internacional | **Não existe** (hoje seria um projeto "viagem" sem template) |
| **Empréstimos** | Saldo disponível, utilizado, projeção | **Não existe** (Fase 6) |
| **Equidade e Acertos** | Quem deve a quem (pagou por outro); acertos reais descontam o saldo | **Não existe** (Fase 6); exige o conceito de *pagador* |
| **Metas** | Valor alvo × guardado, prazo, destaque no Início | Existe em Projetos (0004); falta destaque no Início |
| **Calendário financeiro, tendências, relatório anual** | Visões de acompanhamento | **Não existe** |
| **E-mails automáticos** | **Relatório mensal** (gatilho todo dia 1, 8h) e **resumo semanal**, enviados por `MailApp` | **Não existe** |
| **Centros de custo** | Rotina (= sem projeto) · Casamento · Reforma, cada um com orçamento e data-limite | = projetos (importados) |

---

## 3. Pesquisa por domínio

> Buscas feitas em 08/10/2026. Fontes numeradas em §8. Onde a fonte não bastou, está marcado **"a
> confirmar"**. Valores em reais são referências de mercado, não regra.

### 3.1 Casamento — ciclo completo

**Linha do tempo de referência** [F3][F4]:

| Quando | O que decidir/fazer |
|---|---|
| **12 a 9 meses** | Data e horário; **número de convidados** e estilo; igreja/cartório/local; começar a juntar **documentos legais**; reservar local/espaço e buffet |
| **9 a 6 meses** | Fotografia e vídeo; música da cerimônia e da festa; traje; destino da **lua de mel** |
| **6 a 4 meses** | Papelaria/convites; floricultura e decoração floral; primeiras provas de traje; transporte; hospedagem de convidados; lembranças |
| **3 meses** | Trajes e acessórios; **alianças**; **enviar convites**; beleza; despedidas |
| **1 mês** | Lista de convidados **fechada/confirmada** (buffet exige número final); últimas provas; pendências |
| **Semana / dia** | Confirmação final com todos os fornecedores (horários, endereços, responsáveis); equipe de apoio |
| **Pós** | Entregas (álbum/vídeo), pagamentos finais, documentos — **a pesquisar** (mudança de nome/estado civil nos documentos) |

O legado do casal já usa 4 faixas parecidas (12–9, 6–3, mês do evento, semana do evento); o modelo novo
deve **conter essas faixas** e acrescentar "9–6", "3 meses–mês anterior" e "pós".

**Trilha legal/burocrática** (varia — sempre confirmar no cartório e na paróquia):

- **Civil** [F5]: habilitação no Registro Civil (certidão de nascimento ou equivalente, 2 testemunhas,
  documentos); **edital de proclamas afixado por 15 dias**; registro; a **certidão de habilitação vale 90
  dias** — ou seja, a data da cerimônia precisa cair dentro dessa janela. Escolher **regime de bens**
  (comunhão parcial é o mais usado); **pacto antenupcial** é escritura pública em tabelionato de notas.
- **Religioso católico** [F6][F7][F8]: inscrição no **curso de noivos** (de ~1 ano a 6 meses antes; dura 2–3
  meses; o certificado vale 1 ano); **processo matrimonial/habilitação** na paróquia (a recomendação é
  procurar a paróquia com ~90 dias mínimos de antecedência, mas muitas igrejas pedem até **1 ano** para
  marcar a data); documentos típicos: RG/CPF, **certidão de batismo**, comprovante de residência,
  certificado do curso, carta/licença da paróquia **quando necessária**, 2 testemunhas maiores de 18 que
  não sejam os pais. O processo corre normalmente na paróquia de residência de um dos noivos. Licenças de
  diocese/bispo aparecem em situações específicas (**a confirmar** caso a caso com a paróquia).
- Outras cerimônias (evangélica, judaica, de matriz africana, celebrante laico, etc.): **a pesquisar**.
  Produto: o "tipo de cerimônia" é um campo livre + checklist editável, não um menu fechado.

**Fornecedores e contratos** [F9][F10]: todo acordo verbal deve virar **contrato por escrito** (cardápio,
horários, nº de convidados, itens alugados, decoração, cobertura de horas e entregas em foto/vídeo);
cláusulas de **sinal, cancelamento/multa, reajuste**; fazer **mais de um orçamento**; degustação; evitar
venda casada; pesquisar reputação (Procon). Se o fornecedor falhar, o CDC permite exigir cumprimento,
abatimento, prestação equivalente ou rescisão com reembolso [F9].

**Orçamento** [F11][F12]: o bloco espaço + buffet + decoração costuma ser **50–70%** do total. Duas
distribuições vistas: (a) buffet 17,5% · recepção 10,4% · decoração 9,6% · flores 7,6% · som/iluminação 5,7%
· foto 4,7% · filmagem 4,0%; (b) buffet/bebidas 35% · espaço 15% · decoração 15% · foto/vídeo 10% ·
beleza 10% · extras 15%. Quase todo custo **escala com o nº de convidados**. Reservar **15–20% para
imprevistos**. → o app deve oferecer uma distribuição **sugerida e editável** a partir do teto e do nº de
convidados, não uma regra fixa.

**O que os apps de casamento fazem** [F13][F14]: checklist com linha do tempo e lembretes, **lista de
convidados com RSVP por evento**, endereços, mesas, **orçamento com estimativa por região** (The Knot),
**site do casamento** e lista de presentes (Zola), **marketplace/gestão de fornecedores**. Quase tudo é
centrado em "noiva e noivo" e em mercado americano — **lacuna e oportunidade**: versão em PT-BR, neutra,
integrada ao financeiro real do casal (nenhum desses conecta o orçamento do casamento às contas do dia a
dia nem ao rateio).

**Lua de mel** [F15]: definir o teto e reservar ~10% para imprevistos; passagens costumam pesar 25–30%;
comprar cedo e parcelar; documentos (passaporte por pessoa, seguro viagem) viram tarefas com prazo.

### 3.2 Reforma — ciclo completo

**Etapas, em ordem** (regra de ouro: *de dentro para fora, de cima para baixo, do bruto para o fino*) [F16]:
1 Planejamento e projeto → 2 Demolição e remoção → 3 Alvenaria e contrapiso → 4 Instalações elétricas →
5 Hidráulicas → 6 Impermeabilização → 7 Revestimentos e pisos → 8 Forro e gesso → 9 Pintura e acabamento →
10 Marcenaria e esquadrias → 11 Limpeza e entrega. Apartamento de ~70 m²: **3 a 4 meses** no total.

**Detalhes que viram "pontos de controle" no app** [F16]: cura do contrapiso (7–14 dias); teste de pressão
hidráulico (24 h); teste de estanqueidade da impermeabilização (72 h); **marcenaria leva 30–45 dias para
produzir** e deve ser encomendada **em paralelo** às outras etapas; caçamba cadastrada na Prefeitura.

**Documentos e regras** [F16][F17]: reformas que mexem em estrutura, elétrica, hidráulica ou gás exigem
**ART/RRT** (engenheiro/arquiteto) e **comunicação/aprovação do síndico** conforme **ABNT NBR 16280**;
respeitar regras e horários do condomínio.

**Contratação e dinheiro** [F17]: empreiteira × pedreiros autônomos (gestão própria); **orçamentos de mais
de um profissional**; confirmar por escrito cômodos, etapas, materiais fornecidos pelo cliente, prazos,
pagamentos, garantia e alterações; **reserva de 10–20% para imprevistos**; **pagamento por etapa**,
liberado após verificação/medição, segundo um **cronograma físico-financeiro** (o que foi feito × o que foi
pago) [F18].

**O que os apps fazem** [F19][F20]: projetos com cronograma, **estimativas/propostas com cronograma de
pagamento**, fotos com anotação (setas, medidas), acompanhamento **remoto** da obra e **cotações online**,
controle de custos. São ferramentas para **profissionais**; o proprietário que gerencia a própria reforma
fica mal servido — **oportunidade**.

### 3.3 Compra de imóvel

**Passo a passo** [F21]: planejamento financeiro → simulação de financiamento (aprovação em até ~40 dias) →
busca e visitas → proposta/negociação → aprovação de crédito (documentos, vistoria, análise jurídica do
imóvel) → documentação (RG, CPF, renda, **matrícula atualizada**, certidões do vendedor) → contrato de
compra e venda → **ITBI** → **escritura** → **registro** → chaves. Ordem cartorial: matrícula → certidões →
ITBI → escritura → registro [F22].

**Custos além da entrada** [F21][F22]: **ITBI** (município; ~2–4%), **escritura + registro** (~1–2%
juntos), **avaliação bancária** (referência R$ 3–4 mil), seguros embutidos na parcela; esses extras
costumam somar **3–6%** do valor do imóvel [F22], e uma outra fonte chega a **10–15%** ao incluir
corretagem (~6%) e juros [F21] — **as fontes divergem; o app deve mostrar a conta aberta, com % editáveis**.
Reservar ~5%.

### 3.4 Dividir as finanças — modelos

Modelos descritos [F23][F24]: **proporcional à renda** (mais justo com rendas diferentes; exige
transparência e recálculo), **50/50** (simples; ruim com renda desigual), **por categoria** (cada um assume
certos gastos), **contas separadas com acerto mensal** (risco de atraso e de "nome sujo"), **"CFO"** (uma
pessoa gerencia tudo: sobrecarga e desequilíbrio de poder), **cartão/conta conjunta** (prático, pouca
visibilidade) e o **híbrido "seu, meu e nosso"** — recomendado pelos especialistas: contas comuns divididas
e uma parte do dinheiro de cada um livre de julgamento. Mensagem central: **não há modelo ideal; o que
importa é transparência e acordo** [F24]. Trabalho doméstico e cuidado também são contribuição [F23].

**O que os apps fazem** [F25][F26]: Honeydue e Zeta (casais; visão conjunta, lembretes de contas, IOUs);
**Splitwise** divide **igualmente, proporcionalmente ou por valor manual**, aceita **grupos** e tem
**simplificação de dívidas** (reduz o nº de pagamentos sem mudar quanto cada um deve) [F26]. As ferramentas
"de casal" são pensadas para **duas** pessoas; a busca **não encontrou** um app de finanças específico para
trisal/poliafetivo — **lacuna real**. Splitwise cobre N pessoas, mas não é orçamento nem projeto.

### 3.5 Automação disponível

- **Importar extrato (OFX/CSV)** — **decidido: entra primeiro** (§6). Sem custo de terceiros, sem
  consentimento bancário, funciona com qualquer banco.
  - **OFX** é um formato estruturado de troca financeira, gerado pela grande maioria dos bancos
    brasileiros (Itaú, Bradesco, Banco do Brasil, Caixa, Santander, Sicredi, Sicoob e fintechs) [F29][F30].
    Cada transação é um bloco `STMTTRN` com `TRNTYPE`, `DTPOSTED`, `TRNAMT`, `FITID` (identificador único
    da transação no banco), `MEMO`; o cabeçalho informa versão (`102` = SGML, sem tags de fechamento) e
    `ENCODING`/`CHARSET` (pode vir em ISO-8859-1) [F29]. **O `FITID` serve de chave para não duplicar.**
  - **CSV não tem padrão**: cada banco/cartão exporta colunas, separador, formato de data e sinal do valor
    de um jeito [F31]. Logo, o importador precisa **detectar delimitador, colunas e formato** e mostrar uma
    **prévia** antes de gravar, com opção de **inverter o sinal** (em fatura de cartão a compra costuma
    vir positiva). Formatos exatos por banco **não foram encontrados na pesquisa** — validar com arquivos
    reais do casal.
  - Fluxo desejado: escolher arquivo → ver prévia (já com categoria e fixo sugeridos) → confirmar. O app
    **lembra o mapeamento** de cada banco e **desfaz uma importação inteira** se der errado.
- **Recorrência detectada** no histórico → sugerir "Fixos".
- **E-mail/WhatsApp de resumo e lembretes** (o legado já enviava relatório mensal e resumo semanal por e-mail).
- **Rateio automático proporcional à renda**, calculado das Receitas dos membros.
- **Open Finance Brasil** via agregadores (ex.: Pluggy [F27], Belvo [F28]): **adiado** — é pago e só
  faz sentido depois de validar o produto (decisão de 08/10/2026).

### 3.6 Privacidade e LGPD — requisitos e o que viram no produto

> **Não é consultoria jurídica.** Resumo de pesquisa para orientar o produto; antes do lançamento público,
> **revisar com advogado de proteção de dados** (Política, Termos, papéis de controlador/operador e
> contratos com fornecedores). Texto da lei: Lei 13.709/2018 [F32]; regras da ANPD [F33][F34].

**Papéis e alcance.** A LGPD não se aplica a pessoa natural que trata dados para fins **exclusivamente
particulares e não econômicos** (art. 4º, I) [F32]. O casal usando o app para a própria vida pode se
enquadrar aí; **a empresa que opera o app, não** — presume-se que o FundoAmado seja **controlador** dos dados
de conta/uso e responda pela segurança de tudo que armazena [F35]. Tratar sempre como se a lei se aplicasse.

**Dado pessoal ≠ dado sensível.** Nomes, e-mails e finanças são dados pessoais; sensíveis (art. 5º, II) são
origem racial/étnica, **convicção religiosa**, saúde, vida sexual, biometria etc. [F32]. Atenção: **tipo de
cerimônia religiosa**, **restrição alimentar** de convidado e **orientação/composição da relação** podem
revelar dado sensível → ficam **opcionais, em texto livre sob responsabilidade do usuário, e fora de
relatórios/analytics**. Dado financeiro não é "sensível" pela lei, mas é de alto impacto: segurança reforçada.

| Requisito (fonte) | O que vira no produto | Quando |
|---|---|---|
| **Princípios** — finalidade, adequação, **necessidade (minimização)**, livre acesso, qualidade, transparência, segurança, prevenção, não discriminação, responsabilização (art. 6º) [F32] | Regra de projeto: nenhum campo sem uso declarado. Hoje já não pedimos CPF, endereço nem data de nascimento — manter assim. Convidado = nome, grupo, nº de adultos/crianças, status | Sempre |
| **Bases legais** (art. 7º) [F32] | Conta e serviço → **execução de contrato**; e-mail de marketing e analytics não essenciais → **consentimento** (separado, desmarcado); segurança/antifraude → **legítimo interesse**; guarda de logs → **obrigação legal** | L1 |
| **Transparência** (art. 6º, VI; art. 9º) [F32] | **Política de Privacidade** e **Termos de Uso** em linguagem clara, versionados; aviso no cadastro; aceite registrado (versão + data/hora) | L1 |
| **Direitos do titular** (art. 18): confirmação, acesso, correção, anonimização/bloqueio/eliminação, **portabilidade**, informação sobre compartilhamento, revogação [F32] | Tela **Privacidade e dados** em Configurações: *baixar meus dados* (JSON/CSV), *corrigir*, *excluir minha conta e meus dados*, *revogar consentimentos*, lista de *quem processa meus dados* (Supabase, Vercel, e-mail…). Canal por e-mail para pedidos | L1 |
| **Crianças e adolescentes** (art. 14): melhor interesse; consentimento específico de um dos pais [F32]; a ANPD aceitou também as bases do art. 7º/11 desde que prevaleça o melhor interesse (Enunciado CD/ANPD 1/2023) [F36]; ECA Digital (Lei 15.211/2025, em vigor desde 17/03/2026) exige vínculo ao responsável para contas de menores de 16 [F36] **[busca]** | **Termos: uso a partir de 18 anos.** Crianças só aparecem como **número** na lista de convidados, nunca como pessoa identificada | L1 |
| **Cookies** — o guia da ANPD: cookies estritamente necessários dispensam consentimento; os não essenciais exigem consentimento ativo, botões aceitar/recusar com a mesma proeminência e revogação tão fácil quanto aceitar [F37] | Hoje só há cookie de **sessão** (necessário) → **sem banner**. Se entrar analytics/marketing, banner conforme o guia | Se/quando houver |
| **Segurança** (art. 46) [F32] | Já: RLS em todas as tabelas, chave `service_role` fora do código, revisor de segurança nas migrations/actions. A fazer: log de auditoria de ações sensíveis, 2FA opcional, backup testado, política de senhas, revisão periódica | L1/L2 |
| **Incidentes** (art. 48; Res. CD/ANPD 15/2024): comunicar ANPD e titulares em **3 dias úteis** do conhecimento (prazo dobrado para agentes de pequeno porte); registrar todo incidente internamente por **5 anos** [F33][F34] **[busca]** | **Runbook de incidente** (quem decide, o que medir, modelo de comunicado) e tabela interna de incidentes | L2 |
| **Registro das operações** (art. 37) e **RIPD** (obrigatório ao usar legítimo interesse; e para tratamento de risco) [F32][F38] **[busca]** | Documento de inventário (quais dados, para quê, base legal, onde ficam, por quanto tempo, quem acessa) e RIPD do módulo financeiro. Simplificado para pequeno porte | L2 |
| **Encarregado (DPO)** (art. 41; Res. CD/ANPD 18/2024): publicar nome e contato; pequeno porte pode ser dispensado, **exceto tratamento de alto risco** [F32][F34] | Publicar um **e-mail de privacidade** e o responsável, mesmo sendo dispensável | L2 |
| **Transferência internacional** (art. 33; Res. CD/ANPD 19/2024 — cláusulas-padrão obrigatórias) [F32][F34] **[busca]** | **Verificar a região do projeto Supabase** (preferir São Paulo) e onde ficam Vercel e e-mail; contrato (DPA) e cláusulas-padrão com os suboperadores | L2 |
| **Marco Civil da Internet, art. 15**: provedor de aplicação com fins econômicos guarda **registros de acesso por 6 meses**, sob sigilo [F39] **[busca]** | Guardar logs de acesso 6 meses em ambiente controlado, e **não** além disso sem razão. Ao excluir a conta, os logs seguem pelo prazo legal | L2 |
| **Retenção e eliminação** | Proposta: dados da conta enquanto ativa; ao excluir, apagar em até 30 dias (backups expiram por rotação), exceto o que a lei manda reter | L1 |
| **Dados de terceiros** (convidados, fornecedores) inseridos pelo usuário | Termos deixam claro que **o usuário responde por ter motivo legítimo** para inserir; o app **não contata terceiros** (por isso **sem RSVP público e sem lista de presentes** por ora: menos exposição) | L1 |
| **Sanções** (art. 52): multa de até **R$ 50 milhões por infração** [F32]; a ANPD tem fiscalizado de forma crescente em 2026 [F34] **[busca]** | Motivo para tratar conformidade como requisito de lançamento, não como "depois" | — |

> **A confirmar:** uma fonte de busca menciona a Lei 15.352/2026 (ANPD como agência reguladora); não achei
> confirmação em fonte primária. Não depender disso até verificar.

### 3.7 Psicologia do uso do dinheiro (pesquisa de 12/10/2026)

> O que a pesquisa comportamental diz sobre **o que torna fácil de seguir** um app de finanças, e como isso
> virou regra de produto: ver `MOTOR_E_PSICOLOGIA.md` §5 (princípios Ψ1–Ψ12 e a regra de cada um). Fontes em
> §8 `[F40]`–`[F57]`. **Cuidado de leitura:** os estudos são de outros contextos (previdência nos EUA, cartões
> de fidelidade, laboratório); valem como **hipóteses de desenho**, a medir com o uso do casal.

| Tema | Achado resumido | Fonte | Força |
|---|---|---|---|
| Fricção e gatilho | Comportamento ocorre quando motivação, capacidade e gatilho coincidem; reduzir esforço é a alavanca mais confiável | [F40] | modelo de desenho; fonte primária não lida |
| Padrões (defaults) | Inscrição automática elevou a participação e o padrão "grudou"; compromisso prévio com aumento futuro elevou a poupança | [F41][F42] | forte (padrões); causalidade do SMarT avaliada como baixa pelo DOL |
| Contas mentais | Pessoas separam dinheiro em caixinhas; replicação de 2025: 11 de 17 achados sustentados | [F43] | forte, com contexto |
| Dor de pagar | Pagar dói na hora; crédito desacopla consumo e pagamento; pagar na hora e escrever o valor fazem o gasto passado pesar mais | [F44][F45] | forte em laboratório |
| Viés do presente / compromisso | Promessas futuras se quebram; produto de poupança com bloqueio: +81 p.p. de saldo em 12 meses (28,4% aceitaram) | [F46][F47] | boa; amostra filipina |
| Marcos de recomeço | Comportamentos de meta sobem no início de semana, mês, semestre e após aniversário | [F48] | boa (3 estudos de campo, observacional) |
| Gradiente e progresso dado | Esforço aumenta perto da meta; começar com progresso dado: 34% vs 19% de conclusão | [F49][F50] | moderada (fidelidade → finanças é extrapolação) |
| Evitar a notícia ruim | Investidores consultavam menos quando o mercado ia mal | [F51] | moderada; hipótese para orçamento doméstico |
| Limite de atenção | ~4 blocos na memória de trabalho; "escolhas demais" tem efeito médio ≈ 0 | [F52][F53] | moderada; o "4" é de memória, não de interface |
| Planos se–então | Efeito médio d ≈ 0,65 na meta-análise | [F54] | boa; valor de fonte secundária |
| Hábito | Mediana de 66 dias (18–254) para automatizar | [F55] | fraca/moderada: amostra pequena, autorrelato |
| Casal e dinheiro | Desacordos financeiros foram os que mais previram divórcio entre os tipos analisados (4.574 casais) | [F56] | associação, não causa; estudo relacionado menos forte |
| Perdas pesam mais | Aversão à perda; força discutida para perdas pequenas | [F57] | clássica; contestada nos detalhes |

### 3.8 Apps de finanças: o que fazem e o que a pesquisa diz (pesquisa de 13/10/2026)

> Como os apps mais relevantes fazem lançamento e planejamento, o que a pesquisa de comportamento diz sobre
> o que funciona e onde o FundoAmado pode fazer diferente: análise completa em `PESQUISA_APPS_FINANCAS.md`.
> Fontes em §8 `[F58]`–`[F82]`. **Não há ranking verificável de usuários**; a escolha foi por relevância.

| Tema | Achado resumido | Fonte | Força |
|---|---|---|---|
| Número central | Simplifi: renda − recorrentes − planejado − metas = "available to spend"; PocketGuard: "In My Pocket"; Monarch: **flex number** (variável como um valor, em geral média de 3 meses) | [F59][F60][F61] | prática de mercado; fontes primárias para Monarch e Simplifi |
| Captura | Ligar ao banco + **fila de revisão** (Copilot confia só com confiança, mostra 2 opções, aprende por usuário após ~30 revisões); manual com método (YNAB, Goodbudget); no BR, notificação/SMS (Organizze, Mobills) | [F58][F62][F65][F64] | prática de mercado |
| Cartão | Mobills: cartão com fechamento e vencimento; compra após o fechamento vai **sozinha** para a próxima fatura | [F64] | prática de mercado (parte via fornecedor) |
| Caixinhas e regras | YNAB, Goodbudget, Monzo Pots, Nubank Caixinhas; Qapital/Digit poupam por regra | [F66][F67][F68] | prática de mercado |
| Regra garantida × condicionada | Regras de poupança **garantidas** associadas a poupar ~1,5–3,5× mais que as condicionadas ao gasto | [F69] | associação; amostra não informada |
| Informação móvel | Acesso móvel reduziu gasto discricionário (working paper) e **tarifas de saldo insuficiente** (revisado) | [F73][F74] | moderada |
| Metas e lembretes | Definir meta aumentou a poupança, mais para quem menos poupava; lembretes aumentaram o cumprimento (+6%/+3 p.p. na versão anterior) | [F75][F76] | boa |
| **Contrapeso** | Feedback exato do orçamento **pode aumentar** o gasto no fim do período; atenua: rolar a sobra, menos precisão, janelas curtas | [F77] | working paper não revisado |
| Retenção | Dia 30 de apps financeiros ~4–12%, conforme a fonte | [F78] | relatórios de mercado; definições diferem |
| Manual × automático | **Sem estudo confiável** que isole os dois | [F82] | desconhecido |
| Casal | Honeydue: visibilidade por conta (completa / só valor / privada) e por transação; Splitwise: divisão e simplificação | [F70][F26] | prática de mercado |

### 3.9 O que o público quer no dia a dia — lista de mercado e o resto (pesquisa de 23/10/2026)

> Pedido do Afonso (23/10): pesquisar o que o público quer e entregar **do simples ao complexo**, começando
> pela lista de mercado. **Limite honesto:** não achei pesquisa independente de "o que usuários querem" para
> nenhuma destas categorias; a maior parte do que há sobre apps de lista é conteúdo de fabricante ou de
> afiliado. Os dados de comportamento (gasto, impulso, planejamento) são de institutos. Fontes em §8
> `[F83]`–`[F91]`.

| Tema | Achado resumido | Fonte | Força |
|---|---|---|---|
| Peso do mercado | Famílias com renda de até 2 salários mínimos gastam 22,0% com **alimentação**; as com mais de 25, 7,6% (rural 23,8%, urbano 16,9%). É alimentação inteira, não só supermercado | [F87] | oficial (IBGE, POF 2017–2018) |
| Quem leva lista | 53% dos brasileiros definem os itens antes de comprar para abastecer a casa, contra 46% da média global | [F85] | pesquisa NielsenIQ via blog; original não lido |
| Impulso | Entre ~47% e ~53% dos brasileiros admitem compra por impulso (70% se arrependem, segundo SPC/CNDL); 7 em cada 10 já fizeram compra não planejada (Serasa). Mais comprados por impulso: pão, leite, café, suco, biscoito; 84,5% desse tipo de compra é no supermercado | [F86] | institutos, via imprensa; números variam com o método |
| Planos não seguidos | Só 4 em cada 10 seguem o plano financeiro do início do ano; 49% gastaram mais no 1º semestre de 2025; maiores obstáculos: custo de vida (29%) e dívida de cartão/empréstimo (21%). Metas mais citadas: pagar contas em dia (49%), controle mais rigoroso do orçamento (38%), poupar todo mês (29%) | [F84] | Serasa, n = 1.015, jun/2025 (as metas, só pelo resumo de busca) |
| O que os apps de lista têm em comum | Sincronização entre os celulares, itens agrupados por **seção do mercado**, memória dos itens comprados com frequência, várias listas, compartilhar por convite ou link. Extras (receitas, planejador de refeições, sem anúncio) ficam atrás de assinatura | [F88] | **conteúdo de fabricante/afiliado**; sem pesquisa independente |
| Casal usa o quê | No Honeydue, 60% de quem se cadastra cria ao menos um **lembrete de conta**; cerca de 60% das contas são compartilhadas em algum nível; **rachar conta é usado por ~5%**; categorização automática é "popular"; comentário em transação é usado "por um bom número" de casais | [F83] | dado do próprio fabricante, 2017 |
| Reclamações do Splitwise | Limite diário de lançamentos no plano grátis, anúncios, recursos que viraram pagos; o "simplificar dívidas" fica escondido em configurações | [F89] | análise de avaliações e estudo de caso; direcional |
| Carga mental | O trabalho doméstico inclui **antecipar, decidir e monitorar**, não só executar; é em boa parte invisível para os dois. Ferramenta que só "atribui tarefa" resolve parte do problema | [F90] | estudo acadêmico (70 entrevistas, 35 casais), citado por blog; original não lido |
| Brasil, app compartilhado | Em amostra de estudantes, 85% usariam app de gestão com mais de uma pessoa; a dor citada é a atualização manual | [F91] | amostra pequena e específica |

**O que isso muda no roteiro (proposta; o Afonso decidiu em 23/10 começar pela lista de mercado e subir em
complexidade):**

| Degrau | Função | Por que nessa ordem |
|---|---|---|
| K1 | **Lista de compras compartilhada** (itens, riscar, seção do mercado, itens frequentes, várias listas) | Mais simples, sem regra de dinheiro; é o que todo app da categoria tem; a lista pronta antes de sair é a defesa mais barata contra o impulso |
| K2 | **Fechar a compra**: "quanto deu?" vira 1 lançamento na categoria Mercado; valor estimado opcional por item (estimado × real) | Liga a lista ao dinheiro sem exigir preço por item |
| K3 | **Lembretes** (contas a vencer, "hora do mercado") | Lembrete de conta é o recurso mais adotado em app de casal [F83]; depende de e-mail/push (fase A1 de `NAVEGACAO_E_EXPERIENCIA.md`) |
| K4 | **Preço por item**: último preço pago, histórico, onde foi mais barato | Exige dado por item; vale só depois de K1–K2 em uso |
| K5 | **Plano de refeições → lista** | Mais complexo; é a camada paga dos concorrentes; só se K1–K2 pegarem |
| fora por ora | **Rachar conta** (P4) | Uso baixo mesmo no app feito para casais [F83]; segue no roteiro para trisal/moradia |

### 3.10 Tendências de 2026 e oportunidades (pesquisa de 03/11/2026)

> Pedido do Afonso (03/11): um consultor de novos negócios olhando a tendência de mercado e já trazendo para o
> app. **Limites honestos:** pesquisa feita por um agente (23 buscas, ~18 páginas lidas); eu **não reconferi** as
> fontes. Onde só havia resumo de busca vai **[busca]**; onde a fonte vende o produto, **[fabricante]**. Texto
> oficial da Res. Conjunta 21/2026 não foi lido. Esforço (P ≤ 2 dias, M 1–2 semanas, G > 1 mês) é palpite para
> uma pessoa só. Fontes em §8 `[F92]`–`[F113]`.

| Tendência | O que mudou | Fonte | Força |
|---|---|---|---|
| Open Finance, regra | Res. Conjunta 21/2026 (publicada entre 22 e 26/10/2026): consentimento específico por parceira, auditoria anual, BC pode vetar o compartilhamento; instituições informam seus parceiros até 01/12/2026 | [F93] | imprensa; datas divergem |
| Open Finance, custo para app pequeno | Via agregador, o plano de dados de um deles começa em R$ 2.500/mês (até 500 conexões); o gratuito é só para uso pessoal. Ser receptor direto exige autorização do BC (requisitos e custo: **não verificado**) | [F94] [F95] | **[fabricante]**; "o custo sobe" é inferência |
| Pix Automático | Em funcionamento desde 16/06/2025; substitui o débito em conta entre bancos (a data de 01/01/2026 vem de resumo de busca); o pagador autoriza uma vez e pode cancelar | [F92] [F96] | oficial (BC) |
| Pix parcelado | O BC desistiu de regulá-lo (dez/2025); cada banco define os encargos. Parcelado segue sendo lançado à mão | [F97] | **[busca]** |
| WhatsApp | Cobrança por mensagem desde 01/07/2025; de 01/10/2026 as respostas dentro da janela de 24 h passam a ser cobradas (1.000 de serviço grátis/mês por número). Regra contra chatbots de IA de uso geral foi suspensa no Brasil pelo CADE (status judicial conflitante) | [F98] [F99] [F100] | página oficial lida por leitor automático; tarifa em reais **não verificada** |
| IA lendo comprovante | Custa frações de centavo por foto (cálculo do agente, **inferência**); os limites reais são LGPD (a imagem vai a um provedor externo), revisão humana e injeção de texto via nota | [F101] | **[fabricante]** + inferência |
| LGPD e ECA Digital | ECA Digital em vigor desde 17/03/2026 (fiscalização formal e limite de idade divergem entre fontes); ANPD virou agência reguladora; pequeno porte dispensa encarregado, mas exige canal com o titular | [F106] [F107] | **[busca]**, escritórios e consultorias |
| Apps de referência | Organizze: R$ 29,90 a R$ 69,90/mês (plano anual); Mobills Premium: R$ 99,90/ano; Monarch: US$ 99,99/ano. Nas páginas lidas, nenhum menciona compartilhamento entre pessoas nem WhatsApp | [F102] [F103] [F104] | **[fabricante]**; Copilot, YNAB, Splitwise, Honeydue e Zeta só via terceiros (baixa confiança) |
| Público | 948.925 casamentos civis em 2024 (+0,9%); 51% dos casais mantêm ganhos separados (estudo de 2026 sem nome) e 40% preferem dividir igual (Serasa 2023); reformas em etapas e verba apertada. **Trisal, moradia compartilhada e mesada: sem dado, é palpite** | [F108] [F109] [F110] [F113] | **[busca]** |

**Receita (referências, não decisão):** manter grátis o dia a dia e cobrar o que tem custo variável (foto com IA, e-mail,
WhatsApp) e os projetos; passe por projeto (quem termina cancela: testar com 5–10 casais antes de construir
cobrança); B2B2C com cerimonialista/arquiteto só depois de 20–50 famílias e de existir acesso por projeto. Custo fixo
mínimo do Supabase Pro: a partir de US$ 25/mês [F112]; o plano gratuito pausa o projeto sem uso e não faz backup. **Não agora:**
Open Finance e WhatsApp (portões abaixo), conta de criança (ECA Digital), venda de dados (contraria P8), servidor MCP
"converse com seus dados", app nativo.

**Ordem de ataque proposta (do simples ao complexo; aguarda o "ok" do Afonso):**

| # | Função | Esf. | Observação |
|---|---|---|---|
| 1 | **Texto livre**: digitar "mercado 87,50 pix" e confirmar o formulário já preenchido | P | Zero infraestrutura; sempre confirma |
| 2 | **Fixos detectados** (3 meses repetidos viram sugestão) e forma "Pix Automático" que entra como Pago no vencimento | P + M | Usa dados que já existem |
| 3 | **Lembretes e resumo por e-mail**, com "Fechar o mês" | M | Base das demais; exige remetente, agendador e domínio de produção (K3) |
| 4 | **Fila "para conferir"**: o que o app fez sozinho, com confirmar/ajustar/desfazer | M | Destrava 9 e 12 |
| 5 | **Cartões e faturas** (`PLANO_C1_CARTOES.md`) | M | Maior dor local |
| 6 | **Sobra vira meta** no fechamento do mês | M | Depende de 3; é só registro, o dinheiro não se move |
| 7 | **Projeto por template** (tipo + data-âncora → etapas, tarefas, orçamento) | M + conteúdo | Diferencial; conteúdo de F5–F8 ainda "a confirmar" |
| 8 | **Contrato vira parcelas "A Pagar"** ao aprovar a cotação | M | Reforma e casamento |
| 9 | **Foto do comprovante vira rascunho** | M | Depende de 4 e do contrato com o provedor (privacidade) |
| 10 | **Pagador, rateio por valor e acerto** | G | Muda o núcleo; fazer com terceiro membro ou pedido real |
| portão | **WhatsApp** | G | Só com 1, 4 e 9 prontas e demanda comprovada |
| portão | **Open Finance via agregador** | G | Só com receita que cubra o custo e a Res. 21/2026 assentada. Ilustração, não projeção: com mensalidade de R$ 20 seriam ~125 famílias pagantes só para cobrir R$ 2.500/mês |

### 3.11 Mercado na mão de quem usa — código de barras e cupom fiscal (pesquisa de 04/11/2026)

> Pedido do Afonso (04/11): pensar a lista de mercado como quem usa (bater o olho e saber o que falta, saber o
> que já foi comprado) e ver se dá para ler código de barras e registrar o preço sem digitar. Pesquisa feita
> por mim (10 buscas, 6 páginas lidas). Fontes em §8 `[F114]`–`[F121]`.

| Tema | Achado resumido | Fonte | Força |
|---|---|---|---|
| Base de produtos aberta | Open Food Facts: 37.754 produtos do Brasil (04/11/2026). Leitura por código sem cadastro, 15 consultas/min por IP (passar disso pode banir o IP), User-Agent próprio obrigatório, dados em ODbL | [F114] [F115] | páginas oficiais lidas |
| Base brasileira comercial | Bluesoft Cosmos consulta por GTIN (descrição, NCM, faixa de preço). Planos, limites e termos **não verificados**: a página da API respondeu 403 | [F116] | **[busca]** |
| Câmera no iPhone | Safari no iOS não liga a BarcodeDetector API por padrão (até a 26.5); o caminho usado é um polyfill em WebAssembly (ZXing), carregado só ao abrir a câmera | [F117] | tabela de compatibilidade e bug do WebKit **[busca]** |
| Código de barras × preço | O código do produto (EAN) identifica o item; o preço está na etiqueta da gôndola, não no código | — | conhecimento geral do padrão; **sem fonte** |
| Cupom fiscal (NFC-e) | O QR code do cupom abre a consulta da SEFAZ do estado com a nota completa, item a item | [F118] | norma do PR e guias **[busca]** |
| Ler o cupom sozinho | Não há API para o consumidor: os projetos abertos leem o HTML da página da SEFAZ, **um estado por vez** (BA, MG, PR, ES); nenhum cobre SP. Estados põem captcha contra robôs (SC, 2019); para SP as fontes divergem | [F119] [F120] | READMEs lidos + **[busca]** |
| XML pela SEFAZ-SP | O sistema de 2026 da SEFAZ-SP entrega o XML da NFC-e a quem emitiu (certificado e-CNPJ), não ao consumidor | [F121] | imprensa especializada lida |

**Leitura (inferência, não fato):**
- Bipar **item a item no mercado** dá mais trabalho que tocar no item da lista (Ψ1) e não traz o preço. O código
  de barras ajuda **em casa, quando o produto acaba**: bipar a embalagem vazia põe o item na lista.
- O ganho grande está no **cupom**: um escaneamento no fim da compra traria total exato, preço de cada item e o que
  de fato foi comprado, sem digitar. Isso cumpre o K4 (§3.9) sem esforço. O risco é técnico (uma página por estado,
  possível captcha, layout que muda sem aviso): **testar com cupons reais do casal (SP) antes de construir**.
- Privacidade (P8): o cupom pode trazer CPF ("CPF na nota"); guardar só itens, valores, loja e data.

**Proposta (aguarda o "ok" do Afonso), por valor ÷ esforço:**

| # | Função | Esf. | Por quê |
|---|---|---|---|
| M1 | **Tela do mercado limpa**: o que falta em destaque por seção; "no carrinho" recolhido; o preço sai da linha (fica no ⋯); o orçamento vira uma linha; a tela não apaga durante a compra (suporte no iPhone **a verificar**) | P | Bater o olho e saber (Ψ9). Hoje cada linha tem campo de preço e o cartão do orçamento empurra a lista |
| M2 | **"Está acabando"**: sugere o que costuma ser comprado a cada N dias e já passou do ritmo (ex.: leite a cada ~7 dias, último há 9) | P | Usa o histórico que já existe; tira de quem compra a carga de lembrar [F90] |
| M3 | **Ler o QR code do cupom** (SP primeiro): lança o gasto com o total exato, guarda o preço de cada item e risca da lista o que foi comprado | M + teste | A automação de maior valor; depende do teste com cupons reais |
| M4 | **Bipar em casa o que acabou**: câmera + Open Food Facts + memória da família (o nome dado uma vez fica para aquele código) | M | Depois de M3: os cupons podem ensinar os códigos sem base externa (**a verificar** se a página da SEFAZ mostra o EAN) |
| risco | **Sinal ruim no mercado**: marcar item depende da internet; se a gravação falha, o item volta a desmarcado | ? | Medir no uso real antes de investir em modo offline |

---

### 3.12 Pets — mercado, custo e o que o app pode fazer (pesquisa de 14/11/2026)

> Pedido do Afonso (14/11): criar um espaço para o pet (idade, vacinas, banho e tosa agendado, ração na lista de
> compras, preço da última ração) e ver se há API de ração ou de produtos. Pesquisa feita por mim (13 buscas, 1
> página lida, 1 teste direto nas bases abertas de produto). Quase tudo vem de notícias que reproduzem releases e
> pesquisas: os relatórios originais não foram lidos. Fontes em §8 `[F122]`–`[F134]`.

| Tema | Achado resumido | Fonte | Força |
|---|---|---|---|
| Tamanho do mercado | Cerca de R$ 78 bilhões em 2025 (R$ 77,96 bi, +3,45% nominal, abaixo da inflação de 4,26%). Ração é mais da metade: 53,1% | [F122] | **[busca]**; as fontes divergem na casa decimal |
| Quantos pets | 164,6 milhões de animais: 63,7 milhões de cães e 32,2 milhões de gatos (Censo Pet 2024). Gatos crescem mais rápido (+4,5% contra +2,4%) | [F123] | **[busca]** |
| Quantas casas | Cerca de 53% dos domicílios têm cão ou gato (44% cão, 21% gato) | [F127] | **[busca]**; pesquisa privada de 2021 |
| Custo por mês | CVA Petcare 2026 (4.032 pessoas, março/2026): R$ 690 por cão e R$ 574 por gato, perto de 8% do orçamento da família. Ração: R$ 202 (cão) e R$ 158 (gato). Banho e tosa: R$ 174 (cão). Plano de saúde: R$ 135 e R$ 125 | [F124] | **[busca]** |
| Custo por mês, outra conta | Instituto Pet Brasil: R$ 431,40 por cão e R$ 258,40 por gato. Bem abaixo da CVA: o número depende de quem responde | [F125] | **[busca]** |
| Peso na renda | Serasa/Opinion Box (1.618 entrevistas, ago–set/2025): para 48% o pet custa até 5% da renda; para 31%, de 6% a 10%. 52% já puseram o pet à frente de uma necessidade própria | [F126] | **[busca]** |
| Despesa dividida | Cerca de 40% dos tutores dividem as despesas do pet com outra pessoa | [F126] | **[busca]** |
| Imprevisto | 92% não têm plano de saúde para o pet; 7 em 10 desses gostariam de ter. Para 93% o pet é membro da família | [F127] | **[busca]**; data de campo não confirmada |
| Gasto recorrente | O pet aparece entre as despesas recorrentes de 12% dos brasileiros | [F128] | **[busca]** |
| Onde compram | Pet shop de bairro é o canal principal (35,9% dos tutores de cão, 30,5% de gato); loja online, 7% e 9,4%. Para 61,2%, é a compra de ração que decide a loja | [F124] | **[busca]** |
| Compra programada | Petlove e Cobasi dão 10% de desconto na entrega programada de ração. Não achei quantos clientes usam | [F134] | páginas das lojas **[busca]** |
| Vacinas | Antirrábica: 1ª dose a partir dos 3 meses e reforço a cada 12 meses (Ministério da Saúde, Instituto Pasteur). Polivalente (V8/V10 no cão; V3/V4/V5 no gato): série do filhote da 6ª–8ª semana até a 16ª e, na maioria das fontes, reforço anual | [F129] | **[busca]**; blogs e imprensa, não a diretriz original |
| Vermífugo e antipulgas | Vermífugo no adulto: a cada 3 a 6 meses (cão) ou 4 a 6 (gato), conforme a rotina do animal. Antipulgas: depende do produto; sem frequência única | [F130] | **[busca]** |
| Apps de pet | 11pets, Flockr, Au-miau e SeuFlor fazem carteira de vacina, lembrete, peso e remédio. Nenhum dos descritos junta isso com o dinheiro da casa | [F131] | **[busca]**; não li avaliações nas lojas |
| API aberta de ração | Open Pet Food Facts tem **90 produtos** do Brasil. Teste em 14/11: 3 códigos de barras reais de ração (Alpo, Herói, Qualidy) não foram achados, nem lá nem no Open Food Facts | [F132] | página lida + teste próprio |
| API aberta de comida | Open Food Facts achou os 3 produtos conhecidos testados (Leite Moça, Coca-Cola 2 L, açúcar União) | [F132] | teste próprio, amostra pequena |
| API paga brasileira | Bluesoft Cosmos: grátis até 25 consultas por dia; depois R$ 499,99/mês (100/dia). Termos de uso e de guarda dos dados **não verificados** | [F133] | **[busca]**; a página respondeu 403 de novo |

**Leitura (inferência, não fato):**
- O pet é um **centro de custo da casa**, com ração como gasto fixo e veterinário como susto. O app já tem as peças
  para isso: categoria e subcategoria, contas fixas, provisões e Divisão. Falta juntar em um lugar.
- O que só este app faria: mostrar **quanto o pet custa por mês** e **a parte de cada um**, ao lado dos cuidados em
  dia. Os apps de pet não olham o dinheiro; os de finanças tratam o pet como mais uma categoria.
- **Não há API que resolva a ração.** A base aberta não tem os produtos e a paga custa caro para o tamanho do app.
  O que funciona é o que já existe: bipar o saco uma vez, dar o nome, e dali em diante o app mostra o último preço.
- O app **não receita**. Intervalo de vacina e vermífugo é sugestão editável, com o aviso de confirmar com o
  veterinário (as fontes mesmas divergem).
- Comparar preço entre lojas não é viável: o canal principal é o pet shop de bairro, que não tem API.

**Proposta (aguarda o "ok" do Afonso), por valor ÷ esforço:**

| # | Função | Esf. | Por quê |
|---|---|---|---|
| PT1 | **Ficha do pet**: nome, espécie, nascimento (o app mostra a idade) e peso. Módulo opcional "Pets", como Casa e Casal | P (1 migração) | Base para o resto; quem não tem pet não vê nada |
| PT2 | **Cuidados com data**: vacina, vermífugo, antipulgas, banho e tosa, consulta. Cada um com "feito em" e "próximo em"; o intervalo vem sugerido (vacina 12 meses, vermífugo 3) e a pessoa muda. Avisa no Início quando está perto | P–M | É a carteirinha e a agenda de banho e tosa num lugar só |
| PT3 | **Quanto o pet custa**: categoria "Pet" com subcategorias (Ração, Veterinário, Banho e tosa, Remédios, Plano) e o total do mês na ficha, com a parte de cada um | P | Usa lançamentos e Divisão que já existem; 40% dividem a despesa [F126] |
| PT4 | **Ração no Mercado**: o bipe já guarda o último preço e o "Está acabando" já avisa pelo ritmo de compra. Só falta ligar a ração à ficha do pet | P | Nada de API: é a memória da família |
| PT5 | **Reserva do pet**: uma provisão "Veterinário" sugerida ao criar o pet | P | 92% sem plano [F127]: o gasto alto chega sem aviso |
| fora | Plano de saúde, marketplace, veterinário por perto, prontuário com exames | — | Outro produto; não é finança da casa |

---

## 4. Modelo de domínio proposto (**proposta — pendente de decisão**)

Reaproveita o que existe (`projetos`, `projeto_etapas`, `projeto_fornecedores`, `tarefas`, `metas`,
`lancamentos`) e acrescenta o mínimo necessário. Nomes provisórios.

```
projeto  (+ tipo: casamento | reforma | imovel | viagem | livre ; + data_ancora ; + tipo_cerimonia? ; + regime?)
 ├─ fase / etapa     (ordem, janela relativa à data_ancora, orçado, gasto real, % físico, datas início/fim)
 ├─ tarefa           (já existe; ganha fase_id, "janela" relativa, confirmada_em, responsável)
 ├─ fornecedor       (nome, categoria, contato, status: cotando → contratado → confirmado → entregue)
 │    └─ contrato    (valor, sinal, parcelas, multa/cancelamento, anexos) ──► parcelas ──► lançamentos "A Pagar"
 ├─ convidado/grupo  (nome, grupo/lado configurável, adultos, crianças, status RSVP, restrições, mesa)
 └─ orçamento do projeto (por categoria; sugerido por % × teto × nº de convidados; editável)

lançamento (+ pagador_id ; rateio filho por VALOR — decisão anterior — para N pessoas ; + importacao_id/chave_externa)
importacao (lote: arquivo, banco/conta, formato, nº de linhas, criada_em ; permite DESFAZER o lote inteiro)
preferencias do membro (módulos ocultos/visíveis, por membro e por família ; padrão = tudo visível)
consentimento (membro, finalidade, versão do texto, data/hora, revogado_em)
acerto     (de → para, valor) + saldo por pessoa + simplificação de dívidas (grafo)
template   (por tipo de projeto: fases, tarefas com janela relativa, orçamento sugerido, pontos de controle)
```

Decisões já tomadas e válidas aqui: rateio como tabela filha **com valor** (não %), modelo pensado para N
membros, colaborador externo (cerimonialista, pais, empreiteiro) com **acesso por projeto**, nunca como
membro da família (ver README, Fase 4).

**Pontos de atenção do modelo atual** (para não repetir erro):

- `lancamentos.data` = **competência** da parcela (o legado também filtra por Mês/Ano, não pela data da
  compra). Toda importação/automação respeita isso.
- `split_pct` é só a **parte** de cada um; **não registra quem pagou**. O saldo de equidade precisa do
  campo *pagador*.
- Lançamento ligado a projeto precisa ter o **mesmo escopo** do projeto (trigger `guard_projeto_escopo`).

---

## 5. Automação — o que o app deve fazer sozinho (ordenado por valor ÷ esforço)

1. **Criar projeto a partir de template**: o usuário informa o tipo e a **data-âncora** (data da cerimônia,
   início da obra, assinatura, viagem) → o app gera fases, tarefas com prazos calculados, orçamento
   sugerido (teto × % × nº de convidados) e pontos de controle (ex.: "encomendar marcenaria 45 dias antes
   da etapa 10", "habilitação vence em 90 dias").
2. **Contrato → parcelas → lançamentos previstos**: cadastrar o contrato (sinal + parcelas) cria os
   vencimentos como "A Pagar" e alimenta Vencimentos do Início e o gasto do projeto.
3. **Lembretes e "falta confirmar"**: confirmar padre/celebrante, buffet, local, DJ, fotógrafo; vencimentos;
   tarefas do período; prazo de validade de documentos.
4. **Rateio sugerido** (50/50, proporcional à renda calculada das Receitas, por categoria ou valores
   fixos), com o modelo escolhido uma vez por família/projeto e **acerto automático** (quem deve quanto
   a quem; para N pessoas, com simplificação de dívidas).
5. **Importação de extrato (OFX/CSV)** com categorização pelo histórico, detecção de fixos e lote desfazível — **fase I1, a primeira depois de colocar no ar**.
6. **Resumo periódico** (e-mail/WhatsApp): o que vence, quanto sobrou, projetos em risco.
7. **Open Finance** — adiado até validar o produto.

---

## 6. Roteiro

Cada fase só começa com a anterior em uso real. Numeração de migrations: ver `PLANO_PROFISSIONALIZACAO.md`
(0007 = guardas, 0008 = itens/cotações já previstas; as abaixo vêm depois).

| Fase | Entrega | Critério de aceite |
|---|---|---|
| **0 — Colocar no ar** | SQL 0002–0006 + importação do histórico no banco real; deploy (Vercel) + PWA instalável; templates de e-mail do Supabase | Os dois entram pelo celular; Início carrega; números do mês conferem com a planilha |
| **I1 — Importar extrato (OFX/CSV)** | Leitor de OFX e de CSV genérico (detecta delimitador/colunas/data/sinal), prévia, sugestão de categoria pelo histórico, deduplicação por `FITID`/hash, lote desfazível | Importar o extrato de um mês em < 2 min e sem duplicar se importar de novo |
| **L1 — Fundação de privacidade e módulos** | Política de Privacidade e Termos (versionados), aceite registrado no cadastro, tela *Privacidade e dados* (baixar/excluir), **Configurações → módulos visíveis** | Conta nova aceita os termos; exportar e excluir funcionam; ocultar "Reforma" tira do menu e do Início sem apagar dados |
| **P1 — Projetos com ciclo de vida** | `tipo` + `data_ancora` + **templates** (casamento, reforma, imóvel, viagem/lua de mel); tarefas por fase; pontos de controle | Criar "Casamento" com a data → 30+ tarefas com prazo e orçamento sugerido, em 1 toque |
| **P2 — Fornecedores e contratos** | Fornecedor com status e confirmação; contrato com sinal/parcelas gerando "A Pagar"; anexos | Contratar o buffet no app cria as parcelas e aparece nos Vencimentos |
| **P3 — Convidados (lista interna)** | Grupos com lado/grupo livre, adultos, crianças, **status interno** (Pendente/Confirmado/Recusado) atualizado à mão; totais alimentam o orçamento; **importar/exportar CSV** da lista | Mudar o nº de convidados recalcula o custo estimado. *Sem RSVP público e sem presentes.* |
| **P4 — Divisão e acertos** | *Pagador* + rateio por valor; saldo por pessoa; acertos; simplificação de dívidas (N pessoas) | Trisal registra uma despesa e vê quem acerta com quem |
| **L2 — Pré-lançamento público** | Registro de operações, RIPD, runbook de incidente, e-mail do encarregado, verificação de região/contratos (DPA), log de auditoria, revisão por advogado | Checklist de §3.6 100% — **bloqueia abrir o app para o público** |
| **P5 — Automação** | Fixos detectados, resumo por e-mail, lembretes; (depois de validar) Open Finance | Mês fechado com ≤ 5 min de digitação |
| **P6 — Experiência** | Ícones, rosca de categorias, relatório anual, calendário financeiro, onboarding por tipo de grupo | Teste de usabilidade com um casal novo |
| **K1–K2 — Cotidiano** (decidido em 23/10) | K1 lista de compras compartilhada; K2 fechar a compra e gerar o lançamento em Mercado. Depois, K3 lembretes → K4 preço por item → K5 refeições (§3.9) | Os dois montam a lista no celular, riscam no mercado e fecham a compra em 1 toque, sem digitar o lançamento do zero |

### Decisões tomadas em 08/10/2026 (Afonso)

1. **Rumo:** testar com a Mariana e depois **lançar no mercado** → **LGPD desde o início** (L1 agora, L2 antes de abrir ao público).
2. **Módulos:** tudo **visível por padrão**; cada pessoa pode **desabilitar em Configurações** os que não usa
   (ex.: "não terei reforma nem compra de imóvel"). Ocultar não apaga dados.
3. **Convidados:** lista **interna com status**, sem RSVP público e sem lista de presentes (outros sites
   fazem isso). Pode ganhar RSVP depois, se o mercado pedir.
4. **Importação:** **OFX + CSV** agora. **Open Finance** só depois de validar o produto.
5. **Supabase:** os comandos (migrations, importação, testes) são executados por mim via MCP; o Afonso não
   precisa operar o painel.

### Decisões tomadas em 03/11/2026 (Afonso)

- **"Divisão do casal" escondida por enquanto.** Nenhum número do app a usa e não existe "quem pagou"; perguntar em
  todo gasto do casal era trabalho sem retorno. O formulário não pergunta mais: gasto novo do casal grava 50/50
  (100/0 se a pessoa estiver sozinha na família) e a edição preserva o que já estava gravado; os rótulos "Casal
  (50/50)" das listas continuam. **Pagador, rateio por valor e acerto (P4)** voltam quando houver um terceiro
  membro ou pedido real; o que o app antigo fazia com "equidade" está em `Código.gs:1400` (`getSaldoEquidade`).
- **50 agentes** (10 por tarefa) para: ocultar a divisão e revisar o lote, verificar as migrações 0016–0018,
  tratar o app antigo (Apps Script), conferir os passos de painel (Vercel/Supabase) e preparar a próxima onda de código.
- **Cadastro = mínimo da LGPD:** nome, e-mail, senha, aceite dos Termos e da Política (versão + data/hora do servidor)
  e declaração de 18 anos ou mais. Nada de CPF, nascimento ou endereço sem finalidade. Feito (L1, parte 1):
  `/termos`, `/privacidade`, `/aceitar-termos` para contas sem o aceite vigente; o aceite fica nos metadados da conta
  (`src/lib/termos.ts`). Falta: controlador e e-mail de privacidade (em aberto, item 6), "baixar meus dados" completo
  e "excluir minha conta" pelo app, revisão por advogado.
- **Módulos: pergunta no 1º acesso, por pessoa** (fecha o item 2 de "Ainda em aberto"). Menu montado pelos módulos
  ativos: no celular, Início, Extrato, +, o primeiro módulo e "Mais"; no desktop, todos. Feito com Planejar, Projetos,
  Tarefas e Mercado (`src/lib/modulos.ts`). **Casamento** entra como módulo quando existir de verdade (P1: tipo de
  projeto, data-âncora e template), não como página vazia.
- **Sessão conferida localmente no proxy** (`getClaims`, chave ES256): uma ida a menos ao Supabase por troca de página;
  sessão encerrada em outro aparelho ainda abre páginas até o token vencer (até 1 h).

### Decisões tomadas em 04/11/2026 (Afonso)

- **Mercado (§3.11): seguir com M1–M4.** Feito: vários itens de uma vez (vírgula, lista colada) num insert só;
  M1 (preço sai da linha e vai para o ⋯, "no carrinho" recolhido, orçamento numa faixa, sugestões recolhem e a
  tela não apaga durante a compra); M2 ("Pode estar acabando", pela mediana do intervalo entre compras,
  `itensAcabando` em `src/lib/compras.ts`). **M3 depende de cupons reais do casal:** testar com cupons de terceiros
  achados na internet foi barrado (dado de outras pessoas). O `LeitorCupom` que entrou em paralelo (outra ferramenta)
  só lê a chave colada: não usa câmera, não traz itens nem preço e, em SP, nem o total.
- **Jornada do casal mapeada** (avaliador de produto, 04/11): pagador não existe no dado; o `PainelEquidade` que
  entrou em paralelo usa `created_by` como pagador, o que erra em fixo automático, extrato importado e lançamento
  feito por um pelo outro, e conta A Pagar. **Decidido (reabre P4 de 03/11):** a divisão sai do ar e volta com
  `pago_por` preenchido sozinho, **percentual combinado** por membro (padrão: partes iguais) e acertos. O leitor de
  cupom e o link da divisão saíram da tela; os arquivos da outra ferramenta ficaram no disco, sem uso.
  Ganhos sem migration: **feitos** (04/11) o fixo que já variou entra com o último valor e o aviso "confira na
  conta" (no débito automático o aviso fica só na aba Fixos), a série de 6 meses por categoria em Análises e o
  nome da família no lugar de "Casal" (falta `projetos/page.tsx`, com mudanças da outra ferramenta). **Na fila:**
  projeto com Pago × A pagar separados.

- **Prioridade pela visão de quem usa, não pela fase do casal** ("vai ser a visão do usuário, app escalável").
  Avaliação de UX no navegador (04/11, outro agente): o app é "um lançador de gastos com listas ao lado"; falta
  coordenação e decisão. Ordem: (1) acerto de contas e previsão no Início — Divisão feita, Início em refação;
  (2) **motor de projeto único** (modelo com etapas e data-âncora → itens com cotações → a escolhida vira gasto
  com parcelas, fornecedor e tarefa; casamento, reforma, imóvel e viagem são modelos dele = itens 7 e 8 de §3.10);
  (3) casamento: convidados e confirmação **pelo nome de cada pessoa, nunca "lado da noiva/do noivo"** (P2),
  cronograma regressivo; (4) viagem (roteiro, moeda, rateio); (5) lembretes e anexos, que atravessam tudo.

### Decisões tomadas em 12/11/2026 (Afonso)

As 4 decisões de `AVALIACAO_FUNCOES_2026-11.md` §8, todas como recomendado. Feito na branch `trabalho-09-10-nov`
(commits `ca9540d`–`5881513`, sem push):

- **Corrigir E1–E6 já.**
  - **E1 (Sobra):** a Sobra é **de quem olha**. Do que é da família conta a parte combinada da Divisão (partes iguais
    sem combinada); o que é só da pessoa conta inteiro (`suaParte` em `lib/projecao.ts`, `fracaoDaParte` em
    `lib/divisao.ts`). O Gasto do mês continua mostrando tudo o que saiu.
  - **E2 (aporte da meta):** grava Despesa na categoria Investimento antes de subir a meta.
  - **E3 (60/40 e 70/30):** saíram do Lançar e do Finalizar compra, porque nenhum número usava esse valor.
  - **E4 (dono do lançamento):** o padrão volta a "eu" (D6), com os dois botões sempre à vista.
  - **E5 (fechar compra):** o gasto é gravado antes de tirar os itens da lista.
  - **E6 (item da Casa):** comprado com preço abre o Lançar preenchido, em vez de gravar o gasto calado.
- **Casa e Casal são módulos opcionais.** A barra do celular segue a escolha: Início · Finanças · + · 1º módulo
  ligado (menos Planejar, que abre por Finanças) · Mais. Os simuladores ficam como estão até haver uso real.
- **Primeiro acesso por momento de vida**, com 3 perguntas no lugar da lista de módulos:
  - **Momento:** liga os módulos e cria o projeto pelo modelo.
  - **Divisão:** grava a parte combinada; só é perguntada com 2+ pessoas e sem parte combinada.
  - **Contas fixas:** cria os fixos; a categoria que falta, como Aluguel, é criada pelo nome.

  Quem entra por convite não duplica fixo nem projeto. O cartão "Vamos começar" saiu do Início.

### Decisões tomadas em 14/11/2026 (Afonso)

- **Pets (§3.12):** abrir exceção à regra das 3 semanas e construir já PT1 (ficha do pet, módulo opcional `pets`) e PT2 (cuidados com data e aviso no Início), mais o gasto do mês na categoria Pets (`0029_pets.sql`, `/pets`).
- **Open Food Facts no bipe:** voltar a consultar o Open Food Facts pelo servidor quando a família ainda não conhece o código de barras; atualizado em `/privacidade` (§4) com `TERMOS_VERSAO = "2026-11-14"`.

### Ainda em aberto

1. **Templates**: fixos no código (rápido) ou **editáveis por família**? *Sugestão:* fixos primeiro; editar é P1.5.
2. ~~**Módulos ocultos:** por membro ou por família?~~ Decidido em 03/11/2026: por pessoa, perguntado no 1º acesso.
3. **Cerimônias além da católica e da civil:** quais mapear primeiro (evangélica, judaica, matriz africana, laica)?
4. **Pós-casamento** e **pós-compra do imóvel** (mudança, documentos): pesquisar agora ou depois?
5. **Região do Supabase** e demais fornecedores: confirmar (L2).
6. **E-mail de privacidade** que aparecerá na Política. (Controlador decidido em 04/11/2026: Afonso Franco, pessoa
   física, com domicílio em São Paulo/SP; o foro dos Termos continua o domicílio do usuário, pelo CDC.)

---

## 7. Como manter este documento

- Nova pesquisa → acrescentar em §3 **com fonte** em §8 e data.
- Decisão tomada → mover de §6 "em aberto" para o README (fases) e registrar a data.
- Mudou o modelo de dados → atualizar §4 **antes** de escrever a migration.
- Não registrar aqui dados pessoais/financeiros reais do casal.

---

## 8. Fontes

Consultadas em 08/10/2026. Algumas páginas bloquearam a leitura automática (403); nesses casos o conteúdo
vem do resumo dos resultados de busca — marcado **[busca]**.

- [F1] CNJ — Resolução 175/2013, casamento civil entre pessoas do mesmo sexo: [JB](https://www.jb.com.br/rio/noticias/2013/05/16/com-resolucao-do-cnj-casais-homoafetivos-caminham-para-o-casamento-civil/)
- [F2] CNJ — decisão de 26/06/2018 sobre uniões poliafetivas (PP 0001459-08.2016.2.00.0000): [Poder360](https://www.poder360.com.br/brasil/cnj-proibe-registro-de-unioes-poliafetivas-em-cartorios/), [CNB/SP](https://cnbsp.org.br/2018/06/27/cnj-cartorios-sao-proibidos-de-fazer-escrituras-publicas-de-relacoes-poliafetivas/)
- [F3] Calendário do casamento: [Casamentos.pt](https://www.casamentos.pt/artigos/o-calendario-do-casamento--c3432) **[busca]**
- [F4] Checklist a um mês: [Casamentos.com.br](https://www.casamentos.com.br/artigos/check-list-a-um-mes-do-casamento--c5881) **[busca]**
- [F5] Habilitação civil, proclamas, validade 90 dias, regime de bens: [Folha Vitória](https://www.folhavitoria.com.br/geral/documentos-e-prazos-para-o-casamento-no-civil/), [Âmbito Jurídico](https://ambitojuridico.com.br/documentos-necessarios-para-casar-no-civil/) **[busca]**
- [F6] Casamento religioso: [Casamentos.com.br](https://www.casamentos.com.br/artigos/casamento-religioso--c2484) **[busca]**
- [F7] O que perguntar na igreja: [Casamentos.com.br](https://www.casamentos.com.br/artigos/o-que-perguntar-na-igreja-onde-vai-casar--c5111) **[busca]**
- [F8] Processo de Habilitação Matrimonial (Arquidiocese de Ribeirão Preto): [PDF](https://arquidioceserp.org.br/wp-content/uploads/2020/12/Orientacoes-Preenchimento-Processo-de-Habilitacao-Matrimonial-PHM.pdf) **[busca]**
- [F9] Direitos ao contratar serviços de casamento: [IDEC](https://idec.org.br/consultas/dicas-e-direitos/vai-casar-saiba-seus-direitos-na-hora-de-contratar-servicos-de-casamento)
- [F10] Dicas do Procon: [Procon Goiás](https://goias.gov.br/procon/confira-dicas-do-procon-goias-para-que-a-cerimonia-de-casamento-saia-como-planejado/) **[busca]**
- [F11] Divisão do orçamento: [Visu](https://visu.network/br/artigos/divisao-orcamento-casamento/) **[busca]**
- [F12] Quanto custa casar: [C6 Bank](https://www.c6bank.com.br/blog/quanto-custa-casar) **[busca]**
- [F13] Apps de casamento: [Joy](https://withjoy.com/blog/the-ultimate-guide-to-choosing-an-online-wedding-planning-tool/)
- [F14] The Knot (orçamento, RSVP): [App Store](https://apps.apple.com/app/id457941553) **[busca]**
- [F15] Lua de mel: [Meu Bolso em Dia](https://meubolsoemdia.com.br/Materias/lua-de-mel-dos-sonhos-como-se-organizar-para-ela) **[busca]**
- [F16] 10–11 etapas de uma reforma residencial: [Lar Pontual](https://larpontual.com.br/portal/etapas-de-uma-reforma-residencial)
- [F17] Reforma de apartamento (ART/RRT, NBR 16280, contratação, reserva): [QuintoAndar](https://www.quintoandar.com.br/guias/?p=420514), [O Cafezinho](https://www.ocafezinho.com/reforma-de-apartamento-como-planejar-etapas-e-custos/) **[busca]**
- [F18] Cronograma físico-financeiro e medição por etapa: [Sienge](https://sienge.com.br/blog/4-dicas-para-o-pagamento-da-obra/) **[busca]**
- [F19] Houzz Pro (projetos, propostas com cronograma de pagamento, fotos): [Help](https://www.houzz.com/pro-help/r/how-do-i-use-the-houzz-pro-app)
- [F20] Obra Prima (acompanhamento remoto, cotações online): [TI Inside](https://tiinside.com.br/08/04/2019/senior-lanca-aplicativo-para-gestao-de-pequenas-construtoras/) **[busca]**
- [F21] Passo a passo da compra financiada: [MySide](https://myside.com.br/guia-imoveis/como-comprar-imovel)
- [F22] Custos e ordem cartorial: [QuintoAndar](https://www.quintoandar.com.br/guias/?p=2407114), [Santander](https://www.santander.com.br/blog/como-comprar-uma-casa) **[busca]**
- [F23] Como dividir as contas do casal: [C6 Bank](https://www.c6bank.com.br/blog/como-dividir-as-contas-do-casal) **[busca]**
- [F24] Modelos e conversa do casal: [InfoMoney](https://www.infomoney.com.br/minhas-financas/planejamento-financeiro-como-organizar-as-financas-do-casal/amp/)
- [F25] Apps para casais (Honeydue, Zeta, Splitwise): [Stash](https://www.stash.com/learn/best-budget-app-for-couples/) **[busca]**
- [F26] Splitwise — grupos, formas de dividir, simplificação de dívidas: [The Edge](https://www.theedgemarkets.com/article/financial-hacks-splitwise-makes-it-easy-go-dutch) **[busca]**
- [F27] Pluggy (Open Finance, 130+ instituições): [Fintech Global](https://fintech.global/?p=254317) **[busca]**
- [F28] Belvo (Open Finance Brasil): [Startups](https://startups.com.br/fintech/belvo-preve-conectar-5-milhoes-de-contas-via-open-finance-no-brasil/) **[busca]**
- [F29] Estrutura OFX (STMTTRN, FITID, cabeçalho, encoding): [Aegro](https://aegro.com.br/suporte/financeiro/como-exportar-o-arquivo-ofx-do-seu-banco/), [Contabit](https://www.contabit.com.br/downloads/cartilhas/contabil/Extrato.pdf) **[busca]**
- [F30] OFX nos bancos brasileiros: [Conta Azul](https://contaazul.com/funcionalidades/importar-arquivo-ofx/), [Facilite](https://www.facilite.co/como-exportar-arquivo-ofx-dos-principais-bancos) **[busca]**
- [F31] CSV varia por emissor (sem padrão): [Cleverence](https://www.cleverence.com/articles/excel-pt/best-practices-formatting-csv-excel-quickbooks-bank-8132640/) **[busca]**
- [F32] LGPD — Lei 13.709/2018 (arts. 4º, 5º, 6º, 7º, 14, 18, 33, 37, 41, 46, 48, 52): [Normas Legais](https://www.normaslegais.com.br/legislacao/lei-13709-2018.htm); texto oficial: [Planalto](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm) (não abriu na consulta)
- [F33] Resoluções da ANPD (incidentes 15/2024, pequeno porte 2/2022, encarregado 18/2024, transferência 19/2024): [Confidata](https://confidata.com.br/blog/resolucoes-anpd-dpo-2026)
- [F34] ANPD em 2026 (fiscalização, prazos, pequeno porte): [Turivius](https://turivius.com/portal/slug-anpd-2026-fiscalizacao-lgpd/), [Minuto da Segurança](https://minutodaseguranca.blog.br/lgpd-2026-o-que-mudou-obrigacoes-dpo-anpd/) **[busca]**
- [F35] Controlador × operador e a exceção do art. 4º: [Jus](https://jus.com.br/artigos/71291/analise-do-artigo-4-da-lei-de-protecao-de-dados), [Confidata](https://confidata.com.br/blog/gestao-fornecedores-lgpd-controladores-operadores) **[busca]**
- [F36] Dados de crianças: Enunciado CD/ANPD 1/2023 e ECA Digital: [Felsberg](https://www.felsberg.com.br/importante-anpd-publica-enunciado-sobre-o-tratamento-de-dados-pessoais-de-criancas-e-adolescentes/) **[busca]**
- [F37] Guia de cookies da ANPD (18/10/2022): [Mattos Filho](https://www.mattosfilho.com.br/unico/anpd-guia-cookies-protecao-dados/), [Confidata](https://confidata.com.br/blog/cookies-rastreamento-consentimento-anpd) **[busca]**
- [F38] Checklist de adequação (ROPA, RIPD, política, DPAs): [Confidata](https://confidata.com.br/blog/checklist-dpo-iniciante-50-itens) **[busca]**
- [F39] Marco Civil da Internet, art. 15 (guarda de registros de acesso por 6 meses): [Modelo Inicial](https://modeloinicial.com.br/lei/27460/marco-civil-internet/art-15), [Jus](https://jus.com.br/artigos/85253/lei-geral-de-protecao-de-dados-e-dialogo-das-fontes-7-marco-civil-da-internet) **[busca]**

**Psicologia do uso do dinheiro (§3.7) — consultadas em 12/10/2026.** Em todas, o conteúdo veio de **resumos
de busca/páginas de repositório**, não do texto completo do artigo, salvo onde indicado; cifras devem ser
conferidas no original antes de qualquer uso fora do produto.

- [F40] Fogg, B.J. — Fogg Behavior Model (B = MAP; "trigger" renomeado "prompt" em *Tiny Habits*, 2019; primeira publicação 2009, Persuasive Technology): [LogRocket](https://blog.logrocket.com/ux-design/fogg-behavior-model) **[busca; fonte primária não lida]**
- [F41] Madrian & Shea (2001), "The Power of Suggestion: Inertia in 401(k) Participation and Savings Behavior", *Quarterly Journal of Economics* 116(4):1149–1187: [NBER w7682](https://www.nber.org/papers/w7682). A observação de que o padrão pode render menos poupança total vem de uma versão anterior do artigo, citada em [Econlib](https://www.econlib.org/?p=15168) **[busca]**
- [F42] Thaler & Benartzi (2004), "Save More Tomorrow", *Journal of Political Economy* 112(S1):S164–S187: [IDEAS](https://ideas.repec.org/a/ucp/jpolec/v112y2004is1ps164-s187.html); avaliação de evidência causal baixa: [DOL CLEAR](https://clear.dol.gov/study/save-more-tomorrow%E2%84%A2-using-behavioral-economics-increase-employee-saving-thaler-benartzi-2004) **[busca]**
- [F43] Thaler (1999), "Mental Accounting Matters", *Journal of Behavioral Decision Making* 12:183–206: [PDF](https://people.bath.ac.uk/mnsrf/Teaching%202011/Thaler-99.pdf); replicação de 2025: [PCI Registered Reports](https://rr.peercommunityin.org/articles/rec?id=375) **[busca]**
- [F44] Prelec & Loewenstein (1998), "The Red and the Black: Mental Accounting of Savings and Debt", *Marketing Science* 17(1):4–28: [IDEAS](https://ideas.repec.org/a/inm/ormksc/v17y1998i1p4-28.html) (resumo); dado de campo posterior (1,8 milhão de cartões): Quispe-Torreblanca et al. (2019), *Management Science* **[busca]**
- [F45] Soman (2001), "Effects of Payment Mechanism on Spending Behavior: The Role of Rehearsal and Immediacy of Payments", *Journal of Consumer Research* 27(4):460–474: [IDEAS](https://ideas.repec.org/a/oup/jconrs/v27y2001i4p460-74.html) (resumo)
- [F46] Laibson (1997), "Golden Eggs and Hyperbolic Discounting", *Quarterly Journal of Economics* 112(2):443–477: [Harvard DASH](https://dash.harvard.edu/bitstream/1/4481499/2/Laibson_GoldenEggs.pdf)
- [F47] Ashraf, Karlan & Yin (2006), "Tying Odysseus to the Mast", *Quarterly Journal of Economics* 121(2):635–672: [Yale ISPS](https://isps.yale.edu/research/publications/isps06-009). O +81 p.p. vem do resumo; **não conferido nas tabelas** **[busca]**
- [F48] Dai, Milkman & Riis (2014), "The Fresh Start Effect: Temporal Landmarks Motivate Aspirational Behavior", *Management Science* (DOI 10.1287/mnsc.2014.1901): [PDF](https://faculty.wharton.upenn.edu/wp-content/uploads/2014/06/Dai_Fresh_Start_2014_Mgmt_Sci.pdf)
- [F49] Kivetz, Urminsky & Zheng (2006), "The Goal-Gradient Hypothesis Resurrected", *Journal of Marketing Research* 43(1):39–58: [PDF](https://business.columbia.edu/sites/default/files-efs/pubfiles/1200/goalgradient.pdf)
- [F50] Nunes & Drèze (2006), "The Endowed Progress Effect", *Journal of Consumer Research* 32(4):504–512: [Wharton](https://knowledge.wharton.upenn.edu/?p=5630) **[busca; artigo não lido]**
- [F51] Karlsson, Loewenstein & Seppi (2009), "The ostrich effect: Selective attention to information", *Journal of Risk and Uncertainty* 38:95–115: [PDF](https://www.cmu.edu/tepper/faculty-and-research/assets/docs/ppaper-61264983153898-ostrich-effect-1.pdf). Contraponto: estudo posterior (Gherzi & Stewart) com outra amostra viu comportamento diferente por indivíduo **[busca]**
- [F52] Cowan (2001), "The magical number 4 in short-term memory", *Behavioral and Brain Sciences* 24(1):87–114: [PubMed](https://pubmed.ncbi.nlm.nih.gov/11515286/)
- [F53] Scheibehenne, Greifeneder & Todd (2010), "Can There Ever Be Too Many Options?", *Journal of Consumer Research* 37(3):409–425: [Basel](https://edoc.unibas.ch/48789)
- [F54] Gollwitzer (1999), "Implementation Intentions: Strong Effects of Simple Plans", *American Psychologist* 54:493–503: [PDF](https://www.socmot.uni-konstanz.de/sites/default/files/99_Gollwitzer_Implementation_Intentions.pdf); meta-análise Gollwitzer & Sheeran (2006), *Advances in Experimental Social Psychology*, pp. 69–119, d = 0,65 **[busca; capítulo não lido]**
- [F55] Lally et al. (2010), "How are habits formed", *European Journal of Social Psychology* 40:998–1009: [BPS Research Digest](https://bps.org.uk/research-digest/how-form-habit) **[busca]** (96 voluntários; 66 dias vale só para os que se ajustaram ao modelo)
- [F56] Dew, Britt & Huston (2012), "Examining the Relationship Between Financial Issues and Divorce", *Family Relations* 61:615–628: [BYU ScholarsArchive](https://scholarsarchive.byu.edu/facpub/4526). Contraponto: Britt & Huston (2012), *Journal of Family and Economic Issues* **[busca]**
- [F57] Kahneman & Tversky (1979), "Prospect Theory: An Analysis of Decision under Risk", *Econometrica* 47(2):263–292: [Econometric Society](https://www.econometricsociety.org/publications/econometrica/1979/03/01/prospect-theory-analysis-decision-under-risk); discussão sobre perdas pequenas: [Jason Collins](https://www.jasoncollins.blog/posts/kahneman-and-tverskys-debatable-loss-aversion-assumption) **[busca]**

**Apps de finanças e pesquisa sobre seu efeito (§3.8) — consultadas em 13/10/2026.** Conteúdo de produto vem,
na maioria, de resenhas e páginas de terceiros (marcadas **[busca]**); preços e recursos mudam. Onde há
página oficial lida, está indicado.

- [F58] YNAB — método e glossário (página oficial; hoje o método aparece como "para que serve este dinheiro?" e as alegações de resultado **não citam fonte**): [YNAB](https://www.ynab.com/ynab-four-rules-budgeting), [Glossário](https://support.ynab.com/en_us/ynab-glossary-a-guide-BJd80SORq.md)
- [F59] Monarch — flex × categoria (página oficial lida): [Monarch](https://www.monarch.com/flex-vs-category-budgeting-how-to-choose-whats-right-for-you); revisão/recorrentes: [Experian](https://experian.com/blogs/ask-experian/monarch-money-review/) **[busca]**
- [F60] Simplifi (Quicken) — Spending Plan / Available to Spend (página oficial lida): [Quicken](https://www.quicken.com/blog/simplifi-spending-plan-better-than-budgeting/)
- [F61] PocketGuard — In My Pocket: [The Penny Hoarder](https://www.thepennyhoarder.com/budgeting/pocketguard-review/) **[busca]**
- [F62] Copilot — Intelligence e revisão (ajuda oficial): [Copilot](https://help.copilot.money/en/articles/8182433-copilot-intelligence-for-spending)
- [F63] Mint — encerramento em 01/01/2024, ~3,6 milhões de usuários ativos em 2021 (Bloomberg), orçamentos e categorias não migraram: [CNBC](https://www.cnbc.com/2023/11/07/budgeting-app-mint-is-shutting-down-users-are-disappointed.html) **[busca]**
- [F64] Mobills — lançamento, cartão (fechamento → próxima fatura), planejamento: [Canaltech](https://canaltech.com.br/apps/organizze-ou-mobills-qual-aplicativo-melhor-para-controlar-gastos/), [Mobills](https://www.mobills.com.br/blog/mobills/como-utilizar-o-mobills/); Open Finance (material do fornecedor): [Belvo](https://go.belvo.com/hubfs/Mobills_Case_Study_PT_v3.pdf) **[busca]**
- [F65] Organizze — lançamento, importação de notificações/SMS: [Tecnoblog](https://tecnoblog.net/responde/controle-financeiro-organizze/), [Canaltech](https://canaltech.com.br/apps/organizze-ou-mobills-qual-aplicativo-melhor-para-controlar-gastos/) **[busca; fontes antigas]**
- [F66] Nubank — Caixinhas e Dinheiro Guardado: [Olhar Digital](https://olhardigital.com.br/2022/12/13/tira-duvidas/o-que-sao-e-como-funcionam-as-caixinhas-do-nubank/) **[busca]**
- [F67] Monzo — Pots, round-ups, insights, notificações instantâneas: [Monzo](https://monzo.com/en-es/features/money-management) **[busca; varia por país]**
- [F68] Qapital — regras (round-up, valor fixo, "gastou menos que o orçamento"): [Qapital](https://blog.qapital.com/save-money-qapital-rules); Digit (algoritmo proprietário): [XY Planning](https://www.xyplanningnetwork.com/digit-review/) **[busca]**
- [F69] CFPB — "Consumer savings app strategies and savings outcomes" (dados do Qapital; regras garantidas × condicionadas; associação): [CFPB](https://www.consumerfinance.gov/data-research/research-reports/consumer-savings-app-strategies-and-savings-outcomes/) (página lida; relatório completo não lido)
- [F70] Honeydue — visibilidade por conta/transação, lembretes, chat: [Experian](https://www.experian.com/blogs/ask-experian/honeydue-app-review/) **[busca]**
- [F71] Goodbudget — envelopes, manual no grátis: [Experian](https://stg1.experian.com/blogs/ask-experian/goodbudget-budgeting-app-review/) **[busca; limites do plano divergem]**
- [F72] Cleo — modos "roast"/"hype", sequências e aversão à perda (equipe da própria empresa): [Cleo](https://web.meetcleo.com/blog/master-money-management-with-a-free-budget-app) **[busca; sem dado independente de engajamento]**
- [F73] Levi & Benartzi (2020), "Mind the App: Mobile Access to Financial Information and Consumer Behavior", working paper: [SSRN 3557689](https://ssrn.com/abstract=3557689) **[busca; não revisado]**
- [F74] Carlin, Olafsson & Pagel (2023), "Mobile Apps and Financial Decision Making", *Review of Finance* 27(3):977–996 (DOI 10.1093/rof/rfac040): [Columbia](https://business.columbia.edu/faculty/research/mobile-apps-and-financial-decision-making)
- [F75] Gargano & Rossi (2024), "Goal Setting and Saving in the FinTech Era", *Journal of Finance* 79(3):1931–1976 (DOI 10.1111/jofi.13339) **[busca; resumo via base acadêmica, texto não lido]**
- [F76] Karlan, McConnell, Mullainathan & Zinman (2016), "Getting to the Top of Mind: How Reminders Increase Saving", *Management Science* (DOI 10.1287/mnsc.2015.2296): [INFORMS](https://pubsonline.informs.org/doi/fpi/10.1287/mnsc.2015.2296); números da versão anterior: [NBER](https://www.nber.org/bah/2010no3/do-reminders-increase-saving)
- [F77] Ghosh & Huang (2020), "Dynamic Budget Monitoring: When Access to Budget Feedback Leads to Increase in Spending", working paper: [PDF](https://cepr.org/system/files/2022-08/Dynamic%20Budget%20Monitoring%20-%20When%20Access%20to%20Budget%20Feedback%20Leads%20to%20Increase%20in%20Spending%20-%20Anastasiya%20Pocheptsova%20Ghosh%20%26%20Liang%20Huang.pdf) **[busca; texto não lido, versão de periódico não confirmada]**
- [F78] Retenção de apps financeiros: [Business of Apps (AppsFlyer)](https://businessofapps.com/?p=98027), [Braze](https://www.braze.com/resources/articles/mobile-app-retention) **[busca; definições diferem; relatórios primários não lidos]**
- [F79] Banco Central do Brasil, pesquisa "O Brasileiro e sua Relação com o Dinheiro" (Pix 76,4%, débito 69,1%, dinheiro 68,9%, crédito 51,6% **das pessoas**, não dos valores): via imprensa **[busca; veículo e ano a confirmar]**
- [F80] Atalhos do iOS — automação "Transação" (valor, comerciante, cartão; relato de falha no iOS 18): [Apple Developer Forums](https://developer.apple.com/forums/thread/758053), [iDropNews](https://www.idropnews.com/ios-17/this-new-ios-17-shortcut-will-help-you-keep-track-of-your-spending/197589/); Apple Pay no Brasil: [Tecnoblog (Nubank)](https://tecnoblog.net/noticias/nubank-libera-pagamentos-via-apple-pay-veja-como-ativar-no-iphone/), [MacMagazine (Inter)](https://macmagazine.com.br/post/2021/03/01/banco-inter-ganhara-compatibilidade-com-o-apple-pay-amanha/) **[busca]**
- [F81] Uso de apps de controle financeiro no Brasil (Serasa/Opinion Box: 17% no RJ; estudo acadêmico: uso baixo; GuiaBolso "4,5 milhões" e Mobills "300 mil avaliações" em fontes não primárias): [Monitor Mercantil](https://monitormercantil.com.br/morador-do-rio-e-o-que-mais-usa-apps-de-financas-pessoais/) **[busca]**
- [F82] Zhang (2024), tese (UW-Madison) sobre rastreio de gastos como autorregulação: [PDF](https://asset.library.wisc.edu/1711.dl/63XZYPDLKMY638S/R/file-908a3.pdf) **[busca; achado não conferido]**

Pesquisa de 23/10/2026 (§3.9):

- [F83] TechCrunch (2017), Honeydue: [matéria](https://techcrunch.com/2017/08/07/honeydue-is-a-money-management-app-for-couples/) — 60% criam ao menos um lembrete de conta; ~60% das contas compartilhadas; rachar conta ~5% **[página lida; dados do fabricante]**
- [F84] Serasa (jun/2025, n = 1.015) via [Forbes Brasil](https://forbes.com.br/forbes-money/2025/07/pesquisa-mostra-por-que-brasileiro-nao-consegue-cumprir-metas-financeiras/) — 4 em 10 seguem o plano, 49% gastaram mais, obstáculos 29%/21%/13% **[página lida]**; metas mais citadas (49/38/29%) vêm do resumo de busca, ver [meutudo](https://meutudo.com.br/blog/noticias/2025/11/13/82-comecaram-2025-sem-planejamento-financeiro-pessoal-o-que-isso-revela/) **[busca]**
- [F85] NielsenIQ (43ª Convenção ABAD), 53% definem os itens antes vs 46% global: [Correio Braziliense, blog Capital S/A](https://blogs.correiobraziliense.com.br/capital-sa/2024/06/18/brasileiro-e-o-que-mais-leva-lista-de-compras-ao-supermercado/) **[busca; original não lido]**
- [F86] Compras por impulso: [SPC Brasil/CNDL (release)](https://www.spcbrasil.org.br/uploads/st_imprensa/release_uso_do_credito_comportamento_v8.pdf), [Serasa via Diário do Nordeste](https://diariodonordeste.verdesmares.com.br/opiniao/colunistas/ana-alves/como-sair-das-dividas-veja-dicas-para-evitar-as-compras-por-impulso-1.3390648) **[busca; percentuais variam entre estudos]**
- [F87] IBGE, POF 2017–2018, peso da alimentação por faixa de renda: [Agência IBGE](https://agenciadenoticias.ibge.gov.br/agencia-noticias/25606-familias-com-ate-dois-salarios-gastam-61-do-orcamento-com-alimentos-e-habitacao.html) **[busca; fonte oficial]**
- [F88] Apps de lista (AnyList, OurGroceries, Bring!, Listonic): [Cupla](https://cupla.app/blog/the-top-grocery-list-apps-for-couples-families/), [Listonic vs OurGroceries](https://fpdev.listonic.com/best-grocery-list-apps/listonic-vs-our-groceries), [OurGroceries (App Store)](https://apps.apple.com/MX/app/id325851015), [meutudo](https://meutudo.com.br/blog/aplicativo-lista-de-compras/) **[busca; fabricante/afiliado, sem avaliação independente]**
- [F89] Splitwise: [Kimola](https://kimola.com/reports/explore-why-splitwise-users-are-drifting-away-get-insights-now-app-store-in-155789), [estudo de caso](https://uxdesign.cc/splitwise-a-ux-case-study-dc2581971226) **[busca; direcional]**
- [F90] Daminger (2019), "The Cognitive Dimension of Household Labor", *American Sociological Review* (70 entrevistas, 35 casais); resumo em [Relationships Victoria](https://www.relationshipsvictoria.org.au/news/managing-mental-load-blog-230216/) **[busca; artigo original não lido]**
- [F91] Aplicativo compartilhado de gestão financeira no Brasil (85% de uma amostra de estudantes): [TECSI](https://www.tecsi.org/contecsi/index.php/contecsi/19CONTECSI/paper/download/7001/4599) **[busca; amostra pequena]**

Pesquisa de 03/11/2026 (§3.10), feita por agente; **fontes não reconferidas por mim**:

- [F92] BC, Relatório de Gestão do Pix 2023–2025 (Pix Automático, Res. BCB 505, Open Finance): [PDF](https://www.bcb.gov.br/content/estabilidadefinanceira/pix/relatorio_de_gestao_pix/relatorio_gestao_pix_2026.pdf)
- [F93] Res. Conjunta 21/2026 (Open Finance): [Capital Aberto](https://capitalaberto.com.br/regulacao/2026/10/bc-endurece-regras-de-parcerias-no-open-finance); [Mercado & Consumo](https://mercadoeconsumo.com.br/23/10/2026/economia/cmn-e-bc-atualizam-regras-de-seguranca-e-transparencia-do-open-finance/) **[busca]**. Datas de publicação divergem (22 e 26/10); texto oficial não lido
- [F94] Preços de um agregador de Open Finance: [Pluggy](https://www.pluggy.ai/pricing) **[fabricante]**
- [F95] Open Finance, dimensão e arranjo: [Let's Money](https://www.letsmoney.com.br/noticias/open-finance-208-milhoes-consentimentos-governanca/); [Zetta 2026](https://static.poder360.com.br/uploads/2026/09/Zetta_2026_Open-Finance-no-Brasil_Final-1-1.pdf) (associação de fintechs, não lido); [Res. Conjunta 1](https://normativos.bcb.gov.br/Lists/Normativos/Attachments/51028/Res_Conj_0001_v9_L.pdf) **[busca]**
- [F96] Pix Automático: [FAQ do BC](https://www.bcb.gov.br/content/estabilidadefinanceira/pix/pix-automatico-FAQ-participantes.pdf); [COAD](https://www.coad.com.br/home/noticias-detalhe/134097/pix-automatico-torna-se-obrigatorio); [Central do Varejo](https://centraldovarejo.com.br/?p=46713) **[busca]**
- [F97] Pix Parcelado: [O Povo, 04/12/2025](https://www.opovo.com.br/noticias/economia/2025/12/04/apos-adiamentos-banco-central-desiste-de-regular-pix-parcelado.html); [Let's Money](https://www.letsmoney.com.br/banco-central/banco-central-desiste-regular-pix-parcelado/) **[busca]**
- [F98] Meta, preços da WhatsApp Business Platform: [docs](https://developers.facebook.com/docs/whatsapp/pricing) (lido por leitor automático; confirmar a tabela de tarifas)
- [F99] Mudança de preços de outubro/2026: [ChakraHQ](https://chakrahq.com/pt/article/whatsapp-api-pricing-update-service-messages-october-2026) **[fabricante: provedor de WhatsApp]**
- [F100] WhatsApp e IA no Brasil: [TechCrunch, 15/01/2026](https://techcrunch.com/2026/01/15/after-italy-whatsapp-excludes-brazil-from-rival-chatbot-ban); [Digital Policy Alert](https://digitalpolicyalert.org/event/38697-administrative-council-for-economic-defense-upheld-preliminary-injunction-suspending-metas-update-to-whatsapp-business-solution-terms) **[busca]**
- [F101] Anthropic, preços de modelos: [tabela](https://platform.claude.com/docs/en/about-claude/pricing) **[fabricante]**; outros provedores não comparados
- [F102] Organizze: [planos](https://organizze.com.br/planos); [home](https://organizze.com.br/) **[fabricante]**
- [F103] Mobills: [planos](https://www.mobills.com.br/planos/) **[fabricante]**; cartão rotativo: [Mobills](https://www.mobills.com.br/blog/cartao-de-credito/novas-regras-do-cartao-de-credito/) **[busca]**
- [F104] Monarch, preços: [Monarch](https://www.monarch.com/pricing) (página oficial lida)
- [F105] Copilot, YNAB, Splitwise, Honeydue e Zeta: [Costbench](https://costbench.com/software/personal-finance); [PocketClear](https://pocketclear.app/blog/honeydue-alternative-couples.html) **[busca; agregador e concorrente, baixa confiança]**
- [F106] ECA Digital: [Mayer Brown](https://www.mayerbrown.com/pt/insights/publications/2026/04/enforcement-of-brazils-eca-digital-introduces-new-obligations-for-companies); [Demarest](https://www.demarest.com.br/eca-digital-entrada-em-vigor-em-17-de-marco-de-2026/); [Confidata](https://confidata.com.br/blog/eca-digital-o-que-muda-empresas) **[busca]**
- [F107] ANPD como agência (Lei 15.352) e pequeno porte: [Confidata](https://confidata.com.br/blog/lgpd-atualizada-2026-o-que-mudou) **[busca; consultoria]**
- [F108] IBGE, Registro Civil 2024 (948.925 casamentos): [IBDFAM](https://ibdfam.org.br/noticias/13484/Div%C3%B3rcios+caem+e+casamentos+sobem+em+2024,+aponta+IBGE); [CNB/SP](https://cnbsp.org.br/2025/12/10/folha-de-s-paulo-brasil-tem-mais-casamentos-e-menos-divorcios-em-2024-diz-ibge/) **[busca]**
- [F109] Finanças de casais: [Monitor Mercantil](https://monitormercantil.com.br/cresce-numero-de-brasileiros-que-falam-de-orcamento-familiar-em-casa/); [Serasa](https://www.serasa.com.br/blog/dinheiro-do-casal-junto-ou-separado/); [Times Brasil/Bankrate](https://timesbrasil.com.br/minhas-financas/educacao-financeira/62-dos-casais-mantem-pelo-menos-uma-parte-do-dinheiro-separado-revela-pesquisa/) **[busca; estudo de 2026 sem nome]**
- [F110] Reforma: [Portas](https://portas.com.br/dados-inteligencia/tendencias-de-consumo/credito-para-reforma-usa-so-67-do-orcamento-e-frustra-setor-de-materiais/); [Mundo do Marketing](https://mundodomarketing.com.br/intencao-de-obras-e-reformas-cresce-20-8-em-2025-e-se-mantem-elevada-no-fim-de-ano) **[busca]**
- [F111] NF-e e reforma tributária: [nfe.io](https://nfe.io/docs/legislacao/nts-2026-nfe-nfce/index.md) **[fabricante]**
- [F112] Supabase, preços: [Supabase](https://supabase.com/pricing) (página oficial lida)
- [F113] Aluguel e moradia compartilhada: [Diário de Pernambuco](https://www.diariodepernambuco.com.br/brasil/2025/08/11693930-dispara-o-numero-de-brasileiros-que-vivem-de-aluguel-revela-ibge.html); [Sindiconet](https://www.sindiconet.com.br/informese/lar-compartilhado-noticias-mercado) **[busca; fraco]**
- [F114] Open Food Facts Brasil, 37.754 produtos em 04/11/2026: [br.openfoodfacts.org](https://br.openfoodfacts.org/) (página lida)
- [F115] Open Food Facts, API (leitura sem autenticação, 15 req/min por IP, User-Agent, ODbL): [documentação](https://openfoodfacts.github.io/documentation/docs/Product-Opener/api/) (página lida)
- [F116] Bluesoft Cosmos: [cosmos.bluesoft.com.br](https://cosmos.bluesoft.com.br) (página da API respondeu 403); [cliente npm](https://github.com/matheuscas/bluesoft-cosmos-api) **[busca]**
- [F117] BarcodeDetector no Safari: [caniuse](https://caniuse.com/mdn-api_barcodedetector_getsupportedformats_static), [WebKit bug 198174](https://bugs.webkit.org/show_bug.cgi?id=198174), [polyfill ZXing em WebAssembly](https://dev.to/ilhannegis/barcode-scanning-on-ios-the-missing-web-api-and-a-webassembly-solution-2in2) **[busca]**
- [F118] NFC-e, consulta pelo QR code mostra os itens: [SEFAZ-PR, NPF 100/2014](https://sped.fazenda.pr.gov.br/sites/sped/arquivos_restritos/files/migrados/File/NFCE/NPF_100_2014_NFCe_Consolidada_com_NPF036_2015.pdf), [Trivium Contábil](https://triviumcontabil.com.br/nfc-e/), [TCC UFGD](https://repositorio.ufgd.edu.br/jspui/bitstream/prefix/4644/1/EricHenriqueHellerLopes.pdf) **[busca; originais não lidos]**
- [F119] Leitores abertos de NFC-e por estado: [pynfce (BA)](https://github.com/matheuscas/pynfce) e [nota-parser (MG)](https://github.com/williamtcastro/nota-parser) (READMEs lidos); [nfceget (PR)](https://pypi.org/project/nfceget), [scraping-nfce-sefazes (ES)](https://socket.dev/npm/package/scraping-nfce-sefazes) **[busca]**
- [F120] Captcha na consulta: [SEF-SC](https://www.sef.sc.gov.br/servicos/servico/62/NF-e_-_Nota_Fiscal_Eletr%25C3%25B4nica); SP divergente: [Cidesp](https://cidesp.com.br/v3/conteudo/consulta-nfc-e-sp-como-acessar-e-verificar-sua-nota) **[busca; fraco]**
- [F121] SEFAZ-SP, sistema de consulta e download de NFC-e por e-CNPJ: [Reforma Tributária](https://www.reformatributaria.com/tecnologia/sefaz-sp-lanca-sistema-para-consulta-e-download-de-nfc-e/) (página lida)

Consultadas em 14/11/2026 (pets, §3.12). Quase todas pelo resumo da busca; os relatórios originais não foram lidos.

- [F122] Mercado pet em 2025 (R$ 77,96 bi; ração 53,1%): [Panorama PetVet](https://panoramapetvet.com.br/resultados-do-varejo-pet-brasileiro-em-2025/); projeções do ano: [release na Câmara Setorial do MAPA](https://www.gov.br/agricultura/pt-br/assuntos/camaras-setoriais-tematicas/documentos/camaras-setoriais/animais-e-estimacao/2025/43a-ro-15-07-2025/release-projecao1tri25-setor-pet.pdf), [Fator Brasil](https://www.revistafatorbrasil.com.br/2025/09/24/setor-pet-deve-faturar-772-bilhoes-em-2025/) **[busca]**
- [F123] Censo Pet 2024, 164,6 milhões: [Petfood Forum Brasil](https://www.petfoodforumbrasil.com/ultimas-noticias/article/15750669/censo-pet-brasil-ultrapassa-164-milhes-com-destaque-para-gatos-e-pequenos-animais) **[busca]**
- [F124] Estudo CVA Petcare 2026 (gasto mensal, canais de compra): [CVA Solutions](https://www.cvasolutions.com/pt/pet-shops-de-bairro-seguem-lideres-nas-compras-mas-grandes-redes-e-e-commerce-ganham-espaco-no-mercado-pet/), [Cães e Gatos](https://caesegatos.com.br/pet-shops-de-bairro-seguem-lideres-nas-compras/), [Xataka](https://www.xataka.com.br/diversos/a-nova-economia-familiar-custo-tratar-caes-e-gatos-como-filhos-ja-consome-8-do-orcamento-dos-brasileiros) **[busca]**
- [F125] Custo mensal segundo o Instituto Pet Brasil: [Revista Oeste](https://revistaoeste.com/oestegeral/2025/06/17/cachorro-ou-gato-quem-pesa-mais-no-bolso-do-brasileiro/) **[busca]**
- [F126] Serasa/Opinion Box, 2025: [Serasa](https://www.serasa.com.br/imprensa/os-beneficios-emocionais-de-ter-um-pet/), [Meio & Mensagem](https://www.meioemensagem.com.br/marketing/tutores-brasileiros-investem-dinheiro-em-seus-pets-diz-serasa) **[busca]**; as matérias divergem em um número (41% ou 56% gastam até R$ 300/mês), que por isso ficou fora da tabela
- [F127] Lares com pet (Radar Pet/H2R): [ABC da Comunicação](https://www.abcdacomunicacao.com.br/pesquisa-radar-pet-brasil-conta-com-a-segunda-maior-populacao-pet-do-mundo/); plano de saúde e "membro da família" (Quaest/Petlove): [CNN Brasil](https://www.cnnbrasil.com.br/nacional/92-dos-pets-nao-tem-plano-de-saude-no-brasil-aponta-pesquisa-quaest/), [Itatiaia](https://www.itatiaia.com.br/pets-e-animais/tutores-gostariam-de-plano-de-saude-para-os-pets-avalia-pesquisa/) **[busca]**
- [F128] Pet entre as despesas recorrentes (Vindi/Opinion Box): [Itatiaia](https://www.itatiaia.com.br/pets-e-animais/planos-para-pets-avancam-no-brasil-e-entram-na-lista-de-gastos-fixos-das-familias/) **[busca]**
- [F129] Vacinação: [Quero Bolsa, citando Ministério da Saúde e Instituto Pasteur](https://querobolsa.com.br/revista/quais-vacinas-o-cachorro-deve-tomar), [Tribuna do Sertão](https://tribunadosertao.com.br/blogs/coluna-pet/2026/07/14/939990-saude-animal-comeca-pela-prevencao-e-passa-pela-vacinacao), [Petlove](https://www.petlove.com.br/dicas/vacina-de-cachorro/) **[busca; não é a diretriz original]**
- [F130] Vermifugação: [Petlove](https://www.petlove.com.br/dicas/vermifugo-para-cachorro), [revisão técnica da Virbac, citando o TroCCAP](https://br.virbac.com/files/live/sites/virbac-br/files/Endogard%20Revisao%20Tecnica_final%20(1).pdf) **[busca]**
- [F131] Apps de pet: [Au-miau](https://apps.apple.com/us/app/-/id6742193574), [Canaltech, melhores apps](https://canaltech.com.br/apps/melhores-aplicativos-para-pet/), [Canaltech, Flockr](https://canaltech.com.br/startup/flockr-app-brasileiro-quer-ser-o-veterinario-de-bolso-do-seu-pet-191259/) **[busca]**
- [F132] Open Pet Food Facts Brasil, 90 produtos: [br.openpetfoodfacts.org](https://br.openpetfoodfacts.org/) (página lida). Teste próprio em 14/11/2026 na API v2 das duas bases (`/api/v2/product/{código}.json`): rações 7891000240380, 7896048901552 e 7898363315922 não achadas; 7891000100103, 7894900011517 e 7891910000197 achados no Open Food Facts
- [F133] Bluesoft Cosmos, planos: [api.cosmos.bluesoft.com.br/api-pricings](https://api.cosmos.bluesoft.com.br/api-pricings) (respondeu 403; números do resumo da busca) **[busca]**
- [F134] Entrega programada de ração: [Petlove](https://www.petlove.com.br/compra-recorrente), [Cobasi](https://www.cobasi.com.br/assinatura) **[busca]**
