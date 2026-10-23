"use client";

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

  function irPara(novoMes: number, novoAno: number) {
    const params = new URLSearchParams(searchParams.toString());
    params.set("mes", String(novoMes));
    params.set("ano", String(novoAno));
    router.push(`${pathname}?${params.toString()}`);
  }

  function mudarMes(delta: number) {
    let novoMes = mes + delta;
    let novoAno = ano;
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
    <div className="mes-nav">
      <button type="button" aria-label="Mês anterior" onClick={() => mudarMes(-1)}>
        <ChevronLeft size={20} aria-hidden />
      </button>
      <span className="mes-nav-label" aria-live="polite">
        {MONTH_NAMES[mes - 1]} / {ano}
      </span>
      <button type="button" aria-label="Próximo mês" onClick={() => mudarMes(1)}>
        <ChevronRight size={20} aria-hidden />
      </button>
    </div>
  );
}
