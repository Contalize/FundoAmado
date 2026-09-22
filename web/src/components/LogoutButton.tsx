import { sair } from "@/lib/sessao";

export function LogoutButton() {
  return (
    <form action={sair}>
      <button type="submit" className="btn-logout">
        Sair
      </button>
    </form>
  );
}
