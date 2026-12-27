export interface UploadTransfer {
  readonly body: FormData;
  readonly progress: (loaded: number, total: number | null) => void;
}

export interface AuthTransport {
  readonly login: (email: string, password: string, signal?: AbortSignal) => Promise<Response>;
  readonly refresh: (signal: AbortSignal, sessionId?: string) => Promise<Response>;
  readonly me: (token: string, signal: AbortSignal) => Promise<Response>;
  readonly send: (request: Request, upload?: UploadTransfer) => Promise<Response>;
}

export function httpAuthTransport(origin: string, fetchImplementation: typeof fetch): AuthTransport {
  return {
    login: (email, password, signal) =>
      fetchImplementation(`${origin}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
        signal: signal ?? null,
      }),
    refresh: (signal, sessionId) =>
      fetchImplementation(`${origin}/api/v1/auth/refresh`, {
        method: 'POST',
        signal,
        headers: sessionId === undefined ? {} : { 'X-OVC-Refresh-Session': sessionId },
      }),
    me: (token, signal) =>
      fetchImplementation(`${origin}/api/v1/users/me`, { headers: { Authorization: `Bearer ${token}` }, signal }),
    send: async (request, upload): Promise<Response> => {
      if (upload === undefined) return fetchImplementation(request);
      const { sendUpload } = await import('./uploadTransport.ts');
      return sendUpload(request, upload);
    },
  };
}
