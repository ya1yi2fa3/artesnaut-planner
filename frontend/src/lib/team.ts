import type { Member, Menu, Team } from "./types.ts";

export class TeamShapeError extends Error {}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function listOf(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

export type TeamRead = { team: Team; converted: boolean };

const TEAM_LEVEL_KEYS = ["game_version", "environment", "switches"];

export const MAX_MEMBERS = 5;

type Check = (value: unknown) => boolean;
const text: Check = value => typeof value === "string";
const flag: Check = value => typeof value === "boolean";
const integer: Check = Number.isSafeInteger;
const ref: Check = value => text(value) || integer(value);
const list = (check: Check): Check => value => Array.isArray(value) && value.every(check);
const range = (min: number, max: number): Check => value =>
  typeof value === "number" && integer(value) && value >= min && value <= max;
const requiredRef: Check = value => integer(value) || (typeof value === "string" && !!value.trim());
const fields = (checks: Record<string, Check>, required: Record<string, Check> = {}): Check => value =>
  isPlainObject(value) &&
  Object.entries(required).every(([key, check]) => check(value[key])) &&
  Object.entries(checks).every(([key, check]) => value[key] == null || check(value[key]));

const count = range(0, Number.MAX_SAFE_INTEGER);
const stars = range(0, 3);

const nickname = fields({ prefix: ref, suffix: ref });
const gear = fields({
  slot: ref, title: ref, rarity: integer, stars: value => stars(value) || value === "artifact",
  history_type: integer, history_monster: integer, artifact: flag, engraved: flag, title_drop_bonus: flag, option_drop_bonus: flag,
  options: list(fields({ level: range(1, 10) }, { name: requiredRef }))
}, { item: requiredRef });
const memberFields = fields({
  name: text, level: range(1, 110), alive: flag, state: value => value === "待機" || value === "探索中",
  current_hp: value => typeof value === "number" && Math.abs(value) <= Number.MAX_SAFE_INTEGER,
  race: ref, skin: ref, main_job: ref, main_job_tier: text,
  primary_jobs: list(ref), sub_jobs: list(ref), mastered_jobs: list(ref), extra_ailments: list(text),
  include_basic_actions: flag, skills_off: list(ref), extra_skills: list(ref),
  skills: fields({ race: list(ref), main_job: list(ref), sub_job: list(ref), skin: list(ref) }),
  preview_counts: fields({ fury: count, focus: count, fortitude: count }),
  nicknames: value => nickname(value) || list(nickname)(value),
  equipment: value => list(gear)(value) || (isPlainObject(value) && Object.values(value).every(gear))
});
const teamFields = fields({
  game_version: text,
  environment: fields({ hour: range(0, 23), fields: list(text), night_skill_global_flag: flag }),
  switches: fields({ base_to_int: text, final_rounding: text, attack_count_leaf: text, title_attack_count: text, party_list: text })
});

export function readTeam(value: unknown): TeamRead {
  if (!isPlainObject(value)) throw new TeamShapeError("チームが JSON オブジェクトではありません。");
  const members = value.members;
  if ((members === undefined || members === null) && ("race" in value || "equipment" in value)) {
    const team: Record<string, unknown> = Object.create(null);
    const member: Record<string, unknown> = Object.create(null);
    for (const [key, entry] of Object.entries(value)) {
      if (TEAM_LEVEL_KEYS.includes(key)) team[key] = entry;
      else if (key !== "members") member[key] = entry;
    }
    return { team: readTeam({ ...team, members: [{ ...member }] }).team, converted: true };
  }
  if (!Array.isArray(members)) throw new TeamShapeError("チームの members が配列ではありません（計算側も受け付けません）。");
  if (members.length === 0) throw new TeamShapeError("チームに members がありません。");
  if (members.length > MAX_MEMBERS) throw new TeamShapeError("5 人までの編成を指定してください。");
  if (!teamFields(value)) throw new TeamShapeError("バージョンまたは環境・設定の形式が不正です。");
  const invalid = members.findIndex(member => !memberFields(member));
  if (invalid >= 0) throw new TeamShapeError(`${invalid + 1} 人目のメンバーのデータ形式が不正です。`);
  return { team: value as Team, converted: false };
}

export function asTeam(value: unknown): Team {
  return readTeam(value).team;
}

export function newMember(menu: Menu): Member {
  const member: Member = {};
  for (const [key, value] of Object.entries(menu.defaults.member)) {
    if (value !== null && value !== undefined) member[key] = value;
  }
  return member;
}

export function newTeam(menu: Menu): Team {
  return {
    game_version: menu.game_version,
    environment: { ...menu.defaults.environment },
    members: [newMember(menu)]
  };
}

export function memberCount(team: Team): number {
  return team.members.length;
}

export function firstMember(team: Team): Member {
  return team.members[0];
}

export function updateFirstMember(team: Team, update: (member: Member) => Member): Team {
  return updateMemberAt(team, 0, update);
}

export function updateMemberAt(team: Team, index: number, update: (member: Member) => Member): Team {
  if (!Number.isInteger(index) || index < 0 || index >= team.members.length) return team;
  const members = team.members.slice();
  members[index] = update(team.members[index]);
  return { ...team, members };
}

export function setKey<T extends Record<string, unknown>>(target: T, key: string, value: unknown): T {
  const next: Record<string, unknown> = { ...target };
  if (value === null || value === undefined) delete next[key];
  else next[key] = value;
  return next as T;
}

export function setMemberKey(team: Team, key: string, value: unknown): Team {
  return updateFirstMember(team, (member) => setKey(member, key, value));
}

export function setGameVersion(team: Team, version: string): Team {
  return { ...team, game_version: version };
}

export function setEnvironmentKey(team: Team, key: string, value: unknown): Team {
  const current = isPlainObject(team.environment) ? team.environment : {};
  const environment = setKey(current, key, value);
  return setKey(team, "environment", Object.keys(environment).length ? environment : null) as Team;
}

export function sameRef(a: unknown, b: unknown): boolean {
  return a === b;
}

export function hasRef(list: unknown[], ref: unknown): boolean {
  return list.some((value) => sameRef(value, ref));
}

export function toggleRef(list: unknown[], ref: unknown, on: boolean): unknown[] {
  const rest = list.filter((value) => !sameRef(value, ref));
  return on ? [...rest, ref] : rest;
}

export function skillsOf(member: Member, kind: string): unknown[] {
  const skills = member.skills;
  return isPlainObject(skills) ? listOf(skills[kind]) : [];
}

export function setSkillsKind(member: Member, kind: string, list: unknown[]): Member {
  const current = isPlainObject(member.skills) ? member.skills : {};
  const skills = setKey(current, kind, list.length ? list : null);
  return setKey(member, "skills", Object.keys(skills).length ? skills : null);
}

export function setList(member: Member, key: string, list: unknown[]): Member {
  return setKey(member, key, list.length ? list : null);
}

export function previewOffIds(skillsOff: Array<{ id: number }> | undefined): Set<number> {
  return new Set((skillsOff ?? []).map((skill) => skill.id));
}

export type KnownSkill = { id: number; name: string | null; label: string | null };

export type SkillResolver = (text: string) => number | null;

export function mergeKnownSkills(entries: KnownSkill[]): KnownSkill[] {
  const merged = new Map<number, KnownSkill>();
  for (const entry of entries) {
    const current = merged.get(entry.id) ?? { id: entry.id, name: null, label: null };
    merged.set(entry.id, { id: entry.id, name: current.name ?? entry.name, label: current.label ?? entry.label });
  }
  return [...merged.values()].sort((a, b) => a.id - b.id);
}

export function skillResolver(known: KnownSkill[], complete: boolean): SkillResolver {
  const sorted = mergeKnownSkills(known);
  return (text) => {
    const byName = sorted.find((skill) => skill.name === text);
    if (byName) return byName.id;
    if (!complete) return null;
    const byLabel = sorted.find((skill) => skill.label === text);
    return byLabel ? byLabel.id : null;
  };
}

export function matchesSkill(value: unknown, id: number, resolve: SkillResolver): boolean {
  return sameRef(value, id) || (typeof value === "string" && resolve(value) === id);
}

export function skillId(value: unknown, resolve: SkillResolver): number | null {
  return typeof value === "number" ? value : typeof value === "string" ? resolve(value) : null;
}

export function selectedSkillIds(values: unknown[], resolve: SkillResolver): Set<number> {
  return new Set(values.map(value => skillId(value, resolve)).filter(id => id !== null));
}

export function toggleSkill(values: unknown[], id: number, on: boolean, resolve: SkillResolver): unknown[] {
  const matches = (value: unknown) => matchesSkill(value, id, resolve);
  if (on) return values.some(matches) ? values : [...values, id];
  return values.filter(value => !matches(value));
}

export function intendedOff(member: Member, id: number, resolve: SkillResolver): boolean {
  return listOf(member.skills_off).some((value) => matchesSkill(value, id, resolve));
}

export function setSkillOn(member: Member, id: number, resolve: SkillResolver): Member {
  return setList(member, "skills_off", listOf(member.skills_off).filter((value) => !matchesSkill(value, id, resolve)));
}

export function setSkillOff(member: Member, id: number): Member {
  const current = listOf(member.skills_off);
  return hasRef(current, id) ? member : setList(member, "skills_off", [...current, id]);
}

export function defaultMasteredJobs(member: Member): unknown[] {
  const main = member.main_job === undefined || member.main_job === null ? [] : [member.main_job];
  const result: unknown[] = [];
  for (const job of [...listOf(member.primary_jobs), ...main, ...listOf(member.sub_jobs)]) {
    if (!hasRef(result, job)) result.push(job);
  }
  return result;
}

export function isPristine(team: Team, menu: Menu): boolean {
  const fresh = newTeam(menu);
  return JSON.stringify({ ...team, game_version: fresh.game_version }) === JSON.stringify(fresh);
}

export function nicknamesOf(member: Member): { prefix: unknown; suffix: unknown } {
  const value = member.nicknames;
  const source = Array.isArray(value) ? value[0] : value;
  if (!isPlainObject(source)) return { prefix: null, suffix: null };
  return { prefix: source.prefix ?? null, suffix: source.suffix ?? null };
}

export function setNickname(member: Member, part: "prefix" | "suffix", value: unknown): Member {
  const current = nicknamesOf(member);
  const nicknames = setKey(setKey({}, "prefix", current.prefix), "suffix", current.suffix);
  const next = setKey(nicknames, part, value);
  return setKey(member, "nicknames", Object.keys(next).length ? next : null);
}
