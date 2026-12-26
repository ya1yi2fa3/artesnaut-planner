import { intendedOff, isPlainObject, setKey, skillResolver } from "./team.ts";
import type { Member, MenuSkill, PreviewMember } from "./types.ts";

export function requestedCount(member: Member, key: string) {
  const value = isPlainObject(member.preview_counts) ? member.preview_counts[key] : null;
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : 0;
}

export function withCount(member: Member, key: string, value: number) {
  const counts = isPlainObject(member.preview_counts) ? member.preview_counts : {};
  const next = setKey(counts, key, value || null);
  return setKey(member, "preview_counts", Object.keys(next).length ? next : null);
}

export function activeSkills(catalog: MenuSkill[], member: Member, preview: PreviewMember) {
  const active = new Map(catalog.filter(skill => skill.kind === "active").map(skill => [skill.id, skill]));
  const enabled = new Set((preview.skills_on ?? []).map(skill => skill.id));
  const resolve = skillResolver(catalog, true);
  // Battle also provides attack and guard without a learned skill row.
  for (const id of [0, 1]) {
    if (intendedOff(member, id, resolve)) enabled.delete(id);
    else enabled.add(id);
  }
  for (const skill of preview.skills_off ?? []) enabled.delete(skill.id);
  return [...enabled].flatMap(id => active.get(id) ?? []);
}

export type StrikeOption = {
  value: string;
  title: string;
  skill: MenuSkill;
  source?: MenuSkill;
};

export function strikeOptions(catalog: MenuSkill[], member: Member, preview: PreviewMember) {
  const skills = activeSkills(catalog, member, preview);
  const direct: StrikeOption[] = activeSkillOptions(skills).map(({ id, title }, index) => ({
    value: String(id), title, skill: skills[index]
  }));
  const enabled = new Set(preview.skills_on?.map(skill => skill.id));
  for (const skill of preview.skills_off ?? []) enabled.delete(skill.id);
  const byId = new Map(catalog.map(skill => [skill.id, skill]));
  const linked: StrikeOption[] = [];
  for (const id of enabled) {
    const source = byId.get(id);
    if (!source?.strike_trigger) continue;
    const skill = byId.get(source.strike_trigger.skill_id);
    if (!skill) continue;
    const name = skill.label || skill.name;
    const title = source.id === skill.id ? name : (source.label || source.name) + " → " + name;
    linked.push({ value: `linked:${id}:${skill.id}`, title, skill, source });
  }
  const titles = linked.map(option => option.title);
  for (const option of linked) {
    if (titles.indexOf(option.title) !== titles.lastIndexOf(option.title)) {
      option.title += `（#${option.source?.id}）`;
    }
  }
  const indirect = direct.filter(option => option.skill.indirect_kind);
  const preferred = enabled.has(10541) || !direct.some(option => option.skill.id === 0)
    ? indirect[0] : undefined;
  const counter = linked.filter(option => option.source?.strike_trigger?.family === "counter");
  const support = linked.filter(option => option.source?.strike_trigger?.family === "support");
  const follow = linked.filter(option => option.source?.strike_trigger?.family === "follow");
  const attacks = linked.filter(option => !option.source?.strike_trigger?.family);
  return { direct, linked, indirect, preferred, counter, support, follow, attacks };
}

export function selectStrikeOption({ direct, linked, preferred }: ReturnType<typeof strikeOptions>, value: string) {
  return direct.find(option => option.value === value) ?? linked.find(option => option.value === value)
    ?? preferred ?? direct.find(option => option.skill.id === 0) ?? direct[0] ?? linked[0];
}

export function activeSkillOptions(skills: MenuSkill[]) {
  const counts = new Map<string, number>();
  for (const skill of skills) {
    const label = skill.label || skill.name;
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return skills.map(({ id, label, name }) => {
    const title = label || name;
    const suffix = name === title ? `#${id}` : `${name} · #${id}`;
    return { id, title: counts.get(title) === 1 ? title : `${title}（${suffix}）` };
  });
}
