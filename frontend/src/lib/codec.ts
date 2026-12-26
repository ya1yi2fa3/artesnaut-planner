import { isPlainObject, readTeam } from "./team.ts";
import type { TeamRead } from "./team.ts";
import type { Team } from "./types.ts";

export const EXPORT_VERSION = 2;

export const MAX_INPUT_CHARS = 2 * 1024 * 1024;

export const MAX_INFLATED_BYTES = 1024 * 1024;

export class CodecError extends Error {}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlToBytes(value: string): Uint8Array {
  const normalized = value.trim().replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), "=");
  const binary = atob(padded);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function deflate(text: string): Promise<Uint8Array> {
  const stream = new Blob([new TextEncoder().encode(text)]).stream().pipeThrough(new CompressionStream("deflate"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

class TooLargeError extends Error {}

async function inflate(bytes: Uint8Array): Promise<string> {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  const reader = new Blob([buffer]).stream().pipeThrough(new DecompressionStream("deflate")).getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_INFLATED_BYTES) {
      await reader.cancel();
      throw new TooLargeError();
    }
    chunks.push(value);
  }
  const joined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    joined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(joined);
}

export async function encodeExport(team: Team): Promise<string> {
  const text = JSON.stringify({ version: EXPORT_VERSION, team });
  if (new TextEncoder().encode(text).length > MAX_INFLATED_BYTES) {
    throw new CodecError("編成が読み込み可能なサイズを超えています。");
  }
  return bytesToBase64Url(await deflate(text));
}

export async function decodeExport(value: string): Promise<TeamRead> {
  if (value.trim() === "") throw new CodecError("Import する文字列が空です。");
  if (value.length > MAX_INPUT_CHARS) throw new CodecError(`Import 文字列が長すぎます（${MAX_INPUT_CHARS} 文字まで）。読み込んでいません。`);
  let parsed: unknown;
  try {
    parsed = JSON.parse(await inflate(base64UrlToBytes(value)));
  } catch (error) {
    if (error instanceof TooLargeError) throw new CodecError(`Import 文字列を展開すると ${MAX_INFLATED_BYTES} バイトを超えます。展開を途中で止め、読み込んでいません。`);
    throw new CodecError("Import 文字列を読み取れません（base64url + deflate の JSON ではありません）。");
  }
  if (!isPlainObject(parsed)) throw new CodecError("Import 文字列の中身が JSON オブジェクトではありません。");
  if (parsed.version !== EXPORT_VERSION) {
    const old = parsed.version === 1 || "build" in parsed;
    throw new CodecError(
      old
        ? "これは旧形式（version 1）の Export 文字列です。v2 には変換できないので、キャラクターを作り直してください。"
        : `対応していない Export 文字列です（version ${JSON.stringify(parsed.version ?? null)}）。version 2 の文字列だけ読み込めます。キャラクターを作り直してください。`
    );
  }
  try {
    return readTeam(parsed.team);
  } catch (error) {
    throw new CodecError(`Import 文字列のチームが不正です: ${error instanceof Error ? error.message : String(error)}`);
  }
}
