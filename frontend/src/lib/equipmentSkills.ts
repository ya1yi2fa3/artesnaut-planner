import { previewOffIds } from "./team.ts";
import type { PreviewMember, SkillOnOff } from "./types.ts";

const sourceLabels = new Map([
  ["item", "装備"], ["title", "称号"], ["resonance", "共鳴"],
  ["job_master", "極意"], ["job_unique", "固有"], ["extra", "追加"],
  ["nickname_prefix", "二つ名（前）"], ["nickname_suffix", "二つ名（後）"],
  ["slot:race", "種族"], ["slot:skin", "スキン"],
  ["slot:main_job", "メインジョブ"], ["slot:sub_job", "サブジョブ"],
]);

function sourceLabel(source: string) {
  const split = source.indexOf(":");
  const prefix = sourceLabels.get(source.slice(0, split));
  return sourceLabels.get(source) ?? (prefix ? prefix + " · " + source.slice(split + 1) : source);
}

export function skillSwitches(preview: PreviewMember) {
  const byId = new Map<number, SkillOnOff>();
  for (const skill of [...preview.skills_on ?? [], ...preview.skills_off ?? []]) {
    const existing = byId.get(skill.id);
    if (existing) existing.sources.push(...skill.sources);
    else byId.set(skill.id, { ...skill, sources: [...skill.sources] });
  }
  return [...byId.values()].sort((a, b) => a.id - b.id);
}

export function equipmentSkills(preview: PreviewMember) {
  const off = previewOffIds(preview.skills_off);
  return skillSwitches(preview)
    .filter(skill => skill.sources.some(source => /^(item|title|resonance):/.test(source)))
    .map(skill => ({
      ...skill, enabled: !off.has(skill.id),
      sources: [...new Set(skill.sources)].map(sourceLabel),
    }));
}
