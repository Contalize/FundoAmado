# Roteiro para abrir o FundoAmado a mais gente

Decidido em 28/11/2026 por 5 votantes independentes (segurança, arquitetura, produto, mercado/LGPD, release), por placar.
Hoje há 2 pessoas usando (o casal, as duas com Hotmail). O código novo já está em produção e funciona antes e depois das
migrações. O que falta é configuração e operação, e boa parte só o dono consegue fazer (painéis e banco).

## O que o placar decidiu

| Pendência | Decisão | Placar |
|---|---|---|
| Painel do Supabase | O dono edita, com print antes e depois (ninguém recebe token do painel); tirar `localhost` dos Redirect URLs de produção; ensaiar antes no projeto de teste é recomendado | 5x0 contra dar token ao Claude |
| Migrações 0033 e 0034 | As duas, nesta ordem, uma por vez, depois de backup novo; o dono cola no SQL Editor e faz o `migration repair` | 5x0 aplicar |
| Abrir a gente de fora | Só a 3 a 5 conhecidos, **depois** de SMTP próprio e e-mail de privacidade; exclusão de conta começa por e-mail com roteiro e prazo | 4x1 (o 5º também exige SMTP e privacidade) |
| Cópia local com o banco real | Achar e desativar; guarda no código (já feita); **não** girar chaves | 3x2 |
| Teste real da recuperação | Com o seu Hotmail (e o Gmail), pelo site de produção; o Claude confere os logs | 5x0 |

Chaves: o arquivo `web/.env.local.producao-backup` tem só a URL e a chave pública (nenhum segredo) e nunca foi para o Git.
Girar chaves só se aparecer `service_role`, senha do banco ou token em algum lugar.

## Ordem única de execução

1. **(Dono) Achar a instância local** que falou com o banco real. No PowerShell:
   `Get-NetTCPConnection -State Listen | Where-Object LocalPort -in 3000,3001,3002 | Select LocalPort,OwningProcess`
   e `Get-CimInstance Win32_Process | Where-Object CommandLine -match 'next|node' | Select ProcessId,CommandLine`.
   Olhe também terminais abertos do VS Code, o Agendador de Tarefas, a pasta `shell:startup`, outras pastas com o projeto
   e outras máquinas. Mova o `.env.local.producao-backup` para um cofre de senhas (fora do projeto e do OneDrive).
   Aceite: 48 h sem requisições vindas de `localhost` nos logs de auth. A guarda nova (`src/instrumentation.ts`) recusa
   `next dev` contra o banco real sem `ALLOW_PROD_DB=1`.
2. **(Dono) Backup novo do banco real.** Abra o Docker Desktop e, em `web/`: `npx supabase db dump --remote` (o último é de 17/11).
   Guarde em `C:\Users\afons\Backups\FundoAmado\<data>\`, fora do OneDrive. Sem Docker: exporte em CSV pelo SQL Editor as
   tabelas `itens_compra`, `products_catalog` e `pet_cuidados`.
3. **(Dono) Painel do Supabase** (Authentication → URL Configuration e Email Templates). Tire print **antes** e **depois**.
   - Site URL: `https://fundoamado.vercel.app`
   - Redirect URLs: só `https://fundoamado.vercel.app/**` (remova `http://localhost:3000/**` do projeto de produção; ele fica só no de teste)
   - Templates "Reset Password" e "Confirm signup" (mesmos textos do `README.md`, "Colocar no ar"; convite e link mágico, se ativos, seguem o mesmo padrão):
     - Reset Password: `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/redefinir-senha`
     - Confirm signup: `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&next=/onboarding`
   - "Confirm email" ligado.
   - Não mexa em mais nada na mesma sessão. Depois, peça um link novo: os e-mails já enviados continuam com o endereço errado.
4. **(Dono pede, Claude confere) Teste da recuperação**, pelo `fundoamado.vercel.app/esqueci-senha`, primeiro com o Hotmail e depois com o Gmail.
   Aprovado só se **todos**: linha `user_recovery_requested` no log sem erro; e-mail na caixa de entrada em menos de 2 min;
   o link começa com `https://fundoamado.vercel.app`; a página abre e a troca de senha conclui; login com a senha nova
   funciona (e a antiga falha); o mesmo link usado de novo é recusado. Anote a hora do pedido e onde o e-mail chegou.
5. **(Dono) Migrações**, uma por vez: roteiro em `APLICAR_MIGRACOES.md`. A 0034 agora **para sozinha** se não houver
   exatamente um check do tipo em `pet_cuidados`. Depois de cada uma: conferências do roteiro + `migration repair`.
6. **(Dono) SMTP próprio, domínio e e-mail de privacidade** (a decisão de produto/custo está abaixo).
   Repita o teste do passo 4 depois do SMTP.
7. **(Dono) Escrever e testar o roteiro de exclusão de conta** (abaixo) numa conta descartável.
8. **(Dono) Convidar 3 a 5 conhecidos**, com aviso de que é um beta. Acompanhe os logs por 48 h; só amplie se estiver limpo.
   Para fechar de novo: desative novos cadastros no painel.

## SMTP, domínio e e-mail de privacidade

- Sem SMTP próprio, o remetente padrão do Supabase tem limite baixíssimo de envios por hora e entrega ruim (spam, atraso):
  convite e recuperação de gente de fora podem nem chegar. É o item que **bloqueia** abrir.
- Menor caminho: um domínio próprio (cerca de R$ 40 por ano em `.com.br` no Registro.br; valor de fontes de terceiros, confira)
  + Resend no plano grátis (cerca de 3.000 e-mails por mês; confira na página de preços) com SPF, DKIM e DMARC no DNS
  (use o DNS da Cloudflare, grátis). Configure em Authentication → SMTP Settings. A chave do Resend vai só no painel do
  Supabase, nunca em arquivo do projeto. Alternativa: Brevo.
- E-mail de privacidade: `privacidade@seudominio` encaminhando para a sua caixa (Cloudflare Email Routing, grátis). Enquanto
  não há domínio, uma caixa Gmail dedicada só para isso é aceitável como ponte. Troque o marcador na Política de
  Privacidade e nos Termos (isso pede novo aceite dos usuários).
- Custo estimado hoje: R$ 0; com domínio: cerca de R$ 3,50 por mês. Supabase Pro (cerca de US$ 25 por mês, com backups
  diários) vale quando houver gente de fora dependendo do app; até lá, faça um dump semanal.

## Exclusão de conta (começa por e-mail, 15 dias)

1. A pessoa escreve para o e-mail de privacidade pelo e-mail cadastrado.
2. O dono confirma a identidade (resposta do mesmo e-mail) e responde em até 15 dias.
3. Se a pessoa é a única do grupo: apagar o grupo e tudo dele. Se há mais gente: decidir com todos o que fazer com os
   lançamentos compartilhados (manter com o nome anonimizado ou transferir). Cuidado: os gatilhos de auditoria são
   `ENABLE ALWAYS` e travam restauração; teste o SQL de exclusão numa conta descartável antes de abrir.
4. Conferir Storage (comprovantes) e lembrar que os backups guardam dados já excluídos até serem descartados.
5. Um botão "Excluir minha conta e meus dados" (com senha ou a palavra EXCLUIR e prazo de arrependimento de 7 a 14 dias) vem depois.

## 8 critérios para dizer "pronto para abrir"

1. Recuperação de senha aprovada (passo 4), inclusive com Hotmail.
2. SMTP próprio entregando na caixa de entrada (não no spam) em Gmail e Hotmail.
3. E-mail de privacidade funcionando e citado na Política.
4. Roteiro de exclusão escrito e testado numa conta descartável.
5. Backup do banco real com menos de 24 h e uma restauração testada.
6. 0033 e 0034 aplicadas (`migration list` sem pendência) e a produção igual ao `origin/main`.
7. Nenhum processo local com a chave real e logs de auth sem `localhost` nas últimas 48 h.
8. Sem erro 5xx nos logs da Vercel e do Supabase nas últimas 24 h.

## Cuidados que os votantes lembraram

- Ative a verificação em duas etapas na Vercel e no Supabase e guarde os códigos de recuperação: o painel só você acessa.
- Antes de abrir: limite de e-mails e captcha no Auth (pendentes), `CSP_MODO=report` (a política ainda só reporta, não bloqueia),
  mensagens de login e recuperação que não revelam quais e-mails têm conta, e o aceite dos termos para quem já tem conta.
- Convite de gente de fora: teste o caminho completo (cadastro, confirmação de e-mail, aceitar o convite) com uma conta nova.
  O convite pode se perder durante a confirmação e a pessoa criar um grupo próprio por engano.
- O backup do banco tem dados pessoais: fora do OneDrive e com prazo de descarte, dito na Política.
- Um ambiente de homologação permanente (preview da Vercel apontando para o projeto de teste) vale antes da próxima
  migração com `drop` e antes de abrir ao público; não é necessário para a 0033 e a 0034.
