import { isPlainObject } from "./team.ts";

const sources = {
  jp: ["CharacterBuilds", "日本"],
  global: ["CharacterBuildsGlobal", "グローバル"],
  cn: ["CharacterBuildsChina", "中国"]
} as const;
export type Server = keyof typeof sources | "auto";
const fields = [
  "status", "raceId", "jobId", "subJobIds", "nickNamePrefixId", "nickNameSuffixId",
  "skillIds", "items", "exp", "jobExp", "subJobExps", "raceLearnedLevelSkills", "mainJobLevelSkills",
  "subJobLevelSkills", "skinLearnedLevelSkills"
];
const maxBytes = 2 * 1024 * 1024;
const invalid = "ゲームの共有リンク、ビルド事典の個別 URL、または BD ID を入力してください。";

export function buildId(input: string): string {
  const value = input.trim();
  const valid = /^[A-Za-z0-9]{1,64}$/;
  if (valid.test(value)) return value;
  const match = /^https?:\/\/(?:www\.)?artesnaut\.com(\/[^?#]*)\?([^#]*)/i.exec(value);
  if (!match || value.length > 2048 || /[\s\p{C}]/u.test(value) ||
      !["/app/build", "/wiki/builds/", "/wiki/builds"].includes(match[1])) throw new Error(invalid);
  const ids = new URLSearchParams("?" + match[2]).getAll("id");
  if (ids.length !== 1 || !valid.test(ids[0])) throw new Error(invalid);
  return ids[0];
}

async function readDocument(response: Response) {
  if (!response.body) throw new Error();
  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0, text = "";
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.length;
      if (size > maxBytes) throw new Error();
      text += decoder.decode(chunk.value, { stream: true });
    }
    return JSON.parse(text + decoder.decode()) as unknown;
  } finally {
    await reader.cancel().catch(() => {});
  }
}

async function publicFields(url: URL, signal: AbortSignal, request: typeof fetch) {
  let doc: unknown;
  const controller = new AbortController();
  const abort = () => controller.abort();
  const timer = setTimeout(abort, 10000);
  signal.addEventListener("abort", abort);
  try {
    if (signal.aborted) throw new Error();
    const response = await request(url.href, {
      credentials: "omit", redirect: "error", referrerPolicy: "no-referrer", cache: "no-store",
      signal: controller.signal
    });
    if (response.status === 403 || response.status === 404) return null;
    if (response.status !== 200) throw new Error();
    doc = await readDocument(response);
  } catch {
    if (signal.aborted) throw new Error("読み込みを中止しました。");
    throw new Error("公開 BD を取得できませんでした。通信状況を確認して再試行してください。");
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", abort);
  }
  const data = isPlainObject(doc) ? doc.fields : null;
  if (!isPlainObject(data) || !isPlainObject(data.status) || data.status.integerValue !== "2" ||
      Object.keys(data.status).length !== 1) throw new Error("公開状態を確認できない BD は読み込めません。");
  return data;
}

export async function fetchBuild(input: string, server: Server, signal: AbortSignal, request = fetch) {
  const id = buildId(input);
  if (server !== "auto" && !Object.hasOwn(sources, server)) throw new Error(invalid);
  const candidates = server === "auto" ? Object.values(sources) : [sources[server]];
  for (const [collection, label] of candidates) {
    const url = new URL("https://firestore.googleapis.com/v1/projects/artesnaut-2acd0/databases/(default)/documents/" + collection + "/" + id);
    url.searchParams.append("mask.fieldPaths", "status");
    if (!await publicFields(url, signal, request)) continue;
    for (const field of fields) if (field !== "status") url.searchParams.append("mask.fieldPaths", field);
    const data = await publicFields(url, signal, request);
    if (!data) break;
    return { server: label, fields: Object.fromEntries(fields.filter(k => Object.hasOwn(data, k)).map(k => [k, data[k]])) };
  }
  throw new Error("公開 BD が見つかりません。ID とサーバーをご確認ください。");
}
