# Plano: motor de projeto único (04/11/2026 — Fase 1 aprovada pelo Afonso)

> **Decidido em 04/11 (Afonso):** começar a Fase 1 já (fica no branch até a 0021 estar no banco); a data-âncora dos
> modelos é o **prazo do projeto** (`data_limite`, sem coluna nova); prazos sem fonte entram como **"prazo sugerido"**,
> editáveis, e a pesquisa os confirma depois.

> Decisão de 04/11 (VISAO_PRODUTO.md §6): prioridade pela visão de quem usa (app escalável). Casamento, reforma,
> imóvel e viagem são **modelos** de um motor só. Plano feito pelo agente arquiteto (somente leitura), resumido aqui.
> Fatos de código vêm com arquivo:linha no plano original; propostas estão marcadas como tal.

## Ideia

Projeto (qualquer tipo) → modelo opcional com data-âncora gera etapas e tarefas → itens com cotações lado a lado →
a cotação escolhida vira lançamentos "A Pagar" (sinal + parcelas) ligados ao projeto, à etapa e ao fornecedor, mais
uma tarefa de acompanhamento. O rateio usa a Divisão (0020): as parcelas nascem sem `pago_por` e `pagar()` grava
quem marcou como pago.

## O que reaproveita (sem tabela nova)

- `projeto_fornecedores` já é item + cotação (item = texto agrupado por `lower(item)`, 0004). Sem `projeto_itens`.
- `tarefas.projeto_id`/`etapa_id` (0005) e os guardas de escopo (0004/0005).
- `parcela_grupo_id`/`num`/`total` e o limite de 48 (0018). **Não** reaproveitar `gerarParcelas` (é regra de cartão);
  nova função pura `planoDePagamento` (competência = vencimento de cada parcela).

## Fase 1 — a cotação vira parcelas (migração 0021) — **feita no código em 04/11; 0021 aplicada no banco real em 05/11**

> Revisada duas vezes pelo revisor de segurança (fechada). Além do plano: `aprovar_fornecedor` reescrita com a trava
> (o app antigo ainda a chama), gatilho que impede mudar item/valor/projeto de cotação que virou gasto, agrupamento
> por `lower(btrim(item))`, trocar de fornecedor exige desfazer mesmo com a escolhida quitada, e `excluirFornecedor`
> recusa cotação que virou gasto. Fica (baixo, só via API direta): PATCH de `status` da cotação.

- Colunas: `lancamentos.cotacao_id`, `tarefas.cotacao_id` (único), `projeto_fornecedores.etapa_id` (FK para etapa do
  mesmo projeto); FKs compostas por família; `on delete set null`.
- RPCs *invoker* (o RLS vale dentro), como `aprovar_fornecedor`: `escolher_cotacao(p_id, p_household_id,
  p_categoria_id, p_forma_id, p_etapa_id, p_parcelas jsonb)` e `desfazer_escolha(p_id, p_household_id)`.
  Travas: "Esta cotação já virou gasto." (escolher 2×); "Desfaça aquela escolha antes." (trocar com parcela a pagar
  de outra do item); 1–48 parcelas, soma exata, datas 2000–2100, categoria/forma da família. Escopo copiado do
  projeto. Desfazer apaga só o "A Pagar" sem anexo e a tarefa não concluída; o pago fica no projeto.
- Código: `planoDePagamento` e `situacaoDasCotacoes` (lib/projetos.ts, com testes), actions `escolherCotacao` e
  `desfazerEscolha` (comContexto; `p_household_id` do ctx; plano recalculado no servidor), `EscolherCotacao.tsx`
  (padrões: 1 parcela, sem sinal, categoria/forma do último lançamento do projeto, prévia numa linha; depois:
  "Virou gasto: N parcelas · Desfazer"). Sai `aprovarFornecedor` (fica órfão).
- **Publicar só com a 0021 aplicada** (o código chama colunas e RPC dela), como a 0020.

## Fase 2 — modelos com data-âncora (migração 0022) — **feita no código em 05/11; 0022 aplicada no banco real em 05/11**

> Revisada (0022 e actions). Conteúdo em `src/lib/modelos.ts`: casamento 8 etapas/41 tarefas (quase tudo com fonte
> F3/F4/F5), reforma 11/20, imóvel 8/18 e viagem 4/13 (datas sugeridas; a ordem tem fonte, registrada no código).
> `fonte` = a DATA tem fonte. Chaves `<modelo>.<nome>`. Além do plano: tarefa que muda de projeto perde a chave
> (gatilho `tarefas_solta_modelo`); se o modelo falha por erro do banco, o projeto vazio é apagado (reenviar não
> duplica); âncora no passado ou que levaria prazo além de 2100 é barrada antes; "Aplicar modelo" só em projeto Ativo
> com prazo pela frente (também na action).

- `projetos.modelo` (casamento/reforma/imovel/viagem), `modelo_chave` em etapas e tarefas (únicos por projeto),
  RPC `aplicar_modelo` (≤ 20 etapas, ≤ 80 tarefas, idempotente).
- Conteúdo em código (`lib/modelos.ts`), cada entrada com `fonte`; `gerarCronograma(modelo, ancora, hoje)`: prazo
  calculado antes de hoje vira hoje ("da semana", não "atrasado" — Ψ8). Teste que barra "noiv|marido|esposa" (P2).
- Gera sozinho, sem prévia: "Criamos 8 etapas e 31 tarefas · Desfazer · marque as que já fez" (Ψ1, Ψ7). Projeto
  existente sem modelo ganha "Aplicar modelo".
- Fontes: casamento [F3][F4][F5][F15]; reforma [F16][F17]; imóvel [F21][F22]; viagem [F15] e o legado. Prazos
  sem fonte: **conteúdo a confirmar**.

## Fase 3 — painel de decisão (sem migração) — **feita no código em 05/11**

> `painelDoProjeto` (src/lib/projetos.ts) + `PainelDeDecisao.tsx`: Para decidir (mesma regra do "Escolher"), Vence
> (atrasadas e 30 dias, "Marcar pago"), Próximas tarefas ("Concluir"; "prazo sugerido"), Progresso (tarefas e
> contratado × orçamento). Bloco vazio some. Funciona antes da 0021/0022 (sem "contratado"/sem modelo).

`painelDoProjeto`: até 4 por bloco (Ψ9) — "Para decidir" (item com 2+ cotações e nenhuma escolhida), "Vence",
"Próximas tarefas"; progresso de tarefas e contratado × orçamento (Ψ7).

## Decisões adotadas (recomendação do plano; mudam fácil)

1. Etapa do gasto vem da cotação (sem `lancamentos.etapa_id`).
2. Competência da parcela = vencimento.
3. Trocar de fornecedor depois de pagar o sinal: o pago fica no projeto, ligado à 1ª cotação.
4. Item sem cotação: o modelo gera a tarefa "Pedir 3 orçamentos de X" (sem tabela `projeto_itens`).

## Riscos que ficam

- Cotação desfeita que já tinha pagamento não pode ser escolhida de novo (cadastra-se outra).
- Excluir o projeto deixa as tarefas geradas soltas (`tarefas.projeto_id` é `set null`); o aviso de exclusão deve citá-las.
- `cotacao_id` editável pela API, mas só dentro da família (FK).

## Fora do escopo (onde encaixa depois)

Convidados/RSVP (tabela filha de projeto, RLS via projeto, **pelo nome de cada pessoa**), viagem com moeda (moeda na
cotação), lembretes (leem `tarefas.prazo` e parcelas a pagar), diário de obra (Storage como a 0007, ligado à etapa),
simulação de financiamento (função pura que gera `p_parcelas` para a mesma `escolher_cotacao`).

## Revisão de segurança

`revisor-seguranca` depois de escrever a 0021, das actions da Fase 1, da 0022 e das actions da Fase 2.
