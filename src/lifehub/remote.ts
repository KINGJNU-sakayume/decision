/**
 * Decision ↔ Life Hub connection (OAuth 2.1 authorization code + PKCE; Decision is a public client identified by
 * public/lifehub-client.json). Life Hub returns to /lifehub/ (public/lifehub/index.html), which leaves the result in
 * sessionStorage and goes back to the app.
 *
 * One request helper per API because they fail differently:
 * - `api()` (inbox, receipts, refs): a 401 that survives one refresh, or a 403, drops the token.
 * - `scopedRequest()` (device sync, board upload): a 403 with `error="insufficient_scope"` KEEPS the token (the inbox
 *   still works with it) and reports which permission is missing.
 * Never put a token or a response body into an error message.
 */
export const LIFEHUB_ORIGIN = 'https://life-hub-api.213303.workers.dev';
export const APP_URL = 'https://kingjnu-sakayume.github.io/decision/';
export const CALLBACK_URL = APP_URL + 'lifehub/';
export const CLIENT_ID = APP_URL + 'lifehub-client.json';
export const RESOURCE = LIFEHUB_ORIGIN + '/decision';
export const INBOX_SCOPE = 'decision:inbox';
export const SYNC_SCOPE = 'decision:sync';
export const BOARD_SCOPE = 'decision:board';
export const SCOPE = `${INBOX_SCOPE} ${SYNC_SCOPE} ${BOARD_SCOPE}`;
export const API = LIFEHUB_ORIGIN + '/decision/v1';
/** Written by public/lifehub/index.html. */
export const CALLBACK_KEY = 'decision.lifehub.callback.v1';
const TOKENS_KEY = 'decision.lifehub.tokens.v1';
const PENDING_AUTH_KEY = 'decision.lifehub.pending-auth.v1';
const AUTH_MAX_AGE_MS = 10 * 60 * 1000;
const TIMEOUT_MS = 30_000;

export type KV = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
export interface Deps {
  fetch: typeof fetch;
  storage: KV;
  session: KV;
  now: () => number;
  random: (bytes: number) => Uint8Array;
  sha256: (data: Uint8Array) => Promise<Uint8Array>;
}
export function browserDeps(): Deps {
  return {
    fetch: (input, init) => fetch(input, init),
    storage: localStorage,
    session: sessionStorage,
    now: () => Date.now(),
    random: (n) => crypto.getRandomValues(new Uint8Array(n)),
    sha256: async (d) => new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(d))),
  };
}

export type LifeHubErrorKind = 'not_connected' | 'denied' | 'state' | 'network' | 'server' | 'no_sync_scope' | 'no_board_scope';
export class LifeHubError extends Error {
  constructor(
    public kind: LifeHubErrorKind,
    message: string,
  ) {
    super(message);
    this.name = 'LifeHubError';
  }
}

interface Tokens { access_token: string; access_expires_at: number; refresh_token: string; scope?: string }
interface PendingAuth { state: string; verifier: string; created_at: number }

export function readJson<T>(store: KV, key: string): T | null {
  try {
    const raw = store.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
export const b64url = (bytes: Uint8Array) => {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
export const hex = (bytes: Uint8Array) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');

/** Life Hub accepts only the deployed address as a callback, so connecting is offered only there. */
export function connectAvailable(loc: { origin: string; pathname: string }): boolean {
  const app = new URL(APP_URL);
  return loc.origin === app.origin && loc.pathname.startsWith(app.pathname);
}
export const isConnected = (deps: Pick<Deps, 'storage'>) => typeof readJson<Tokens>(deps.storage, TOKENS_KEY)?.refresh_token === 'string';
/** The scopes the stored token is known to carry, or null when unknown. */
export function grantedScopes(deps: Pick<Deps, 'storage'>): string[] | null {
  const scope = readJson<Tokens>(deps.storage, TOKENS_KEY)?.scope;
  return typeof scope === 'string' ? scope.split(/\s+/).filter(Boolean) : null;
}
/** False only when the token is known to lack the scope; an unknown grant is tried (a 403 then tells). */
export const mayHaveScope = (deps: Pick<Deps, 'storage'>, scope: string) => grantedScopes(deps)?.includes(scope) ?? true;

export async function beginConnect(deps: Deps): Promise<string> {
  const verifier = b64url(deps.random(32));
  const state = b64url(deps.random(16));
  const challenge = b64url(await deps.sha256(new TextEncoder().encode(verifier)));
  deps.session.setItem(PENDING_AUTH_KEY, JSON.stringify({ state, verifier, created_at: deps.now() } satisfies PendingAuth));
  const q = new URLSearchParams({
    response_type: 'code', client_id: CLIENT_ID, redirect_uri: CALLBACK_URL, scope: SCOPE, state,
    code_challenge: challenge, code_challenge_method: 'S256', resource: RESOURCE,
  });
  return LIFEHUB_ORIGIN + '/authorize?' + q.toString();
}

const networkError = () => new LifeHubError('network', 'Life Hub에 연결할 수 없어요. 네트워크를 확인해 주세요.');

async function tokenRequest(deps: Deps, params: Record<string, string>): Promise<Tokens> {
  let response: Response;
  try {
    response = await deps.fetch(LIFEHUB_ORIGIN + '/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: CLIENT_ID, ...params }).toString(),
    });
  } catch {
    throw networkError();
  }
  const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    if (body.error === 'invalid_grant') {
      deps.storage.removeItem(TOKENS_KEY);
      throw new LifeHubError('not_connected', 'Life Hub 연결이 만료됐어요. 다시 연결해 주세요.');
    }
    throw new LifeHubError('server', `Life Hub 인증 서버 오류 (${response.status})`);
  }
  if (typeof body.access_token !== 'string' || typeof body.refresh_token !== 'string' || String(body.token_type).toLowerCase() !== 'bearer')
    throw new LifeHubError('server', 'Life Hub 응답 형식이 올바르지 않아요.');
  // A refresh without `scope` keeps what the grant was known to carry.
  const previous = params.grant_type === 'refresh_token' ? readJson<Tokens>(deps.storage, TOKENS_KEY)?.scope : undefined;
  const scope = typeof body.scope === 'string' ? body.scope : previous;
  const tokens: Tokens = {
    access_token: body.access_token,
    refresh_token: body.refresh_token,
    access_expires_at: deps.now() + (typeof body.expires_in === 'number' ? body.expires_in : 300) * 1000,
    ...(scope === undefined ? {} : { scope }),
  };
  deps.storage.setItem(TOKENS_KEY, JSON.stringify(tokens));
  return tokens;
}

/** Finish a sign-in whose result the callback page left in this tab. False when there is none. */
export async function completeStoredCallback(deps: Deps): Promise<boolean> {
  const search = deps.session.getItem(CALLBACK_KEY);
  if (search === null) return false;
  deps.session.removeItem(CALLBACK_KEY);
  const q = new URLSearchParams(search);
  const pending = readJson<PendingAuth>(deps.session, PENDING_AUTH_KEY);
  deps.session.removeItem(PENDING_AUTH_KEY);
  if (!pending || q.get('state') !== pending.state || deps.now() - pending.created_at > AUTH_MAX_AGE_MS)
    throw new LifeHubError('state', '연결 요청이 만료됐거나 이 브라우저에서 시작되지 않았어요. 다시 연결해 주세요.');
  if (q.has('iss') && q.get('iss') !== LIFEHUB_ORIGIN) throw new LifeHubError('state', '다른 서버의 응답이라 연결하지 않았어요.');
  if (q.has('error')) throw new LifeHubError('denied', q.get('error') === 'access_denied' ? 'Life Hub 연결을 거절했어요.' : 'Life Hub 연결에 실패했어요.');
  const code = q.get('code');
  if (!code) throw new LifeHubError('state', '인증 코드가 없어요.');
  await tokenRequest(deps, { grant_type: 'authorization_code', code, redirect_uri: CALLBACK_URL, code_verifier: pending.verifier, resource: RESOURCE });
  return true;
}

/** One refresh at a time per page: a refresh token is single-use, so two parallel refreshes would lose the grant. */
let refreshing: Promise<Tokens> | null = null;
async function accessToken(deps: Deps, force = false): Promise<string> {
  const tokens = readJson<Tokens>(deps.storage, TOKENS_KEY);
  if (!tokens?.refresh_token) throw new LifeHubError('not_connected', 'Life Hub에 연결되어 있지 않아요.');
  if (!force && tokens.access_expires_at - 60_000 > deps.now()) return tokens.access_token;
  refreshing ??= tokenRequest(deps, { grant_type: 'refresh_token', refresh_token: tokens.refresh_token }).finally(() => { refreshing = null; });
  return (await refreshing).access_token;
}

const timeout = () => (typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal ? AbortSignal.timeout(TIMEOUT_MS) : undefined);

async function authorized(deps: Deps, url: string, init: RequestInit & { headers?: Record<string, string> }): Promise<Response> {
  const send = async (token: string) => {
    try {
      return await deps.fetch(url, { ...init, headers: { Authorization: 'Bearer ' + token, ...init.headers }, signal: timeout() });
    } catch {
      throw networkError();
    }
  };
  let response = await send(await accessToken(deps));
  if (response.status === 401) response = await send(await accessToken(deps, true));
  return response;
}
const dropped = (deps: Deps) => {
  deps.storage.removeItem(TOKENS_KEY);
  return new LifeHubError('not_connected', 'Life Hub 연결이 더 이상 유효하지 않아요. 다시 연결해 주세요.');
};

/** Inbox, receipts, rejections and refs. */
export async function api(deps: Deps, method: 'GET' | 'POST' | 'PUT', path: string, body?: unknown): Promise<Response> {
  const response = await authorized(deps, API + path, {
    method,
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (response.status === 401 || response.status === 403) throw dropped(deps);
  return response;
}

/** Device sync (`/sync…`) and the board upload (`/board`): a missing permission keeps the token. */
export async function scopedRequest(
  deps: Deps,
  kind: 'sync' | 'board',
  method: 'GET' | 'PUT',
  path: string,
  options: { body?: string; headers?: Record<string, string> } = {},
): Promise<Response> {
  const response = await authorized(deps, API + path, {
    method,
    headers: { ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }), ...options.headers },
    ...(options.body === undefined ? {} : { body: options.body }),
  });
  if (response.status === 403 && /error="?insufficient_scope"?/i.test(response.headers.get('WWW-Authenticate') ?? ''))
    throw kind === 'sync'
      ? new LifeHubError('no_sync_scope', '이 연결에는 동기화 권한이 없어요. Life Hub에 다시 연결해 주세요.')
      : new LifeHubError('no_board_scope', '보드에 올리려면 Life Hub에 다시 연결해 주세요.');
  if (response.status === 401 || response.status === 403) throw dropped(deps);
  return response;
}

export function disconnect(deps: Deps): void {
  const tokens = readJson<Tokens>(deps.storage, TOKENS_KEY);
  deps.storage.removeItem(TOKENS_KEY);
  if (tokens?.refresh_token)
    void deps.fetch(LIFEHUB_ORIGIN + '/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token: tokens.refresh_token, token_type_hint: 'refresh_token', client_id: CLIENT_ID }).toString(),
    }).catch(() => undefined);
}
