import { findByRef, labelOf, partName } from "../lib/menu.ts";
import { equipmentBonuses, equipmentRows } from "../lib/slots.ts";
import { elements as powerElements } from "../lib/statSheet.ts";
import { isPlainObject, listOf, nicknamesOf, skillsOf } from "../lib/team.ts";
import type { Member, MenuEntity, MenuOption, SkillOnOff } from "../lib/types.ts";
import type { Catalog, Modifiers, Numbers } from "./catalog.ts";

export function round(value: number) {
  return Math.sign(value) * Math.floor(Math.abs(value) + 0.5);
}

const empty: Modifiers = { flat: {}, percent: {}, stars: {}, skills: [] };
export function modifiers(c: Catalog, type: string, id?: number): Modifiers {
  return c.modifiers[type + ":" + id] ?? empty;
}

function equipment(c: Catalog, member: Member, notes: string[]) {
  return equipmentRows(member).flatMap(({ slot, entry }) => {
    const item = findByRef(c.items, entry.item);
    if (!item) {
      notes.push(slot + " の装備が見つかりません。");
      return [];
    }
    const { title, artifact, optionDrop, titleDrop, engraved, canEngrave } = equipmentBonuses(c.menu, entry);
    if (engraved && !canEngrave) notes.push(slot + " の刻銘は無効です。称号があり、称号 DROPボーナスのない装備で使えます。");
    if (entry.title != null && !title) notes.push(slot + " の称号が見つかりません。");
    const mods = modifiers(c, "item", item.id);
    const titleMods = modifiers(c, "title", title?.id);
    const count = listOf(entry.options).length;
    const stars = artifact ? 3 : typeof entry.stars === "number" ? entry.stars : count;
    const options = listOf(entry.options).filter(isPlainObject).flatMap(op => {
      const ability = findByRef(c.menu.options, op.name) ?? c.menu.options.find(x => x.short_name === op.name);
      if (!ability) {
        notes.push(slot + " のオプションが見つかりません。");
        return [];
      }
      return [{ ability, level: typeof op.level === "number" ? op.level : 1 }];
    });
    const cell = c.rules.star_multipliers?.find((x: {target:string;stars:string;titled:number;star_unscaled:number}) =>
      x.target === "item_base" && Number(x.stars) === stars && x.titled === Number(!!title) && !x.star_unscaled);
    const kce: number = !title && stars === 1 && !count ? 1 :
      cell?.multiplier ?? (title ? [2, 2, 3, 4][stars] ?? 2 : [1, 1.5, 2, 3][stars] ?? 1);
    const info = {
      slot, item: item.name, item_id: item.id, category: item.category, equip_slot: partName(c.menu, item.part),
      title: title?.name ?? null, same_option_count: stars, option_count: count, artifact,
      option_drop_bonus: optionDrop, title_drop_bonus: titleDrop, kce,
      ...(engraved && canEngrave ? { engraved: true } : {}),
      rarity: typeof entry.rarity === "number" ? entry.rarity : item.rank ?? 0,
      history_type: entry.history_type ?? 0,
    };
    const label = slot + ": " + labelOf(item) + (title ? "《" + labelOf(title) + "》" : "");
    return [{ item, title, label, mods, titleMods, info, options, monster: entry.history_monster }];
  });
}

type Gear = ReturnType<typeof equipment>[number];

export function resolveMember(c: Catalog, member: Member, index: number) {
  const notes: string[] = [];
  const { menu } = c;
  const race = findByRef(menu.races, member.race ?? menu.defaults.member.race ?? "ヒューマン");
  const job = findByRef(menu.jobs, member.main_job);
  const nick = nicknamesOf(member);
  const prefix = findByRef(menu.nickname_prefixes, nick.prefix);
  const suffix = findByRef(menu.nickname_suffixes, nick.suffix);
  const gear = equipment(c, member, notes);
  const equipped = new Set(gear.map(g => g.item.id));
  const sets = c.sets.filter(set => set.items.length && set.items.every(id => equipped.has(id)));
  const on = new Map<number, SkillOnOff>();
  const off: SkillOnOff[] = [];
  function add(ref: unknown, source: string) {
    const skill = findByRef(c.skills, ref);
    if (!skill) {
      notes.push("未収録のスキルを除外しました（" + source + "）。");
      return;
    }
    const row = on.get(skill.id) ?? { id: skill.id, name: labelOf(skill), sources: [] };
    row.sources.push(source);
    on.set(skill.id, row);
  }
  for (const kind of menu.skill_slot_kinds) {
    for (const ref of skillsOf(member, kind)) add(ref, "slot:" + kind);
  }
  const mastered = member.mastered_jobs == null
    ? [...listOf(member.primary_jobs), member.main_job, ...listOf(member.sub_jobs)] : listOf(member.mastered_jobs);
  for (const ref of mastered) {
    const owner = findByRef(menu.jobs, ref);
    if (owner) for (const sk of owner.master_skills ?? []) add(sk.id, "job_master:" + owner.name);
  }
  if (job) for (const sk of job.unique_skills ?? []) add(sk.id, "job_unique:" + job.name);
  function nickname(type: string, owner?: MenuEntity) {
    if (owner) for (const id of modifiers(c, type, owner.id).skills) add(id, type + ":" + owner.name);
  }
  nickname("nickname_prefix", prefix);
  nickname("nickname_suffix", suffix);
  for (const g of gear) {
    for (const id of g.mods.skills) add(id, "item:" + g.label);
    for (const id of g.titleMods.skills) add(id, "title:" + g.label);
    if (g.info.title_drop_bonus || g.info.engraved) {
      for (const id of g.titleMods.dropSkills ?? []) add(id, "title:" + g.label);
    }
  }
  for (const set of sets) for (const id of set.mods.skills) add(id, "resonance:" + (set.name ?? "共鳴"));
  if (member.include_basic_actions === true) {
    for (const id of [0, 1]) add(id, "基本動作");
  }
  for (const ref of listOf(member.extra_skills)) add(ref, "extra");
  for (const ref of listOf(member.skills_off)) {
    const skill = findByRef(c.skills, ref);
    const row = skill && on.get(skill.id);
    if (row) {
      off.push(row);
      on.delete(row.id);
    }
  }
  const has = (id: number) => on.has(id);
  const weapons = gear.filter(g => g.item.part === 0);
  const unarmed = has(11103) || !weapons.length;
  const fighting = unarmed || gear.some(g => g.item.category === "拳") || has(10083);
  const elements = new Set<string>();
  for (const weapon of weapons) {
    for (const el of weapon.mods.elements ?? []) elements.add(el);
    for (const op of weapon.options) {
      const el = powerElements.find(([, id]) => id === op.ability.id);
      if (el) elements.add(el[0]);
    }
  }
  if (!elements.size) elements.add("壊");
  [11021, 11022, 11023, 10050, 10051, 10052, 10053, 10054].forEach((id, i) => {
    if (has(id)) elements.add(powerElements[i][0]);
  });
  if (has(11075) && has(11076)) elements.add("火");
  return {
    member, name: String(member.name || "メンバー " + (index + 1)), notes, race, job, prefix, suffix, sets, gear,
    level: typeof member.level === "number" ? member.level : 1,
    tier: member.main_job_tier ?? job?.tier, on, off, has, weapons, unarmed, fighting, elements: [...elements],
    skillName: (id: number) => on.get(id)?.name ?? "#" + id,
    categoryCount: (name: string) => gear.filter(g => g.item.category === name).length,
  };
}

export type Loadout = ReturnType<typeof resolveMember>;

export function slots(c: Catalog, m: Loadout) {
  const { rules } = c;
  const main = rules["skill_slots.main"];
  const sub = rules["skill_slots.sub"];
  const gain = (levels: number[]) => levels.filter(n => m.level >= n).length;
  const skill_slots = {
    race: gain(rules["skill_slots.race"]?.plus_one_at_levels ?? [1, 15, 35, 60, 85, 110]),
    main_job: (m.tier === "primary" ? main?.max_if_primary_job ?? 5 : main?.max_if_secondary_job ?? 7)
      + gain(main?.plus_one_at_levels ?? [80, 95, 105]),
    sub_job: (sub?.max ?? 3) + gain(sub?.plus_one_at_levels ?? [66, 72, 78, 90]) + Number(m.has(10171)),
    skin: rules["skill_slots.skin"]?.max ?? 1,
  };
  const eq = rules["equipment.slots"];
  const limits: Numbers = { ...(eq?.base ?? [1, 1, 1, 1, 1, 1, 3]) };
  for (const id of m.on.keys()) {
    const changes: Numbers = eq?.skills[id] ?? {};
    for (const [part, delta] of Object.entries(changes)) limits[part] += delta;
  }
  const dual = eq?.dual_wield;
  if (dual && m.has(dual.skill_id) && !m.has(dual.unless_skill_id)) {
    limits[0] = Math.max(limits[0], Math.min(limits[0] + dual.weapon, dual.weapon_max));
    limits[1] += dual.shield;
  }
  const equipment_slots: Numbers = {};
  for (const { part, name } of c.menu.parts) equipment_slots[name] = Math.max(0, limits[part] ?? 0);
  return { skill_slots, equipment_slots };
}

function gearBonus(c: Catalog, m: Loadout, g: Gear, id: number, v: number) {
  const rows: [string, number][] = [];
  const { part, category } = g.item;
  const bonus = (sid: number, value: number) => {
    if (m.has(sid)) rows.push([m.skillName(sid), value]);
  };
  if (part === 0 && v) {
    const exempt = [100,101,102,124,125,126,127,129,130,131,132,133,10000,122];
    if (category === "短剣") exempt.push(25, 105, 112);
    if (!exempt.includes(id)) bonus(10112, -60);
    bonus(11019, -70);
    if (v > 0 && [2,3,8,104,103,105].includes(id) &&
        ["片手剣","大剣","槍","斧","杖","弓","銃"].includes(category ?? "")) bonus(10068, 50);
    if (id === 2 || id === 104) bonus(10837, id === 2 ? 50 : 25);
    bonus(11193, -40);
    if (id === 105) bonus(11102, 20);
  }
  if (part && part <= 5) {
    if (id === 3) bonus(10709, 30);
    if (id === 9) bonus(10708, 30);
  }
  if (category === "宝石") bonus(10793, 15 + m.categoryCount(category));
  if (category === "瓶") {
    bonus(11058, 15 + m.categoryCount(category));
  }
  const plus = c.rules["item.x_plus_pairs"];
  for (const [item, base, upgrade] of plus?.pairs ?? []) {
    if (item === g.item.id && m.has(base)) {
      bonus(upgrade, g.info.history_type === plus.inherited_history_type ? plus.inherited_percent : plus.percent);
    }
  }
  const history = c.rules["item.monster_bonus"];
  for (const rule of history?.rows ?? []) {
    if (rule.requires_skill_id != null && !m.has(rule.requires_skill_id)) continue;
    if (rule.item_ids && !rule.item_ids.includes(g.item.id)) continue;
    if (g.info.rarity < (rule.min_rarity ?? 0) || !rule.monster_ids.includes(g.monster)) continue;
    bonus(rule.skill_id, g.info.history_type === history.inherited_history_type ? rule.inherited_percent : rule.percent);
  }
  if (category === "盾" && [3, 5].includes(id)) bonus(10091, 30);
  if (id === 1 && v < 0) bonus(10476, -75);
  return rows;
}

export function computeGear(c: Catalog, m: Loadout, g: Gear, roundTitle: boolean, options: MenuOption[]) {
  const info = g.info;
  const k = info.kce, extra = Number(info.artifact);
  const opDrop = info.option_drop_bonus ? 1.25 : 1;
  const titleDrop = info.title_drop_bonus ? 1.25 : 1;
  const raw: Numbers = {};
  for (const a of options) {
    const base = (g.mods.flat[a.name] ?? 0) * (a.star_unscaled ? 1 : k + extra);
    const titleScale = a.star_unscaled ? 1 : Math.max(1, info.same_option_count) + extra;
    const title = (g.titleMods.flat[a.name] ?? 0) * titleScale * titleDrop;
    raw[a.id] = base + (roundTitle && a.id === 6 ? round(title) : title);
  }
  for (const { ability, level } of g.options) {
    const mult = ability.star_unscaled ? opDrop : k * opDrop + extra;
    raw[ability.id] += round(level * (ability.per_level ?? 0) * mult * 10) / 10;
  }
  const values: Numbers = {};
  const details = new Map<number, { value: number; v: number; percent: [string,number][]; excluded: string | null }>();
  for (const { id } of options) {
    const v = raw[id];
    let adjusted = v;
    if (g.item.part && g.item.part <= 5) {
      if (m.has(10709) && [7,9].includes(id)) adjusted -= (raw[3] ?? 0) * 0.3 * 1.5;
      if (m.has(10708) && [3,5].includes(id)) adjusted -= (raw[9] ?? 0) * 0.3 * 1.5;
    }
    if (!adjusted && !v) continue;
    const percent = gearBonus(c, m, g, id, adjusted);
    const total = percent.reduce((n, [, x]) => n + x, 0);
    let value = adjusted * (Math.max(0, 100 + total) / 100);
    let excluded: string | null = null;
    if (v >= 999999) excluded = "無効";
    if (g.title?.id === 1102) excluded = "幻肢痛";
    if (excluded) value = 0;
    values[id] = value;
    details.set(id, { v, value, percent, excluded });
  }
  return { ...g, raw, values, details };
}
