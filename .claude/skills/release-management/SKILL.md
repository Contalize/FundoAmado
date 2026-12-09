---
name: release-management
description: Release do FundoAmado de ponta a ponta: checklist, backup, migrações pela CLI (db push), conferência, merge na main e deploy automático na Vercel. Use quando o usuário falar em publicar, subir para produção, deploy, release ou aplicar migrações. Só executa escrita no banco real ou push na main depois de um "aprovado" do dono no turno.
---

# Release — FundoAmado

**Esta skill prepara, verifica e, com o "aprovado" do dono naquele turno, executa: backup, migração no real, push na `main` (que publica). Sem o "aprovado", para no resumo.**

## Checklist (marque cada item com evidência)
1. **Estado do git:** branch, `git status` limpo, o que entra no release (`git log origin/main..HEAD`). Nenhum `.env*` ou chave no diff.
2. **Qualidade:** `npm run check` e `npm run build` verdes em `web/` (build com o `next start` do usuário parado ou reiniciado depois).
3. **Migrações:** liste as `NNNN_*.sql` ainda não aplicadas no real (compare `web/docs/APLICAR_MIGRACOES.md` e `supabase migration list`, **somente leitura**). Para cada: revisada por `supabase-database` + `security-review`, testada no local/teste, backup do real feito antes.
4. **Compatibilidade código × banco:** o código novo funciona **antes** de aplicar a migração? Se não, a ordem é: migração aditiva → deploy do código → (depois) limpeza. Nunca deploy do código que exige coluna que ainda não existe.
5. **Segurança:** `revisor-seguranca` sobre o diff de actions/migrações/proxy; `docs/SEGURANCA.md` atualizado; `npm audit` sem crítico novo.
6. **Termos/privacidade:** versão dos termos mudou? Então exige novo aceite (ver memória do projeto).
7. **Docs:** README/`APLICAR_MIGRACOES.md`/`SEGURANCA.md` refletem o que mudou.
8. **Plano de reversão:** como voltar (revert do commit/redeploy anterior da Vercel; migração aditiva não exige rollback; destrutiva exige backup).

## Quem executa o quê (desde 08/12)
- **Dono:** lê o resumo de 5 linhas e responde "aprovado"; aprova as 2 janelas de permissão (`db push` real e `git push`). Ajustes no painel Supabase continuam com ele.
- **Claude:** tudo o mais, na esteira abaixo, parando sozinho nos pontos de aborto.

## Resumo antes do "aprovado" (5 linhas)
1. O que muda para quem usa. 2. Banco: migrações `NNNN`, aditivas sim/não. 3. Check e build: verdes (N testes). 4. Risco e como voltar. 5. "Responda **aprovado**; você verá 2 confirmações: banco e push."

## Esteira (em `web/`; cada passo segue ou ABORTA)
1. `npm run check` e `npm run build` verdes. → aborta se falhar.
2. `npx supabase migration list --remote` (só leitura): quais `NNNN` faltam.
3. Backup: abrir o Docker Desktop, esperar `docker info` responder, `npx supabase db dump --remote` (roles, schema e `--data-only`) em `C:\Users\afons\Backups\FundoAmado\AAAA-MM-DD\` (fora do repo e do OneDrive). → aborta se algum arquivo vier vazio.
4. `npx supabase db push --dry-run --remote`. → aborta se listar algo além do esperado ou se o arquivo tiver DROP/DELETE/TRUNCATE fora da exceção do `CLAUDE.md`.
5. `npx supabase db push --remote --yes` (janela de permissão 1). → aborta se falhar; cada arquivo é uma transação.
6. Conferência só de leitura: `migration list --remote` e `npx supabase db query --remote --read-only "<sql>"` (colunas, restrições, gatilhos, `pg_policies`/`can_see_resp`). → aborta antes do código se faltar algo.
7. Juntar `origin/main` na branch, de novo check + build, push na `main` (janela 2): a Vercel publica sozinha.
8. `npx vercel ls fundoamado` até `Ready`; teste rápido de `https://fundoamado.vercel.app` (resposta 200, login abre). Anotar o deploy anterior para `npx vercel rollback <url>`.

Sem migração: pular 2–6. Prévias (push de outra branch) usam o banco de **teste** (`pcqloubofvswgyaeaxud`) desde 09/12: variáveis de Preview separadas das de Production. Branch com migração nova: aplique antes também no teste (`db push --remote=pcqloubofvswgyaeaxud --yes`, com backup). Confira o host na CSP da Prévia (`vercel curl` com URL completa) e o da produção. Nunca `vercel link`/`env pull`; nunca alterar variáveis de Production.

Entregue o resultado como lista "pronto / pendente do dono / bloqueado", com a saída real de cada passo.
