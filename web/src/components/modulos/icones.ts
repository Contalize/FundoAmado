import { Calendar, FolderKanban, ListChecks, ShoppingCart, type LucideIcon } from "lucide-react";
import type { ModuloId } from "@/lib/modulos";

export const ICONE_DO_MODULO: Record<ModuloId, LucideIcon> = {
  planejar: Calendar,
  projetos: FolderKanban,
  tarefas: ListChecks,
  mercado: ShoppingCart,
};
