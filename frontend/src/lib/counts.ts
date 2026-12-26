export const COUNT_KEY_ORDER = ["fury", "focus", "fortitude"];

const LIST_FIELDS = ["max_rows", "preemptive_rows", "related_skills"];

export const RECORD_COLUMNS = ["source", "skill_id", "value"];

const RELATED_COLUMNS = ["skill_id", "name"];

export type CountLine =
  | { record: true; fields: Record<string, unknown>; extra: Array<[string, unknown]> }
  | { record: false; raw: unknown };

export type CountEntryView = {
  key: string;
  record: boolean;
  raw: unknown;
  hasName: boolean;
  name: unknown;
  display: unknown;
  fields: Array<[string, unknown]>;
  maxRows: CountLine[];
  preemptiveRows: CountLine[];
  relatedSkills: CountLine[];
  relatedOrderUnknown: boolean;
};

export type CountsAreaView = { entries: CountEntryView[]; malformed: boolean; raw: unknown };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function countKeys(area: Record<string, unknown>): string[] {
  const own = Object.keys(area);
  return [...COUNT_KEY_ORDER.filter((key) => own.includes(key)), ...own.filter((key) => !COUNT_KEY_ORDER.includes(key))];
}

function readLine(raw: unknown, known: string[]): CountLine {
  if (!isRecord(raw)) return { record: false, raw };
  return { record: true, fields: raw, extra: Object.entries(raw).filter(([key]) => !known.includes(key)) };
}

function readLines(value: unknown, known: string[]): CountLine[] {
  return Array.isArray(value) ? value.map((item) => readLine(item, known)) : [];
}

export function readCountEntry(key: string, raw: unknown): CountEntryView {
  if (!isRecord(raw)) {
    return { key, record: false, raw, hasName: false, name: undefined, display: undefined, fields: [], maxRows: [], preemptiveRows: [], relatedSkills: [], relatedOrderUnknown: false };
  }
  const listed = LIST_FIELDS.filter((field) => Array.isArray(raw[field]));
  return {
    key,
    record: true,
    raw,
    hasName: raw.name !== undefined,
    name: raw.name,
    display: raw.display,
    fields: Object.entries(raw).filter(([field]) => !listed.includes(field)),
    maxRows: readLines(raw.max_rows, RECORD_COLUMNS),
    preemptiveRows: readLines(raw.preemptive_rows, RECORD_COLUMNS),
    relatedSkills: readLines(raw.related_skills, RELATED_COLUMNS),
    relatedOrderUnknown: raw.related_order === "unknown"
  };
}

export function readCountsArea(area: unknown): CountsAreaView | null {
  if (area === undefined || area === null) return null;
  if (!isRecord(area)) return { entries: [], malformed: true, raw: area };
  return { entries: countKeys(area).map((key) => readCountEntry(key, area[key])), malformed: false, raw: area };
}
