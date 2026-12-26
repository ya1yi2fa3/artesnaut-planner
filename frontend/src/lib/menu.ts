import { listOf } from "./team.ts";
import type { Member, Menu, MenuEntity, MenuItem, MenuJob, MenuOption, MenuSkill, MenuVersion, Team } from "./types.ts";

export type MenuRoute = "" | "/items" | "/skills";

export function menuUrl(route: MenuRoute, version: string | null): string {
  const base = `/api/v2/menu${route}`;
  return version === null ? base : `${base}?game_version=${encodeURIComponent(version)}`;
}

export function labelOf(entity: { name: string; label?: string | null }): string {
  return entity.label ?? entity.name;
}

export function optionLabel(option: MenuOption): string {
  return option.short_name ?? option.name;
}

export function selectableVersions(menu: Menu): MenuVersion[] {
  return menu.versions.filter((version) => version.module !== null);
}

export function isOfferedVersion(menu: Menu, version: string | null): boolean {
  return version !== null && selectableVersions(menu).some((entry) => entry.game_version === version);
}

export function findByRef<T extends { id: number; name: string; label?: string | null }>(list: T[], ref: unknown): T | undefined {
  if (typeof ref === "number") return list.find((entry) => entry.id === ref);
  if (typeof ref === "string") return list.find((entry) => entry.name === ref) ?? list.find((entry) => entry.label === ref);
  return undefined;
}

export function partName(menu: Menu, part: number | null): string | null {
  if (part === null) return null;
  return menu.parts.find((entry) => entry.part === part)?.name ?? null;
}

export function itemPartName(menu: Menu, items: MenuItem[], ref: unknown): string | null {
  const item = findByRef(items, ref);
  return item ? partName(menu, item.part) : null;
}

export function jobsOfTier(menu: Menu, tier: string): MenuJob[] {
  return menu.jobs.filter((job) => job.tier === tier);
}

export type SkillGroup = { key: string; title: string; skills: MenuSkill[] };

export function raceRef(menu: Menu, member: Member): unknown {
  return member.race ?? menu.defaults.member.race ?? null;
}

export function skillGroups(menu: Menu, member: Member, kind: string, widenSubJobs: boolean): SkillGroup[] {
  const single = (entity: MenuEntity | undefined): SkillGroup[] =>
    entity ? [{ key: `${kind}:${entity.id}`, title: labelOf(entity), skills: entity.skills ?? [] }] : [];
  if (kind === "race") return single(findByRef(menu.races, raceRef(menu, member)));
  if (kind === "main_job") return single(findByRef(menu.jobs, member.main_job));
  if (kind === "skin") return single(findByRef(menu.skins, member.skin));
  if (kind === "sub_job") {
    const jobs = widenSubJobs
      ? menu.jobs
      : [...listOf(member.primary_jobs), ...listOf(member.sub_jobs)]
          .map((ref) => findByRef(menu.jobs, ref))
          .filter((job): job is MenuJob => job !== undefined)
          .filter((job, index, all) => all.findIndex((other) => other.id === job.id) === index);
    return jobs.map((job) => ({ key: `${kind}:${job.id}`, title: labelOf(job), skills: job.skills ?? [] }));
  }
  return [];
}

export function categoriesOf(items: MenuItem[], part: number | null): string[] {
  const seen: string[] = [];
  for (const item of items) {
    if (part !== null && item.part !== part) continue;
    if (item.category !== null && !seen.includes(item.category)) seen.push(item.category);
  }
  return seen;
}

export type ItemFilter = { part: number | null; category: string | null; query: string };

export function filterItems(items: MenuItem[], filter: ItemFilter): MenuItem[] {
  const query = filter.query.trim();
  return items.filter((item) => {
    if (filter.part !== null && item.part !== filter.part) return false;
    if (filter.category !== null && item.category !== filter.category) return false;
    if (query === "") return true;
    return String(item.id) === query || labelOf(item).includes(query) || item.name.includes(query);
  });
}

export function searchSkills(skills: MenuSkill[], query: string, limit: number): MenuSkill[] {
  const text = query.trim();
  if (text === "") return [];
  const exact = skills.filter((skill) => String(skill.id) === text);
  const rest = skills.filter((skill) => String(skill.id) !== text && (labelOf(skill).includes(text) || skill.name.includes(text)));
  return [...exact, ...rest].slice(0, limit);
}

export function teamVersionProblem(menu: Menu, team: Team): string | null {
  const version = typeof team.game_version === "string" ? team.game_version : null;
  if (version === null || version === "") return "チームに game_version がありません。";
  if (!isOfferedVersion(menu, version)) {
    const offered = selectableVersions(menu).map((entry) => entry.game_version).join(", ");
    return `このチームの game_version ${version} はメニューにない（計算できない）バージョンです。選べるバージョン: ${offered}`;
  }
  return null;
}

export function refLabel(list: Array<{ id: number; name: string; label?: string | null }>, ref: unknown): string {
  const found = findByRef(list, ref);
  if (found) return labelOf(found);
  return ref !== null && typeof ref === "object" ? JSON.stringify(ref) : String(ref);
}
