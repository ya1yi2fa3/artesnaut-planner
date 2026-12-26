import type { StatRow } from "./types.ts";

// Ordered 5.7 ability IDs. Instant death uses a separate check from ailment application.
export const elements = [
  ["斬", 114, 1003], ["突", 116, 1004], ["壊", 115, 1005],
  ["火", 117, 1006], ["水", 118, 1007], ["風", 119, 1008],
  ["地", 120, 1009], ["雷", 121, 1010], ["無", 134, null]
] as const;

const attacks = [
  { id: "power", title: "属性威力", ids: elements.map(([, id]) => id) },
  { id: "attack", title: "攻撃力・命中・回数", ids: [2, 4, 8, 6] },
  { id: "accuracy", title: "命中補正・格闘", ids: [10001, 1011, 1013, 113] },
  { id: "critical", title: "致命打・ダメージ", ids: [28, 25, 10000, 123] },
  { id: "extra", title: "追加攻撃・反撃対策", ids: [105, 103, 104, 133, 10018] },
  { id: "slayer", title: "種族特攻", ids: [106, 107, 108, 109, 110, 111, 128] },
  { id: "inflict", title: "状態異常付与・毒威力", ids: [26, 122] },
  { id: "ailments", title: "状態異常攻撃", ids: [100, 101, 102, 124, 125, 126, 127, 129, 130, 131, 132] }
] as const;

const survival = [
  { id: "resistance", title: "属性耐性", ids: elements.flatMap(([, , id]) => id ?? []) },
  { id: "vitality", title: "HP・防御・回避", ids: [1, 3, 5, 9] },
  { id: "avoidance", title: "回避・ブロック", ids: [10011, 10012, 10013, 10014, 10015, 10016] },
  { id: "extraResistance", title: "追加攻撃耐性", ids: [1019, 1015, 1020, 1026] },
  { id: "evasion", title: "昼夜の回避補正", ids: [1012, 1014] },
  { id: "recovery", title: "回復・吸収・蘇生", ids: [22, 112, 10007, 23] },
  { id: "ailmentResistance", title: "状態異常耐性", ids: [1000, 1001, 1002, 1016, 1017, 1018, 1021, 1022, 1023, 1024, 1025] }
] as const;

const tactics = [
  { id: "speed", title: "行動速度", ids: [7] },
  { id: "actions", title: "再行動・支援・格闘", ids: [10019, 10008, 10009] },
  { id: "reaction", title: "狙われやすさ・反撃・反射", ids: [27, 10006, 10017] },
  { id: "capacity", title: "召喚・トラップ", ids: [24, 29] },
  { id: "growth", title: "成長", ids: [10002, 18] },
  { id: "exploration", title: "探索・ドロップ", ids: [19, 10005, 10003, 10004] }
] as const;

export function groupSheet(rows: StatRow[]) {
  const pending = new Map(rows.map(row => [row.ability_id, row]));
  function collect(groups: readonly { id: string; title: string; ids: readonly number[] }[]) {
    return groups.map(({ id, title, ids }) => ({
      id, title, rows: ids.flatMap(key => {
        const row = pending.get(key);
        pending.delete(key);
        return row ?? [];
      })
    })).filter(group => group.rows.length);
  }
  const offense = collect(attacks);
  const defense = collect(survival);
  const utility = collect(tactics);
  if (pending.size) utility.push({ id: "other", title: "未分類", rows: [...pending.values()] });
  return { offense, defense, utility };
}

export function matchesStat(row: StatRow, query: string, listedOnly: boolean) {
  if (listedOnly && row.kind !== "basic" && !row.listed) return false;
  const term = query.normalize("NFKC").trim().toLowerCase();
  if (!term) return true;
  if (/^#?\d+$/.test(term)) return row.ability_id === Number(term.replace("#", ""));
  const fixed = row.fixed as { skill?: string } | null;
  const cap = row.cap as { breakdown?: StatRow["breakdown"] } | null;
  const sources = [...(row.breakdown ?? []), ...(cap?.breakdown ?? [])];
  return [row.name, fixed?.skill, ...row.suffixes ?? [], ...sources.flatMap(r => [r.source, r.name])]
    .some(value => typeof value === "string" && value.normalize("NFKC").toLowerCase().includes(term));
}

// Show the operands used by MemberCalc.basic/other, keeping the returned result and rounding.
export function calculationSteps(row: StatRow): [string, string][] {
  const steps: [string, string][] = [];
  const basic = row.kind === "basic";
  const base = basic ? row.base : row.flat;
  const percent = basic ? row.P : row.p;
  const fixed = row.fixed as { skill: string; value: number } | null;
  const cap = row.cap as { value: number } | null;
  if (fixed) {
    steps.push(["固定値", `${fixed.skill} → ${fixed.value}`]);
  } else if (typeof base === "number" && typeof percent === "number" && typeof row.computed === "number") {
    if (basic && typeof row.base_total === "number" && row.base_total !== base) {
      steps.push(["基礎値", `${row.base_total} → ${base}`]);
    }
    const factor = `(100% ${percent < 0 ? "−" : "+"} ${Math.abs(percent)}%)`;
    const multiplier = !basic && percent < -100 ? `max(0, ${factor})` : factor;
    steps.push([basic ? "基礎値 × 補正" : "合計 × 補正", `${base} × ${multiplier} = ${row.computed}`]);
  }
  if (basic && typeof row.final === "number" && row.final !== row.computed) {
    steps.push(["最終値", String(row.final)]);
  }
  if (cap && typeof cap.value === "number") {
    steps.push(["上限", typeof row.shown_value === "number" && row.shown_value !== row.computed
      ? `${cap.value} → 適用後 ${row.shown_value}` : String(cap.value)]);
  }
  if (row.invalid) steps.push(["無効", String(row.invalid)]);
  return steps;
}
