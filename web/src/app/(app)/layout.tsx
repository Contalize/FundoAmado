import { Suspense } from "react";
import { exigirHousehold } from "@/lib/household";
import { TabBar } from "@/components/TabBar";
import { BotaoDoCabecalho } from "@/components/BotaoDoCabecalho";
import { FixosSozinhos } from "@/components/FixosSozinhos";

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
      <h1>{ctx.householdName}</h1>
      <div className="period">Olá, {eu?.profiles?.display_name ?? "você"}</div>
      {/* Já com a sessão em mãos: lança os fixos que entraram na janela (uma vez por dia). */}
      <FixosSozinhos usuarioId={ctx.userId} />
    </>
  );
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div id="app">
      <div className="header">
        <div className="header-left">
          <Suspense
            fallback={
              <>
                <div className="skeleton" style={{ height: 18, width: 140 }} />
                <div className="skeleton" style={{ height: 11, width: 90, marginTop: 8 }} />
              </>
            }
          >
            <Saudacao />
          </Suspense>
        </div>
        <div className="header-right">
          {/* Conta, convites e sair ficam dentro da página Conta: um botão só no cabeçalho. */}
          <BotaoDoCabecalho />
        </div>
      </div>

      <div className="content">{children}</div>

      {/* useSearchParams (período) pede Suspense; nas rotas dinâmicas daqui ele nunca chega a suspender. */}
      <Suspense fallback={null}>
        <TabBar />
      </Suspense>
    </div>
  );
}
