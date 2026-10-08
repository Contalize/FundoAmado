# Fundo! — Visão de produto e pesquisa

> Documento vivo. Registra **a intenção do produto**, **o que a pesquisa encontrou** (com fonte) e **o que
> vem a seguir**, para que nada disso dependa de memória de conversa. Criado em 08/10/2026 a partir do
> pedido do Afonso. Plano técnico/fases: `README.md` e `PLANO_PROFISSIONALIZACAO.md` (esta pasta e a
> anterior). Regra de ouro: **fatos têm fonte; decisões e propostas são marcadas como tal.**

---

## 1. Intenção

O Fundo! nasceu como o ERP financeiro de um casal (Apps Script + Sheets). **Plano (decidido em 08/10/2026):**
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
enquadrar aí; **a empresa que opera o app, não** — presume-se que o Fundo! seja **controlador** dos dados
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

### Decisões tomadas em 08/10/2026 (Afonso)

1. **Rumo:** testar com a Mariana e depois **lançar no mercado** → **LGPD desde o início** (L1 agora, L2 antes de abrir ao público).
2. **Módulos:** tudo **visível por padrão**; cada pessoa pode **desabilitar em Configurações** os que não usa
   (ex.: "não terei reforma nem compra de imóvel"). Ocultar não apaga dados.
3. **Convidados:** lista **interna com status**, sem RSVP público e sem lista de presentes (outros sites
   fazem isso). Pode ganhar RSVP depois, se o mercado pedir.
4. **Importação:** **OFX + CSV** agora. **Open Finance** só depois de validar o produto.
5. **Supabase:** os comandos (migrations, importação, testes) são executados por mim via MCP; o Afonso não
   precisa operar o painel.

### Ainda em aberto

1. **Templates**: fixos no código (rápido) ou **editáveis por família**? *Sugestão:* fixos primeiro; editar é P1.5.
2. **Módulos ocultos:** por **membro** (cada um escolhe) ou por **família**? *Sugestão:* por membro.
3. **Cerimônias além da católica e da civil:** quais mapear primeiro (evangélica, judaica, matriz africana, laica)?
4. **Pós-casamento** e **pós-compra do imóvel** (mudança, documentos): pesquisar agora ou depois?
5. **Região do Supabase** e demais fornecedores: confirmar (L2).
6. **Nome/CNPJ e e-mail de privacidade** que aparecerão na Política (precisa de quem vai ser o controlador).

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
