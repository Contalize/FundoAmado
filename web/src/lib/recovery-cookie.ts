// Cookie que autoriza /redefinir-senha por um tempo curto logo após um link de recuperação
// válido (setado em src/app/auth/confirm/route.ts, checado na página e na action). Sem ele,
// qualquer sessão autenticada trocaria a senha sem digitar a atual — não só quem veio do link.
export const COOKIE_RECOVERY = "pw_recovery";
export const RECOVERY_MAX_AGE = 600; // 10 min: tempo de sobra pra digitar a senha nova
