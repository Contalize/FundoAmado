export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`logo-mark ${className}`.trim()}>
      Fundo
      <span className="logo-slash" aria-hidden="true" />
    </span>
  );
}
