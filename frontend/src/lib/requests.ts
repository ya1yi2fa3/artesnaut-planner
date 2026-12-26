import { isPlainObject } from "./team.ts";

export function errorMessage(action: string, _status: number, body: unknown): string {
  const detail = isPlainObject(body) ? body.detail : body;
  const message = isPlainObject(detail) ? detail.message : detail;
  return action + "に失敗しました。" + (typeof message === "string" ? message : "設定を確認してください。");
}

export function networkErrorMessage(action: string): string {
  return action + "に失敗しました。ページを再読み込みしてください。";
}

export function timeoutMessage(action: string, timeoutMs: number): string {
  return `${action}を中止しました（${timeoutMs / 1000} 秒で完了しませんでした）。`;
}
