import type { Catalog } from "../calc/catalog.ts";
import { resolveMember } from "../calc/statsLoadout.ts";
import { findByRef, partName } from "./menu.ts";
import { equipmentBonuses, slotNames } from "./slots.ts";
import { isPlainObject, readTeam } from "./team.ts";
import type { Member, Team } from "./types.ts";

type Fields = Record<string, unknown>;

function invalid(key: string): never {
  throw new Error(`ビルドの ${key} が未設定または不正です。`);
}

// Read only the fields used by the planner, including inside item and skill maps.
function value(raw: unknown, type: string, key: string): unknown {
  if (raw === undefined) return null;
  if (!isPlainObject(raw) || Object.keys(raw).length !== 1) invalid(key);
  if (raw.nullValue === null || raw.nullValue === "NULL_VALUE") return null;
  if (!Object.hasOwn(raw, type) || raw[type] == null) invalid(key);
  return raw[type];
}

function optional(raw: unknown, key: string): number | null {
  const x = value(raw, "integerValue", key);
  if (x === null) return null;
  const n = typeof x === "string" && /^-?\d{1,19}$/.test(x) ? Number(x) : x;
  if (typeof n !== "number" || !Number.isSafeInteger(n)) invalid(key);
  return n;
}

function integer(raw: unknown, key: string): number {
  return optional(raw, key) ?? invalid(key);
}

function flag(fields: Fields, key: string): boolean {
  const x = value(fields[key], "booleanValue", key) ?? false;
  if (typeof x !== "boolean") invalid(key);
  return x;
}

function list(fields: Fields, key: string, required = false): unknown[] {
  const x = value(fields[key], "arrayValue", key);
  if (x === null && !required) return [];
  if (!isPlainObject(x)) invalid(key);
  if (!Object.hasOwn(x, "values")) return [];
  if (!Array.isArray(x.values)) invalid(key);
  return x.values;
}

function maps(fields: Fields, key: string): Fields[] {
  return list(fields, key).map(raw => {
    const x = value(raw, "mapValue", key);
    if (!isPlainObject(x) || !isPlainObject(x.fields)) invalid(key);
    return x.fields;
  });
}

function experience(raw: unknown, key: string) {
  const exp = optional(raw, key);
  if (exp !== null && exp < 0) invalid(key);
  return exp;
}

function jobExperience(fields: Fields, main: number, warnings: string[]) {
  const jobs = new Map<number, number>();
  const map = value(fields.subJobExps, "mapValue", "subJobExps");
  if (map !== null) {
    if (!isPlainObject(map) || (map.fields !== undefined && !isPlainObject(map.fields))) invalid("subJobExps");
    for (const [key, raw] of Object.entries(map.fields ?? {})) {
      if (!/^(0|[1-9]\d{0,15})$/.test(key) || !Number.isSafeInteger(Number(key))) invalid("subJobExps");
      const exp = experience(raw, "subJobExps");
      if (exp !== null) jobs.set(Number(key), exp);
    }
  }
  const exp = experience(fields.jobExp, "jobExp");
  if (exp !== null) {
    if (jobs.has(main) && jobs.get(main) !== exp) {
      warnings.push("メインジョブの経験値が一致しないため、メインジョブ側の記録を使用しました。");
    }
    jobs.set(main, exp);
  }
  return jobs;
}

// Cumulative experience to reach job Lv.10 in both supported 5.7 versions.
const masteryExp = { primary: 273412, secondary: 1473073 };

function characterLevel(c: Catalog, fields: Fields, override: number | undefined, warnings: string[]) {
  const exp = experience(fields.exp, "exp");
  const table: number[] | undefined = c.rules.characterExp;
  let found = 0;
  if (exp !== null && table) {
    for (let i = 1; i <= 110; i++) if (table[i] <= exp) found = i;
    if (!found) invalid("exp");
  }
  if (override !== undefined) {
    if (!Number.isInteger(override) || override < 1 || override > 110) invalid("レベル（1～110）");
    if (found && found !== override) warnings.push(`経験値では Lv.${found} ですが、指定の Lv.${override} を使用しました。`);
    return override;
  }
  if (!found) throw new Error("経験値から判定できないため、レベルを指定してください。");
  return found;
}

export function convertBuild(c: Catalog, fields: Fields, level?: number): { team: Team; warnings: string[] } {
  if (!isPlainObject(fields)) invalid("データ");
  const { menu } = c;
  const warnings: string[] = [];
  const missing = new Set<string>();
  const unknownOrigins = new Set<number>();
  function lookup<T extends { id: number; name: string }>(rows: T[], id: number | null, kind: string) {
    const row = findByRef(rows, id);
    if (id !== null && !row) missing.add(`${kind} #${id}`);
    return row;
  }

  const race = integer(fields.raceId, "raceId");
  const main = integer(fields.jobId, "jobId");
  const sub = list(fields, "subJobIds").map(x => integer(x, "subJobIds"));
  if (new Set(sub).size !== sub.length) invalid("subJobIds（重複）");
  if (sub.includes(main)) warnings.push("メインジョブと同じサブジョブが含まれています。");
  const prefix = optional(fields.nickNamePrefixId, "nickNamePrefixId");
  const suffix = optional(fields.nickNameSuffixId, "nickNameSuffixId");
  lookup(menu.races, race, "種族");
  lookup(menu.nickname_prefixes, prefix, "二つ名・前");
  lookup(menu.nickname_suffixes, suffix, "二つ名・後");

  const on = new Set(list(fields, "skillIds", true).map(x => integer(x, "skillIds")));
  if (!on.size) warnings.push("有効スキルが空のため、すべてのスキルを無効にしました。");
  const jobExp = jobExperience(fields, main, warnings);
  const inferred: string[] = [];
  const primary: number[] = [], secondary: number[] = [], mastered: number[] = [];
  for (const id of new Set([main, ...sub])) {
    const job = lookup(menu.jobs, id, "ジョブ");
    if (sub.includes(id)) {
      if (!job?.tier) warnings.push(`ジョブ #${id} の区分が不明なため、サブジョブに仮置きしました。`);
      (job?.tier === "primary" ? primary : secondary).push(id);
    }
    if (!job?.master_skills?.length) continue;
    const exp = jobExp.get(id);
    if (exp !== undefined && (job.tier === "primary" || job.tier === "secondary")) {
      if (exp >= masteryExp[job.tier]) mastered.push(id);
    } else {
      inferred.push(job.name);
      if (job.master_skills.every(s => on.has(s.id))) mastered.push(id);
    }
  }
  if (inferred.length) warnings.push(`ジョブレベルを確認できないため、${inferred.join("、")}の極意は有効スキルから推定しました。`);

  const skills: Record<string, number[]> = {};
  const skinSources: (number | null)[] = [];
  for (const [kind, key] of Object.entries({
    race: "raceLearnedLevelSkills", main_job: "mainJobLevelSkills",
    sub_job: "subJobLevelSkills", skin: "skinLearnedLevelSkills"
  })) {
    const ids = maps(fields, key).map(row => {
      if (kind === "skin") skinSources.push(optional(row.costumeType, "costumeType"));
      return integer(row.skillId, key + ".skillId");
    });
    if (ids.length) skills[kind] = ids;
  }
  const costumes = [...new Set(skinSources.filter(id => id !== null))];
  for (const id of costumes) lookup(menu.skins, id, "衣装");
  const skin = costumes.length === 1 && !skinSources.includes(null) ? costumes[0] : null;
  if (skinSources.length && skin === null) {
    const ids = costumes.length ? "（" + costumes.map(id => "#" + id).join("、") + "）" : "";
    warnings.push(`衣装を特定できないため、衣装は設定せず、スキルと取得元の記録${ids}を残しました。`);
  }

  const gear = maps(fields, "items").map(it => {
    const item = integer(it.itemId, "itemId");
    const part = lookup(c.items, item, "装備")?.part ?? null;
    const title = optional(it.nickNameId, "nickNameId");
    lookup(menu.titles, title, "称号");
    const options = maps(it, "options").map(op => {
      const name = integer(op.key, "options.key");
      const level = integer(op.level, "options.level");
      if (level < 1 || level > 10) invalid("options.level");
      lookup(menu.options, name, "オプション");
      return { name, level };
    });
    if (options.length > 3) invalid("options");
    const option_drop_bonus = flag(it, "hasSameOptionDropBonus");
    const artifact = flag(it, "isRelic");
    const stars = artifact || option_drop_bonus ? 3 : options.length;
    const history_monster = optional(it.historyMonsterId, "historyMonsterId");
    if (history_monster !== null && !c.enemies.some(e => e.id === history_monster)) unknownOrigins.add(history_monster);
    if (!artifact && (stars !== options.length || new Set(options.map(op => op.name)).size > 1)) {
      warnings.push(`装備 #${item} の星数は ★${stars} と推定しました。`);
    }
    return { part, entry: {
      item, ...(title === null ? {} : { title }), options, stars, artifact,
      option_drop_bonus, title_drop_bonus: flag(it, "hasNickNameDropBonus"),
      ...(flag(it, "isEngraved") ? { engraved: true } : {}),
      history_type: optional(it.historyTypeValue, "historyTypeValue"),
      history_monster
    } };
  }).sort((a, b) => (a.part ?? Infinity) - (b.part ?? Infinity));
  const slots = slotNames(gear.map(g => partName(menu, g.part)));
  for (const { entry } of gear) {
    if (entry.engraved && !equipmentBonuses(menu, entry).canEngrave) {
      warnings.push(`装備 #${entry.item} の刻銘は無効です。称号と DROPボーナスの設定をご確認ください。`);
    }
  }
  const member: Member = {
    level: characterLevel(c, fields, level, warnings), race, main_job: main, primary_jobs: primary,
    sub_jobs: secondary, mastered_jobs: mastered, include_basic_actions: true, nicknames: { prefix, suffix }, skills,
    ...(skin !== null ? { skin } : skinSources.length ? {
      imported_skin_sources: skinSources.map((costume, i) => ({ skill: skills.skin[i], costume }))
    } : {}),
    equipment: Object.fromEntries(gear.map((g, i) => [slots[i], g.entry]))
  };

  const known = new Set(c.skills.map(s => s.id));
  const learned = Object.values(skills).flat();
  for (const id of [...on, ...learned]) if (!known.has(id)) missing.add(`スキル #${id}`);
  const first = resolveMember(c, member, 0);
  // Retain the off state of unknown learned skills for a future catalog.
  const derived = new Set([...first.on.keys(), ...learned]);
  member.skills_off = [...derived].filter(id => !on.has(id)).sort((a, b) => a - b);
  const extra = [...on].filter(id => !first.on.has(id));
  member.extra_skills = extra;
  const unlinked = extra.filter(id => known.has(id));
  if (unlinked.length) {
    const names = unlinked.slice(0, 5).map(id => findByRef(c.skills, id)!.name);
    warnings.push(`取得元を確認できないスキル ${unlinked.length} 件を追加スキルに設定しました（${names.join("、")}${unlinked.length > 5 ? " ほか" : ""}）。`);
  }
  if (missing.size) warnings.push(`未収録のIDを保持しました。計算には反映されません（${[...missing].join("、")}）。`);
  for (const id of unknownOrigins) warnings.push(`入手元モンスター #${id} は敵一覧にないため、入手履歴に ID をそのまま残しました。`);
  const { team } = readTeam({ game_version: menu.game_version, members: [member] });
  const final = resolveMember(c, team.members[0], 0);
  const expected = [...on].filter(id => known.has(id));
  if (final.on.size !== expected.length || expected.some(id => !final.on.has(id))) {
    throw new Error("有効スキルを復元できませんでした。");
  }
  return { team, warnings };
}
