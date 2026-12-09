export class ApiClientError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: Record<string, unknown>
  ) {
    super(message);
    this.name = 'ApiClientError';
  }
}

let csrfTokenInMemory: string | null = null;

export function setCsrfToken(token: string | null): void {
  csrfTokenInMemory = token;
}

export function getCsrfToken(): string | null {
  return csrfTokenInMemory;
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
    body?: unknown;
    csrfToken?: string | null;
  } = {}
): Promise<T> {
  const method = options.method || 'GET';
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const effectiveCsrf = options.csrfToken !== undefined ? options.csrfToken : csrfTokenInMemory;
  if (method !== 'GET' && effectiveCsrf) {
    headers['X-CSRF-Token'] = effectiveCsrf;
  }

  const res = await fetch(path, {
    method,
    headers,
    credentials: 'include',
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : null;

  if (!res.ok) {
    const errObj = data?.error || {};
    throw new ApiClientError(
      res.status,
      errObj.code || 'REQUEST_FAILED',
      errObj.message || `Request failed with status ${res.status}`,
      errObj
    );
  }

  return data as T;
}

export async function apiUpload<T>(
  path: string,
  formData: FormData,
  csrfToken?: string | null
): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  const effectiveCsrf = csrfToken !== undefined ? csrfToken : csrfTokenInMemory;
  if (effectiveCsrf) {
    headers['X-CSRF-Token'] = effectiveCsrf;
  }

  const res = await fetch(path, {
    method: 'POST',
    headers,
    credentials: 'include',
    body: formData,
  });

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : null;

  if (!res.ok) {
    const errObj = data?.error || {};
    throw new ApiClientError(
      res.status,
      errObj.code || 'UPLOAD_FAILED',
      errObj.message || `Upload failed with status ${res.status}`,
      errObj
    );
  }

  return data as T;
}

