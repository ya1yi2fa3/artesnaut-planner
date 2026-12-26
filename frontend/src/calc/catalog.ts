import type { Menu, MenuItem, MenuSkill, PreviewMember, Team } from "../lib/types.ts";

export type Numbers = Record<string, number>;
export type Modifiers = { flat: Numbers; percent: Numbers; stars: Numbers; skills: number[];
  elements?: string[]; dropSkills?: number[]; groups?: number[]; tags?: number[]; immune?: string[]; trigger?: Numbers; cap?: Numbers;
  conversions?: {from: string; to: string; factor: number; cap?: number}[];
};
export type Action = {
  id: number; name: string; kind: string; power: number; rate: number;
  elements: string[]; family?: "counter" | "support" | "follow" | "again";
  condition?: string; child?: number; weapon?: string; description: string;
  range?: number; overheat?: number; accuracy?: number; firstGuaranteed?: boolean; hits?: number; isArea?: boolean; poison?: number;
  countPct?: number; own?: Numbers; tags?: number[];
};
export type Target = { boss?: boolean; races?: string[]; id: number; name: string; stats: Record<string, Numbers> };
export type Catalog = {
  menu: Menu; items: MenuItem[]; skills: MenuSkill[];
  modifiers: Record<string, Modifiers>;
  actions: Record<number, Action>;
  enemies: Target[]; difficulties: string[];
  guide: { items: Record<string, string[]>; skills: Record<string, string[]>; terms: Record<string,string> };
  sets: {name?: string; items: number[]; mods: Modifiers}[];
  rules: Record<string, any>;
};
export type Panel = PreviewMember & { values: Numbers; elements: string[]; weapons: string[] };
export type Scenario = { team: Team; member_index: number; skill_id: number; trigger_id?: number;
  monster: number; difficulty: string; summon?: { source_id: number; monster_id: number; magic?: number } };
