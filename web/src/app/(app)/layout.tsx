import { Suspense } from "react";
import Link from "next/link";
import { exigirHousehold, getHouseholdContext } from "@/lib/household";
import { createClient } from "@/lib/supabase/server";
import { TODOS_OS_MODULOS, modulosEscolhidos } from "@/lib/modulos";
import { Logo } from "@/components/Logo";
import { TabBar } from "@/components/TabBar";
import { BotaoDoCabecalho } from "@/components/BotaoDoCabecalho";
import { FixosSozinhos } from "@/components/FixosSozinhos";
import { Avisos } from "@/components/Avisos";

// Nome da família e saudação precisam da sessão, então ficam num Suspense próprio: o resto da
// casca (abas, links, esqueleto da página) aparece sem esperar o banco. Sem isso, o layout
// bloqueava a resposta inteira e o loading.tsx não aparecia na primeira carga. Isto não é a
// checagem de acesso: cada página chama exigirHousehold() por conta própria (é cache() por
// requisição, então não repete as consultas).
async function Saudacao() {
  const ctx = await exigirHousehold();
  const eu = ctx.members.find((m) => m.user_id === ctx.userId);

  return (
    <>
      <div className="period">
        <strong>{ctx.householdName}</strong> · Olá, {eu?.profiles?.display_name ?? "você"}
      </div>
      {/* Já com a sessão em mãos: lança os fixos que entraram na janela (uma vez por dia). */}
      <FixosSozinhos usuarioId={ctx.userId} />
    </>
  );
}

// O menu mostra os módulos que a pessoa escolheu. Eles vêm no token (getClaims confere localmente), então o menu
// não espera as consultas da família. Se a família tem mais de uma pessoa vai como promessa, sem await: só o
// "Casal / Só eu" do lançamento rápido espera por ela (getHouseholdContext é cache(): a página faz a mesma consulta).
async function Menu() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const emFamilia = getHouseholdContext()
    .then((ctx) => (ctx?.members.length ?? 0) > 1)
    .catch(() => false);
  return <TabBar modulos={modulosEscolhidos(data?.claims.user_metadata) ?? TODOS_OS_MODULOS} emFamilia={emFamilia} />;
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div id="app">
      <a href="#conteudo" className="skip-link">
        Pular para o conteúdo
      </a>
      <div className="header">
        <div className="header-left">
          <Link href="/dashboard" className="header-logo" aria-label="FundoAmado: ir para o Início">
            <Logo className="logo-img--header" />
          </Link>
          <Suspense fallback={<div className="skeleton" style={{ height: 12, width: 150, marginTop: 6 }} />}>
            <Saudacao />
          </Suspense>
        </div>
        <div className="header-right">
          {/* Conta, convites e sair ficam dentro da página Conta: um botão só no cabeçalho. */}
          <BotaoDoCabecalho />
        </div>
      </div>

      <main id="conteudo" className="content">
        {children}
      </main>

      <Avisos />

      {/* useSearchParams (período) pede Suspense; aqui ele também espera a leitura (local) do token. */}
      <Suspense fallback={null}>
        <Menu />
      </Suspense>
    </div>
  );
}
