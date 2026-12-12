# Aplicar migrações no banco real

> **Caminho padrão desde 08/12/2026: o Claude aplica pela CLI, depois do "aprovado" do dono.** Nada de SQL Editor
> nem `migration repair` manual. Esteira completa e pontos de aborto: skill `release-management`; regras: `CLAUDE.md`.
> Em resumo (em `web/`): backup `npx supabase db dump --remote` (Docker aberto) → `npx supabase db push --dry-run --remote`
> → `npx supabase db push --remote --yes` → conferência com `migration list --remote` e
> `npx supabase db query --remote --read-only "<sql>"`. O `db push` grava a versão `NNNN` no histórico
> (`supabase_migrations.schema_migrations`). O MCP do Supabase fica só para leitura: o `apply_migration` dele
> grava a versão por data e hora, diferente do nome do arquivo.
>
> O roteiro abaixo (SQL Editor + `migration repair`) fica como **alternativa** e registro histórico de como
> migrações anteriores foram aplicadas (as 0023–0028 já foram por `db push`, em 13/11).

# Roteiro de bolso (histórico): aplicar as migrações 0016 a 0020

Para o Afonso. Preparado em 03/11/2026 sobre o commit `4d4372d` (as três migrações exatamente como estão hoje no repositório).
Tempo: uns 45 minutos com calma. As migrações em si levam menos de 1 segundo cada (no teste local com 37 lançamentos: 19, 17 e 5 milissegundos).

**Em duas frases.** Elas tiram permissões que o app nunca usa (0016), amarram categoria e forma de pagamento à mesma família e exigem o autor correto (0017), e põem limites de tamanho em textos e datas (0018). Nenhuma apaga ou altera um lançamento; cada arquivo roda numa transação, então ou entra inteiro ou não entra nada.

**Arquivos de apoio (só leem o banco):** `web/supabase/verificacoes/` (`verificacao.sql`, `consulta_chave_sobrada.sql`, `consultas_banco_real.sql`).

**Regras de ouro.** (1) Sempre na ordem 0016, 0017, 0018, um arquivo por vez. (2) Cole o arquivo inteiro, do `begin;` ao `commit;`. (3) Não edite o arquivo. (4) Se der erro, pare e leia a tabela do passo 3. (5) Nunca clique em Reset database, Pause project nem Delete.

---

## PASSO 0. Acordar o projeto (ele está pausado hoje)

- [ ] Abra https://supabase.com/dashboard, entre, escolha a organização e o projeto **FundoAmado** (ref `rbgqwkzutixygbuwzcpa`).
- [ ] Clique em **Restore project** e confirme. (A documentação atual chama o botão de *Resume project*.)
- [ ] Espere o estado ficar ativo (`ACTIVE_HEALTHY`, em geral uns 3 minutos; a documentação não informa o tempo). Só continue quando estiver ativo.
- [ ] Se o Table Editor mostrar "0 linhas" logo depois de restaurar, é só estimativa. Confira com a consulta de contagem do passo 1.2.

Por que pausou: no plano gratuito, o projeto é pausado quando "não recebe atividade suficiente de banco na última semana"; poucas requisições por dia, durante a semana, costumam bastar para não pausar. Os dados e as configurações voltam como estavam, e a documentação atual diz que dá para restaurar por até 1 ano (uma cópia indexada da página diz 90 dias: não deixe para depois). Só o plano Pro não pausa. Um aviso por e-mail chega cerca de 1 semana antes (informação de um resultado de busca da página oficial, que não reconfirmei lendo a página).
Fontes: https://supabase.com/docs/guides/platform/project-pausing e https://supabase.com/docs/guides/platform/free-project-pausing.md

---

## PASSO 1. Antes: anotar, copiar, conferir (uns 15 min)

**1.1 Ninguém mais no app.** Se a Mariana ou qualquer outra pessoa estiver usando, peça para esperar uns 15 minutos.

**1.2 Foto das contagens.** Painel → **SQL Editor** → **New query** → cole, **Run**, e anote os números:

```sql
select
  (select count(*) from public.households)        as familias,
  (select count(*) from public.household_members) as membros,
  (select count(*) from public.lancamentos)       as lancamentos,
  (select count(*) from public.tarefas)           as tarefas,
  (select count(*) from public.orcamentos)        as orcamentos,
  (select count(*) from public.projetos)          as projetos;
```
Últimos valores conhecidos: 1, 1, 37, 16, 23, 2. Se vier diferente, não é erro (você pode ter lançado mais), mas anote: no fim os números têm de ser os mesmos.

**1.3 Cópias.** As migrações não mexem em dados, então isto é cinto e suspensório:
- No app: **Conta → Histórico de alterações → Baixar uma cópia (CSV)**. Atenção: esse arquivo é o **histórico de quem criou/alterou/apagou** (tabela `auditoria`, com "antes" e "depois" de cada mudança), não uma foto completa dos lançamentos. Serve de rastro, não de backup.
- Cópia dos dados: no SQL Editor rode `select * from public.lancamentos order by data;` e exporte o resultado em CSV (a documentação diz que resultados do SQL Editor podem ser exportados em CSV). Faça o mesmo com `public.recorrentes`.
- Backups do Supabase: **Database → Backups**. A documentação cita backup diário só para Pro (7 dias), Team e Enterprise; para o plano gratuito ela só recomenda exportar os dados com regularidade (`supabase db dump`, que não está instalado aqui). Não conte com backup automático.

**1.4 Rodar a verificação ANTES.** SQL Editor → New query → cole o arquivo `verificacao.sql` inteiro → Run. Olhe primeiro a **última linha (99 TOTAL)**.
- As linhas **02.xx ("Dados")** têm de estar `ok`. Se alguma falhar, **pare**: a migração correspondente iria abortar (veja o passo 3) e o "obtido" mostra o que está errado.
- É normal falharem as linhas 01.16 a 01.18, as dos grupos 03, 04 e 05 e a 06.04: é a lista do que falta. No teste local deu **29 de 51**.

**1.5 Arquivos prontos.** Estão em `C:\Financas_Casal_Afonso_Mariana\web\supabase\migrations\`: `0016_acesso_minimo.sql`, `0017_integridade_e_autoria.sql`, `0018_limites_de_texto_e_datas.sql`. Abra no VS Code. Confira que o final da 0017 tem o bloco "Sobrou chave estrangeira simples" (autoteste do commit `4d4372d`).

---

## PASSO 2. Aplicar, uma de cada vez

Para **cada** arquivo, na ordem:

1. SQL Editor → **New query** (uma consulta nova para cada migração).
2. No VS Code: abra o arquivo, `Ctrl+A`, `Ctrl+C`. No painel: `Ctrl+V`. Confira que a primeira linha de código é `begin;` e a última é `commit;`.
3. **Run**.
4. Resultado esperado: **`Success. No rows returned`**. Nada mais aparece.
5. Nova consulta, cole `verificacao.sql`, Run, e confira as linhas do quadro abaixo.
6. Faça o teste rápido indicado (detalhes no passo 5). Só então vá para a próxima.

| Migração | O que faz | Linhas que passam a `ok` | Total esperado na linha 99 | Teste rápido depois |
|---|---|---|---|---|
| **0016** acesso mínimo | Tira do visitante (`anon`) e de "todo mundo" (`PUBLIC`) o que o Supabase dá por padrão; tira TRUNCATE e afins de quem está logado; fecha a escrita direta em famílias, membros e convites; uma família por pessoa; limite de nome | 01.16 e todo o grupo 03, mais 06.04 | **42 de 51** | Sair e entrar; Início; Extrato |
| **0017** integridade e autoria | Categoria e forma de pagamento têm de ser da mesma família; troca as chaves simples pelas compostas; exige o autor certo em 6 tabelas | 01.17 e todo o grupo 04 | **49 de 51** | **Planejar → Fixos → Lançar** |
| **0018** limites | Descrição até 200 caracteres, obs até 2000, datas entre 2000 e 2100, parcelas de 1 a 48, nomes com tamanho máximo | 01.18 e 05.01 | **51 de 51** | Lançar uma despesa |

(Os totais vêm do teste local: 29 de 51 antes de tudo, 42 depois da 0016, 49 depois da 0017, 51 depois da 0018. Se o seu der um pouco diferente, olhe quais linhas falham.)

Observações:
- O SQL Editor pode abrir um aviso de "operação destrutiva" na 0017 por causa dos `drop constraint` (não verifiquei se aparece). Se aparecer, confira que o texto é o do arquivo e confirme.
- O SQL Editor tem limite de cerca de 1 minuto por consulta (documentação de troubleshooting); aqui não chega perto.
- O SQL Editor executa como o papel `postgres`, que é o dono das tabelas: não há problema de permissão para aplicar.

---

## PASSO 3. Se aparecer erro

**Regra geral.** Nada do arquivo que falhou fica aplicado (testei os erros abaixo no Postgres 17.6 local: depois de cada um, o banco ficou como antes). Os arquivos anteriores, que já deram certo, continuam valendo, e o app funciona com eles. Copie a mensagem inteira e mande para o Claude. **Não rode o arquivo de novo antes de entender a mensagem.** Se a próxima consulta responder `current transaction is aborted, commands ignored until end of transaction block`, rode só `rollback;` e continue (no teste local a sessão ficou nesse estado depois do erro; não sei se o SQL Editor do Supabase também fica).

| Mensagem (início) | Migração | O que significa | O que fazer |
|---|---|---|---|
| `Há usuário em mais de uma família: resolva antes de aplicar a 0016.` | 0016 | Alguém aparece em duas famílias; a regra nova é uma família por pessoa. | Parar. Rode `verificacao.sql` (linha 02.01 mostra o usuário). Mande para o Claude: decidir em qual família a pessoa fica é decisão sua. |
| `A função public.… não existe: aplique as migrações anteriores antes da 0016.` | 0016 | Falta alguma migração antiga (0001 a 0015). | Rode `verificacao.sql` e veja qual linha 01.xx falha; aplique a que falta e depois a 0016. |
| `A 0016 deixaria public.… sem EXECUTE para authenticated: conceda e reaplique.` | 0016 | O banco real difere das migrações antigas: o app só tinha acesso a essa função pela porta que a 0016 fecha. Se aplicasse, o app daria "permission denied". | Parar. Mande a mensagem ao Claude, que prepara o `grant` pontual. Não invente o comando. |
| `A função public.… continua executável por anon.` | 0016 | Sobrou função aberta ao visitante depois dos ajustes. (Não consegui provocar este erro no teste local; está no arquivo.) | Parar e mandar ao Claude. |
| `check constraint "households_name_ck" … is violated by some row` (ou `profiles_nome_ck`) | 0016 | Há nome de família ou de perfil vazio ou grande demais (limite 80 e 60). | `verificacao.sql` linha 02.03 diz a tabela. Corrija o nome no app e reaplique. |
| `relation "household_members_user_uk" already exists` | 0016 | A 0016 já foi aplicada. Reaplicar é inofensivo (testado). | Nada. Rode `verificacao.sql`. |
| `A 0017 exige a 0011 (recorrentes, com unique (id, household_id))…` | 0017 | Falta a migração 0011. | Aplique a 0011 e depois a 0017. |
| `Há registro ligado a categoria, forma ou fixo de outra família. Corrija antes de aplicar a 0017.` | 0017 | Algum lançamento, fixo, provisão ou orçamento aponta para categoria de outra família. | `verificacao.sql` linha 02.02 diz de que tipo. Mande ao Claude: é dado que precisa ser conferido, não apagado às cegas. |
| **`Sobrou chave estrangeira simples para categorias, formas_pagamento ou recorrentes: o PostgREST ficaria ambíguo (PGRST201). Derrube-a pelo nome real e reaplique.`** | 0017 | Existe uma chave antiga com nome diferente do esperado (o `drop constraint if exists` da 0017 não a achou), ou uma chave duplicada. Se fosse aplicada, a tela **Planejar → Fixos** quebraria. A 0017 desfez tudo sozinha. | Parar. Rode a consulta **"chave sobrada"** logo abaixo e mande o resultado ao Claude (nome real, tabela, destino). O conserto é derrubar essa chave pelo nome e rodar a 0017 de novo, mas deixe o Claude conferir antes. |
| `relation "categorias_id_household_uk" already exists` | 0017 | A 0017 já foi aplicada. | Nada. Rode `verificacao.sql`. |
| `check constraint "lancamentos_textos_ck" … is violated by some row` (ou `lancamentos_datas_ck`, `lancamentos_parcelas_ck`, `categorias_nomes_ck`, `formas_pagamento_nome_ck`, `recorrentes_textos_ck`, `provisoes_textos_ck`, `provisoes_datas_ck`) | 0018 | Há dado fora do limite; o nome da restrição diz qual. | `verificacao.sql` linha 02.03 mostra a tabela. Corrija o item no app (por exemplo, encurtar uma descrição) ou peça ajuda; depois reaplique. |
| `constraint "lancamentos_textos_ck" for relation "lancamentos" already exists` | 0018 | A 0018 já foi aplicada. | Nada. |
| `canceling statement due to statement timeout` | qualquer | A consulta passou do limite do editor, ou ficou esperando alguém usar a tabela. | Veja se o app está aberto em outro aparelho, feche, e rode de novo uma vez. Se repetir, peça ajuda. (Não reproduzi localmente.) |
| `deadlock detected` | qualquer | Duas operações se travaram. | Rode de novo uma vez. Se repetir, peça ajuda. (Não reproduzi localmente.) |
| `must be owner of …` ou `permission denied` ao aplicar | qualquer | Você não está executando como `postgres`. | Pare e peça ajuda. |

**Consulta "chave sobrada"** (somente leitura; está também em `consulta_chave_sobrada.sql`). Antes da 0017, num banco normal, devolve 0 linhas; no teste local com uma chave renomeada devolveu exatamente ela:

```sql
select c.conname as nome_real, c.conrelid::regclass::text as tabela, c.confrelid::regclass::text as aponta_para
  from pg_constraint c
 where c.contype = 'f'
   and c.conrelid in ('public.lancamentos'::regclass, 'public.recorrentes'::regclass, 'public.provisoes'::regclass, 'public.orcamentos'::regclass)
   and c.confrelid in ('public.categorias'::regclass, 'public.formas_pagamento'::regclass, 'public.recorrentes'::regclass)
   and array_length(c.conkey, 1) = 1
   and c.conname not in ('lancamentos_categoria_id_fkey', 'lancamentos_forma_pagamento_id_fkey', 'lancamentos_recorrente_id_fkey',
                         'recorrentes_categoria_id_fkey', 'recorrentes_forma_pagamento_id_fkey', 'provisoes_categoria_id_fkey',
                         'orcamentos_categoria_id_fkey')
 order by 2, 1;
```
Para ver todas as chaves do banco (e não só as sobradas), o Claude tem as consultas Q1 e Q2 em `web/supabase/verificacoes/consultas_banco_real.sql`. A Q2 só confere os nomes esperados (não mostra o nome real de uma chave renomeada); por isso a consulta acima é a que deve ser rodada primeiro.

**Depois da 0018: a 0019** (`0019_aceite_dos_termos.sql`, de 03/11). Mesmo jeito: arquivo inteiro, Run, "Success. No rows returned". Ela cria a tabela onde fica a prova do aceite dos Termos de Uso e da Política de Privacidade. Se pular a 0018, ela para com *"A 0019 vem depois da 0016, 0017 e 0018"*. Se terminar com erro do autoteste (*"registrar_aceite ficou…"* ou *"termos_aceites ficou…"*), nada foi criado: pare e chame o Claude. O `verificacao.sql` continua dando **51 de 51** depois dela (testado no Postgres local).

**Depois da 0019: a 0020** (`0020_divisao_da_casa.sql`, de 04/11; é a que liga a Divisão da casa). Antes, rode `web/supabase/verificacoes/antes_da_0020.sql` (só lê): o bloco 1 tem de mostrar 0010, 0011 e 0016 como `true` e a 0020 como `false`; o bloco 2 tem de voltar vazio. Depois, o mesmo jeito: arquivo inteiro, Run, "Success. No rows returned". Se ela parar com *"A 0020 exige a 0010, a 0011 e a 0016"*, falta uma anterior. Se terminar com erro do autoteste (*"definir_partes ficou…"* ou *"Privilégio a mais…"*), nada foi criado: pare e chame o Claude. **O app novo (branch `mercado-e-divisao`) só pode ir ao ar depois dela:** ele grava "quem pagou" em todo lançamento.

---

## PASSO 4. Depois: conferir tudo

- [ ] SQL Editor → `verificacao.sql` → Run. **Última linha: `99 TOTAL | 51 de 51 | 51 de 51 | ok`.** As duas linhas `info` (06.07 e 06.08) não entram na conta.
- [ ] Rode a consulta de contagens do passo 1.2: tem de dar os mesmos números de antes.
- [ ] Painel → **Database → Advisors** (Security Advisor): não podem ter surgido alertas novos (caminho citado em `web/docs/SEGURANCA.md` §8; não conferi na documentação).
- [ ] Se alguma linha ainda falhar, olhe a tabela abaixo e peça ajuda.

| Linha que falha | Em português | Gravidade |
|---|---|---|
| 03.14, 03.11, 03.12 | O app perdeu acesso a uma função ou tabela que usa: vai dar "permission denied". | **Urgente**: peça ajuda já. |
| 04.03 ou 04.04 | Sobrou chave simples ou duplicada: **Planejar → Fixos → Lançar** vai falhar (PGRST201). | Alta |
| 03.01 a 03.07, 03.09, 03.10, 03.15 | Ainda existe permissão que a 0016 devia ter tirado. | Média (o RLS ainda protege as linhas) |
| 03.08 | Há uma função fora das 10 do app executável por quem está logado. Aviso: pode ser uma função que você criou à mão. | Baixa |
| 06.01, 06.02 | Tabela sem RLS ou sem policy. | Alta |
| 06.04 | Função sem `search_path` fixo. | Baixa |

---

## PASSO 5. Teste manual no app (uns 15 min)

Use o app **de verdade** (o endereço em que você o usa hoje), com a sua conta. O teste local de banco **não cobre** o PostgREST (a ponte entre o app e o banco): estes passos cobrem.

1. [ ] **Login.** Conta → Sair, e entre de novo com e-mail e senha. Esperado: abre o Início. Sintoma ruim: tela de erro ou "permission denied".
2. [ ] **Início.** Os números do mês aparecem; troque o mês e volte. O Início também lança sozinho os fixos pendentes do mês (no máximo uma vez por dia por aparelho): se aparecerem lançamentos novos de fixos, é o comportamento normal do app.
3. [ ] **Extrato.** A lista aparece; mude de mês.
4. [ ] **Lançar uma despesa.** Botão **+** (no meio da barra de baixo): valor R$ 1,00, descrição `teste migração`, categoria e forma de pagamento quaisquer → Salvar. Ela aparece no Extrato. Deixe para excluir depois do teste do comprovante. (Fica registrado no Histórico de alterações: é normal, ele não pode ser apagado pelo app.)
5. [ ] **Planejar → Fixos → lançar um fixo (o teste mais importante da 0017).** Abra **Planejar**, aba **Fixos**, e toque em **Lançar** num fixo (ou em "Lançar N pendente(s)"). Esperado: o fixo vira lançamento do mês e aparece no Extrato. Só abrir a aba não prova nada: a consulta com relação embutida (`.select("*, formas_pagamento(nome)")`) só roda quando você lança. Se não houver fixo pendente neste mês, mude para o mês seguinte no seletor, lance um e depois exclua esse lançamento no Extrato.
   Sintoma ruim: a mensagem **"Não foi possível carregar os fixos."** (o app esconde o código técnico; por baixo é o `more than one relationship was found`, PGRST201). Se aparecer, rode `verificacao.sql`, olhe as linhas 04.03 e 04.04 e peça ajuda.
6. [ ] **Comprovante.** No Extrato, no lançamento `teste migração`: **⋯ (Mais ações) → Anexar comprovante** → uma foto pequena. Depois **Ver comprovante** (abre a imagem) e **Remover comprovante**.
7. [ ] **Excluir o teste.** Mesmo menu **⋯ → Excluir** no lançamento `teste migração` (e no lançamento de fixo de teste, se criou um).
8. [ ] **Lista de compras.** **Projetos → Compras**: adicione o item `teste`, marque como comprado (se quiser, ponha um preço), depois remova ou arquive.
9. [ ] **Convite.** **Conta → Família e convites → Gerar convite**: aparece um código de 12 caracteres. Depois toque em **Revogar**. (Só existe 1 membro hoje; aceitar um convite de verdade fica para quando a Mariana entrar. A função de aceitar foi conferida pela linha 03.14.)

Todos os passos funcionaram: a migração está concluída. Peça ao Claude para atualizar os textos "preparado" para "aplicado" em `web/docs/SEGURANCA.md` e `web/README.md`.

---

## Alternativa: o Claude aplica pelo MCP do Supabase

Só com autorização sua, explícita. O que é preciso:
1. O projeto precisa estar restaurado (passo 0): pausado, o MCP responde que o banco está inacessível.
2. Você diz na conversa algo como: "Autorizo aplicar a 0016 no projeto `rbgqwkzutixygbuwzcpa` pelo MCP. Pare e mostre o resultado antes da 0017." Uma autorização por migração.
3. Pode ser que o classificador de permissões negue mesmo assim: já negou o `apply_migration` da 0016, e nesta sessão negou até uma consulta de leitura (`execute_sql`, motivo "Production Reads"). O Claude não deve contornar a negação. Para liberar, é você quem decide acrescentar uma regra de permissão em `.claude/settings.local.json` (`mcp__supabase__apply_migration` e `mcp__supabase__execute_sql`); o Claude não mexe nas permissões por conta própria. Se a configuração recomendada em `web/docs/SEGURANCA.md` §7 (`read_only=true`) já estiver valendo, a escrita fica bloqueada de propósito.
4. O Claude cola o mesmo arquivo, confere "Success", roda `verificacao.sql` e pede para você fazer o teste manual do passo 5 (ele não enxerga o app logado).
5. Diferença: o `apply_migration` registra a migração no histórico do Supabase (`list_migrations`, com versão por data e hora), e o SQL Editor não registra. É inofensivo, mas o histórico do painel passa a ter essas entradas (plausível, não verificado).

O caminho mais previsível continua sendo colar no SQL Editor (é como as 0001 a 0015 foram aplicadas).

---

## Quando pedir ajuda

- Qualquer mensagem de erro que não esteja na tabela do passo 3, ou qualquer erro que se repita.
- `verificacao.sql` com linha 02.xx falhando **antes** de aplicar.
- Depois de aplicar: linhas 03.14, 03.11, 03.12, 04.03, 04.04, 06.01 ou 06.02 falhando; ou o app mostrando `permission denied`, tela de erro, ou "Não foi possível carregar os fixos".
- Os números da contagem (passo 1.2) mudaram de forma que você não explica.
- Dúvida se pode seguir: pare e pergunte. Como as migrações são transacionais, parar no meio entre uma e outra é seguro.

---

## Migrações 0033 e 0034 (aplicar nesta ordem, uma por vez)

Decididas em 28/11/2026 por 5 votantes independentes (produto, mercado e legislação, arquitetura, segurança, integridade e release). As duas são aditivas e o código novo funciona **antes** e **depois** delas, então o deploy não precisa esperar. Antes de qualquer uma: **backup do banco real** (o plano gratuito não tem backup automático: exporte as tabelas afetadas em CSV ou use `supabase db dump`).

### 0033: tamanho da embalagem, pacote e metro
Colunas novas e nulas `pack_size`, `pack_unit` e `pack_count` em `itens_compra` e `products_catalog`. `pack_size` e `pack_unit` são o tamanho de **cada unidade** (400 g, 1,5 l, 30 m); `pack_count` é quantas unidades vêm no pacote (12 rolos); a unidade `m` (metro) é aceita. Nada existente muda. Sem a 0033 o bipe grava como antes e não mostra o indicador.

1. Colar `0033_tamanho_da_embalagem.sql` inteiro no SQL Editor do projeto real e rodar. Ela termina com `notify pgrst, 'reload schema'`.
2. Conferir as 6 colunas: `select table_name, column_name from information_schema.columns where table_schema = 'public' and column_name in ('pack_size','pack_unit','pack_count') order by 1, 2;`
3. Conferir as duas regras: `select conname from pg_constraint where conname like '%pack_ck';` (2 linhas).
4. No app: bipar um produto, informar o tamanho (ex.: 400 g) e pôr no carrinho; bipar o mesmo código de novo e ver o tamanho voltar preenchido. Se não voltar, o cache do PostgREST não recarregou: rodar `notify pgrst, 'reload schema';` de novo.
5. Só depois: `supabase migration repair --status applied 0033` (confirme o projeto vinculado antes).

Compras anteriores à 0033 ficam sem tamanho e fora da comparação; não há preenchimento retroativo.

### 0034: ração como tipo de cuidado de pet
Só amplia a lista de tipos de `pet_cuidados`. Sem ela, o app grava a ração como "outro" com o nome "Ração" (perde só o texto "hora de comprar" e o botão "Comprei hoje").

1. Antes: `select tipo, count(*) from public.pet_cuidados group by 1;` (todos os tipos têm de estar na lista) e `select conname, pg_get_constraintdef(oid) from pg_constraint where conrelid = 'public.pet_cuidados'::regclass and contype = 'c';` (exatamente um check cita `vermifugo`; a própria migração confere isso e para sem apagar nada se achar 0 ou 2 ou mais).
2. Colar `0034_pets_racao.sql` e rodar.
3. Conferir: o mesmo `select ... pg_get_constraintdef` agora cita `racao`.
4. No app: criar um cuidado "Ração" e ver o botão "Comprei hoje".
5. Só depois: `supabase migration repair --status applied 0034`.

Reverter a 0034 falha se já existir linha com `tipo = 'racao'`; reverter a 0033 (apagar as colunas) é inofensivo para o resto do app.

## Migração 0035: conta no fixo (aplicar ANTES de publicar o modal do "+" de 07/12)

> **Aplicada em 08/12/2026** pelo Claude (`db push --remote --yes`, após backup em `C:\Users\afons\Backups\FundoAmado\2026-12-08\`). Conferido: coluna, FK, gatilho, função fechada para `anon`/`authenticated`, histórico `0035`, contagens iguais às do backup. Os passos abaixo ficam como registro.
Coluna nova e nula `recorrentes.conta_id` (FK composta para `contas`, `on delete set null (conta_id)`, exige Postgres 15+) e o gatilho `recorrentes_guard_conta`: fixo da família só sai de conta da família; fixo pessoal só de conta pessoal de quem paga. O lançamento que o fixo gera todo mês herda a conta e entra no saldo. Nenhuma linha existente muda. Sem a 0035, o "+" com Débito automático → "Repete todo mês" responde que falta a atualização do banco e não grava nada; o resto do modal funciona.

1. Backup antes (ver `reference_backup_banco`).
2. Colar `0035_conta_no_fixo.sql` inteiro no SQL Editor do projeto real e rodar. Termina com `notify pgrst, 'reload schema'`.
3. Conferir: `select column_name from information_schema.columns where table_name = 'recorrentes' and column_name = 'conta_id';` (1 linha) e `select tgname from pg_trigger where tgname = 'recorrentes_guard_conta';` (1 linha).
4. No app: "+" → Débito automático → Repete todo mês, numa conta sua → o fixo aparece em Planejamento e o lançamento do mês no Extrato, com a conta.
5. Só depois: `supabase migration repair --status applied 0035`.

Provada em PGlite (0001..0035 do zero, 11 checagens: as 4 combinações de escopo, conta de outra família, fixo sem conta, editar sem trocar a conta, trocar o escopo mantendo a conta, excluir a conta solta o fixo, reaplicar). Reverter: `drop trigger recorrentes_guard_conta on public.recorrentes; drop function public.recorrentes_guard_conta(); alter table public.recorrentes drop column conta_id;` (os lançamentos já gerados guardam a conta deles).

## Migração 0037: fechamento de compra (aplicar ANTES de publicar o Mercado novo)

> No banco real: **aplicada em 10/12/2026** pelo `db push`, com backup de papéis, esquema e dados em `C:\Users\afons\Backups\FundoAmado\2026-12-10-antes-0037\` e conferência só de leitura (funções, coluna, índice, contagens e policies iguais às de antes).
Aditiva: `lancamentos` ganha `unique (id, household_id)`; `itens_compra` ganha `lancamento_id` (chave composta com a família, `on delete set null (lancamento_id)`) o índice único `lancamentos_cupom_uk` (o mesmo cupom NFC-e não entra duas vezes na família) e as funções `fechar_compra` (gasto + baixa numa transação; recusa se o carrinho mudou) e `desfazer_compra`. As duas são INVOKER. Sem a 0037, "Finalizar compra" e o cupom com baixa na lista falham: por isso o banco vem primeiro.

Caminho: o da esteira (`release-management`): backup → `db push --dry-run --remote` → `db push --remote --yes` → conferir `to_regprocedure('public.fechar_compra(uuid,uuid[],jsonb)')` e a coluna `itens_compra.lancamento_id`.

Provada em PGlite (0001..0036 do zero e a 0037 por cima, com RLS ligada, 23 checagens: família/autor/tipo não vêm do pedido, carrinho que mudou não grava nada, mesmo cupom pelas duas pessoas, segunda tentativa recusada sem gasto novo, outra família, lista restrita, compra individual do outro, desfazer duas vezes, exclusão do gasto solta o vínculo, cartão na fatura, anônimo, reaplicar). Reverter: `drop function public.fechar_compra(uuid, uuid[], jsonb); drop function public.desfazer_compra(uuid); alter table public.itens_compra drop constraint itens_compra_lancamento_fk, drop column lancamento_id; alter table public.lancamentos drop constraint lancamentos_id_household_uk; drop index public.lancamentos_cupom_uk;` (só perde o vínculo item ↔ gasto).

## Migração 0036: início do projeto (aplicar DEPOIS da 0035, antes de publicar "Faz parte da viagem?")

> **Aplicada em 08/12/2026** junto com a 0035. Conferido: coluna `data_inicio`, as duas restrições validadas, histórico `0036`.
Coluna nova e nula `projetos.data_inicio` e dois `check`: `projetos_periodo_ck` (início no máximo o fim, quando os dois existem) e `projetos_data_inicio_faixa_ck` (2000–2100, como a 0018). Nenhuma linha existente muda: projeto sem início nunca é sugerido no lançamento. O vínculo continua sendo um toque da pessoa, e o gatilho `guard_projeto_escopo` (0004) continua exigindo o mesmo escopo. Sem a 0036, a tela de projeto não mostra "Começa em" e o lançamento não sugere projeto; o resto funciona.

1. Backup antes (ver `reference_backup_banco`), se não fez junto com a 0035.
2. Colar `0036_inicio_do_projeto.sql` inteiro no SQL Editor do projeto real e rodar. Termina com `notify pgrst, 'reload schema'`.
3. Conferir: `select column_name from information_schema.columns where table_name = 'projetos' and column_name = 'data_inicio';` (1 linha) e `select conname from pg_constraint where conname in ('projetos_periodo_ck', 'projetos_data_inicio_faixa_ck');` (2 linhas).
4. No app: num projeto "De todos", "Editar projeto" → "Começa em" = hoje (com data limite depois) → no "+", gasto "De todos" mostra "Faz parte de …?"; trocar para "Só meu" o esconde.
5. Só depois: `supabase migration repair --status applied 0036`.

Provada em PGlite (0001..0035 do zero, projeto criado antes, 0036 por cima; 9 checagens: projeto antigo intacto, início antes/igual ao fim, só início, início depois do fim recusado, ano fora da faixa recusado, encurtar o prazo para antes do início recusado, reaplicar). Reverter: `alter table public.projetos drop constraint projetos_periodo_ck, drop constraint projetos_data_inicio_faixa_ck, drop column data_inicio;` (só perde as datas de início).

### Recuperação de senha (painel do Supabase, só o dono faz; roteiro completo em `ROTEIRO_ABERTURA.md`)
O e-mail só abre o site certo se, em Authentication → URL Configuration: **Site URL** = `https://fundoamado.vercel.app` e **Redirect URLs** inclui `https://fundoamado.vercel.app/**` (tire `http://localhost:3000/**` do projeto de produção). Em Email Templates, "Reset Password" e "Confirm signup" apontam para `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery` (e `type=signup`). Confira também "Confirm email" ligado. O app já encaminha para `/auth/confirm` um `?code=` ou `?token_hash=` que caia na raiz ou em `/login`, mas isso não substitui o painel. Antes de abrir o cadastro a mais gente, configurar SMTP próprio (o remetente padrão do Supabase tem limite baixo e pode ir para o spam).

## Fontes

- Pausa e restauração de projeto (regra da semana de inatividade, botão Resume project, janela de 1 ano): https://supabase.com/docs/guides/platform/project-pausing e https://supabase.com/docs/guides/platform/free-project-pausing.md
- SQL Editor → New Query: https://supabase.com/docs/guides/database/functions (passo a passo "Go to the SQL Editor section. Click New Query.")
- O SQL Editor executa como o papel `postgres`: https://supabase.com/docs/guides/troubleshooting/tracking-postgres-role-activity-to-specific-dashboard-users-8d3715
- Limite de cerca de 1 minuto por consulta no SQL Editor: https://supabase.com/docs/guides/troubleshooting/avoiding-timeouts-in-long-running-queries-6nmbdN
- Backups (Database → Backups; diário só em Pro/Team/Enterprise; plano gratuito: exportar com `db dump`): https://supabase.com/docs/guides/platform/backups
- Exportar resultado do SQL Editor em CSV: https://supabase.com/docs/guides/auth/managing-user-data (trecho sobre consultar `auth.users` no SQL Editor e exportar o resultado)
- Do próprio repositório: `web/docs/SEGURANCA.md` §6 a §8 e `web/README.md` (seção "Rodar a migração do banco" e "Saber quais migrations já rodaram").

## Notas técnicas (para quem revisa)

- Arquivos testados (SHA-256, primeiros 16 caracteres; HEAD `4d4372d`): 0016 `bbb19ca11c0dbb5e`, 0017 `628499a03dc3318d`, 0018 `8df2520fe0f352f3`. Se alguma migração mudar depois deste commit, este roteiro e o `verificacao.sql` precisam ser retestados.
- Testado em Postgres 17.6 local (mesmo número do real) com o Supabase imitado: `verificacao.sql` dá 29 de 51 antes e 51 de 51 depois; 53 testes de mutação passaram (estragar uma coisa de cada vez e ver a linha certa falhar); também roda no PG 16.2.
- **Não** foi rodado no banco real (projeto pausado e o classificador negou a leitura pelo MCP), nem no SQL Editor do Supabase, nem contra o PostgREST. A primeira execução real de `verificacao.sql` será a sua, no passo 1.4; ela só lê.

## Migração 0038: "Não tinha" e "Depois" no Mercado (aplicar ANTES de publicar o código)

> No banco de teste: **aplicada em 11/12/2026** pelo `db push`, com backup em `C:\Users\afons\Backups\FundoAmado\2026-12-11-teste-antes-0038\`. No banco real: **aplicada em 11/12/2026** pelo `db push`, com backup em `C:\Users\afons\Backups\FundoAmado\2026-12-11-antes-0038\` e conferência só de leitura.

Aditiva: `itens_compra` ganha `situacao` (`nao_tinha` | `depois` | vazio), com `grant update (situacao)` para `authenticated`. As policies de `itens_compra` valem para a coluna nova. `fechar_compra` não muda: depois que o fechamento dá certo, o app limpa a marca dos itens daquela lista. Sem a 0038, marcar no carrinho continua funcionando; só "Não tinha" e "Depois" falham ao salvar.

Provada em PGlite (0001..0037 do zero e a 0038 por cima, 12 checagens). Reverter: `alter table public.itens_compra drop column situacao;` (só perde as marcas).

## Migrações 0039, 0040 e 0041: listas de rotina e evento, e rateio da compra (aplicar ANTES de publicar o código, nessa ordem)

> No banco de teste: **aplicadas em 12/12/2026** pelo `db push`, com backup em `C:\Users\afons\Backups\FundoAmado\2026-12-12-teste-antes-0039\`. No banco real: **não aplicadas**.

- **0039** (aditiva): `listas_compras` ganha `tipo` (`rotina` | `evento`; as listas atuais viram `rotina`), `data_evento` e `orcamento`; `itens_compra` ganha `obs`; tabela nova `lista_participantes` (pessoa da família ou nome de fora, com partes), com RLS que segue a visibilidade da lista.
- **0040** (aditiva): tabela `lancamento_rateios` (lançamento → pessoa → devido e pago), só leitura para o app, e a função `dividir_compra`, único caminho de escrita: confere quem chama, a lista, o lançamento e se as somas fecham o valor, e troca o conjunto inteiro (repetir não duplica).
- **0041**: recria `dividir_compra` para não apagar uma divisão de lista restrita que quem chama não vê. Só a função.

É registro: não muda saldo, orçamento nem a Divisão da casa. Editar o valor do gasto depois não refaz o rateio (conferir a soma quando o acerto da Fase 6 passar a lê-lo). Provadas em PGlite (0001..0038 do zero, 0039 a 0041 por cima e os dois rollbacks, 34 checagens). Reverter: `supabase/rollback/0040_rollback.sql` e `0039_rollback.sql`, escritos para o banco de teste (apagam o que foi registrado nas colunas e tabelas novas).
