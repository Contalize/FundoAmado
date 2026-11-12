import { restaurarLancamento } from "@/app/(app)/lancamentos/actions";
import { avisar } from "@/lib/avisos";
import { chamarAction } from "@/lib/chamar-action";

// Depois de excluir: aviso de 7 s com "Desfazer", que devolve a linha guardada na auditoria. O comprovante anexado
// não volta (o arquivo já foi apagado), e o aviso diz isso antes de a pessoa precisar descobrir.
export function avisarExclusao(auditoriaId: number, comAnexo: boolean) {
  avisar(comAnexo ? "Lançamento excluído. O comprovante anexado não volta." : "Lançamento excluído.", {
    rotulo: "Desfazer",
    aoTocar: async () => {
      const r = await chamarAction(() => restaurarLancamento(auditoriaId));
      avisar(r.error ?? "Lançamento restaurado.");
    },
  });
}
