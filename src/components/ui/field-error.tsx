export function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? (
    <span id={id} className="text-sm text-destructive" role="alert">
      {message}
    </span>
  ) : null
}
