import { load } from "../local.ts";
import { convertBuild } from "./bdConvert.ts";
import { fetchBuild, type Server } from "./bdFetch.ts";
import { listOf } from "./team.ts";
import { equipmentRows } from "./slots.ts";
import { resolveMember } from "../calc/statsLoadout.ts";

export async function previewBuild(version: string, reference: string, server: Server, level: number | undefined, signal: AbortSignal) {
  const catalog = await load(version).catch(() => { throw new Error("バージョンデータを取得できません。"); });
  const result = await fetchBuild(reference, server, signal);
  signal.throwIfAborted();
  const { team, warnings } = convertBuild(catalog, result.fields, level);
  const member = team.members[0];
  const resolved = resolveMember(catalog, member, 0);
  return {
    team, warnings, server: result.server,
    race: resolved.race?.name ?? "#" + String(member.race),
    job: resolved.job?.name ?? "#" + String(member.main_job),
    itemCount: equipmentRows(member).length,
    skillCount: resolved.on.size + listOf(member.extra_skills).filter(id => !catalog.skills.some(s => s.id === id)).length
  };
}
