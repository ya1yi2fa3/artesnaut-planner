import { Bird, Crosshair, Eye, Flame, Hammer, Moon, ScanEye, Shield, Sparkles, Sunrise, Sword, Swords, Zap } from "lucide-react";
import { findByRef, labelOf, skillGroups } from "./menu.ts";
import { listOf, setList, skillsOf, setSkillsKind, toggleSkill, type SkillResolver } from "./team.ts";
import type { Member, Menu, MenuJob, MenuSkill } from "./types.ts";

const symbols = [
  [/燕|鳥|鷹/, Bird, "#087d6c", "#e5f3ee"],
  [/居合|二刀/, Swords, "#a35809", "#f8eddd"],
  [/初太刀|朝|日出/, Sunrise, "#c94e28", "#fbeae4"],
  [/見切|視/, Eye, "#087d6c", "#e5f3ee"],
  [/心眼|看破/, ScanEye, "#405db2", "#e9eefb"],
  [/兜|盾|守/, Shield, "#c94e28", "#fbeae4"],
  [/斬/, Sword, "#a35809", "#f8eddd"],
  [/集中|専心|狙/, Crosshair, "#8750ac", "#f2eafb"],
  [/両断|槌|砕/, Hammer, "#c94e28", "#fbeae4"],
  [/夜|無明|月/, Moon, "#405db2", "#e9eefb"],
  [/剣|刀/, Sword, "#405db2", "#e9eefb"],
  [/炎|火/, Flame, "#c94e28", "#fbeae4"],
  [/雷/, Zap, "#a35809", "#f8eddd"],
] as const;

export function skillIcon(skill: MenuSkill) {
  const match = symbols.find(([pattern]) => pattern.test(labelOf(skill)));
  if (!match) return skill.kind === "active"
    ? { Icon: Swords, color: "#a35809", background: "#f8eddd" }
    : { Icon: Sparkles, color: "#087d6c", background: "#e5f3ee" };
  const [, Icon, color, background] = match;
  return { Icon, color, background };
}

export function toggleSourceJob(menu: Menu, member: Member, job: MenuJob) {
  const field = job.tier === "primary" ? "primary_jobs" : "sub_jobs";
  const values = listOf(member[field]);
  const rest = values.filter(ref => findByRef(menu.jobs, ref)?.id !== job.id);
  return setList(member, field, rest.length === values.length ? [...values, job.id] : rest);
}

export function skillSources(menu: Menu, member: Member, kind: string, widen: boolean) {
  const groups = skillGroups(menu, member, kind, widen);
  return groups.map(group => {
    const job = kind === "sub_job" ? menu.jobs.find(entry => group.key === "sub_job:" + entry.id) : undefined;
    const refs = job?.tier === "primary" ? member.primary_jobs : job?.tier === "secondary" ? member.sub_jobs : [];
    const eligible = kind !== "sub_job" || (!!job && listOf(refs).some(ref => findByRef(menu.jobs, ref)?.id === job.id));
    return { ...group, job, eligible };
  }).filter(group => widen || group.eligible);
}

export type SkillSource = ReturnType<typeof skillSources>[number];

export function offeredSkills(groups: SkillSource[]) {
  return new Set(groups.flatMap(group => group.eligible ? group.skills.map(skill => skill.id) : []));
}

export function slotBlock(values: unknown[], skill: MenuSkill, eligible: boolean, cap: number | undefined, resolve: SkillResolver) {
  if (!eligible) return "先にこのジョブを設定してください";
  if (cap === undefined) return "スキル枠を確認できるまで追加できません";
  if (values.length >= cap) return "スキル枠に空きがありません";
  if (values.some(value => value === skill.label && typeof value === "string" && resolve(value) === null)) {
    return "スキル名の照合が必要です";
  }
  return null;
}

export function changeSlotSkill(menu: Menu, member: Member, kind: string, groupKey: string,
  id: number, on: boolean, cap: number | undefined, resolve: SkillResolver) {
  const values = skillsOf(member, kind);
  if (on) {
    const source = skillSources(menu, member, kind, false).find(group => group.key === groupKey);
    const skill = source?.skills.find(entry => entry.id === id);
    if (!skill || slotBlock(values, skill, true, cap, resolve)) return member;
  }
  const next = toggleSkill(values, id, on, resolve);
  return next === values ? member : setSkillsKind(member, kind, next);
}

export type SkillLocation = { group: string; id: number };

export function locateSkill(menu: Menu, location: SkillLocation | null) {
  if (!location) return null;
  const kind = location.group.split(":")[0];
  const sources = kind === "race" ? menu.races : kind === "skin" ? menu.skins : menu.jobs;
  const source = sources.find(entity => kind + ":" + entity.id === location.group);
  const skill = source?.skills?.find(entry => entry.id === location.id);
  return source && skill ? { skill, title: labelOf(source) } : null;
}

export type SkillFilter = {
  query: string;
  type: string;
  selection: string;
  first: boolean;
  selectedAtApply?: ReadonlySet<string>;
};

// Changes to the build update checkmarks without moving the row under the pointer.
export function selectionSnapshot(groups: SkillSource[], selected: Set<number>) {
  return new Set(groups.flatMap(group => group.eligible
    ? group.skills.filter(skill => selected.has(skill.id)).map(skill => group.key + ":" + skill.id)
    : []));
}
export const initialFilter: SkillFilter = { query: "", type: "", selection: "", first: false };
const normalize = (text: string) => text.normalize("NFKC").trim().toLowerCase();

export function skillRows(groups: SkillSource[], guide: Record<string, string[]>,
  selected: Set<number>, filter: SkillFilter) {
  const needle = normalize(filter.query);
  const rows = groups.flatMap(group => group.skills.flatMap(skill => {
    const checked = group.eligible && selected.has(skill.id);
    if (filter.type && skill.kind !== filter.type) return [];
    const matched = filter.selectedAtApply?.has(group.key + ":" + skill.id) ?? false;
    if (filter.selection && matched !== (filter.selection === "selected")) return [];
    const lines = guide[skill.id] ?? [];
    if (needle && ![group.title, group.job?.name ?? "", labelOf(skill), skill.name, String(skill.id), ...lines]
      .some(text => normalize(text).includes(needle))) return [];
    const effect = (lines.find(line => line.startsWith("効果：")) ?? lines[0] ?? "").replace(/^効果：/, "");
    return [{ skill, group, checked, effect, matched }];
  }));
  if (filter.first) rows.sort((a, b) => Number(b.matched) - Number(a.matched));
  return rows;
}

export function skillTypeLabel(skill: MenuSkill) {
  return skill.kind === "active" ? "アクティブ" : skill.kind === "passive" ? "パッシブ" : skill.kind || "—";
}
