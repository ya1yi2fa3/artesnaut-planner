export function encodeChoice(value: unknown): string {
  return value === null || value === undefined ? "" : JSON.stringify(value);
}

export function decodeChoice(text: string): unknown {
  return text === "" ? null : JSON.parse(text);
}

export type NumberParse = { ok: true; value: number | null } | { ok: false };

const INTEGER_TEXT = /^-?[0-9]+$/;

const DECIMAL_TEXT = /^-?[0-9]+(\.[0-9]+)?$/;

export function parseNumberText(text: string, integer: boolean, limit: number | null): NumberParse {
  const trimmed = text.trim();
  if (trimmed === "") return { ok: true, value: null };
  if (!(integer ? INTEGER_TEXT : DECIMAL_TEXT).test(trimmed)) return { ok: false };
  const value = Number(trimmed);
  if (!Number.isFinite(value)) return { ok: false };
  const bound = limit ?? (integer ? Number.MAX_SAFE_INTEGER : null);
  if (bound !== null && Math.abs(value) > bound) return { ok: false };
  return { ok: true, value };
}

export function numberText(value: unknown): string {
  return typeof value === "number" ? String(value) : value === null || value === undefined ? "" : String(value);
}
