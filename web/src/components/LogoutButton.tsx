import { LogOut } from "lucide-react";
import { sair } from "@/lib/sessao";

export function LogoutButton() {
  return (
    <form action={sair}>
      <button type="submit" className="row-action-btn">
        <LogOut size={16} aria-hidden /> Sair da conta
      </button>
    </form>
  );
}
