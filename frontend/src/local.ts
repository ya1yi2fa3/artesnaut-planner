import { files } from "./generated/files.ts";
import type { Catalog, Scenario } from "./calc/catalog.ts";
import type { FetchLike } from "./lib/http.ts";
import { panels } from "./calc/stats.ts";
import { strike, reactions, summon } from "./calc/damage.ts";
import { readTeam } from "./lib/team.ts";

const cache = new Map<string, Promise<Catalog>>();

export async function load(version: string): Promise<Catalog> {
  if (!Object.hasOwn(files, version)) throw new Error();
  const current = cache.get(version);
  if (current) return current;
  const pending = fetch(files[version], { credentials: "omit" }).then(async response => {
    if (!response.ok) throw new Error();
    const data: Catalog = await response.json();
    if (data.menu.game_version !== version) throw new Error();
    return data;
  });
  cache.set(version, pending);
  try {
    return await pending;
  } catch (error) {
    cache.delete(version);
    throw error;
  }
}

function reject(detail: string, status = 422) {
  return Response.json({ detail }, { status });
}

// Only versioned assets cross the network. All editor requests stay in this tab.
export const localFetch: FetchLike = async (input, init) => {
  const url = new URL(input, "https://local.invalid");
  const body = typeof init?.body === "string" ? JSON.parse(init.body) : null;
  const path = url.pathname;
  const card = path === "/api/v2/cards/preview";
  const inputTeam = card ? body : body?.team;
  const version = body ? inputTeam?.game_version : url.searchParams.get("game_version") ?? Object.keys(files)[0];
  if (typeof version !== "string" || !Object.hasOwn(files, version)) return reject("対応していないバージョンです。");
  let c: Catalog;
  try {
    c = await load(version);
  } catch {
    return reject("データを読み込めませんでした。再読み込みしてください。", 503);
  }
  init?.signal?.throwIfAborted();
  if (!body) {
    switch (path) {
      case "/api/v2/menu": return Response.json(c.menu);
      case "/api/v2/menu/items": return Response.json({ game_version: version, items: c.items });
      case "/api/v2/menu/skills": return Response.json({ game_version: version, skills: c.skills });
      case "/api/v2/guide": return Response.json(c.guide);
      case "/api/v2/battle/options":
        return Response.json({ game_version: version, difficulties: c.difficulties,
          monsters: c.enemies.map(({ id, name }) => ({ id, name })) });
      default: return reject("未対応の操作です。", 404);
    }
  }
  try {
    const team = readTeam(inputTeam).team;
    const members = panels(c, team);
    if (card) return Response.json({ game_version: version, members });
    const req = body as Scenario;
    const p = members[req.member_index];
    if (!Number.isInteger(req.member_index) || !p || !c.difficulties.includes(req.difficulty)
      || !c.enemies.some(e => e.id === req.monster)) return reject("試算対象を選択してください。");
    if (req.summon) {
      const { source_id, monster_id, magic } = req.summon;
      const choice = c.skills.find(s => s.id === source_id)?.summons?.some(m => m.monster_id === monster_id);
      if (!choice || !p.skills_on?.some(s => s.id === source_id) ||
          (magic !== undefined && (!Number.isSafeInteger(magic) || magic <= 0))) return reject("召喚条件を確認してください。");
    }
    switch (path) {
      case "/api/v2/battle/strike": {
        if (!Number.isInteger(req.skill_id) || !Object.hasOwn(c.actions, req.skill_id)) return reject("未対応のスキルです。");
        if (req.trigger_id !== undefined &&
            c.skills.find(s => s.id === req.trigger_id)?.strike_trigger?.skill_id !== req.skill_id)
          return reject("発動条件を確認してください。");
        return Response.json(strike(c, p, req));
      }
      case "/api/v2/battle/reactions": return Response.json(reactions(c, p, req));
      case "/api/v2/battle/summon": return req.summon ? Response.json(summon(c, p, req)) : reject("召喚物を選択してください。");
      default: return reject("未対応の操作です。", 404);
    }
  } catch {
    return reject("この編成は試算できません。入力内容をご確認ください。");
  }
};
