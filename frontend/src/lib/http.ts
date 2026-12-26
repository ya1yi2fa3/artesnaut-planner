import { errorMessage, networkErrorMessage, timeoutMessage } from "./requests.ts";

export const REQUEST_TIMEOUT_MS = 30000;

export type HttpResult<T> = { ok: true; status: number; data: T } | { ok: false; status: number | null; message: string };

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

async function readBody(response: Response): Promise<unknown> {
  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

type Exchange = { kind: "done"; response: Response; body: unknown } | { kind: "failed"; error: unknown } | { kind: "timeout" };

export async function requestJson<T>(
  fetchFn: FetchLike,
  path: string,
  action: string,
  init?: RequestInit,
  timeoutMs: number = REQUEST_TIMEOUT_MS
): Promise<HttpResult<T>> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<Exchange>((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      resolve({ kind: "timeout" });
    }, timeoutMs);
  });
  const work = (async (): Promise<Exchange> => {
    try {
      const response = await fetchFn(path, {
        ...init,
        signal: controller.signal,
        headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) }
      });
      return { kind: "done", response, body: await readBody(response) };
    } catch (error) {
      return { kind: "failed", error };
    }
  })();
  const outcome = await Promise.race([work, timeout]);
  clearTimeout(timer);
  if (outcome.kind === "timeout" || controller.signal.aborted) return { ok: false, status: null, message: timeoutMessage(action, timeoutMs) };
  if (outcome.kind === "failed") return { ok: false, status: null, message: networkErrorMessage(action) };
  const { response, body } = outcome;
  if (!response.ok) return { ok: false, status: response.status, message: errorMessage(action, response.status, body) };
  return { ok: true, status: response.status, data: body as T };
}

export function postJson<T>(fetchFn: FetchLike, path: string, action: string, payload: unknown, timeoutMs: number = REQUEST_TIMEOUT_MS): Promise<HttpResult<T>> {
  return requestJson<T>(fetchFn, path, action, { method: "POST", body: JSON.stringify(payload) }, timeoutMs);
}
