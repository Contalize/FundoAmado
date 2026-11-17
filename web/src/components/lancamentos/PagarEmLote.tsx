"use client";

import { useTransition } from "react";
import { CheckCheck } from "lucide-react";
import { ConfirmButton } from "@/components/ConfirmButton";
import { marcarVariosComoPagos } from "@/app/(app)/lancamentos/actions";
import { avisar } from "@/lib/avisos";
import { chamarAction } from "@/lib/chamar-action";
import { avisarPagamento } from "@/lib/pagamento-cliente";
import { fmtBRL } from "@/lib/format";

interface Props {
  ids: string[];
  total: number;
  // Texto do botão, já no plural certo ("Marcar as 5 atrasadas como pagas").
  rotulo: string;
  // Receitas: a confirmação e o aviso falam em "recebidas".
  receita?: boolean;
}

// Confirma mostrando QUANTAS contas e QUANTO: é uma ação em massa sobre dinheiro.
export function PagarEmLote({ ids, total, rotulo, receita }: Props) {
  const [pending, startTransition] = useTransition();
  const feito = receita ? "recebidas" : "pagas";
  return (
    <ConfirmButton
      message={`Marcar ${ids.length} contas, ${fmtBRL(total)}, como ${feito} hoje?`}
      onConfirm={() =>
        startTransition(async () => {
          const resultado = await chamarAction(() => marcarVariosComoPagos(ids));
          const n = "anteriores" in resultado ? (resultado.anteriores?.length ?? 0) : 0;
          // Falha no meio do lote: o que já foi pago pode ser desfeito.
          if (resultado.error && n > 0 && "anteriores" in resultado && resultado.anteriores) {
            avisarPagamento(resultado.anteriores, `${resultado.error} ${n} já foram ${feito}.`);
          } else if (resultado.error) avisar(resultado.error);
          else if ("anteriores" in resultado && resultado.anteriores) {
            avisarPagamento(resultado.anteriores, n === 1 ? `1 conta marcada como ${receita ? "recebida" : "paga"}.` : `${n} contas marcadas como ${feito}.`);
          }
        })
      }
      className="row-action-btn pago"
      disabled={pending}
      neutro
    >
      <CheckCheck size={16} aria-hidden /> {rotulo}
    </ConfirmButton>
  );
}
