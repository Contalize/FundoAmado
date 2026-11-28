---
name: release-management
description: Preparação de release do FundoAmado: checklist de migrações, segurança, build, testes, compatibilidade código×banco e documentação. Use quando o usuário falar em publicar, subir para produção, deploy, release ou aplicar migrações. NUNCA publica nem altera produção sozinho.
---

# Release — FundoAmado

**Esta skill prepara e verifica. Deploy na Vercel, push, e qualquer comando que altere o banco real só com autorização explícita do dono naquele turno.**

## Checklist (marque cada item com evidência)
1. **Estado do git:** branch, `git status` limpo, o que entra no release (`git log origin/main..HEAD`). Nenhum `.env*` ou chave no diff.
2. **Qualidade:** `npm run check` e `npm run build` verdes em `web/` (build com o `next start` do usuário parado ou reiniciado depois).
3. **Migrações:** liste as `NNNN_*.sql` ainda não aplicadas no real (compare `web/docs/APLICAR_MIGRACOES.md` e `supabase migration list`, **somente leitura**). Para cada: revisada por `supabase-database` + `security-review`, testada no local/teste, backup do real feito antes.
4. **Compatibilidade código × banco:** o código novo funciona **antes** de aplicar a migração? Se não, a ordem é: migração aditiva → deploy do código → (depois) limpeza. Nunca deploy do código que exige coluna que ainda não existe.
5. **Segurança:** `revisor-seguranca` sobre o diff de actions/migrações/proxy; `docs/SEGURANCA.md` atualizado; `npm audit` sem crítico novo.
6. **Termos/privacidade:** versão dos termos mudou? Então exige novo aceite (ver memória do projeto).
7. **Docs:** README/`APLICAR_MIGRACOES.md`/`SEGURANCA.md` refletem o que mudou.
8. **Plano de reversão:** como voltar (revert do commit/redeploy anterior da Vercel; migração aditiva não exige rollback; destrutiva exige backup).

## Quem executa o quê
- **Claude:** checklist, builds, testes, texto das migrações, relatório.
- **Dono:** aplicar migração no real (SQL Editor + `migration repair`), `vercel` deploy, push, ajustes no painel Supabase.

Entregue o resultado como lista "pronto / pendente do dono / bloqueado", sem declarar "publicado".
