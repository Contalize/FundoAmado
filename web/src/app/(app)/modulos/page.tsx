import type { Metadata } from "next";
import { exigirHousehold } from "@/lib/household";
import { createClient } from "@/lib/supabase/server";
import { TODOS_OS_MODULOS, modulosEscolhidos } from "@/lib/modulos";
import { PageHead } from "@/components/PageHead";
import { EscolherModulos } from "./EscolherModulos";

export const metadata: Metadata = { title: "Módulos" };

export default async function ModulosPage({ searchParams }: { searchParams: Promise<{ voltar?: string }> }) {
  // Sem família ainda, o onboarding vem antes (ele volta para cá pelo proxy depois de criar a família).
  await exigirHousehold();
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const escolhidos = modulosEscolhidos(data?.claims.user_metadata);
  const { voltar } = await searchParams;

  return (
    <>
      <PageHead titulo={escolhidos === null ? "O que você quer organizar?" : "Escolher módulos"} />
      <EscolherModulos
        marcados={escolhidos ?? TODOS_OS_MODULOS}
        primeiraVez={escolhidos === null}
        voltar={voltar === "mais" ? "mais" : "inicio"}
      />
    </>
  );
}
