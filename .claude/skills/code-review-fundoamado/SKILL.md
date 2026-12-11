---
name: code-review-fundoamado
description: Revisão de código do FundoAmado antes de concluir uma tarefa: bugs, regressões, arquitetura, segurança, integridade financeira, performance, tipagem, interface. Use ao terminar uma mudança, antes de commit/PR, ou quando o usuário pedir revisão.
---

# Revisão de código — FundoAmado

(O nome difere do `/code-review` nativo do Claude Code de propósito: esta skill é o roteiro do projeto e pode ser usada junto com ele.)

## Procedimento
1. `git diff` (e `git diff --staged`): liste arquivos tocados. Para cada função alterada, **leia os chamadores e os testes** (`Grep` pelo nome); o diff sozinho engana.
2. Classifique o domínio e aplique só as skills necessárias: dinheiro → `financial-integrity`; família/visibilidade → `household-security`; SQL/auth/action/route → `security-review`; tela → `frontend-design`.
3. Rode `npm run check` em `web/`. Falha de lint/tipo/teste é achado por si só.
4. Opcional, mudança grande ou sensível: subagente `revisor-seguranca` (somente leitura) e `/code-review` nativo.

## O que procurar (em ordem de peso)
0. **Função que sumiu ou mudou de uso (bloqueia):** antes de remover, esconder, mover ou mudar o jeito de usar (lugar, gesto, número de toques) de uma função listada em `web/docs/FUNCIONALIDADES.md`, pare, diga o antes e o depois e espere o aprovado do dono. Correção de bug que não muda o uso não precisa. Compare com o que está no ar (`git diff origin/main`); linha apagada, marcador afrouxado ou status trocado sem decisão datada também reprovam. Teste verde não dispensa a leitura: ele não vê função escondida.
1. **Bug real:** caso de borda, `null`/vazio, mês/fuso, duplo envio, erro engolido, `await` faltando, estado de formulário.
2. **Segurança/privacidade:** ver `security-review` e `household-security`.
3. **Integridade financeira:** ver `financial-integrity`.
4. **Regressão:** o que mais usa a função/coluna/policy alterada? Migração mexe em objeto que o código antigo ainda lê?
5. **Arquitetura:** lógica no lugar errado (cálculo em componente, query sem `household_id`), duplicação de helper já existente em `src/lib/`.
6. **Tipagem:** `any`, `as`, `!` sem motivo.
7. **Performance:** N+1, consulta sequencial que cabe em `Promise.all`, `select *`, componente cliente grande sem necessidade.
8. **Interface:** foco, rótulo, contraste, 360 px, estados vazio/erro/carregando (ver `DESIGN.md`).
9. **Escopo:** linha alterada sem relação com o pedido; código morto novo; documentação desatualizada.

## Saída
Só problemas concretos, ordenados por gravidade: `arquivo:linha` · defeito em uma frase · cenário que quebra · correção mínima. Sem achados: uma linha. Nada de elogio nem risco genérico.
