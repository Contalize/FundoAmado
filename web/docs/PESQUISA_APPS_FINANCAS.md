# FundoAmado — Como os apps de finanças fazem, o que a pesquisa diz, e onde dá para fazer melhor

> Pesquisa de **13/10/2026**, a pedido do Afonso: olhar os apps mais usados, ver como fazem o lançamento e o
> planejamento, o que isso indica sobre o que funciona, e achar onde o FundoAmado pode fazer diferente e
> melhor. Complementa `MOTOR_E_PSICOLOGIA.md` (regras e princípios). Fontes em `VISAO_PRODUTO.md` §8
> `[F58]`–`[F82]`. Regra de ouro: **fato tem fonte; inferência e proposta estão marcadas.**
>
> **Aviso de método.** Não encontrei um ranking verificável de usuários por app (§2). Escolhi os apps pela
> **relevância para o nosso caso** (orçamento, casal, cartão, Brasil), e **popularidade não prova que o
> método funciona**: prova que alguém o adotou. Por isso a §4 separa o que é *prática de mercado* do que é
> *evidência de pesquisa*.

---

## 1. Resumo (8 linhas)

1. **Capturar o gasto é o gargalo.** Os apps se dividem entre **ligar ao banco e pedir revisão** (Copilot,
   Monarch, Simplifi) e **lançar à mão com um método** (YNAB, Goodbudget); no Brasil, soma-se a leitura de
   **notificação/SMS do banco** (Organizze, Mobills).
2. **Quase todos convergem num "número do dia"**: o que **ainda se pode gastar** depois de pagar as contas e
   guardar (Simplifi, PocketGuard, Monarch "flex", Mobills).
3. **Caixinhas por objetivo** são o padrão de poupança (YNAB, Goodbudget, Monzo Pots, Nubank Caixinhas).
4. **Poupar por regra automática** (Qapital, Digit); o único dado que achei sugere que a regra **garantida**
   (todo dia de pagamento) rende mais que a **condicionada ao gasto** (arredondar compras) — associação.
5. **A evidência de pesquisa sobre apps é pequena e mista**: acesso móvel à informação reduziu gasto
   discricionário e multas; **mas** mostrar o orçamento em tempo real pode **aumentar** o gasto no fim do
   período. Isso muda um ponto da nossa proposta (§6, decisão 2).
6. **Retenção de apps financeiros é baixa** (dia 30 na faixa de ~4–12%, conforme a fonte): o valor tem de
   aparecer **nas primeiras sessões**, não depois de semanas.
7. **Onde dá para fazer melhor**: o mês em **três baldes** (fixos / não mensais / variável livre) com a sobra
   **virando meta sozinha**; o **comprometido** do parcelado; **fila de revisão** para o automático; captura
   **sem digitar** no iPhone; **casal/N pessoas + projetos + histórico** num só lugar.
8. **Nada disso exige copiar o que dá bronca** (ranking, "roast", sequências): a pesquisa não dá base para
   isso e o nosso princípio é o contrário (`MOTOR_E_PSICOLOGIA.md` §5, Ψ8).

---

## 2. Os apps — o que cada um faz

| App | Como o gasto entra | O "número" central | Ideia psicológica por trás | Fonte |
|---|---|---|---|---|
| **YNAB** | Manual ou sincronizado; o método vale mais que a captura | Cada real recebe um "para quê" (método histórico em 4 regras; a página atual o apresenta como "para que serve este dinheiro?") | Contas mentais + compromisso prévio; "dar trabalho" ao dinheiro; ajustar sem culpa | [F58] — alegações de resultado no site **não têm fonte** |
| **Monarch** | Ligado ao banco + categorização automática; "deslizar para revisar" | **Flex number**: um valor único para o gasto variável, em geral a média dos últimos 3 meses; fixos e não mensais ficam fora | Menos esforço: um número em vez de 15 categorias; modo **por categoria** para quem quer detalhe | [F59] |
| **Simplifi (Quicken)** | Ligado ao banco; detecta recorrentes e pede confirmação | **Available to spend** = renda − recorrentes − gasto planejado − metas; também mostra o que sobra **por dia** | Futuro conhecido já descontado; renda esperada editável por mês | [F60] |
| **PocketGuard** | Ligado ao banco; estima renda e contas por padrão e deixa corrigir | **In My Pocket**: renda − contas a vir − metas | Um número que responde "posso gastar?"; **pode começar errado** e exigir ajuste | [F61] |
| **Copilot** | Ligado ao banco; fila **To Review**; modelo **por usuário** que aprende com a revisão | — (foco em limpeza e revisão) | **Micro-confirmação**: a pessoa vê e aprova, o app só aplica quando tem confiança | [F62] |
| **Mint** (encerrado em 01/01/2024) | Ligado ao banco | Orçamento por categoria | **Lição de risco**: app gratuito sustentado por indicação foi fechado e levou orçamentos e categorias | [F63] |
| **Mobills** (BR) | Manual + parte automática (Open Finance via Belvo) + tipos de lançamento: receita, despesa, transferência, **despesa de cartão** | "Quanto ainda posso gastar" segundo o plano; alerta perto do limite | **Cartão tem fechamento e vencimento**; lançar após o fechamento cai na **próxima fatura** sozinho | [F64] (parte vem de fornecedor) |
| **Organizze** (BR) | Manual + **importa notificação de app do banco e SMS** | Resumo do mês (azul/vermelho); relatórios | Capturar o que o banco já avisa | [F65] (fontes antigas) |
| **Nubank** (BR) | É o banco | **Caixinhas** com nome, foto, prazo e valor-alvo; "Dinheiro guardado" | Contas mentais com identidade ("Viagem") | [F66] |
| **Monzo** (UK) | É o banco; aviso **instantâneo** a cada gasto | **Pots** (envelopes), metas por categoria, round-ups | Informação imediata + caixinhas | [F67] |
| **Qapital / Digit** | Regras e algoritmo movem dinheiro para metas | Regras: arredondar, valor fixo, "gastou menos que o orçamento → guarda a diferença" | Poupar **por padrão**, sem decidir toda vez | [F68] |
| **Goodbudget** | Só manual no grátis; envelopes | Saldo de cada envelope, compartilhado | Envelope físico digitalizado; o ato de lançar é parte do método | [F71] |
| **Honeydue** (casais) | Contas ligadas | Orçamentos por categoria com aviso | Visibilidade **por conta**: completa, só o valor, ou privada; esconder uma transação ("presente"); chat "o que é essa cobrança?" | [F70] |
| **Splitwise** | Manual, por grupo | Quem deve a quem; **simplificação de dívidas** | Reduz o número de pagamentos sem mudar o que cada um deve | [F26] (já no §8) |
| **Cleo** | Conversa | Respostas em linguagem natural; modos "roast" e "hype"; sequências | Humor e **aversão à perda** (a própria equipe cita as sequências) | [F72] — sem dado independente de engajamento |

**Sobre "mais usados".** A busca não achou ranking verificável. O que há: Mint ≈ 3,6 milhões de usuários
ativos em 2021 (Bloomberg, via imprensa) [F63]; Mobills com 300 mil+ avaliações na loja e GuiaBolso com
"4,5 milhões" numa fonte **não primária** [F81]. No Brasil, o uso de apps de controle financeiro é
**baixo**: 17% no estado do Rio, numa pesquisa Serasa/Opinion Box, e um estudo acadêmico aponta uso baixo
apesar do acesso a celular [F81].

---

## 3. Lançamento: três jeitos que se repetem

| Jeito | Quem | O que dá | O que custa |
|---|---|---|---|
| **A. Ligar ao banco + revisar** | Copilot, Monarch, Simplifi, PocketGuard; no BR, Mobills (Open Finance) | Esforço quase zero; categoriza sozinho | Sincronização quebra e pede reautorização; dado pessoal em terceiros; **passividade** (a pessoa não "vê" o gasto) |
| **B. Lançar à mão com método** | YNAB, Goodbudget; Mobills/Organizze (manual) | A pessoa **sente** cada gasto (Ψ4); controle total | Esforço; abandono |
| **C. Capturar o aviso do banco** | Organizze/Mobills (notificação, SMS); no iPhone, o atalho "Transação" da Carteira | Quase automático **sem** ligar ao banco | Cobre o que avisa; no iOS é frágil (§5, O4) |

Padrão **dentro** do jeito A que parece valer copiar: **fila de revisão com confiança** — Copilot só aplica a
categoria quando tem confiança, mostra as **duas** melhores opções e aprende por usuário depois de ~30
revisões [F62]; Monarch tem "deslizar para revisar" e regras próprias [F59]. A revisão é um **micro-ato**:
a pessoa vê o gasto sem digitar.

**Manual × automático — o que a pesquisa diz:** *nada confiável.* Não achei estudo que isole os dois com
desfecho de gasto ou de abandono; as afirmações "manual reduz 15–20% mais" vêm de blogs de apps que vendem
manual, sem fonte [busca]. A pista mais séria é uma tese de 2024 (UW-Madison) associando rastreio
persistente a **menor parcela de gasto discricionário**, que **não consegui conferir** [F82]. Tratar como
**desconhecido**.

---

## 4. O que a pesquisa diz (≠ o que o mercado faz)

| Estudo | Achado | Força / cuidado |
|---|---|---|
| **Levi & Benartzi** (2020, working paper) [F73] | Quem passou a ter o app **no celular** (já usava no PC) acessou mais e **gastou menos em itens discricionários**, mais entre rendas baixas; a causalidade vem do lançamento escalonado do app entre dispositivos. Um resumo de imprensa fala em ~16% (não conferido) | Quasi-experimental; **não revisado**; amostra de um agregador |
| **Carlin, Olafsson & Pagel** (2023, *Review of Finance*) [F74] | Com o app móvel (13.411 usuários, Islândia), **caíram as tarifas de saldo insuficiente**; mecanismo provável: evitar erro por acesso fácil à informação | Boa; mede **erro evitado**, não "gastar menos" |
| **Gargano & Rossi** (2024, *Journal of Finance*) [F75] | **Definir meta** no app de poupança **aumentou** a taxa de poupança, mais para quem menos poupava, sem tirar poupança de fora do app | Boa (atribuição aleatória a beta testers); resumo via base acadêmica |
| **Karlan, McConnell, Mullainathan & Zinman** (2016, *Management Science*) [F76] | **Lembretes** aumentaram o cumprimento de metas de poupança (versão anterior: +6% poupado, +3 p.p. de meta atingida); mensagem que cita **meta e incentivo** foi a melhor; lembrete extra tardio não somou | Boa; 3 bancos (Filipinas, Peru, Bolívia); números do artigo anterior |
| **CFPB** (Qapital, dados do app) [F69] | Regras **garantidas** (todo dia de pagamento) tiveram aumento **~1,5 a 3,5× maior** do máximo guardado em um ano que as **condicionadas** (arredondar compras, 81% das metas); eventos não financeiros: 2% | **Associação**, não causa; amostra não informada na página |
| **Ghosh & Huang** (2020, working paper) [F77] | Dar **feedback exato do orçamento em tempo real** pode **aumentar o gasto perto do fim do período** (sobra dinheiro "gastável"); atenua: **permitir rolar a sobra**, informação **menos precisa**, **janelas mais curtas** | **Não revisado**; é o contrapeso mais importante para o nosso "pode gastar por dia" |
| **Retenção** (AppsFlyer via Business of Apps; Braze; Adjust) [F78] | Dia 30 de apps financeiros: ~**4,5%** (AppsFlyer), **6,6% iOS / 3,1% Android** (Braze), até ~**12%** (Adjust via terceiros); definições diferem | Relatórios de mercado; **não comparáveis entre si** |

**Leitura (inferência, não fato):** três hipóteses de desenho saem daqui com base razoável:
1. **Informação disponível e fácil** (no celular, sem fricção) tende a **evitar erros** e a reduzir gasto
   impulsivo (F73, F74).
2. **Meta + automação garantida** aumentam o que se guarda (F75, F69, F76).
3. **Número exato e "gastável" é uma faca de dois gumes** (F77): precisa de **destino para a sobra**.

---

## 5. Onde dá para fazer diferente — e melhor

Cada oportunidade diz **o que**, **por quê (evidência/prática)**, **risco** e **esforço**. São propostas.

**O1. O mês em três baldes, com um número para o variável.** Monarch separa **fixos**, **não mensais** e
**flexível**, e dá **um** número para o flexível [F59]. O nosso modelo **já tem as três peças** (fixos =
`recorrentes`, não mensais = `provisoes`, variável = o resto) — o "flex" sai quase de graça, e com modo
**por categoria** para quem quer detalhe. *Risco:* a média de 3 meses é ruim para quem tem renda ou gasto
muito irregular — mostrar a premissa. *Esforço:* baixo (leitura).

**O2. "Comprometido" do parcelado.** O parcelado é central no Brasil (cartão em 51,6% da população; Pix em
76,4%, **proporção de pessoas, não de valor** [F79]); Mobills resolve o fechamento e a fatura [F64], mas
**não encontrei** app que mostre ao usuário "o que **já está comprometido** por mês" (fixos + parcelas +
provisões nos próximos meses). *Risco:* poucos meses de dado ao começar. *Esforço:* baixo (leitura).

**O3. A sobra vira meta sozinha.** Contra o efeito "gasto o que sobrou" [F77]: o fim do mês **move a
sobra** para uma caixinha (ou pergunta, com o padrão já escolhido). Há precedente de regra parecida
("gastou menos que o orçamento → guarda a diferença", Qapital [F68]). Casa com Ψ5/Ψ2 do
`MOTOR_E_PSICOLOGIA.md`. *Risco:* a pessoa pode sentir que "tiraram" o dinheiro — fazer **opt-in uma vez**
e mostrar o destino. *Esforço:* médio (meta como lançamento, R11).

**O4. Capturar sem digitar no iPhone.** O atalho **Transação** da Carteira dispara a cada pagamento por
aproximação e entrega **valor, comerciante e cartão** [F80]; Itaú, Inter e Nubank funcionam com Apple Pay no
Brasil [F80]. *Cuidados:* (a) **não cobre Pix, boleto nem compra online**; (b) há relato de falha no iOS 18
[F80]; (c) exige um endereço do app com **token**, o que é um risco de segurança a revisar. *Esforço:*
médio. **Tratar como opcional e "melhor esforço"**, nunca como o caminho único.

**O5. Fila de revisão para o que o app faz sozinho.** Fixos automáticos, importados (OFX/CSV) e, no futuro,
capturados caem numa **fila "para conferir"** com confiança e desfazer — o padrão do Copilot/Monarch
[F62][F59]. É também o **micro-ato de consciência** que o lançamento manual dava (Ψ4). *Esforço:* médio.

**O6. Casal e grupos, com projeto e histórico.** Honeydue é para **dois** e liga contas; Splitwise divide e
simplifica dívidas, mas **não orça** [F70][F26]. Nas fontes pesquisadas, **não achei** produto que reúna
**N pessoas + orçamento + projeto com ciclo de vida (casamento/reforma) + histórico imutável** — é onde o
FundoAmado já é diferente (`VISAO_PRODUTO.md` §1). A **visibilidade por item** do Honeydue (completa / só o
valor / privada, e "esconder um presente") vale estudar para a **privacidade individual** [F70].

**O7. Premissas à vista (confiança).** O PocketGuard "pode começar errado" e exigir ajuste [F61]. Quem vê
um número errado na primeira semana **desconfia de todos**. **Proposta:** todo número projetado mostra a
**premissa em uma frase** ("receita R$ X, fixos R$ Y") e pode ser **corrigido ali mesmo**. *Esforço:* baixo.

**O8. Tom escolhido pela pessoa** (neutro / animado). Cleo prova que há público para humor e "roast" [F72],
mas **sem dado independente**, e as sequências exploram aversão à perda. **Proposta de baixo custo:** um
seletor de tom, **sem** sequências nem punição. *Prioridade:* baixa; **só depois** de o essencial estar
bom.

---

## 6. O que **não** copiar (e por quê)

| Prática | Por que não |
|---|---|
| Aviso por **cada** gasto (estilo banco) | Monzo faz porque **é** o banco e sabe do gasto na hora [F67]; para nós vira ruído e **fadiga** de notificação |
| **Sequência/streak** que pune dia perdido | Explora aversão à perda [F72]; contraria o nosso Ψ8/Ψ11 e não há dado de que melhore o resultado financeiro |
| **"Roast"/zoação** como padrão | Sem evidência de benefício independente; risco de afastar quem está mal (efeito avestruz, Ψ8) |
| **Depender de terceiro** que some | O Mint fechou e **perdeu orçamentos e categorias** na mudança [F63]: **exportar os próprios dados** é valor — já temos a exportação do histórico; **falta a do lançamento** (era a opção "CSV" que não escolheram; reconsiderar) |
| Ligar ao banco **como único caminho** | Quebra de sincronização e privacidade; o Open Finance foi **adiado** por decisão (`VISAO_PRODUTO.md` §6) |

---

## 7. As 4 decisões, revisadas pela pesquisa

| # | Decisão | Recomendação anterior | **Recomendação agora** | Por quê |
|---|---|---|---|---|
| 1 | **Receita esperada** | fixo de receita ou média | **Fixo de receita (salário) + sugestão pela média dos últimos 3 meses no primeiro uso, para a pessoa confirmar** | Simplifi: renda esperada editável por mês [F60]; PocketGuard: estima e deixa corrigir [F61]; Monarch: média de 3 meses [F59]; e O7 (mostrar a premissa) |
| 2 | **"Pode gastar R$ X por dia"** | principal ou secundário (aberto) | **Secundário e opcional**; o principal é a **Sobra do mês**; com **a sobra virando meta** (O3) e janela semanal opcional | O risco do feedback exato no fim do período [F77] (atenuado por rolar sobra, menos precisão, janelas curtas); Simplifi e PocketGuard usam, **mas sem evidência de efeito líquido** |
| 3 | **Fixos automáticos** | sim, com aviso e desfazer | **Sim, com fila de revisão** ("novos desta semana") e desfazer | Padrão Monarch/Simplifi: detecta e **pede confirmação** [F59][F60]; O5 |
| 4 | **Orçamento por mês** | por mês, copiado do anterior | **Dois modos: Simples (flex: fixos + não mensais + um número) e Detalhado (por categoria)**, herdando o mês anterior, com **rolagem opcional** | Monarch oferece os dois e recomenda flex para baixo esforço [F59]; rolagem atenua F77 |
| 5 *(nova)* | **Captura automática no iPhone** | — | **Testar** o atalho "Transação" como opcional, depois do essencial | O4; frágil e com ponto de segurança |
| 6 *(nova)* | **Exportar lançamentos (CSV)** | — | **Reconsiderar**: baixo custo, tira o risco "Mint" | §6 |

---

## 8. Impacto no plano (ordem sugerida — substitui a de `MOTOR_E_PSICOLOGIA.md` §7)

1. **Início: Sobra do mês + Comprometido + premissa à vista** (O1, O2, O7) — leitura, sem migration.
2. **Fixos automáticos com fila de revisão e desfazer** (O5) — sem migration (idempotente por `recorrente_id`+`data`).
3. **Orçamento Simples (flex) / Detalhado, por mês, com rolagem** — pequena migration.
4. **Meta como lançamento + "a sobra vira meta"** (O3, R11) — migration.
5. **Cartões e fatura** (C1) — migration (`PLANO_C1_CARTOES.md`; o modelo bate com o do Mobills [F64]).
6. **Pagador e acerto** (R12) — migration.
7. **Fechar o mês**, **texto livre**, **importar extrato**, **atalho iOS** (O4), **tom** (O8).

As migrations 0008–0010 (contas, comprovantes, auditoria) seguem pendentes de aplicação; **todas as novas
entram numa só leva depois**, como combinado.

---

## 9. Limites desta pesquisa

- **Sem ranking de usuários verificável.** A seleção de apps é por relevância (§ aviso de método).
- **Fontes de produto** são, na maior parte, **resenhas e páginas de terceiros**; o que muda rápido
  (preços, planos, recursos) pode estar desatualizado. Onde há fonte primária (YNAB, Monarch, Simplifi,
  Copilot, CFPB), está indicada.
- **Evidência de pesquisa** inclui **working papers não revisados** (F73, F77) e **associações** (F69);
  tratar como indício. A pesquisa sobre **manual × automático** é, na prática, **inexistente** (§3).
- **Brasil:** pouca coisa verificável sobre apps específicos; o dado de Pix/cartão é proporção de pessoas.
- **Nada aqui é recomendação de produto financeiro** nem promessa de resultado.
