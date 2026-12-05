import { contract, type EndpointBody, type EndpointKey, type EndpointParams, type EndpointQuery, type EndpointRes } from './contract';
import { ApiErrorBody, type ErrorCode } from './errors';

export class ApiError extends Error {
  readonly status: number;
  readonly code: ErrorCode;
  readonly details: Record<string, unknown> | undefined;
  readonly requestId: string | undefined;
  constructor(init: { status: number; code: ErrorCode; message: string; details?: Record<string, unknown>; requestId?: string }) {
    super(init.message);
    this.name = 'ApiError';
    this.status = init.status;
    this.code = init.code;
    this.details = init.details;
    this.requestId = init.requestId;
  }
}

export interface ApiClientOptions {
  /** API origin, e.g. 'http://localhost:8787' (paths already include '/v1'). */
  baseUrl: string;
  getToken?: () => Promise<string | null> | string | null;
  fetch?: typeof fetch;
  /** Sent as X-Branch-Id when it returns a value. */
  branchId?: () => string | null;
}

type Has<K extends EndpointKey, V> = [V] extends [undefined] ? false : true;

/** params required when the endpoint has them; body required unless it accepts undefined. */
export type CallInput<K extends EndpointKey> = (Has<K, EndpointParams<K>> extends true
  ? { params: EndpointParams<K> }
  : { params?: undefined }) &
  (Has<K, EndpointQuery<K>> extends true ? { query?: EndpointQuery<K> } : { query?: undefined }) &
  (Has<K, EndpointBody<K>> extends true
    ? undefined extends EndpointBody<K>
      ? { body?: EndpointBody<K> }
      : { body: EndpointBody<K> }
    : { body?: undefined }) & { signal?: AbortSignal };

type InputArgs<K extends EndpointKey> = {} extends CallInput<K> ? [input?: CallInput<K>] : [input: CallInput<K>];

export type ApiProxy = { [K in EndpointKey]: (...args: InputArgs<K>) => Promise<EndpointRes<K>> };
export type ApiClient = ApiProxy & {
  call<K extends EndpointKey>(key: K, ...args: InputArgs<K>): Promise<EndpointRes<K>>;
};

function encodeQuery(query: Record<string, unknown> | undefined): string {
  if (!query) return '';
  const usp = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v === undefined || v === null) continue;
    usp.set(k, Array.isArray(v) ? v.join(',') : String(v));
  }
  const s = usp.toString();
  return s ? `?${s}` : '';
}

export function buildPath(path: string, params: Record<string, unknown> | undefined): string {
  return path.replace(/:([A-Za-z0-9_]+)/g, (_m, name: string) => {
    const v = params?.[name];
    if (v === undefined || v === null) throw new Error(`Missing path param "${name}" for ${path}`);
    return encodeURIComponent(String(v));
  });
}

export function createApiClient(opts: ApiClientOptions): ApiClient {
  const base = opts.baseUrl.replace(/\/+$/, '');

  async function call<K extends EndpointKey>(key: K, input?: CallInput<K>): Promise<EndpointRes<K>> {
    const def = contract[key] as { method: string; path: string };
    const i = (input ?? {}) as { params?: Record<string, unknown>; query?: Record<string, unknown>; body?: unknown; signal?: AbortSignal };
    const url = base + buildPath(def.path, i.params) + encodeQuery(i.query);

    const headers: Record<string, string> = { Accept: 'application/json' };
    const token = opts.getToken ? await opts.getToken() : null;
    if (token) headers['Authorization'] = `Bearer ${token}`;
    const branchId = opts.branchId?.();
    if (branchId) headers['X-Branch-Id'] = branchId;
    let body: string | undefined;
    if (i.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(i.body);
    }

    const doFetch = opts.fetch ?? ((u: RequestInfo | URL, init?: RequestInit) => globalThis.fetch(u, init));
    const init: RequestInit = { method: def.method, headers };
    if (body !== undefined) init.body = body;
    if (i.signal) init.signal = i.signal;
    const res = await doFetch(url, init);
    const requestId = res.headers.get('X-Request-Id') ?? undefined;

    if (!res.ok) {
      let parsed: ReturnType<typeof ApiErrorBody.safeParse> | undefined;
      try {
        parsed = ApiErrorBody.safeParse(await res.json());
      } catch {
        parsed = undefined;
      }
      if (parsed?.success) {
        const e = parsed.data.error;
        throw new ApiError({ status: res.status, code: e.code, message: e.message, details: e.details, requestId });
      }
      throw new ApiError({ status: res.status, code: 'INTERNAL', message: res.statusText || `HTTP ${res.status}`, requestId });
    }
    if (res.status === 204) return undefined as EndpointRes<K>;
    const text = await res.text();
    return (text ? JSON.parse(text) : undefined) as EndpointRes<K>;
  }

  const proxy = new Proxy({} as ApiClient, {
    get(_t, prop) {
      if (prop === 'call') return call;
      if (typeof prop === 'string' && prop in contract) {
        return (input?: unknown) => call(prop as EndpointKey, input as never);
      }
      return undefined;
    },
  });
  return proxy;
}
