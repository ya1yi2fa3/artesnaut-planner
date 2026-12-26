import type { StatRow } from "./types.ts";

function numeric(text: string) {
  const match = /^([+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)([%％]?)$/.exec(text);
  return match && { value: Number(match[1].replaceAll(",", "")), unit: match[2] };
}

export function statChanges(previous: StatRow[] | undefined, current: StatRow[]) {
  const values = new Map(previous?.map(row => [row.ability_id, row.display]));
  return current.flatMap(({ ability_id: id, name, display: after }) => {
    const before = values.get(id);
    if (before === undefined || before === after) return [];
    const a = numeric(before), b = numeric(after);
    const diff = a && b && a.unit === b.unit ? Number((b.value - a.value).toFixed(8)) : null;
    return [{ id, name, before, after, diff: diff || null }];
  });
}
