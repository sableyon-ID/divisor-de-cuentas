/** Genera un ID único para personas y productos. */
export function generateId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  // Respaldo para navegadores antiguos o contextos sin HTTPS
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}
