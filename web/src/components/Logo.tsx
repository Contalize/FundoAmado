import Image from "next/image";

// Logotipo FundoAmado (public/marca/fundoamado.png: rosé e grafite, fundo transparente, para superfícies claras).
export function Logo({ className = "" }: { className?: string }) {
  return (
    <Image
      src="/marca/fundoamado.png"
      alt="FundoAmado"
      width={598}
      height={80}
      priority
      className={`logo-img ${className}`.trim()}
    />
  );
}
