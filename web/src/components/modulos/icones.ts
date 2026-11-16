import { Calendar, FolderKanban, Heart, Home, ListChecks, PawPrint, ShoppingCart, type LucideIcon } from "lucide-react";
import type { ModuloId } from "@/lib/modulos";

export const ICONE_DO_MODULO: Record<ModuloId, LucideIcon> = {
  planejar: Calendar,
  projetos: FolderKanban,
  tarefas: ListChecks,
  mercado: ShoppingCart,
  casa: Home,
  casal: Heart,
  pets: PawPrint,
};
