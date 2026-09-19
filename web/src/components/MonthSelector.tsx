"use client";

import { usePathname, useRouter } from "next/navigation";
import { MONTH_NAMES } from "@/lib/format";

interface Props {
  mes: number;
  ano: number;
}

export function MonthSelector({ mes, ano }: Props) {
  const router = useRouter();
  const pathname = usePathname();

  function irPara(novoMes: number, novoAno: number) {
    router.push(`${pathname}?mes=${novoMes}&ano=${novoAno}`);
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
    <div className="filter-bar">
      <button type="button" className="filter-bar-btn" onClick={() => mudarMes(-1)}>
        ← Anterior
      </button>
      <span className="filter-bar-label">
        {MONTH_NAMES[mes - 1]} / {ano}
      </span>
      <button type="button" className="filter-bar-btn" onClick={() => mudarMes(1)}>
        Próximo →
      </button>
    </div>
  );
}
