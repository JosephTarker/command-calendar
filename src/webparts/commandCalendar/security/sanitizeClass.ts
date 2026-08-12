// Reduce a field value to a valid CSS identifier: [A-Za-z0-9_], leading digit prefixed
export function sanitizeClassToken(value: string | undefined): string {
  if (value === undefined || value === null) {
    return '';
  }
  const cleaned: string = String(value).replace(/[^A-Za-z0-9_]/g, '');
  if (cleaned === '') {
    return '';
  }
  return /^[0-9]/.test(cleaned) ? `v${cleaned}` : cleaned;
}
