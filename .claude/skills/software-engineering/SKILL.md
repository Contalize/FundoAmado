---
name: software-engineering
description: Boas práticas de código do FundoAmado (web/). Use em correção de bug, refatoração ou qualquer mudança de código que não seja só visual; combine com a skill do domínio afetado.
---

# Engenharia de software — FundoAmado

Complementa o CLAUDE.md (Think Before Coding, Simplicity First, Surgical Changes). Aqui só o que é específico do código do `web/`.

## Regras
- **Causa-raiz antes do remendo.** Reproduza o bug (de preferência com um teste Vitest que falha), ache a camada que errou (SQL, action, `src/lib`, componente) e corrija ali. Não esconda erro com `try/catch` vazio nem com `?? 0`.
- **Lógica pura em `src/lib/*.ts` com teste ao lado (`x.test.ts`).** Actions e componentes só orquestram. Antes de criar helper, procure em `src/lib/` (há 70+ módulos: `format.ts`, `form.ts`, `erros.ts`, `periodo.ts`, `divisao.ts`…).
- **TypeScript strict.** Sem `any` nem `as` para calar erro; tipos do banco em `src/lib/supabase/types.ts`. Valide entrada de formulário no servidor (`form.ts`), nunca só no cliente.
- **Erros:** mensagens em português, para a pessoa, via `src/lib/erros.ts`. O que é falha do banco **lança** (cai no `error.tsx`); não devolva `null` como se fosse "vazio" (ver o comentário em `household.ts`).
- **Dinheiro:** nunca `number` solto para somar/ratear centavos; ver skill `financial-domain`.
- **Duplicação:** três usos iguais viram função; dois, não. Não crie abstração para um uso só.
- **Escopo:** toda linha alterada precisa ter relação com o pedido. Código morto alheio: mencione, não apague.
- **Comentários:** só o *porquê* não óbvio (o repositório já segue isso, em português).

## Checklist antes de dizer "pronto"
1. O teste que reproduzia o problema passa; os vizinhos continuam passando.
2. `npm run check` (dentro de `web/`) verde; `npm run build` se tocou rota, config ou `proxy.ts`.
3. Relato honesto: o que foi testado, o que não deu para testar.
