export function ErrorMessages({ errors }: { errors: string[] }) {
  if (errors.length === 0) return null;
  return (
    <ul className="error-messages">
      {errors.map((error) => (
        <li key={error}>{error}</li>
      ))}
    </ul>
  );
}
