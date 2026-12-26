import type { MenuSkill, PreviewMember } from "./types.ts";

export type SummonSelection = { source_id: number; monster_id: number; magic?: number };
export type SummonPanel = {
  member: PreviewMember;
  magic: number;
  slots: number;
  capacity: number;
  tiers: Array<{ threshold: number; skill_ids: number[] }>;
  notes: string[];
};

export function summonOptions(catalog: MenuSkill[], member: PreviewMember | null) {
  const enabled = new Set(member?.skills_on?.map(skill => skill.id));
  for (const skill of member?.skills_off ?? []) enabled.delete(skill.id);
  return catalog.flatMap(source => enabled.has(source.id) && source.summons
    ? source.summons.map(({ monster_id, name }) => ({
      key: `${source.id}:${monster_id}`, source, monster_id, name
    })) : []);
}

export function summonSelection(option: ReturnType<typeof summonOptions>[number], input: string): SummonSelection | null {
  const selection = { source_id: option.source.id, monster_id: option.monster_id };
  if (!input.trim()) return selection;
  const magic = Number(input);
  return /^\d+$/.test(input.trim()) && Number.isSafeInteger(magic) && magic > 0 ? { ...selection, magic } : null;
}

export function nextTier(panel: SummonPanel) {
  const next = panel.tiers.find(tier => tier.threshold > panel.magic);
  return next && { threshold: next.threshold, missing: Math.ceil(next.threshold - panel.magic) };
}
