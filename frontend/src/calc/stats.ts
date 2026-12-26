import { labelOf } from "../lib/menu.ts";
import { isPlainObject, listOf } from "../lib/team.ts";
import type { BreakdownEntry, MenuOption, StatRow, Team } from "../lib/types.ts";
import type { Catalog, Numbers, Panel } from "./catalog.ts";
import { counts } from "./statsCounts.ts";
import { computeGear, modifiers, resolveMember, round, slots, type Loadout } from "./statsLoadout.ts";

type Term = BreakdownEntry & { stage: string; source: string; value: number };
type Fixed = { skill: string; value: number };
type Ailment = { name: string; resistance_id: number; attack_id: number; state_skill_ids: number[] };
const basic = (id: number) => id >= 1 && id <= 9;
const sum = (rows: Term[]) => rows.reduce((total, row) => total + row.value, 0);
const clamp = (x: number, max: number) => Math.min(Math.max(x, 0), max);
const blocks = [10014, 10015, 10016];
const avoid = [10011, 10012, 10013];
const resist = [1003,1004,1005,1006,1007,1008,1009,1010];
const extraResist = [1015,1019,1020,1026];

const stateNames: Record<string,string> = {
  poison:"毒", paralysis:"麻痺", sleep:"睡眠", curse:"呪い", confusion:"混乱", silence:"沈黙", blind:"暗闇",
  stop:"停止", undead:"屍", stone:"石化", berserk:"狂化",
};

function terms(stage: string, m: Loadout) {
  const table = new Map<number, Term[]>();
  function get(id: number) {
    if (!table.has(id)) table.set(id, []);
    return table.get(id)!;
  }
  function add(ids: number | readonly number[], source: number | string, value: number, kind = stage) {
    if (!value || (typeof source === "number" && !m.has(source))) return;
    const label = typeof source === "number" ? m.skillName(source) : source;
    for (const id of typeof ids === "number" ? [ids] : ids) get(id).push({ stage: kind, source: label, value });
  }
  return { get, add, total: (id: number) => sum(get(id)) };
}

function calculate(c: Catalog, team: Team, m: Loadout, all: Loadout[], previous: Map<Loadout, number>): Panel {
  const { rules, menu } = c;
  const { has, member, level, unarmed, fighting, notes } = m;
  const options: MenuOption[] = menu.options.filter(a => a.computed !== false && !a.name.startsWith("deprecated"));
  // Non-option abilities still receive item, title and skill effects.
  for (const [key, name] of Object.entries<string>(rules.abilities ?? {})) {
    const id = Number(key);
    if (!options.some(a => a.id === id)) options.push({
      id, name, short_name: null, star_unscaled: [22,23,24,29,134,10002,10005,10006,10007,10008,10009,10019].includes(id),
    });
  }
  const ids = new Map(options.map(a => [a.name, a.id]));
  const switches = { ...Object.fromEntries(menu.switches.map(s => [s.name, s.default])),
    ...(isPlainObject(team.switches) ? team.switches : {}) };
  const environment = { ...menu.defaults.environment, ...(isPlainObject(team.environment) ? team.environment : {}) };
  const fields = listOf(environment.fields).filter((s): s is string => typeof s === "string");
  const weatherTags = ["灼熱","雨","砂嵐","突風","落雷","水中","重力","瘴気"]
    .flatMap((f, i) => fields.includes(f) ? [63 + i] : []);
  const hour = Number(environment.hour ?? 12);
  const period = hour <= 5 ? "夜中" : hour <= 11 ? "朝" : hour <= 18 ? "昼" : "夜";
  const exploring = member.state === "探索中";
  const night = period.startsWith("夜") || fields.includes("常夜") ||
    ((!exploring || !environment.night_skill_global_flag) && all.some(x => x.has(50006)));
  const party = switches.party_list === "team" ? all : [m];
  const alive = party.filter(x => x.member.alive !== false);
  const position = (x: Loadout) => x.has(11032) && fields.includes("船上") ? 0 : alive.indexOf(x);
  const row = position(m);
  const front = alive.filter(x => position(x) < row).at(-1);
  const food = new Set(party.flatMap(x => x.gear.filter(g => g.item.category === "食べ物").map(g => g.item.id))).size;
  const darkExempt = has(50010) || has(10406) ||
    (fields.includes("無明") ? [m] : alive).some(x => x.has(10327) || x.has(10334));
  const ranged = m.categoryCount("弓") > 0 || m.categoryCount("銃") > 0;
  const skills = [...m.on.keys()].map(id => ({ id, mod: modifiers(c, "skill", id) }));
  const gear = m.gear.map(g => computeGear(c, m, g, switches.title_attack_count === "rounded", options));
  const race = modifiers(c, "race", m.race?.id);
  const job = modifiers(c, "job", m.job?.id);
  const ailments: Ailment[] = rules["ailment.states"]?.states ?? [];
  const wound = skills.reduce((s, sk) => s + (rules["trigger_ability.initial_wound"]?.skills[sk.id] ?? 0), 0);
  const held = ailments.filter(a => listOf(member.extra_ailments).includes(a.name) || a.state_skill_ids.some(has));
  const isImmune = (id: number) => (id === 1026 && has(10169)) ||
    (has(10253) && (id === 1026 || ailments.some(a => a.resistance_id === id))) ||
    skills.some(sk => sk.mod.immune?.some(name => ids.get(name) === id));
  const invalid = (id: number, value: number) => {
    if ((id === 1024 && has(10392)) || (id === 1016 && has(10307)) || (id === 1000 && has(10419))) return false;
    return isImmune(id) ||
      (value >= 200 && (id === 1026 || ailments.some(a => a.resistance_id === id)));
  };
  const fixed = new Map<number, Fixed>();
  function setFixed(stat: number, skill: number, value: number) {
    if (has(skill) && (fixed.get(stat)?.value ?? -Infinity) < value) fixed.set(stat, { skill: m.skillName(skill), value });
  }
  for (const [id, sid, value] of [[9,10089,0],[9,10439,0],[7,10710,1],[6,10837,1],[6,10290,1],[1,11174,1]]) {
    setFixed(id, sid, value);
  }
  for (const rule of rules["fixed.other"]?.rows ?? []) {
    for (const id of rule.ability_ids) setFixed(id, rule.skill_id, rule.value);
  }
  const integer = switches.base_to_int === "round" ? round : Math.trunc;
  const finish = switches.final_rounding === "round" ? round : switches.final_rounding === "ceil" ? Math.ceil
    : switches.final_rounding === "truncate" ? Math.trunc : Math.floor;
  const countRule = rules["count.terms"];
  const quantities: Numbers = { artifact_items: gear.filter(g => g.info.artifact).length, party_food_kinds: food };
  for (const [key, categories] of Object.entries<string[]>(countRule?.counts ?? {})) {
    quantities[key] = gear.filter(g => categories.includes(g.item.category ?? "")).length;
  }

  // HP, attack count and effective ailments can themselves activate conditional skills.
  function evaluate(states: string[], hp: number, attacks: number) {
    const ratio = exploring && typeof member.current_hp === "number" ? member.current_hp / hp : 1;
    const low = has(10220) || ratio <= (rules["low_hp.threshold"]?.max_hp_percent ?? 25) / 100;
    const { preview, area, types } = counts(c, m, states);
    const { fury = 0, fortitude = 0, focus = 0 } = preview;
    const flat = terms("技能", m), percent = terms("%", m), cap = terms("上限", m);
    const conditional = terms("条件%", m), converted = terms("変換", m);
    const woundPenalty = wound * (has(10987) && states.includes("毒") ? 0.75 : 1);
    const equipped = (part: number) => gear.some(g => g.item.part === part);
    const base = (id: number) => integer(Math.max(1, flat.total(id)));
    const other = (id: number) => fixed.get(id)?.value ?? flat.total(id) * Math.max(0, (100 + percent.total(id)) / 100);

    for (const { id, name } of options) {
      if (!basic(id) && m.race) flat.add(id, labelOf(m.race), race.flat[name], "種族");
      if (m.prefix) flat.add(id, labelOf(m.prefix), modifiers(c,"nickname_prefix",m.prefix.id).flat[name], "二つ名前半");
      if (m.suffix) flat.add(id, labelOf(m.suffix), modifiers(c,"nickname_suffix",m.suffix.id).flat[name], "二つ名後半");
      for (const g of gear) {
        const detail = g.details.get(id);
        if (detail) flat.get(id).push({stage:"装備", source:g.label, name:labelOf(g.item), artifact:g.info.artifact, ...detail});
      }
      for (const s of m.sets) flat.add(id, s.name ?? "共鳴", s.mods.flat[name], "共鳴");
      for (const { id: sid, mod } of skills) {
        const tags = mod.tags ?? [];
        if (!basic(id)) flat.add(id, sid, mod.flat[name]);
        if (!(night && tags.includes(86)) && !(!night && tags.includes(87))) {
          percent.add(id, sid, mod.percent[name], basic(id) ? "一般%" : "%");
        }
        if (sid !== 10905 || low) cap.add(id, sid, mod.cap?.[name] ?? 0);
        cap.add(id, sid, rules["cap.skill_bonus"]?.[sid]?.[id] ?? 0);
        if (tags.includes(61) && weatherTags.some(t => tags.includes(t))) {
          (basic(id) ? conditional : flat).add(id, sid, mod.trigger?.[name] ?? 0);
        }
      }
    }
    if (unarmed) {
      flat.add(2, "素手", level * (rules["unarmed.attack_per_level"]?.attack_per_level ?? 10), "素手");
      flat.add(2, 10265, 300, "素手");
    }
    if (ranged) {
      percent.add(8, 10063, 50, "一般%");
      percent.add([2,8], 10688, 25, "一般%");
    }
    if (fighting) {
      const n = m.weapons.filter(g => g.item.category !== "拳").length;
      percent.add(113, has(10083) ? 10083 : "拳以外の武器", has(10083) || n === 1 ? -25 : n ? -10 * n - 30 : 0);
    }
    for (const rule of rules["equipment.stat_conversion"]?.rows ?? []) {
      if (!has(rule.skill_id)) continue;
      const double = rule.double_if;
      const scale = double?.any_skill_ids.some(has) && !isImmune(double.unless_immune_ability_id) ? 2 : 1;
      const value = gear.filter(g => rule.categories.includes(g.item.category))
        .reduce((s, g) => s + (g.values[rule.source] ?? 0), 0) * rule.factor * scale;
      if (value > 0) flat.add(rule.target, rule.skill_id, value, "装備換算");
    }
    for (const table of Object.values<{category:string;when:string;skills:Numbers;ability_ids:number[]}>(rules["equipment.block_tables"] ?? {})) {
      if ((m.categoryCount(table.category) > 0) === (table.when === "equipped")) {
        for (const [sid, value] of Object.entries(table.skills)) flat.add(table.ability_ids, Number(sid), value);
      }
    }
    const air = rules["condition.terms"]?.airborne;
    const airborne = air && (has(air.always_skill_id) || (has(air.skill_id) && !has(air.unless_skill_id)));
    for (const r of rules["condition.terms"]?.rows ?? []) {
      if (r.fields && !fields.some(f => r.fields.includes(f))) continue;
      if (has(r.unless_skill_id) || (r.state && !states.includes(r.state)) || (r.low_hp && !low)) continue;
      if ((r.not_airborne && airborne) || (r.unless_dark_exempt && darkExempt)) continue;
      const source = r.skill_id ?? (r.fields ? "フィールド " + r.fields.join("/") : r.state + "状態");
      (r.dest === "conditional" ? conditional : flat).add(r.ability_ids, source, r.value);
    }
    for (const r of countRule?.rows ?? []) {
      const n = quantities[r.count] ?? 0;
      if (n >= r.min) (r.dest === "cap" ? cap : r.dest === "conditional" ? conditional : flat)
        .add(r.ability_ids, r.skill_id, r.value * (r.per_item ? n : 1));
    }
    const battle = rules["damage.battle_stat"];
    for (const t of types) {
      const stats = battle?.count_ability_ids?.[t.name] ?? (t.key === "fury" ? [2,4] : t.key === "focus" ? [8,9] : [3,5]);
      conditional.add(stats, t.metric, preview[t.key] * (battle?.count_percent ?? 5));
    }
    const trigger = rules["trigger_ability.records"];
    const amounts: Numbers = { fury, focus, fortitude, count: fury + focus + fortitude, wound,
      badConditionsCount: states.length, activateCount: 0 };
    const active: Record<string,boolean> = { lowHp: low, fullHp: ratio >= 1 || (has(10998) && !low),
      hp1: hp === 1 || (exploring && member.current_hp === 1), oneHit: attacks === 1, unarmed, notSleep: !states.includes("睡眠") };
    for (const [sid, type, mult, max, min, targets] of trigger?.records ?? []) {
      if (!has(sid)) continue;
      const key = trigger.types[type];
      const mod = modifiers(c, "skill", sid);
      for (const id of targets) {
        const name = options.find(x => x.id === id)?.name;
        if (!name) continue;
        const own = mod.trigger?.[name] ?? 0;
        let value = key in amounts ? amounts[key] * mult : (active[key] || states.includes(stateNames[key])) ? own : 0;
        if (key === "wound" && !basic(id)) value += own;
        if (max != null) value = Math.min(value, max);
        if (min != null) value = Math.max(value, min);
        (basic(id) ? conditional : flat).add(id, sid, value);
      }
    }


    if (skills.some(sk => sk.mod.tags?.some(t => t === 14 || t === 16))) flat.add(24, "召喚スキル", 1);
    if (skills.some(sk => sk.mod.tags?.includes(11))) flat.add(29, "トラップスキル", 3);
    if (unarmed && has(10388)) {
      flat.add(10000, 10388, gear.filter(g => [2,3,4,5].includes(g.item.part ?? -1))
        .reduce((s,g) => s + (g.values[10017] ?? 0), 0) * 0.25);
    }
    if (fighting && has(10979)) {
      const raw = gear.filter(g => g.item.part === 4 || (g.item.part === 0 && has(11103)))
        .reduce((s,g) => s + (g.raw[113] ?? 0), 0);
      flat.add(10014, 10979, clamp(5 + raw * 0.3, 20));
    }
    flat.add(1002, 10743, -50);
    if (has(11024)) flat.add(24, 11072, 3);
    if (m.categoryCount("槍")) {
      flat.add(10018, 10738, clamp(other(123) * 0.2, 30));
    }
    if (m.categoryCount("片手剣") || m.categoryCount("大剣")) flat.add(10019, 11234, 5);
    flat.add(10019, 11028, new Set(m.weapons.map(g => g.item.id)).size * 2);
    flat.add(blocks, 10091, 5 * m.categoryCount("盾"));
    if (equipped(0) && !equipped(1)) flat.add(blocks, 10981, 10 + fury);
    if (low && has(11007)) avoid.forEach((id, i) => flat.add(id, 11007, other(blocks[i])));
    if (fields.includes("霧")) {
      const shadow = modifiers(c, "skill", 10060);
      flat.add(10011, 10060, shadow.flat["物理回避率"]);
      flat.add(10012, 10060, shadow.flat["魔法回避率"]);
    }
    if (states.length >= 3) flat.add(10014, 10398, 10);
    if (states.includes("毒") && has(10987)) {
      flat.add(100, 10987, wound * 4);
      flat.add(122, 10987, wound * 0.4);
    }
    for (const a of ailments) {
      if (states.includes(a.name)) flat.add(a.attack_id, 10347, 50);
    }
    if (ranged && attacks === 1) {
      flat.add(25, 10718, 0.5 * other(103));
      flat.add(28, 10718, 10 * focus);
    }
    if (night && has(10147)) flat.add(25, 10364, 3 * focus);
    if (!has(10016) && has(10017) !== (fields.includes("逆転") && !has(11196))) conditional.add([2,4], 11098, 3 * fortitude);
    conditional.add(9, 11145, -5 * fortitude);
    if (fortitude >= 3) conditional.add([3,5], 11145, 20);
    flat.add(resist, 11145, 2 * fortitude);
    if (fortitude >= 7) cap.add(resist, 11145, 2);
    if (fortitude >= 5) flat.add(blocks, 11145, 20);
    if (fortitude >= 10) cap.add(blocks, 11145, 2);
    cap.add(resist.slice(3), 10396, 5);
    if (fields.includes("重力")) cap.add(avoid, "フィールド 重力", -5);
    flat.add(118, 10928, other(122));
    flat.add(10006, 10357, 10 * (1 - clamp(ratio, 1)));
    if (states.includes("呪い")) flat.add(10006, 10457, clamp(-0.01 * other(1016), 10));
    percent.add([1015,1019,1020], "裂傷", -woundPenalty);
    if (has(10370)) {
      fixed.delete(1004);
      setFixed(1004, 10370, other(1005));
    }

    // Conversions read the source before other conversions to avoid feedback between stats.
    for (const { id, name } of options) {
      if (!basic(id)) continue;
      const s = ((job.stars[name] ?? 0) + (race.stars[name] ?? 0)) / 2;
      const growth = level + 0.5 * Math.max(level - 19, 0) + Math.max(level - 44, 0) +
        2 * Math.max(level - 69, 0) + (id === 1 ? 0 : 5 * Math.max(level - 89, 0));
      const raw = id === 6 ? s + (s / 50) * Math.min(level, 100) : (20 + s * growth) * ((100 + other(10002)) / 100);
      const countRound = switches.attack_count_leaf === "round" ? round : Math.floor;
      const value = id === 6 ? countRound(raw) : round(raw) * (id === 1 ? 10 : 1);
      flat.get(id).unshift({ stage: "基礎値", source: "基礎値", value, detail: { S:s, raw } });
    }
    flat.add([2,8], 10444, base(4) * 0.5, "破戒僧");
    const additions = terms("変換", m);
    for (const { id, mod } of skills) {
      for (const r of mod.conversions ?? []) {
        const src = ids.get(r.from), dst = ids.get(r.to);
        if (src == null || dst == null) continue;
        const raw = basic(src) ? base(src) : other(src);
        const value = clamp(raw * r.factor, r.cap ?? Infinity);
        const label = m.skillName(id) + " (" + r.from + "⇒" + r.to + ")";
        if (basic(dst) && !basic(src)) converted.add(dst, label, value, "変換%");
        else additions.add(dst, label, value);
      }
    }
    for (const { id } of options) flat.get(id).push(...additions.get(id));

    if (has(10447)) {
      const atk = percent.total(2), mag = percent.total(4);
      percent.add(2, 10447, (mag - atk) * 0.5, "一般%");
      percent.add(4, 10447, (atk - mag) * 0.5, "一般%");
    }
    percent.add([6,8], 10449, percent.total(7) * 0.5, "一般%");
    if (fighting) percent.add([2,8], "格闘", other(113), "一般%");
    percent.add(1, 10072, 0.1 * clamp(other(18), 1000), "一般%");
    percent.add(1, 10026, level * 0.25, "一般%");
    conditional.add(8, night ? "夜間命中" : "昼間命中", other(night ? 1013 : 1011));
    if (has(10114)) conditional.add(9, 10114, 0.75 * (other(1012) + other(1014)));
    else conditional.add(9, night ? "夜間回避" : "昼間回避", other(night ? 1014 : 1012));
    if (night) conditional.add([7,9], 11208, 25);
    else conditional.add([8,9], 11169, 25);
    if (states.includes("麻痺")) conditional.add(7, "麻痺状態", -50);
    if (states.includes("暗闇") && !darkExempt) conditional.add(8, "暗闇状態", -50);
    if (states.includes("石化") && !has(10392)) conditional.add(9, "石化状態", -75);
    else if (states.includes("麻痺")) conditional.add(9, "麻痺状態", -50);
    conditional.add([3,5], 10067, clamp(other(27), 1000) * 0.1);
    if (states.includes("毒")) conditional.add(2, 10419, other(122));
    if (states.includes("呪い")) {
      conditional.add(2, 10455, clamp(-0.1 * other(1016), 100));
      conditional.add(4, 10456, clamp(-0.1 * other(1016), 100));
    }
    conditional.add(8, 10115, other(10003));
    conditional.add(9, 10117, other(10003));
    if (fields.some(f => ["砂嵐","雨","落雷","突風","灼熱","霧"].includes(f))) {
      conditional.add([1,2,3,4,5,6,7,8,9], 11167, row === 0 ? 20 : 10);
    }
    conditional.add([3,5], 10776, Math.min(40, 8 * alive.filter(x => position(x) > row).length));
    if (front?.has(10924)) conditional.add(7, front.skillName(10924), Math.min(100, (previous.get(front) ?? 0) * 0.5));
    conditional.add([2,8], 10387, 50 * Math.min(ratio, 1) - 25);
    conditional.add([3,5], "裂傷", -woundPenalty);

    const basicRows = new Map<number, StatRow>();
    for (const {id, name} of options) {
      if (!basic(id)) continue;
      const P_parts = { general:percent.total(id), conditional:conditional.total(id), conversion:converted.total(id) };
      const P = P_parts.general + P_parts.conditional + P_parts.conversion;
      const factor = (100 + P) / 100;
      const computed = fixed.get(id)?.value ?? base(id) * factor;
      const final = Math.max(1, finish(computed));
      const suffixes: string[] = [];
      if ([2,8].includes(id) && fighting) suffixes.push("（格闘）");
      if (id === 2 && unarmed) suffixes.push("（素手）");
      if (id === 1 && low) suffixes.push("（低HP）");
      basicRows.set(id, {
        ability_id:id, name, kind:"basic", final, computed, display:String(final), suffixes,
        bracket:factor.toFixed(2) === "1.00" ? null : "×" + factor.toFixed(2), fixed:fixed.get(id) ?? null,
        base:base(id), base_total:flat.total(id), dialog_base:finish(flat.total(id)), P, P_parts,
        breakdown:[...flat.get(id),...percent.get(id),...conditional.get(id),...converted.get(id)],
      });
    }
    return { basicRows, low, preview, area, flat, percent, cap, other, speed:conditional.total(7) };
  }


  let states = held.filter(a => !invalid(a.resistance_id, 0)).map(a => a.name);
  let hp = Infinity, attacks = 0;
  let result = evaluate(states, hp, attacks);
  for (let pass = 0; pass < 3; pass++) {
    const nextHp = Number(result.basicRows.get(1)?.final ?? 1);
    const nextAttacks = Number(result.basicRows.get(6)?.final ?? 1);
    const nextStates = held.filter(a => !invalid(a.resistance_id, result.other(a.resistance_id))).map(a => a.name);
    if ((hp === nextHp || (!exploring && nextHp !== 1 && hp !== 1)) &&
        (nextAttacks === 1) === (attacks === 1) && nextStates.join() === states.join()) break;
    if (pass === 2) {
      notes.push("HP・攻撃回数・状態異常の条件が循環するため、最後の試算値を表示します。");
      break;
    }
    hp = nextHp;
    attacks = nextAttacks;
    states = nextStates;
    result = evaluate(states, hp, attacks);
  }
  previous.set(m, result.speed);
  const values: Numbers = {};
  const maxHp = Number(result.basicRows.get(1)?.final ?? 1);
  const stats = options.map(({id, name}): StatRow => {
    const basicRow = result.basicRows.get(id);
    if (basicRow) {
      values[name] = Number(basicRow.final);
      return basicRow;
    }
    const computed = result.other(id);
    const group = ["cap.ailment_resistance","cap.extra_attack_resistance","cap.proc_rate"]
      .find(key => rules[key]?.ability_ids.includes(id)) ??
      Object.keys(rules["cap.default_abilities"] ?? {}).find(key => rules["cap.default_abilities"][key].includes(id));
    const limit: number | undefined = group ? rules[group]?.max_percent : undefined;
    const upper = rules["cap.raised_limit"]?.max_percent ?? 95;
    const additions = result.cap.get(id);
    const total = (limit ?? 0) + sum(additions);
    const capped = group && rules["cap.default_abilities"]?.[group] ? clamp(total, upper) : total;
    const cap = limit == null ? null : { value: capped, default:limit, group,
      breakdown:[{stage:"上限",source:"デフォルト",value:limit}, ...additions] };
    const shown = cap ? Math.min(computed, cap.value) : computed;
    values[name] = shown;
    const immune = invalid(id, computed);
    const unit = [19,24,29,27,10000,10017].includes(id) ? "" : "%";
    const modified = result.percent.total(id) !== 0 || fixed.has(id) || result.flat.get(id).some(t => t.stage === "変換");
    let display = immune ? "無効" : !shown && !modified ? "--" : (shown >= 0 ? "+" : "") + shown.toFixed(1) + unit;
    if (id === 22 || (id === 112 && shown > 0)) {
      const amount = Math.floor(maxHp * shown * (id === 22 ? 0.01 : 0.03));
      display += "（" + (id === 22 ? "回復量" : "上限") + "：" + amount.toLocaleString("ja-JP") + "）";
    }
    return {
      ability_id:id, name, kind:"other", flat:result.flat.total(id), p:result.percent.total(id), computed, shown_value:shown,
      listed:!!shown || immune || modified || extraResist.includes(id), display, invalid:immune ? "無効" : null,
      cap, fixed:fixed.get(id) ?? null, breakdown:[...result.flat.get(id),...result.percent.get(id)],
    };
  });
  const limits = slots(c, m);
  for (const [slot, max] of Object.entries(limits.equipment_slots)) {
    const used = gear.filter(g => (has(11193) && g.item.category === "杖" ? "盾" : g.info.equip_slot) === slot).length;
    if (used > max) notes.push(slot + "は上限" + max + "枠に対して" + used + "個装備しています。");
  }
  if ((!m.race && member.race != null) || (!m.job && member.main_job != null)) notes.push("未収録の種族・ジョブは★0として計算します。");
  notes.push("未収録の付与スキル、一部の条件付き効果や装備補正、戦闘中の変化は試算に含まれません。");
  return {
    name:m.name, level, race:m.race?.name, main_job:m.job?.name, main_job_tier:m.tier,
    nickname:{ prefix:m.prefix?.name, suffix:m.suffix?.name }, resonances:m.sets.map(s => s.name ?? "共鳴"),
    conditions:{ period, night, fields, row_index:row, state:member.state ?? "待機", unarmed, fighting,
      low_hp:result.low, party_food_kinds:food, ailments:states, wound },
    values, stats, elements:m.elements, weapons:m.weapons.flatMap(g => g.item.category ?? []),
    ...limits, items:gear.map(g => g.info), skills_on:[...m.on.values()], skills_off:m.off,
    counts_area:result.area, ...(isPlainObject(member.preview_counts) ? { preview_counts:result.preview } : {}),
    counts:{ "能力値":{ "全項目":stats.length, "内訳":stats.reduce((s,a) => s + (a.breakdown?.length ?? 0), 0) },
      "スキル":{ "有効":m.on.size, "無効":m.off.length } }, notes,
  };
}

export function panels(c: Catalog, team: Team): Panel[] {
  const members = team.members.map((member, index) => resolveMember(c, member, index));
  const previous = new Map<Loadout,number>();
  return members.map(m => calculate(c, team, m, members, previous));
}
