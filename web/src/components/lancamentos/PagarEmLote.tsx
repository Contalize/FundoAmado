"use client";

import { useTransition } from "react";
import { CheckCheck } from "lucide-react";
import { ConfirmButton } from "@/components/ConfirmButton";
import { marcarVariosComoPagos } from "@/app/(app)/lancamentos/actions";
import { avisar } from "@/lib/avisos";
import { fmtBRL } from "@/lib/format";

interface Props {
  ids: string[];
  total: number;
  // Texto do botão, já no plural certo ("Marcar as 5 atrasadas como pagas").
  rotulo: string;
}

// Confirma mostrando QUANTAS contas e QUANTO: é uma ação em massa sobre dinheiro.
export function PagarEmLote({ ids, total, rotulo }: Props) {
  const [pending, startTransition] = useTransition();
  return (
    <ConfirmButton
      message={`Marcar ${ids.length} contas, ${fmtBRL(total)}, como pagas hoje?`}
      onConfirm={() =>
        startTransition(async () => {
          const { error } = await marcarVariosComoPagos(ids);
          if (error) avisar(error);
        })
      }
      className="row-action-btn pago"
      disabled={pending}
    >
      <CheckCheck size={16} aria-hidden /> {rotulo}
    </ConfirmButton>
  );
}
