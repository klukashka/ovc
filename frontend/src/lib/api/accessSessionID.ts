export function accessSessionID(token: string | null): string | null {
  const payload = token?.split('.')[1];
  if (payload === undefined || payload.length > 2048) return null;
  try {
    const claims: unknown = JSON.parse(atob(payload.replaceAll('-', '+').replaceAll('_', '/')));
    return typeof claims === 'object' &&
      claims !== null &&
      'sid' in claims &&
      typeof claims.sid === 'string' &&
      /^[0-9a-f]{32}$/u.test(claims.sid)
      ? claims.sid
      : null;
  } catch {
    return null;
  }
}
