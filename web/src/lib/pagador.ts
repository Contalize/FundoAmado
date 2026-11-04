// Pagador a gravar a partir do formulário (0020). undefined = não mexer (edição sem o campo).
// Só despesa do casal tem pagador: o banco recusa em linha individual, e receita não entra na divisão.
// Ao criar, o padrão é quem está lançando: um campo a menos para preencher (Ψ1).
export function resolverPagador(args: {
  campo: FormDataEntryValue | null; // formData.get("pago_por"); null = campo ausente
  respType: "casal" | "member";
  tipo: string; // "Despesa" | "Receita" | ...
  membros: { id: string }[]; // ctx.members
  padrao: string | null | undefined; // ao criar: ctx.memberId; ao editar: undefined
}): { ok: true; valor: string | null | undefined } | { ok: false; erro: string } {
  const { campo, respType, tipo, membros, padrao } = args;
  if (respType !== "casal" || tipo !== "Despesa") return { ok: true, valor: null };
  if (campo === null) return { ok: true, valor: padrao };
  if (campo === "") return { ok: true, valor: null };
  // Arquivo (File) no lugar do texto também cai aqui: não é id de ninguém.
  if (typeof campo !== "string" || !membros.some((m) => m.id === campo)) {
    return { ok: false, erro: "Quem pagou não é da família." };
  }
  return { ok: true, valor: campo };
}
