"use client";

import { useOptimistic, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { MONTH_NAMES } from "@/lib/format";

interface Props {
  mes: number;
  ano: number;
}

export function MonthSelector({ mes, ano }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  // O mês novo aparece no mesmo toque (e o segundo toque rápido parte dele, não do mês antigo); enquanto a página
  // carrega, o rótulo fica esmaecido.
  const [visto, setVisto] = useOptimistic({ mes, ano });
  const [carregando, startTransition] = useTransition();

  function irPara(novoMes: number, novoAno: number) {
    const params = new URLSearchParams(searchParams.toString());
    params.set("mes", String(novoMes));
    params.set("ano", String(novoAno));
    startTransition(() => {
      setVisto({ mes: novoMes, ano: novoAno });
      router.push(`${pathname}?${params.toString()}`);
    });
  }

  function mudarMes(delta: number) {
    let novoMes = visto.mes + delta;
    let novoAno = visto.ano;
    if (novoMes < 1) {
      novoMes = 12;
      novoAno -= 1;
    } else if (novoMes > 12) {
      novoMes = 1;
      novoAno += 1;
    }
    irPara(novoMes, novoAno);
  }

  return (
    <div className="mes-nav" data-pending={carregando || undefined} aria-busy={carregando || undefined}>
      <button type="button" aria-label="Mês anterior" onClick={() => mudarMes(-1)}>
        <ChevronLeft size={20} aria-hidden />
      </button>
      <span className="mes-nav-label" aria-live="polite">
        {MONTH_NAMES[visto.mes - 1]} / {visto.ano}
      </span>
      <button type="button" aria-label="Próximo mês" onClick={() => mudarMes(1)}>
        <ChevronRight size={20} aria-hidden />
      </button>
    </div>
  );
}
