import { desfazerPagamentos } from "@/app/(app)/lancamentos/actions";
import { avisar } from "@/lib/avisos";
import { chamarAction } from "@/lib/chamar-action";
import type { PagamentoAnterior } from "@/lib/pagamento";

// Confirma o pagamento com um aviso de 7 s e "Desfazer", que devolve as contas a "A Pagar" com a data e o pagador de antes.
export function avisarPagamento(anteriores: PagamentoAnterior[], mensagem: string) {
  avisar(
    mensagem,
    anteriores.length === 0
      ? undefined
      : {
          rotulo: "Desfazer",
          aoTocar: async () => {
            const r = await chamarAction(() => desfazerPagamentos(anteriores));
            avisar(r.error ?? "Pagamento desfeito.");
          },
        },
  );
}
