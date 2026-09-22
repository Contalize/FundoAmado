export function CampoEmail({ defaultValue }: { defaultValue?: string }) {
  return (
    <div className="form-group">
      <label className="form-label" htmlFor="email">
        E-mail
      </label>
      <input
        id="email"
        name="email"
        type="email"
        className="form-control"
        autoComplete="username"
        required
        defaultValue={defaultValue}
      />
    </div>
  );
}
