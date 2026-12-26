import { isPlainObject, setKey } from "./team.ts";
import { findByRef, partName } from "./menu.ts";
import type { EquipEntry, EquipRow, Member, Menu, MenuItem, PreviewMember } from "./types.ts";

export const UNKNOWN_PART = "不明";

export function equipmentPart(menu: Menu, item: MenuItem | undefined, preview: PreviewMember | null) {
  if (!item) return null;
  // 剣と賢 moves staves to the shield pool.
  if (item.category === "杖" && preview?.skills_on?.some(skill => skill.id === 11193)) return "盾";
  return partName(menu, item.part);
}

type PartOf = (item: unknown) => string | null;

function positionOf(slot: string, part: string) {
  const suffix = slot.slice(part.length);
  return slot.startsWith(part) && /^[1-9]\d*$/.test(suffix) && Number.isSafeInteger(Number(suffix)) ? Number(suffix) : 0;
}

// Reserve canonical labels before assigning legacy entries, even if a legacy entry comes first.
export function fixedRows(rows: EquipRow[], partOf: PartOf): EquipRow[] {
  const used = new Set<string>();
  const parts = rows.map(row => partOf(row.entry.item) ?? UNKNOWN_PART);
  const reserved = rows.map(({ slot }, index) => {
    if (!positionOf(slot, parts[index]) || used.has(slot)) return false;
    used.add(slot);
    return true;
  });
  const next = new Map<string, number>();
  return rows.map((row, index) => {
    if (reserved[index]) return row;
    const part = parts[index];
    let n = next.get(part) ?? 1;
    while (used.has(part + n)) n++;
    next.set(part, n + 1);
    const slot = part + n;
    used.add(slot);
    return { ...row, slot };
  });
}

export function equipmentBoard(rows: EquipRow[], partOf: PartOf, parts: string[], limits?: Record<string, number>) {
  const groups = new Map(parts.map(part => [part, new Map<number, number>()]));
  rows.forEach(({ slot, entry }, index) => {
    const part = partOf(entry.item) ?? UNKNOWN_PART;
    if (!groups.has(part)) groups.set(part, new Map());
    groups.get(part)!.set(positionOf(slot, part), index);
  });
  return Array.from(groups, ([part, occupied]) => {
    const limit = limits?.[part];
    const cap = limit != null && Number.isSafeInteger(limit) && limit >= 0 ? limit : undefined;
    const count = occupied.size;
    const numbers = [...occupied.keys()];
    // A capacity reduction changes the allowance, not the identity of a surviving high-numbered slot.
    for (let n = 1; cap !== undefined && numbers.length < cap; n++) {
      if (!occupied.has(n)) numbers.push(n);
    }
    const slots = numbers.sort((a, b) => a - b).map(n => ({ name: part + n, number: n, index: occupied.get(n) }));
    return { part, count, cap, slots };
  });
}

export function equipAt(rows: EquipRow[], slot: string, item: number, partOf: PartOf, limits?: Record<string, number>) {
  const part = partOf(item);
  if (!part) return rows;
  const group = equipmentBoard(rows, partOf, [part], limits)[0];
  const target = group.slots.find(candidate => candidate.name === slot);
  if (!target || group.cap === undefined || group.count > group.cap) return rows;
  if (target.index !== undefined) return patchRow(rows, target.index, "item", item);
  return [...rows, { slot, entry: { item } }];
}

export function slotNames(parts: Array<string | null>): string[] {
  const counts = new Map<string, number>();
  const used = new Set<string>();
  return parts.map((part) => {
    const label = part ?? UNKNOWN_PART;
    const count = (counts.get(label) ?? 0) + 1;
    counts.set(label, count);
    let name = `${label}${count}`;
    while (used.has(name)) name = `${name}_`;
    used.add(name);
    return name;
  });
}

function pythonTruthy(value: unknown): boolean {
  if (value === undefined || value === null || value === false || value === 0 || value === "") return false;
  if (Array.isArray(value)) return value.length > 0;
  if (isPlainObject(value)) return Object.keys(value).length > 0;
  return true;
}

function pythonStr(value: unknown): string {
  if (value === true) return "True";
  return typeof value === "string" ? value : JSON.stringify(value);
}

export function listSlotLabel(slot: unknown, index: number): string {
  return pythonTruthy(slot) ? pythonStr(slot) : String(index);
}

const INTEGER_LIKE = /^(0|[1-9][0-9]*)$/;

export function integerLikeSlotKeys(members: unknown[]): string[] {
  const found: string[] = [];
  members.forEach((member, index) => {
    if (!isPlainObject(member) || !isPlainObject(member.equipment)) return;
    for (const key of Object.keys(member.equipment)) {
      if (INTEGER_LIKE.test(key) && Number(key) < 4294967295) found.push(`members[${index}].equipment.${key}`);
    }
  });
  return found;
}

export function readEquipment(value: unknown): EquipRow[] {
  if (Array.isArray(value)) {
    return value.flatMap((entry, index) => (isPlainObject(entry) ? [{ slot: listSlotLabel(entry.slot, index), entry: setKey(entry, "slot", null) }] : []));
  }
  if (isPlainObject(value)) {
    return Object.entries(value)
      .filter((pair): pair is [string, EquipEntry] => isPlainObject(pair[1]))
      .map(([slot, entry]) => ({ slot, entry }));
  }
  return [];
}

export function equipmentRows(member: Member): EquipRow[] {
  return readEquipment(member.equipment);
}

export function equipmentPreview(rows: EquipRow[], index: number, items: MenuItem[], preview: PreviewMember | null) {
  const row = rows[index];
  if (!row || !preview?.items) return undefined;
  const id = findByRef(items, row.entry.item)?.id;
  if (id === undefined) return undefined;
  // Legacy lists can repeat a label and item. Unresolved items are omitted from the preview.
  const same = rows.filter(other => other.slot === row.slot && findByRef(items, other.entry.item)?.id === id);
  const results = preview.items.filter(item => item.slot === row.slot && item.item_id === id);
  return results.length === same.length ? results[same.indexOf(row)] : undefined;
}

export function writeEquipment(rows: EquipRow[], partOf: (item: unknown) => string | null): Record<string, EquipEntry> {
  return Object.fromEntries(fixedRows(rows, partOf).map(({ slot, entry }) => [slot, entry]));
}

export function withEquipment(member: Member, rows: EquipRow[], partOf: (item: unknown) => string | null): Member {
  return setKey(member, "equipment", rows.length ? writeEquipment(rows, partOf) : null);
}

export function addRow(rows: EquipRow[], entry: EquipEntry): EquipRow[] {
  return [...rows, { slot: "", entry }];
}

export function removeRow(rows: EquipRow[], index: number): EquipRow[] {
  return rows.filter((_, position) => position !== index);
}

export function moveRow(rows: EquipRow[], index: number, delta: number): EquipRow[] {
  const target = index + delta;
  if (target < 0 || target >= rows.length) return rows;
  const next = rows.slice();
  const [row] = next.splice(index, 1);
  next.splice(target, 0, row);
  return next;
}

export function patchRow(rows: EquipRow[], index: number, key: string, value: unknown): EquipRow[] {
  return rows.map((row, position) => (position === index ? { ...row, entry: setKey(row.entry, key, value) } : row));
}

export function equipmentBonuses(menu: Menu, entry: EquipEntry) {
  const flag = (key: string) => (entry[key] ?? menu.defaults.item[key]) === true;
  const title = findByRef(menu.titles, entry.title);
  const artifact = flag("artifact") || entry.stars === "artifact";
  const optionDrop = artifact || flag("option_drop_bonus");
  const titleDrop = !!title && (artifact || flag("title_drop_bonus"));
  const inactiveTitleDrop = !title && !artifact && flag("title_drop_bonus");
  const engraved = flag("engraved");
  return { title, artifact, optionDrop, titleDrop, inactiveTitleDrop, engraved, canEngrave: !!title && !titleDrop };
}

export function editEquipment(menu: Menu, rows: EquipRow[], index: number, key: string, value: unknown) {
  if (!rows[index]) return rows;
  const entry = rows[index].entry;
  const { title, artifact, canEngrave, engraved } = equipmentBonuses(menu, entry);
  if (key === "engraved" && value === true && !canEngrave) return rows;
  if (key === "title_drop_bonus" && value === true && !title) return rows;
  if (artifact && ["option_drop_bonus", "title_drop_bonus", "stars"].includes(key)) return rows;

  // Both controls enter artifact mode without replacing the user's ordinary star count.
  const artifactChoice = key === "stars" && value === "artifact";
  let next = artifactChoice ? patchRow(rows, index, "artifact", true) : patchRow(rows, index, key, value);
  if (key === "artifact" && value === false && entry.stars === "artifact") {
    next = patchRow(next, index, "stars", null);
  }
  // Preserve inconsistent imports until the user edits a conflicting setting.
  if (key === "title" && value == null && entry.title_drop_bonus === true) {
    next = patchRow(next, index, "title_drop_bonus", false);
  }
  if (engraved && ((key === "title" && value == null) || artifactChoice ||
      ((key === "artifact" || key === "title_drop_bonus") && value === true))) {
    next = patchRow(next, index, "engraved", false);
  }
  return next;
}

export function optionsOf(entry: EquipEntry): Array<Record<string, unknown>> {
  return Array.isArray(entry.options) ? entry.options.filter(isPlainObject) : [];
}

export function setOptions(rows: EquipRow[], index: number, options: Array<Record<string, unknown>>): EquipRow[] {
  return patchRow(rows, index, "options", options.length ? options : null);
}

export function partCounts(rows: EquipRow[], partOf: (item: unknown) => string | null): Map<string, number> {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const part = partOf(row.entry.item) ?? UNKNOWN_PART;
    counts.set(part, (counts.get(part) ?? 0) + 1);
  }
  return counts;
}
