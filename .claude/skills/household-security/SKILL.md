---
name: household-security
description: Revisão de segurança de dados compartilhados e individuais entre membros e famílias. Use ao terminar qualquer mudança em famílias, membros, convites, permissões, consultas de dado, RLS, Storage ou visibilidade (resp_type/can_see_resp).
---

# Revisão: isolamento e privacidade familiar

Roteiro de **revisão** (a regra de negócio está em `household-domain`). Procure concretamente, no diff e nos arquivos ligados.

## Perguntas obrigatórias
1. **Outra família:** existe caminho (action, RPC, route, Storage, view) em que um usuário da família B lê ou grava dado da A? Toda query tem `household_id` do contexto? Alguma RPC `security definer` recebe `household_id`/id do cliente sem checar pertencimento?
2. **Mesma família, outro membro:** linha `resp_type='member'` do membro X é visível/editável pelo Y? Em listagem, detalhe, **agregado**, exportação CSV, busca, comprovante anexado, auditoria e notificação?
3. **Escalada:** dá para um membro se promover (`role`), mudar `parte_pct` de outro, trocar `resp_member_id` de uma linha para o seu, ou mover linha entre famílias com UPDATE? A policy `with check` bloqueia?
4. **Convite:** token adivinhável/reutilizável? Ignora `max_members`? Revela que o e-mail existe? Concede acesso retroativo?
5. **Storage:** o caminho do arquivo inclui `household_id` e a policy confere? Dá para listar/baixar arquivo de outra família ou de lançamento individual alheio?
6. **Exclusão/saída:** remover membro ou excluir conta deixa dado órfão acessível, ou apaga dado do casal?
7. **Logs/erros:** a mensagem ou o log expõe dado de outro membro?

## Como provar
- No SQL: simule `set local role authenticated; set local request.jwt.claims …` com dois usuários no **projeto de teste** (nunca no real).
- No código: teste de action com `supabase-falso.ts` onde a consulta cruzada é recusada (padrões em `convite-actions.test.ts`, `household.test.ts`, `proxy.test.ts`).
- Reporte `arquivo:linha`, cenário "quem faz o quê → o que vaza" e correção mínima. Sem achado confirmado, diga isso; não liste riscos teóricos.
