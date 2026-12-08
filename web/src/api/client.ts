import type { ApiResponse, PaginationMeta } from '@shared/types';

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let unauthorizedHandler: (() => void) | null = null;

export function setUnauthorizedHandler(fn: () => void): void {
  unauthorizedHandler = fn;
}

export interface RequestResult<T> {
  data: T;
  meta?: PaginationMeta;
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    body?: unknown;
    query?: Record<string, string | number | boolean | undefined>;
    skipAuthRedirect?: boolean;
  } = {},
): Promise<RequestResult<T>> {
  let url = path;
  if (options.query) {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(options.query)) {
      if (v !== undefined && v !== '' && v !== false) {
        params.set(k, v === true ? '1' : String(v));
      }
    }
    const qs = params.toString();
    if (qs) url += `?${qs}`;
  }

  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  let res: Response;
  try {
    res = await fetch(url, {
      method: options.method ?? 'GET',
      credentials: 'same-origin',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new ApiClientError(0, 'NETWORK_ERROR', '网络连接失败，请检查服务是否在线');
  }

  let json: ApiResponse<T> | null = null;
  try {
    json = (await res.json()) as ApiResponse<T>;
  } catch {
    throw new ApiClientError(res.status, 'BAD_RESPONSE', `服务端返回异常（HTTP ${res.status}）`);
  }

  if (res.status === 401 && !options.skipAuthRedirect && unauthorizedHandler) {
    unauthorizedHandler();
  }

  if (!res.ok || !json.ok) {
    const err = !json.ok
      ? json.error
      : { code: 'REQUEST_FAILED', message: `请求失败（HTTP ${res.status}）` };
    throw new ApiClientError(res.status, err.code, err.message, err.details);
  }

  return { data: json.data, meta: json.meta };
}
