# FundoAmado — App Web (Fase 3: Planejamento)

Novo app web (Next.js + Supabase) que vai substituir, módulo por módulo, o ERP atual em
Google Apps Script (arquivos `.gs`/`.html` na raiz do repositório, que **continuam
funcionando normalmente e não são tocados** durante a migração).

Intenção do produto, pesquisa (com fontes) e roteiro dos módulos de casamento, reforma, imóvel e
divisão de contas: [`docs/VISAO_PRODUTO.md`](docs/VISAO_PRODUTO.md).

Mapa de segurança (o que está protegido, o que está preparado e o que depende do dono):
[`docs/SEGURANCA.md`](docs/SEGURANCA.md).

## Rodando localmente

```bash
npm install
cp .env.local.example .env.local   # preencha com os dados do seu projeto Supabase
npm run dev
```

Abra http://localhost:3000 — deve redirecionar para `/login`.

## Estado atual (Fase 1)

- Login, cadastro, esqueci minha senha e redefinir senha (`src/app/(auth)/`, grupo de rotas
  que não muda a URL — continuam em `/login`, `/cadastro`, etc.) via server actions
  (`src/app/(auth)/actions.ts`) com `useActionState`, casca e campos compartilhados em
  `src/components/auth/`.
- `src/app/auth/confirm/route.ts` processa os links de confirmação/recuperação enviados por
  e-mail (ver configuração necessária no painel, abaixo). Um link de recuperação válido seta
  um cookie curto (`src/lib/recovery-cookie.ts`) que é o único jeito de chegar em
  `/redefinir-senha` com permissão de trocar a senha; sem ele, a tela só oferece pedir um
  link novo — uma sessão só por estar logada não basta.
- **`/conta`**: nome de exibição, e-mail (só leitura) e trocar senha (pede a senha atual via
  `signInWithPassword` antes do `updateUser`); "Sair" também está lá, além do cabeçalho.
- Cadastro trata e-mail já cadastrado por `error.code` (não por texto da mensagem); com a
  confirmação de e-mail ligada no painel, o Supabase responde sucesso mesmo pra e-mail já
  existente (proteção contra enumeração) — a tela mostra sempre a mesma mensagem neutra.
- Sessão protegida por `src/proxy.ts` (redireciona para `/login` quem não está
  autenticado, e para `/dashboard` quem já está logado tentando abrir
  login/cadastro/esqueci-senha).
- Casca do app (header + barra de abas) em `src/app/(app)/layout.tsx`, com páginas: Início,
  Contas, Projetos, Planejamento, Tarefas, Convites e Conta.
- Visual portado dos tokens "Liquid Glass" do app atual (`../Styles.html`) para
  `src/app/globals.css`.
- Logout via server action (`src/lib/sessao.ts`), limpa a sessão no servidor.

## Estado atual (Fase 2)

- **Households (famílias)**: cada usuário pertence a uma "família" (`households` +
  `household_members`), pra isolar os dados de casais diferentes — ver
  `supabase/migrations/0001_households_lancamentos.sql`. Sem hard-code de nomes: quem
  aparece no app são os `profiles.display_name` de cada membro.
- **Onboarding** (`/onboarding`): usuário sem família cai aqui — "Criar minha família" ou
  "Tenho um convite" (código gerado pelo outro membro).
- **Lançamentos**: criar (`/lancamentos/novo`), editar (`/lancamentos/[id]/editar`),
  excluir e marcar como pago, com parcelamento (`src/lib/lancamentos.ts`).
- **Histórico** (`/historico`) e **Dashboard** (`/dashboard`): lista e KPIs do mês
  selecionado (total de despesas, a pagar, por categoria, por responsável, recentes).
- Botão "+" da barra de abas agora abre o formulário de novo lançamento.

## Estado atual (Fase 3)

- **Planejamento** (`/orcamento`, aba "Planej."), com 3 abas:
  - **Fixos**: compromissos recorrentes (cadastrar, ativar/desativar, excluir) e botão
    "Lançar" por item ou "Lançar pendentes" do mês. Cada lançamento gerado guarda
    `recorrente_id`, então não duplica se clicar de novo.
  - **Orçamento**: valor mensal por categoria (vale para todo mês) x realizado do mês
    selecionado, com barra e alerta quando estoura.
  - **Provisões**: gastos previstos com data, marcar como paga e excluir.
- Editar recorrente/provisão: descrição, valor, data/dia, categoria e, se for Casal, a
  divisão. O **responsável não muda** (exclua e cadastre de novo). Editar um fixo vale só
  para os próximos lançamentos; os já lançados não mudam. Provisões são listadas por
  `data_prevista` do mês selecionado.

## Estado atual (Fase 4)

- **Projetos** (`/projetos`, migration 0004): casamento, reforma, imóvel, viagem... são só
  projetos com nomes diferentes. Cada um tem orçamento, **etapas** (com % de andamento; o
  status é derivado do %), **fornecedores/cotações** (cotações do mesmo *item* competem:
  aprovar uma recusa as outras, numa RPC atômica) e a aba de **lançamentos** ligados. O
  gasto do projeto é a soma das despesas ligadas (nunca gravado). O formulário de
  lançamento ganhou o campo "Projeto" (só projetos do mesmo responsável). Excluir um
  projeto apaga etapas e cotações; lançamentos e metas ficam, sem o vínculo.
- **Metas** (mesma tela): valor alvo e valor guardado **editado à mão**, projeto opcional.
- **Tarefas** (`/tarefas`, migration 0005): Casal ou individual, com prazo, prioridade,
  status (Pendente/Em andamento/Aguardando/Concluída), projeto e etapa opcionais. "Quem
  faz" (atribuição) é separado de "quem vê" (escopo).
- **Convites** (`/convites`, migration 0006): o limite de pessoas da família fica em
  `households.max_members` (padrão **2**; para um trisal, `update households set
  max_members = 3 ...`), com um convite ativo por vez (código de 12 caracteres),
  revogação e lista de membros. A família é a **unidade de privacidade** (todo membro vê
  o que é "Casal"): colaborador externo (cerimonialista, pais, empreiteiro) não entra como
  membro; o acesso dele será por projeto, numa migration futura.
- Escopo (Casal/individual) de projeto e de tarefa **não muda** depois de criado; para
  trocar, exclua e crie de novo.
- Fora da v1: upload de arquivo da cotação (Supabase Storage), comentários e valor
  estimado nas tarefas, edição de nome/valor de etapa, cotação e meta (exclua e recadastre).

## Estado atual (Fase 5 — o dia a dia)

Cada item abaixo diz se precisa de migration; as que faltam o app avisa na própria tela em vez de quebrar.

- **Pagar em lote** (Início e Extrato) e **Repetir lançamento** (menu "Mais" da linha) — sem migration.
- **Análises** (`/lancamentos/analises`): comparativo com o mesmo período do mês anterior, 6 meses,
  por categoria e maiores gastos — sem migration.
- **Contas fixas em 1 toque**: o Início lança as fixas pendentes do mês de uma vez (não duplica) — sem migration.
- **Categorias e formas de pagamento editáveis** (`/conta/categorias`, `/conta/formas`): "Crédito"
  fica protegida (liga o parcelamento) — sem migration.
- **Metas de economia** (Planejar → Metas): aporte sugerido por mês pelo prazo — sem migration (usa a 0004).
- **Comprovante** anexado ao lançamento (foto ou PDF até 5 MB, Storage privado) — migration **0007**
  e **0009** (endurece o formato do nome do arquivo), ambas aplicadas.
- **Contas e saldos + transferência** (`/conta/contas`, `/lancamentos/transferir`) — migration **0008**
  (aplicada). Conta do **casal** os dois veem e só recebe lançamentos do casal; conta **pessoal** só o
  dono vê e usa (e pode pagar com ela um lançamento do casal). O saldo é calculado no banco
  (`contas_com_saldo()`): saldo inicial + receitas pagas − despesas pagas + transferências. O campo
  "Cartão / banco" do lançamento continua sendo texto livre, à parte da conta do saldo. Transferir não
  é despesa nem receita: não entra nos totais do mês. Excluir conta só vale sem lançamentos nem
  transferências; senão, arquive. Um lançamento do casal pago com a conta pessoal de alguém continua
  editável e excluível pelo outro (como qualquer lançamento do casal), então o saldo da conta pessoal pode
  mudar sem a pessoa ter agido; o histórico (0010) registra quem mexeu.
- **Fixos que se lançam sozinhos** — migration **0011** (aplicada; sem ela o recurso fica desligado e o botão
  "Lançar as N fixas" segue como antes). Ao abrir o app (uma vez por dia por aparelho), cada fixo ativo do
  usuário entra como lançamento: **comum** (boleto, Pix, cartão…) como "A pagar" de **7 dias antes do
  vencimento até o dia dele**; **débito automático** como "Pago" **a partir do vencimento**. Não entra: o que
  já tem lançamento no mês (do próprio fixo **ou lançado à mão** com a mesma descrição, ou a mesma categoria e
  valor), o que foi pulado neste mês, o que passou do vencimento sem o app ter aberto (o app não sabe se foi
  pago; vale o botão manual) e fixo individual de outra pessoa. No Início, o lançado há menos de 7 dias aparece
  com a etiqueta **Fixo novo** e o botão **Desfazer** ("não vou pagar neste mês"; só vale para o que está a
  pagar e sem comprovante). **Excluir um lançamento de fixo, por onde for (Início ou Extrato), lembra o pulo**:
  o fixo não volta no mesmo mês e reaparece no seguinte. Fixo pulado aparece no card dos fixos e na aba Fixos
  do Orçamento com "Lançar mesmo assim" e não conta na sobra do mês. Regras em `src/lib/fixos.ts` (R5 do
  `docs/MOTOR_E_PSICOLOGIA.md`).
- **Lista de compras compartilhada** (Projetos → Compras, `/compras`) — migration **0012** (aplicada; sem ela a
  tela avisa que falta aplicá-la). Degrau K1 de `docs/VISAO_PRODUTO.md` §3.9: várias listas por família
  (Mercado, Farmácia, Casa…), todos os membros veem e mexem na mesma lista. Digitar o item e dar Enter o adiciona;
  a **seção do mercado** (Hortifruti, Padaria, Açougue…) é sugerida pelo nome (`src/lib/compras.ts`) ou escolhida
  em "Quantidade e seção", e os itens aparecem na ordem do corredor. Tocar no item o leva ao **carrinho**
  (responde na hora; desfaz sozinho se o servidor recusar). "Limpar comprados" os **arquiva** em vez de apagar,
  e é dessa memória que vêm os **itens frequentes** (2 vezes ou mais) sugeridos com um toque. Não repete um item
  que já está na lista. Sem auditoria de propósito (não é dado financeiro). **Fechar compra e lançar o gasto**
  (K2): arquiva os itens do carrinho e abre o lançamento novo já com o nome da lista e a categoria de
  supermercado (a que tem "supermercado" no nome, ou "mercado"); a pessoa só informa o valor. O Início mostra o
  card "Lista de compras" com os itens a comprar (some sem itens). No computador as seções ficam em 2 colunas.
  **Preço por item** (K4, migration **0013**, aplicada em 23/10; sem ela a lista funcionaria igual, só sem preço): cada item
  tem um campo de preço opcional (grava ao sair do campo). Ao adicionar um item que já foi comprado, entra o
  **último preço conhecido** dele (a pessoa corrige no mercado). O resumo soma o total estimado (e diz quantos
  itens têm preço), o carrinho mostra o seu subtotal, e **Fechar compra** já sugere o valor do lançamento, mas só
  quando **todos** os itens do carrinho têm preço (um total parcial subestimaria o gasto). Ainda não compara
  preço entre mercados.
  **Mais funções da lista** (migration **0014**, aplicada em 23/10, para o editar item): **orçamento do mercado** no topo — o gasto do
  mês na categoria de supermercado × o orçamento dela (Planejar → Orçamento), com quanto resta e como fica depois
  desta lista, em vermelho quando passa; **repetir a última compra** (com a lista vazia, traz de volta os itens
  arquivados no último fechamento, com quantidade, seção e último preço); **editar item** (botão "⋯": nome,
  quantidade, seção, ou remover); e **atualização sozinha** entre os celulares (a cada 15 s com a aba à vista e
  ao voltar para ela; não atualiza com a pessoa digitando ou com a folha aberta).
  Próximos degraus: lembretes e refeições (`docs/VISAO_PRODUTO.md` §3.9).
- **Importar extrato do banco** (Extrato → Importar, `/lancamentos/importar`; fase I1) — migration **0015**
  (aplicada em 23/10; sem ela a tela avisa que falta aplicá-la). Escolhe o arquivo **OFX** (recomendado) ou **CSV** do banco;
  ele é lido no próprio aparelho (`src/lib/importar.ts`, funções puras e testadas: OFX em SGML ou XML, CSV com
  `;`, `,` ou tab, cabeçalho fora da 1ª linha, crédito e débito em colunas separadas, valores como "1.234,56" ou
  "(12,30)", datas `dd/mm/aaaa` e `aaaa-mm-dd`, Windows-1252). Mostra a **prévia**: categoria sugerida pelo
  histórico da família para cada descrição (senão "Outros" ou "Receita - Extra", editável), linhas desmarcáveis, e
  **o que já foi importado vem desmarcado e travado**. Para fatura de cartão (gastos positivos) há "Inverter
  receitas e despesas". Cada linha tem uma chave (o FITID do banco, ou data+valor+descrição+ordem no arquivo),
  única por família e por quem importou (a chave não diz de que conta o extrato veio): importar o mesmo extrato, ou um que se sobreponha ao anterior, não duplica. Se os dois têm acesso à mesma conta, importem só uma vez. Grava em
  lotes de 200 como lançamentos pagos; **Desfazer importação** apaga só o lote (e só o que é do próprio usuário).
  Tudo é revalidado no servidor (o navegador não é confiável). Limites: 5 MB e 1000 linhas por vez. As linhas
  importadas entram no histórico de alterações (0010) como qualquer lançamento.
- **Últimos 6 meses** (Início e Extrato → Análises) — sem migration. Colunas de despesas e receitas dos 6 meses que
  terminam no mês visto, com o mês atual em destaque, legenda e tabela para leitor de tela; componente único
  (`components/GraficoMeses.tsx`) e conta única (`serieMensal` em `lib/analises.ts`). No Início só aparece com ao
  menos 2 meses com movimento e some se a leitura falhar. A paleta índigo × verde foi validada com o
  `validate_palette.js` do guia de visualização de dados (passa nas verificações de daltonismo e contraste).
- **Sobra do mês e Já comprometido** (Início) — sem migration. Do mês em curso para a frente, o Início mostra
  a **sobra projetada** = receita esperada − despesas do mês (pagas e a pagar) − fixos ainda não lançados −
  provisões pendentes, com a premissa à vista ("Como chegamos nesse número"). A receita esperada é a lançada
  (recebida + a receber) ou a **média dos 3 meses anteriores**, a que for maior; fica marcada como estimada
  até a receita real ser lançada. Mês passado mostra só o resultado real. O card **Já comprometido** soma, para
  os 3 meses seguintes, o que já está lançado a pagar (parcelas), os fixos ativos e as provisões. Regras em
  `docs/MOTOR_E_PSICOLOGIA.md` (R4, R6); cálculo puro e testado em `src/lib/projecao.ts`.
- **Histórico de alterações** (`/conta/historico`) — migration **0010** (aplicada). Quem criou, alterou ou
  excluiu cada lançamento, conta, transferência, fixo, provisão, orçamento, projeto, meta, tarefa,
  categoria e forma de pagamento, e quando; numa alteração, só os campos que mudaram (antes → depois).
  Quem grava é um gatilho **do banco**: nenhuma tela, rota ou chamada à API em nome de um usuário mexe
  nessas tabelas sem deixar rastro, e o autor (`ator_id`) vem do login, não do pedido. O app, a API e o
  `service_role` **não alteram nem apagam** o histórico, e excluir o lançamento, o usuário ou a família não
  leva o registro junto. Segue a privacidade: o que é individual só aparece para o dono (se uma edição torna
  o lançamento individual, o que mudou junto também fica só com o dono). Texto livre é gravado truncado em
  300 caracteres por campo.

  **O que o histórico NÃO garante** (não prometa "à prova de apagar" a ninguém sem ler isto):
  - quem administra o projeto no Supabase (papel `postgres`, SQL Editor, senha do banco) pode remover o
    gatilho, apagar linhas e até forjar `ator_id`; restaurar um backup também volta o registro no tempo.
    Num casal em que uma das pessoas administra o projeto, o histórico protege cada um **contra o app e a
    API**, não contra quem tem a chave do banco. A defesa contra o administrador é uma cópia fora do banco:
    **Histórico → "Baixar uma cópia (CSV)"** (`/conta/historico/exportar`). Cada pessoa baixa o que enxerga
    (o individual de um não entra na cópia do outro), e a cópia só vale se for guardada fora do banco e fora
    do alcance de quem administra, e repetida de tempos em tempos — o app não faz isso sozinho;
  - não cobre: arquivos do Storage (apagar um comprovante direto na API do Storage não deixa linha),
    `profiles`, `households`, `household_invites` (têm o código do convite) e `auth.users`;
  - o nome mostrado é o do `ator_id` na família hoje; `ator_nome` (o nome do perfil na hora) é editável e só
    serve de apoio para quem saiu;
  - "só acrescenta" não é prova criptográfica: não há hash encadeado.

  **Tabela nova que guarde dado da família precisa receber o gatilho `auditar`** (veja o laço no fim da
  0010; ela é o modelo). Para conferir, rode: `select c.relname from pg_class c join pg_namespace n on
  n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity and not exists
  (select 1 from pg_trigger t where t.tgrelid = c.oid and t.tgname = 'auditar');` — a lista esperada
  hoje é `profiles`, `households`, `household_invites`, `auditoria`, `recorrentes_pulados` (sem o gatilho de
  propósito: veja o cabeçalho da 0011), `listas_compras`, `itens_compra` (idem: cabeçalho da 0012), `pets` e `pet_cuidados` (idem: cabeçalho da 0029).

  **Eliminar o registro de uma família** (pedido de exclusão de dados): é de propósito um passo manual do
  dono do banco, nunca do app. No SQL Editor, numa transação, desligue os dois gatilhos de imutabilidade,
  apague por `household_id` e religue: `alter table public.auditoria disable trigger
  auditoria_sem_alterar;` → `delete from public.auditoria where household_id = '<uuid>';` → `alter table
  public.auditoria enable always trigger auditoria_sem_alterar;`. Isso apaga o histórico para sempre;
  guarde uma cópia antes se houver obrigação de retenção.
- **Mercado (04/11):** vários itens de uma vez ("leite, pão, ovos" ou lista colada) num insert só; preço editado
  no ⋯ do item; "no carrinho" recolhido; orçamento numa faixa; "Pode estar acabando" pelo ritmo de compra
  (`itensAcabando`); durante a compra as sugestões recolhem e a tela não apaga (Screen Wake Lock).
- **Divisão da casa** (`/lancamentos/divisao`, aba "Divisão"; **exige a 0020**): `pago_por` preenchido sozinho
  (quem lança, o "quem paga" do fixo, quem importa, quem fecha a compra), parte combinada por pessoa (padrão:
  partes iguais; muda pela RPC `definir_partes`), acertos e saldo acumulado. Entram só despesas do casal pagas,
  com pagador, fora Investimento (`src/lib/divisao.ts`); o que está sem pagador aparece à parte.
- **Pets** (`/pets`, módulo opcional; **exige a 0029**): ficha do pet com espécie, nascimento (mostra a idade
  calculada) e peso; cuidados com data (vacina, vermífugo, antipulgas, banho e tosa, consulta) e intervalo sugerido
  editável (vacina 365 dias, vermífugo 90 dias); botão "Feito hoje" que move as datas; aviso no Início para o que
  vence em até 7 dias ou está atrasado; e total do mês na categoria Pets.
- **Consulta ao Open Food Facts no bipe** (`src/lib/produtos.ts`, `src/app/(app)/compras/produto-actions.ts`): quando
  a família bipa um código de barras ainda desconhecido no catálogo e nas compras passadas, o servidor consulta apenas
  o número do código no Open Food Facts para sugerir o nome (Política de Privacidade §4, `TERMOS_VERSAO = "2026-11-14"`).

## Identidade visual (FundoAmado)

- **Logotipo e ícone** (recebidos do Afonso em 23/10): `public/marca/fundoamado.png` (rosé e grafite, fundo
  transparente, recortado do arquivo original, para superfícies claras) e `public/marca/icone.svg` (o monograma
  "FA" redesenhado em vetor: F rosé, A de duas pernas, uma rosé e uma branca). Os PNG de `public/` (`icon-192`,
  `icon-512`, `apple-touch-icon`) saem do SVG. O componente é `components/Logo.tsx`; o nome do app, o manifesto e o
  fundo de abertura do Android (`#221E1F`, o grafite do ícone) são "FundoAmado".
- **Cores** (`:root` em `globals.css`), medidas do logotipo: rosé `#AB817C` (`--teal`), **rosé escuro `#8F5F5A`
  (`--teal-dk`, a cor principal: botões, links, aba ativa; 5,3:1 com texto branco)**, grafite `#22211F` (texto) e
  neutros quentes no lugar dos cinzas arroxeados. Os nomes `--teal` e `--teal-dk` vêm do índigo anterior.
  Verde, âmbar, vermelho, o azul do Afonso e o rosa da Mariana são semânticos e não mudaram.
- **Gráficos:** despesas em terracota `#B0645A` e receitas em azul `#2A78D6`. O par rosé escuro × verde **reprovou**
  no `validate_palette.js` (deuteranopia confunde os dois e o rosé tem pouca saturação); terracota × azul passa.

## Privacidade (0003)

O que é do **Casal** os dois membros veem; o que é de **um membro** só esse membro vê
(RLS via `can_see_resp`, em lançamentos, recorrentes, provisões e — nas migrations 0004 e
0005 — projetos, metas e tarefas). O responsável individual é sempre o próprio usuário — o
servidor ignora qualquer outro id. Consequência: Dashboard, Histórico e o "realizado" do
Orçamento mostram, pra cada um, o Casal + o que é seu, então os totais dos dois podem
diferir. Um lançamento do Casal só vira individual por quem o criou (trigger).

**Fora do escopo ainda**: Empréstimos, Acertos, saldo de equidade, relatórios por
e-mail — fases seguintes do roteiro.

## Rodar a migração do banco (obrigatório antes de usar)

1. Painel do Supabase → **Database → SQL Editor → New query**.
2. Cole e rode, **um arquivo por vez e nesta ordem** (cada um roda numa transação: se der
   erro, nada dele é aplicado):
   1. `0001_households_lancamentos.sql`
   2. `0002_planejamento.sql` (tabelas `orcamentos`, `recorrentes` e `provisoes`)
   3. `0003_privacidade.sql` (exige a 0002)
   4. `0004_projetos.sql` (exige a 0003; projetos, etapas, cotações, metas e
      `lancamentos.projeto_id`)
   5. `0005_tarefas.sql` (exige a 0004)
   6. `0006_convites.sql` (só exige a 0001; rode o preflight no cabeçalho do arquivo antes)
   7. `0007_comprovantes.sql` (exige a 0003; bucket privado `comprovantes` e `lancamentos.anexo_path`)
   8. `0008_contas.sql` (exige a 0003 e a 0004; contas, saldos e transferências — aborta sozinha se faltarem)
   9. `0009_comprovantes_formato.sql` (exige a 0007; o envio só aceita o nome no formato exato)
   10. `0010_auditoria.sql` (exige a 0008; registro de quem criou, alterou ou excluiu — não pode ser apagado;
       **em banco novo, aplique por último, depois de importar as planilhas e testar**: cada linha importada ou
       apagada num teste vira registro que não sai pelo caminho normal)
   11. `0011_fixos_pulados.sql` (exige a 0004; lembra o fixo pulado no mês — liga o lançamento automático dos fixos — e trava o responsável de fixos e provisões)
   12. `0012_lista_compras.sql` (exige a 0001; listas e itens de compras, da família toda)
   13. `0013_preco_item.sql` (exige a 0012; preço opcional por item da lista de compras)
   14. `0014_editar_item_compra.sql` (exige a 0012; permite editar nome, quantidade e seção do item)
   15. `0015_importacao_extrato.sql` (exige a 0001; `import_chave` única por família e por quem importou, e `import_id` do lote, em `lancamentos`)
   16. `0016_acesso_minimo.sql` (aborta se alguém estiver em duas famílias; tira de `anon` e de `PUBLIC` o que o Supabase concede por padrão, tira TRUNCATE e afins de `authenticated`, fecha a escrita direta em famílias, membros e convites e deixa um usuário por família)
   17. `0017_integridade_e_autoria.sql` (exige a 0011; categoria e forma de pagamento têm de ser da mesma família do registro; `created_by` passa a ser exigido)
   18. `0018_limites_de_texto_e_datas.sql` (limites de tamanho de texto, datas de 2000 a 2100 e parcelas de 1 a 48; aborta sozinha se algum dado existente violar)
   19. `0019_aceite_dos_termos.sql` (exige a 0018; prova do aceite dos Termos e da Política: tabela `termos_aceites` sem escrita direta, gravada só pela função `registrar_aceite` com a hora do banco. O app funciona antes dela, só sem a prova)
   20. `0020_divisao_da_casa.sql` (exige 0010, 0011 e 0016; `pago_por` em lançamentos e fixos, `parte_pct` por membro gravado só por `definir_partes`, tabela `acertos`. **O app depois dela grava `pago_por`: aplique antes de publicar o código**)
   21. `0021_cotacao_vira_gasto.sql` (exige 0010, 0017 e 0020; `cotacao_id` em lançamentos e tarefas, `etapa_id` na cotação, funções `escolher_cotacao` — a cotação vira parcelas "A Pagar" e uma tarefa de acompanhamento — e `desfazer_escolha`. **O app depois dela chama `escolher_cotacao`: aplique antes de publicar o código**)
   22. `0022_modelos_de_projeto.sql` (exige a 0021; `modelo` no projeto e `modelo_chave` em etapas e tarefas, funções `aplicar_modelo` — o modelo grava etapas e tarefas com prazo contado do prazo do projeto — e `desfazer_modelo`, que apaga só o que ninguém mexeu. **O app depois dela chama `aplicar_modelo`: aplique antes de publicar o código**)
   26. `0026_tarefa_de_modelo_sem_prazo.sql` (exige a 0022 e **independe da 0023–0025**: pode ir antes delas; `aplicar_modelo` passa a aceitar tarefa sem prazo — a que caía antes do dia de aplicar não ganha mais o prazo desse dia. **O app depois dela manda essas tarefas sem prazo: sem a 0026, aplicar um modelo com prazo já passado falha com "Confira as tarefas do modelo"; aplique antes de publicar o código.** Depois, uma vez só: `supabase/verificacoes/tarefas_de_modelo_sem_prazo.sql`)
   27. `0027_auth_uid_uma_vez_nas_policies.sql` (exige a 0019 e **independe da 0023–0026**; só desempenho: as 4 policies de `profiles` e `termos_aceites` passam a chamar `auth.uid()` uma vez por consulta, não por linha — aviso `auth_rls_initplan` do Performance Advisor. Mesmas regras de acesso; o app não depende dela)
   28. `0028_cartoes_e_cheque_especial.sql` (exige 0003, 0004, 0008, 0010 e 0017 e **independe da 0023–0027**; cartões de crédito com fechamento, vencimento e limite, `lancamentos.cartao_id`, `pagar_fatura` e os campos de cheque especial em `contas`. Testada do zero em PGlite com 0001–0028 e dois usuários em 13/11/2026. Sem ela o app segue como antes: Crédito sem cartão, sem campos de cheque especial; a tela `/cartoes` avisa que falta a migration)
   29. `0029_pets.sql` (exige 0001 e 0017 e **independe da 0023–0028**; tabelas `pets` e `pet_cuidados`. Sem ela a tela `/pets` avisa que falta a migration e o card do Início não aparece)
   30. `0030_listas_compartilhadas.sql` (exige a 0012; "Quem vê esta lista?": coluna `listas_compras.compartilhada_com` — NULL = família, `{}` = só o criador, ids = os escolhidos —, função `can_see_lista` e policies de `listas_compras`/`itens_compra` refeitas. **Aplicar ANTES de publicar o app**: o código novo grava e filtra por essa coluna. O autoteste final aborta se houver outra policy nessas duas tabelas. Provada em Postgres em memória com a cadeia 0001–0029)
   31. `0031_receitas_fixas.sql` (exige a 0003, a 0017 e a 0020 — chaves compostas `(id, household_id)`, e o autoteste inicial aborta se faltarem; revisada pelo `revisor-seguranca` em 17/11, sem achado alto; tabela `receitas_fixas` — salário e outras entradas mensais, **sempre individuais** (policy `can_see_resp(…, 'member', member_id)`) — e a coluna `lancamentos.receita_fixa_id` com índice único `(receita_fixa_id, data)`. Aditiva: sem ela a seção "Receitas fixas" do Orçamento some e o lançamento automático não roda, sem erro. O autoteste final confere RLS ligado e uma só policy)

   As 0016 a 0018 são de **segurança** (`docs/SEGURANCA.md`): aplique na ordem, uma por vez. Passo a passo para quem
   não é DBA em [`docs/APLICAR_MIGRACOES.md`](docs/APLICAR_MIGRACOES.md); confira antes e depois com
   `supabase/verificacoes/verificacao.sql` (só lê; 51 verificações). A 0019 vem logo depois, do mesmo jeito.

   Se o app responder "Could not find the table/function ... in the schema cache" depois
   de aplicar, rode `NOTIFY pgrst, 'reload schema';`. O código novo funciona antes de cada
   migration (as telas novas avisam que falta aplicar), então dá para aplicar aos poucos.

   **Atenção:** enquanto a 0003 não estiver aplicada, "Só eu" **não esconde nada** do
   parceiro (as policies antigas só checam se é membro da família); para projetos, metas e
   tarefas vale o mesmo até a 0004/0005. Aplique a 0003 antes de o parceiro usar o app.
   A 0006 descarta os convites pendentes (gere um novo depois): os antigos tinham 8
   caracteres e `accept_invite` passa a aceitar só os de 12.
3. Confirme que as tabelas `profiles`, `households`, `household_members`,
   `household_invites`, `categorias`, `formas_pagamento` e `lancamentos` apareceram em
   **Table Editor**.

Sem isso, o app carrega mas qualquer tela que dependa de dados (onboarding, dashboard,
histórico, lançamentos) vai dar erro — as tabelas ainda não existem no banco.

## Saber quais migrations já rodaram

Desde 05/11 o banco real tem histórico (`npx supabase migration list --remote`, ver abaixo),
mas o que for colado no SQL Editor sem `migration repair` fica fora dele. Confira também pelo que cada
migration cria: rode no SQL Editor e veja qual coluna vem `false` (essa ainda não foi aplicada).
Mostre o resultado antes de qualquer migration nova.

```sql
select
  to_regclass('public.lancamentos') is not null                                as "0001 households e lançamentos",
  to_regclass('public.orcamentos') is not null
    and to_regclass('public.recorrentes') is not null
    and to_regclass('public.provisoes') is not null                            as "0002 planejamento",
  to_regprocedure('public.can_see_resp(uuid, text, uuid)') is not null         as "0003 privacidade",
  to_regclass('public.projetos') is not null
    and to_regclass('public.projeto_etapas') is not null
    and to_regclass('public.metas') is not null                                as "0004 projetos",
  to_regclass('public.tarefas') is not null                                    as "0005 tarefas",
  to_regprocedure('public.revoke_invite(uuid, uuid)') is not null              as "0006 convites",
  to_regprocedure('public.pode_usar_comprovante(text)') is not null            as "0007 comprovantes",
  to_regclass('public.contas') is not null
    and to_regclass('public.transferencias') is not null
    and to_regprocedure('public.contas_com_saldo()') is not null               as "0008 contas",
  exists (select 1 from pg_policies
           where schemaname = 'storage' and tablename = 'objects'
             and policyname = 'comprovantes: enviar'
             and with_check like '%(jpg|png|webp|pdf)%')                       as "0009 formato do comprovante",
  to_regclass('public.auditoria') is not null                                  as "0010 auditoria",
  to_regclass('public.recorrentes_pulados') is not null                        as "0011 fixos pulados",
  to_regclass('public.listas_compras') is not null
    and to_regclass('public.itens_compra') is not null                         as "0012 lista de compras",
  exists (select 1 from information_schema.columns
           where table_schema = 'public' and table_name = 'itens_compra'
             and column_name = 'preco')                                        as "0013 preço por item",
  has_column_privilege('authenticated', 'public.itens_compra', 'nome', 'update') as "0014 editar item",
  exists (select 1 from information_schema.columns
           where table_schema = 'public' and table_name = 'lancamentos'
             and column_name = 'import_chave')                                 as "0015 importação de extrato",
  to_regclass('public.household_members_user_uk') is not null
    and not has_table_privilege('anon', 'public.lancamentos', 'SELECT')        as "0016 acesso mínimo",
  exists (select 1 from pg_constraint
           where conname = 'lancamentos_categoria_familia_fk')                 as "0017 integridade e autoria",
  exists (select 1 from pg_constraint
           where conname = 'lancamentos_textos_ck')                            as "0018 limites de texto",
  to_regclass('public.acertos') is not null                                    as "0020 divisão da casa",
  to_regprocedure('public.escolher_cotacao(uuid,uuid,uuid,uuid,uuid,jsonb)')
    is not null                                                                as "0021 cotação vira gasto",
  to_regprocedure('public.aplicar_modelo(uuid,uuid,text,jsonb,jsonb)')
    is not null                                                                as "0022 modelos de projeto",
  to_regclass('public.pets') is not null
    and to_regclass('public.pet_cuidados') is not null                         as "0029 pets";
```

## Aplicar uma migration nova (staging → banco real)

1. Crie `supabase/migrations/NNNN_nome.sql` com o próximo número. **Nunca edite uma migration
   já aplicada** (o banco real pode divergir do arquivo).
2. Cole no projeto de **staging**. Se o cabeçalho do arquivo tiver um preflight, rode antes.
3. `npm run dev:staging` e teste as telas afetadas com os dois usuários de teste.
4. Só então cole no banco real, na mesma ordem, e rode a query acima para confirmar.
5. "Could not find the table/function … in the schema cache" → `NOTIFY pgrst, 'reload schema';`

**Supabase CLI (adotada em 05/11; `supabase@3.0.0` nas devDependencies).** Rode de dentro de
`web/` com `npx supabase …`, com o Docker Desktop aberto. Na v3 tudo é local por padrão e
`--remote` aponta para o projeto vinculado: o banco real (`rbgqwkzutixygbuwzcpa`). O staging
não foi vinculado nem reparado. `.claude/settings.json` pede confirmação para `supabase db`/`migration`.
- `npx supabase db start`: Postgres local (porta 54322) com todas as migrations aplicadas do zero.
- `npx supabase migration list --remote`: histórico do banco real. Em 05/11 foi reparado para
  casar com 0001–0022 (as 10 linhas antigas, com versão em data e hora, viraram `reverted`).
- `npx supabase db diff --remote`: compara o banco real com as migrations. Em 05/11 a única
  diferença era `\r` (fim de linha do Windows) em 16 funções coladas no SQL Editor; o conteúdo
  é idêntico. Essas 16 seguem aparecendo no diff até serem recriadas por uma migration.
- Migration colada no SQL Editor não entra no histórico. Depois de colar, rode
  `npx supabase migration repair --remote --status applied NNNN`. (`npx supabase db push --remote`
  aplica e registra de uma vez; ainda não testado aqui.)

## Configuração necessária no painel do Supabase

1. **Authentication → URL Configuration**: Site URL = o endereço público (`https://fundoamado.vercel.app`). Em
   Redirect URLs, `https://fundoamado.vercel.app/**` e, para desenvolvimento, `http://localhost:3000/**`.
   Com o Site URL em `localhost`, quem confirma o cadastro pelo celular é mandado para um endereço que não abre
   (aconteceu em 13/11/2026).
2. **Authentication → Email Templates**: os templates "Confirm signup" e "Reset
   Password" devem apontar para `/auth/confirm` em vez do link padrão do Supabase.
   Edite o `Body` de cada um trocando o link para:
   - **Confirm signup**:
     ```
     {{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&next=/onboarding
     ```
   - **Reset Password**:
     ```
     {{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/redefinir-senha
     ```

O app aceita os dois formatos de link (`src/app/auth/confirm/route.ts`), mas eles não valem o mesmo:

| | Template acima (`token_hash`) | Template padrão do Supabase (`code`) |
|---|---|---|
| Abrir o e-mail em outro aparelho ou navegador | funciona | **falha**: o código só vale no navegador que fez o pedido |
| Leitor de e-mail que abre os links antes da pessoa (Outlook, antivírus) | não gasta o link de senha: ele só é conferido ao enviar a senha nova | **gasta o link** |

**Confira depois de mexer no painel** (24/11/2026: no banco real o link do template padrão foi gasto 12 s depois do
envio, por um leitor de e-mail, e a pessoa só recebeu "Email link is invalid or has expired"): peça "Esqueci minha
senha" para um e-mail Hotmail/Outlook, espere alguns segundos, abra o link e troque a senha. Nos logs de Auth do
projeto, a verificação do link (`verify`, tipo `recovery`) tem de aparecer só no momento de enviar a senha nova. Se o
link ainda falhar com o template certo, o plano B é um código de 6 dígitos (`{{ .Token }}`) digitado no app.

Política de senha: o mínimo (8 caracteres) fica em `src/lib/senha.ts`, `validarSenha`, usada por cadastro e
redefinição. Exigir mais (tamanho, caracteres especiais) é mudar só essa função e a "Leaked password protection" do
painel (Authentication → Passwords), que vale para quem usa a API direto.

Por isso o template acima é o recomendado. O link de "Reset Password" é o único jeito de chegar em
`/redefinir-senha` com permissão de trocar a senha: pelo `token_hash` conferido no envio ou, no formato `code`, por um
cookie assinado (`RECOVERY_COOKIE_SECRET`), preso a quem entrou pelo link e válido por 10 minutos (`docs/SEGURANCA.md`).

## Colocar no ar (Vercel) e instalar no celular

O app já é **instalável** (manifesto, ícones e ajuste para o entalhe/barra de início do iPhone estão
no código). Falta publicá-lo. Passos que dependem de conta, na ordem:

1. **Vercel → Add New → Project** e importar o repositório `Contalize/FundoAmado`.
   - **Root Directory: `web`** (o repositório também tem o app antigo na raiz).
   - Framework: Next.js (detectado sozinho). Build e install padrão.
2. **Environment Variables** (Production **e** Preview):
   - `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (Supabase → Project Settings → API).
   - `SITE_URL` = o endereço público com `https://` (ex.: `https://fundo.seudominio.com.br`). **Obrigatória em
     produção:** evita que alguém force um domínio falso no link dos e-mails de confirmação/recuperação (sem ela,
     cadastro e recuperação dão erro em vez de usar o cabeçalho Host).
   - `RECOVERY_COOKIE_SECRET` = texto aleatório de **32 caracteres ou mais** (gere com
     `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`). **Obrigatório em produção:** sem
     ele a recuperação de senha dá erro, de propósito, em vez de usar um valor padrão que qualquer um conheceria.
   - `CSP_MODO=report` (opcional, só para o primeiro deploy): a política de segurança do navegador passa a só
     relatar o que bloquearia, sem bloquear. Navegue pelo app logado com o Console aberto; se não aparecer
     violação, remova a variável. Detalhes em `docs/SEGURANCA.md`.
   - **Não** cadastrar `SUPABASE_SECRET_KEY`: o app não a usa, e na Vercel ela ficaria exposta sem necessidade.
3. **Região das funções** (Vercel → Settings → Functions → Region): escolha a mais próxima da região do
   Supabase (Supabase → Project Settings → General). Região diferente soma latência em cada consulta, e cada
   tela faz várias.
4. **Domínio** (Vercel → Settings → Domains), se for usar um próprio. Sem domínio, vale o `*.vercel.app`.
5. **Supabase → Authentication → URL Configuration:** Site URL = o endereço público; em Redirect URLs, somar
   `https://SEU-ENDERECO/**` (manter o `http://localhost:3000/**` para desenvolvimento). Conferir os
   templates de e-mail (seção acima): eles usam `{{ .SiteURL }}`.
6. **Segurança, na mesma tarde:**
   - gerar uma **nova secret key** (Supabase → Project Settings → API Keys): a atual foi colada em conversa;
   - ligar **Leaked password protection** (Authentication → Passwords);
   - confirmar e-mail e captcha no cadastro (pendência da Fase 2 de `docs/PLANO_PROFISSIONALIZACAO.md`).

**Instalar no celular** (precisa do endereço `https://`):
- **iPhone:** abrir no **Safari** → botão Compartilhar → **Adicionar à Tela de Início**.
- **Android:** Chrome → menu → **Instalar app**.

**Aceite da Fase 0:** a Mariana entra pelo celular; os dois veem os mesmos dados; o ícone "FundoAmado" abre direto
no Início em tela cheia; lançar uma despesa no celular de um aparece no do outro.

*Limites conhecidos:* sem modo offline (de propósito: são dados financeiros e devem vir sempre do servidor) e
sem notificações por push (entram com os lembretes, fase A1 de `docs/NAVEGACAO_E_EXPERIENCIA.md`).

## Ambiente de teste (projeto Supabase separado)

Regra: **nada roda no banco real a partir desta máquina**. O banco real e o site publicado vivem na Vercel (variáveis
do painel da Vercel). Aqui, o `.env.local` aponta para o projeto de **teste**, `FundoAmado-teste` (ref
`pcqloubofvswgyaeaxud`, região us-east-1, plano gratuito). `npm run dev` e `npm run build` usam esse projeto.
`.env.staging` tem o mesmo conteúdo, para o `npm run dev:staging`. Os dois estão no `.gitignore`.

- O projeto de teste tem as migrations 0001 a 0029 e dois usuários de teste (e-mail `teste-a@fundoamado.test` e
  `teste-b@fundoamado.test`, já confirmados). A senha não fica no repositório: redefina em Authentication → Users.
- **Aplicar uma migration nova:** primeiro no teste, depois no real. Como a CLI v3 usa o banco local por padrão e o
  vínculo da pasta aponta para o banco **real**, o jeito seguro de empurrar para o teste é uma cópia temporária da
  pasta `supabase/` vinculada só ao teste (`supabase link --project-ref pcqloubofvswgyaeaxud` dentro da cópia, depois
  `supabase db push --remote`). Nunca troque o vínculo da pasta do projeto.
- Para testar com a política de segurança (CSP) valendo, compile e rode em modo produção com `CSP_MODO=report` no
  `npm run build` (as violações aparecem no console sem bloquear). No `localhost` (HTTP), sem `CSP_MODO=report`, a
  regra `upgrade-insecure-requests` faz o navegador tentar HTTPS e as navegações falham: isso não ocorre na Vercel.
- Conferir o ID do projeto na URL do Supabase antes de gravar qualquer dado continua valendo.

## Criar um usuário sem passar pelo cadastro

Se preferir não usar a tela `/cadastro` (ela manda e-mail de confirmação): painel do
Supabase → Authentication → Users → Add user, marcando "Auto Confirm User".
