// URL guards: logo = https and server-relative; support link = absolute https.

// https or server-relative. Block other schemes and protocol-relative (//host).
export function isSafeImageUrl(url: string | undefined): boolean {
  if (!url) {
    return false;
  }
  const trimmed: string = url.trim();
  if (/^https:\/\//i.test(trimmed)) {
    return true;
  }
  return /^\/(?!\/)/.test(trimmed);
}

// Absolute https only.
export function isValidSupportLink(url: string | undefined): boolean {
  if (!url) {
    return false;
  }
  return /^https:\/\//i.test(url.trim());
}
