import { requestedCount } from "../lib/character.ts";
import type { CountAreaEntry, CountRecord } from "../lib/types.ts";
import type { Catalog, Numbers } from "./catalog.ts";
import { modifiers, type Loadout } from "./statsLoadout.ts";

type CountType = {key: string; name: string; metric: string; related_group: number};
type CountRule = {
  levels?: number[] | Record<string, number[]>;
  skill_id?: number;
  requires_skill_id?: number;
  order_table?: boolean;
  state?: string;
  values?: Numbers;
  again_levels?: Record<string, number[]>;
  replace_with_max?: boolean;
  minus_sum_times?: number;
};

export function counts(c: Catalog, m: Loadout, states: string[]) {
  const rules = c.rules["count_area.records"];
  const types: CountType[] = rules?.types ?? [
    {key:"fury", name:"怒り", metric:"怒りカウント", related_group:103},
    {key:"focus", name:"集中", metric:"集中カウント", related_group:104},
    {key:"fortitude", name:"忍耐", metric:"忍耐カウント", related_group:105},
  ];
  const area: Record<string, CountAreaEntry> = {};
  const preview: Numbers = {};
  function total(rows: CountRecord[]) {
    return Math.trunc(rows.reduce((s, r) => s + (r.value ?? 0), 0));
  }
  function collect(key: string, records: CountRule[], rows: CountRecord[], max: number) {
    function add(sid: number, value: number) {
      rows.push({ source: m.skillName(sid), skill_id: sid, value });
    }
    for (const r of records) {
      if (r.levels) {
        const ids = Array.isArray(r.levels) ? r.levels : r.levels[key] ?? [];
        ids.forEach((sid, n) => { if (m.has(sid)) add(sid, n + 1); });
        continue;
      }
      const id = r.skill_id;
      if (id == null || !m.has(id) || r.order_table) continue;
      if (r.requires_skill_id != null && !m.has(r.requires_skill_id)) continue;
      if (r.state && !states.includes(r.state)) continue;
      if (r.replace_with_max) {
        add(id, max);
        break;
      }
      if (r.minus_sum_times != null) add(id, -total(rows) * r.minus_sum_times);
      else if (r.again_levels?.[key]) {
        add(id, r.again_levels[key].reduce((sum, sid, n) => sum + (m.has(sid) ? n + 1 : 0), 0));
      } else if (r.values?.[key] != null) add(id, r.values[key]);
    }
    return total(rows);
  }
  for (const { key, name, related_group } of types) {
    const max_rows: CountRecord[] = [{ source: rules?.default?.source ?? "デフォルト", value: rules?.default?.value ?? 5 }];
    const preemptive_rows: CountRecord[] = [];
    const max = collect(key, rules?.max ?? [], max_rows, 0);
    const preemptive = collect(key, rules?.preemptive ?? [], preemptive_rows, max);
    const related_skills = [...m.on.values()].filter(sk => modifiers(c, "skill", sk.id).groups?.includes(related_group))
      .map(sk => ({ skill_id: sk.id, name: sk.name }));
    area[key] = {
      name, max, preemptive, max_rows, preemptive_rows, related_skills, related_order: "unknown",
      display: String(max) + (preemptive ? "（先制：" + preemptive + "）" : ""),
    };
    preview[key] = Math.min(requestedCount(m.member, key), Math.max(0, max));
  }
  return { area, preview, types };
}
