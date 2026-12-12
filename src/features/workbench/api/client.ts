export type Operation = 'catalog' | 'create' | 'update' | 'session' | 'logout';

export class ApiError extends Error {
  constructor(
    public code: string,
    message: string,
    public toolId?: string,
    public fields?: Record<string, string>,
    public status = 0,
    public retryAt = 0,
  ) {
    super(message);
  }
}

export const apiUrl = (path: string) =>
  `${(import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '')}/api/workbench/v1${path}`;

function cooldownScope(operation: Operation): Exclude<Operation, 'update'> {
  return operation === 'update' ? 'create' : operation;
}

const cooldowns = new Map<ReturnType<typeof cooldownScope>, number>();
const listeners = new Set<() => void>();

export const rateLimits = {
  until: (operation: Operation) => cooldowns.get(cooldownScope(operation)) ?? 0,

  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },

  clear() {
    cooldowns.clear();
    listeners.forEach((listener) => listener());
  },
};

export function retryDeadline(value: string | null, now = Date.now()) {
  if (
    value &&
    /^\d+$/.test(value) &&
    Number.isFinite(now + Number(value) * 1000)
  ) {
    return now + Math.max(1, Number(value)) * 1000;
  }

  const date = value ? Date.parse(value) : NaN;
  return Number.isFinite(date) && date > now ? date : now + 60000;
}

export async function request(
  operation: Operation,
  path: string,
  { body, csrfToken }: { body?: unknown; csrfToken?: string } = {},
): Promise<unknown> {
  const retryAt = rateLimits.until(operation);
  if (retryAt > Date.now()) {
    throw new ApiError(
      'rate_limited',
      'Please wait before retrying this operation.',
      undefined,
      undefined,
      429,
      retryAt,
    );
  }

  const method =
    operation === 'update'
      ? 'PUT'
      : operation === 'create' || operation === 'logout'
        ? 'POST'
        : 'GET';
  const mutation = method !== 'GET';
  if (mutation && !csrfToken) {
    throw new ApiError(
      'authentication_required',
      'Sign in as an approved contributor before continuing.',
      undefined,
      undefined,
      401,
    );
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);

  try {
    const response = await fetch(apiUrl(path), {
      method,
      signal: controller.signal,
      credentials: operation === 'catalog' ? 'omit' : 'include',
      cache: 'no-store',
      ...(mutation
        ? {
            headers: {
              ...(body !== undefined
                ? { 'Content-Type': 'application/json' }
                : {}),
              'X-CSRF-Token': csrfToken!,
            },
          }
        : {}),
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    if (operation === 'logout' && response.status === 204) {
      return undefined;
    }

    const data = await response.json().catch(() => null);

    if (!response.ok) {
      let retryAt = 0;

      if (response.status === 429) {
        retryAt = retryDeadline(response.headers.get('Retry-After'));
        cooldowns.set(cooldownScope(operation), retryAt);
        listeners.forEach((listener) => listener());
      }

      const error = data?.error;
      throw new ApiError(
        typeof error?.code === 'string' ? error.code : 'service_unavailable',
        typeof error?.message === 'string'
          ? error.message
          : 'The service is unavailable. Please retry.',
        typeof error?.toolId === 'string' ? error.toolId : undefined,
        undefined,
        response.status,
        retryAt,
      );
    }

    if (
      response.status !==
        (operation === 'create' ? 201 : operation === 'logout' ? 204 : 200) ||
      data === null
    ) {
      throw new ApiError(
        'invalid_response',
        operation === 'create'
          ? 'The submission could not be confirmed. It may have been saved; an explicit retry can find an existing entry.'
          : operation === 'update'
            ? 'The update could not be confirmed. It may have been saved. Refresh the catalog to check.'
            : operation === 'logout'
              ? 'Sign out could not be confirmed. Recheck the session before trying again.'
              : 'The service returned an invalid response. Please retry.',
      );
    }
    return data;
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }

    throw new ApiError(
      'network_error',
      operation === 'create'
        ? 'The request could not be confirmed. It may have been saved; retrying the same URL will find an existing entry.'
        : operation === 'update'
          ? 'The update could not be confirmed. It may have been saved. Refresh the catalog to check.'
          : operation === 'logout'
            ? 'Sign out could not be confirmed. Recheck the session before trying again.'
            : 'Could not reach the service. Check your connection and retry.',
    );
  } finally {
    clearTimeout(timeout);
  }
}
