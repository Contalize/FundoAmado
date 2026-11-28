# Ambiente Claude Code — FundoAmado

Atualizado em 26/11/2026. Linha de base de testes: `npm run check` verde (76 arquivos, 1103 testes).

## 1. O que existe agora

**Instruções:** `CLAUDE.md` (raiz, índice enxuto) → regras detalhadas em skills carregadas sob demanda. `web/DESIGN.md` (identidade visual, tokens lidos do CSS real).

**Skills do projeto** (`.claude/skills/`, versionadas por exceção no `.gitignore`):

| Skill | Quando aciona |
|---|---|
| `software-engineering` | bug, refatoração, qualquer código não visual |
| `nextjs-architecture` | página, action, rota, cache, `proxy.ts` |
| `supabase-database` | SQL, migração, RLS, Storage, comandos supabase/MCP, ambientes |
| `security-review` | auth, autorização, secrets, CSP, uploads |
| `household-domain` / `household-security` | família, membros, convites, compartilhado × individual (regra / revisão) |
| `financial-domain` / `financial-integrity` | dinheiro, saldos, rateios, importação (regra / revisão) |
| `frontend-design` | telas e CSS (adaptada da skill oficial da Anthropic) |
| `testing-qa` | testes, mapa de cobertura, o que verificar |
| `code-review-fundoamado` | revisão antes de concluir |
| `release-management` | preparar release; nunca publica |

Já existiam e foram mantidas: `diagnostico`, `ponytail*`, `supabase`, `supabase-postgres-best-practices`, `ui-ux-pro-max`; subagentes em `.claude/agents/` (`arquiteto-plano`, `revisor-seguranca`, `avaliador-produto`, `consultor-negocios`).

**Permissões** (`.claude/settings.json`, acrescentado; nada removido): `ask` para MCP Supabase de escrita (`apply_migration`, `execute_sql`, deploy/secret de edge function, branches), `supabase link`, `vercel`; `deny` para `reset/delete/merge_branch`, `pause/restore/create_project`. Os `ask`/`deny` anteriores (clasp, `supabase db|migration`, `rm -rf`, `git reset --hard`) seguem valendo.

## 2. Ferramentas avaliadas

| Ferramenta | Veredito | Motivo |
|---|---|---|
| **Frontend Design** (anthropics/skills) | **Aprovada, adaptada** | Oficial. Lida em `raw.githubusercontent.com/anthropics/skills/main/skills/frontend-design/SKILL.md`. Manda criar identidade nova por briefing, o que contradiz a identidade já decidida; por isso `frontend-design` do projeto usa o processo (plano → crítica, evitar tiques de IA, texto como design) mas subordinado ao `DESIGN.md`. Arquivo `LICENSE.txt` não localizado no caminho que tentei (404): confira a licença no repositório antes de redistribuir o texto. |
| **RTK** (rtk-ai/rtk, MIT) | **Aprovada com ressalvas, NÃO instalada** | Filtra saída de comandos de terminal (economia real em git/npm/testes). Exige binário (não há `cargo` aqui) e hook em `~/.claude/settings.json` (**global**, precisa da sua autorização). Cuidado com nome homônimo (Rust Type Kit). Risco: resumir saída de testes/erros; só adotar com opção de ver saída completa. |
| **code-review-graph** (tirth8205, PyPI) | **Aprovada com ressalvas, NÃO instalada** | Grafo Tree-sitter/SQLite via MCP para blast-radius em revisões. Pede `uv` (não instalado; Python 3.12 existe), grava config MCP e um banco de grafo no repositório. Benefício incerto para ~176 commits; os números de economia são do próprio autor. Reavaliar se revisões grandes ficarem caras. |
| **Context Mode** (mksglu, licença ELv2) | **Não recomendada agora** | Hooks interceptam Bash/Read/Grep/WebFetch: invasivo, licença não OSI, sobrepõe-se a RTK. |
| **Token Savior** (Mibayy, `token-savior-recall`) | **Redundante** | Navegação estrutural + memória; duplica code-review-graph e a memória nativa do Claude Code. |
| **Caveman** (JuliusBrussee) | **Redundante / não recomendada** | Só comprime saída; ganho real independente ~30–50%. Já existe `ponytail` (respostas curtas). Texto telegráfico atrapalha o relato de verificação e a revisão de segurança, que você lê em português. |
| **Aurora UI** | **Não instalada: nome ambíguo** | Há pelo menos 4 projetos distintos (`@majulii/aurora-ui`, `popcn-ui/ui`, `aurora-design-system`, `jmagar/aurora`). Diga qual é. Em geral, biblioteca externa de componentes briga com o CSS próprio (`globals.css`, 3.069 linhas, tokens). |
| **Architecture Patterns** (wshobson/agents) | **Redundante** | Clean/Hexagonal/DDD para microserviços; excesso para Next + Supabase onde a lógica pura já fica em `src/lib/` com teste. O que serve (separar regra de orquestração) já está em `software-engineering`. |
| **Jeffallan/claude-skills** (MIT, ~66 skills) | **Não instalada** | Genéricas; sobrepõem as skills próprias e custam contexto. Se quiser, escolher 1–2 pontuais (ex.: revisão), sob pedido. |

Reduzir token **sem** ferramenta nova: o maior custo é a lista de skills dos plugins globais (Twilio ~60, Carta, ServiceNow, Firebase). Veja §4.

## 3. Achados da auditoria

1. **Risco alto, RESOLVIDO em 28/11/2026:** o `.mcp.json` versionado apontava o MCP Supabase para o banco REAL (`rbgq…`) com escrita. Agora: `project_ref=pcqloubofvswgyaeaxud` (teste), `read_only=true`, `features=docs,database,debugging,development` (sem `account`, `functions`, `branching`). Backup: `Backups\FundoAmado\claude-skills-removidas-2026-11-26\mcp.json.bak`. Segundo caminho: o conector da conta `claude_ai_Supabase` **não** aceita escopo por projeto e alcança qualquer projeto da conta; suas ferramentas de escrita (`apply_migration`, `execute_sql`, `deploy_edge_function`, `create_edge_function_secret`) estão em `deny` no `settings.json`. Reinicie a sessão do Claude Code para o MCP novo valer; depois chame `get_project_url` e confira que devolve `pcqlou…`.
2. `.claude/settings.local.json` tem `allow` amplo (`Bash(npm run *)`, `clasp push/deploy`) que contradiz o `ask` do projeto; o `ask` vence, mas vale limpar. Não alterei (arquivo local seu).
3. Skills de Firebase (13) e Xcode ocupavam contexto: o app já saiu do Firebase. **Movidas** (não apagadas) para `C:\Users\afons\Backups\FundoAmado\claude-skills-removidas-2026-11-26\`. Reverter: mover as pastas de volta para `.claude/skills/`.
4. Duplicidade: `supabase` aparece como skill local **e** como plugin `supabase:supabase`; `ui-ux-pro-max` local e global.
5. ~40 pastas de agentes (`.adal`, `.kiro`, `.windsurf`…) na raiz e `skills/`, `skills-lock.json`: resíduo do instalador de skills, ignoradas pelo git; inofensivas, podem ser apagadas por você.
6. Documentação divergente do código: chamava a identidade de "Liquid Glass"; o CSS declara cartões sólidos sem blur (ver `DESIGN.md` §1). Existe `web/.env.local.producao-backup` (ignorado pelo git por `web/.gitignore:.env*`, ok) com credencial do real.
7. O CLAUDE.md anterior misturava diretrizes genéricas e contexto do GAS (97 linhas); agora é índice.

## 4. Pendências que dependem de você

- **Plugins globais** (Twilio, Carta, ServiceNow, vpai, Firebase…): desativar os que o FundoAmado não usa (`/plugin`). Maior economia de contexto disponível. Não mexi (global).
- Decidir RTK (precisa instalar binário + hook global) e `read_only` no `.mcp.json`.
- Dizer qual "Aurora UI".
- Confirmar se quer o Liquid Glass de fato (mudança de identidade) ou manter o visual sólido.

## 5. Reverter / desativar

- Skills novas: apagar a pasta em `.claude/skills/<nome>/` (e a linha `!.claude/skills/<nome>/` do `.gitignore`).
- Permissões: `.claude/settings.json` está no git (`git checkout -- .claude/settings.json`); cópia anterior em `Backups\FundoAmado\claude-skills-removidas-2026-11-26\settings.json.bak` (também `CLAUDE.md.bak`, `gitignore.bak`).
- Atualizar frontend-design oficial: reler o SKILL.md do repositório anthropics/skills e comparar; manter a seção "inversão deliberada".

## 6. Limites desta etapa

Skills dependem de o Claude carregá-las pela descrição; validei que aparecem na lista de skills da sessão, não medi a taxa de acionamento. RLS não é exercitada pelo Vitest (ver `testing-qa`). Nenhum comando tocou banco, Vercel ou git remoto.

## 7. Plugins da conta (inventário de 28/11/2026)

`claude plugin list` mostra **nenhum** instalado localmente: todos vêm **sincronizados da conta** (`~/.claude/plugins/synced/…`, todos com preferência "available"). Desativar é pelo `/plugin` ou pelas configurações da conta; eu não alterei nada. Reativar = o mesmo caminho.

| Plugin | Skills | Descrições carregadas (aprox.) | Útil ao FundoAmado? |
|---|---|---|---|
| twilio-developer-kit | 57 | ~22.000 caracteres (~5,5 mil tokens) | Não (sem SMS/voz no roteiro) |
| carta-investors | 17 | ~12.700 caracteres (~3 mil tokens), mais instruções injetadas no início da sessão | Não |
| servicenow-sdk | 1 | ~400 | Não |
| vibe-prospecting | 1 | ~300 | Não |
| desktop-commander | 6 | ~4.100 | Pouco (Bash/PowerShell já cobrem) |
| supabase (oficial) | 2 | ~1.600 | Duplica as skills locais `supabase*`; mantenha uma |
| playwright | MCP | — | **Sim** (verificação visual) |

Impacto de desativar Twilio + Carta + ServiceNow + vibe-prospecting: cerca de **35 mil caracteres (~9 mil tokens) a menos** em toda sessão, sem perder nada do FundoAmado.

## 8. RTK no Windows (preparado, NÃO instalado)

- Origem oficial: github.com/rtk-ai/rtk; pacote `winget` `rtk-ai.rtk` v1.2.1 (19/11/2026), licença do CLI Apache-2.0 (o motor de "pipelines" é BUSL-1.1; existe a edição `rtk-oss`, só Apache-2.0, que basta para o hook). Existe política de telemetria (`docs/TELEMETRY.md` do repositório): leia antes de instalar.
- Requisitos: nenhum além do binário (Rust, sem dependências). `winget` v1.29 presente nesta máquina.
- Comandos (você executa ou autoriza): `winget install rtk-ai.rtk` → `rtk --version` → `rtk init -g --dry-run` (mostra o que escreveria) → `rtk init -g`.
- O que o hook faz: registra em `~/.claude/settings.json` (**global**) um hook que reescreve comandos de shell (`git status`, `npm test`…) para versões filtradas, mantendo o código de saída; `Read`/`Grep`/`Glob` não passam por ele. Se o filtro falhar, devolve a saída crua. Saída completa: `rtk bypass <comando>` ou `rtk recall`. Economia: `rtk gain`.
- Cuidado deste projeto: a saída do Vitest/tsc/lint é o que prova que algo funciona; teste uma vez com `npm run check` comparando com e sem RTK antes de confiar.
- Reverter: `rtk init -g --uninstall` (confirme no guia de instalação), `winget uninstall rtk-ai.rtk` e restaurar `~/.claude/settings.json` do backup que eu faço antes (`~/.claude/backups/`).
- **Aguardando sua autorização explícita para tocar em `~/.claude/settings.json`.**
