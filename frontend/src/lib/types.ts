export type MenuSkill = {
  id: number;
  name: string;
  label: string | null;
  kind?: string | null;
  level?: number | null;
  unlock_quest?: unknown;
  strike_trigger?: { skill_id: number; condition: string; count_key?: "fury"; family?: "counter" | "support" | "follow" };
  summons?: Array<{ monster_id: number; name: string }>;
  indirect_kind?: "trap" | "poison";
};

export type MenuEntity = {
  id: number;
  name: string;
  label: string | null;
  skills?: MenuSkill[];
};

export type MenuJob = MenuEntity & {
  tier: string | null;
  master_skills?: MenuSkill[];
  unique_skills?: MenuSkill[];
};

export type MenuTitle = MenuEntity & { rank?: number | null };

export type MenuOption = {
  id: number;
  name: string;
  short_name: string | null;
  per_level?: number | null;
  star_unscaled?: boolean;
  deprecated?: number | null;
  computed?: boolean;
};

export type MenuPart = { part: number; name: string };

export type MenuVersion = { game_version: string; module: string | null };

export type MenuSwitch = { name: string; choices: string[]; default: string };

export type MenuRange = { min: number | null; max: number | null } | null;

export type Menu = {
  game_version: string;
  module: string | null;
  versions: MenuVersion[];
  races: MenuEntity[];
  jobs: MenuJob[];
  job_tiers: string[];
  nickname_prefixes: MenuEntity[];
  nickname_suffixes: MenuEntity[];
  skins: MenuEntity[];
  titles: MenuTitle[];
  options: MenuOption[];
  parts: MenuPart[];
  skill_slot_kinds: string[];
  states: string[];
  ailments: string[];
  environment: { hours: Array<{ hour: number; period: string }>; fields: string[] };
  switches: MenuSwitch[];
  limits: {
    level: MenuRange;
    option_level: MenuRange;
    max_options: number | null;
    stars: Array<number | string> | null;
    integer: number | null;
    rarities: number[] | null;
  };
  history: { default_type: number | null; inherited_type: number | null; monster_bonus: unknown[] };
  defaults: {
    member: Record<string, unknown>;
    item: Record<string, unknown>;
    environment: Record<string, unknown>;
  };
  notes: string[];
};

export type MenuItem = {
  id: number;
  name: string;
  label: string | null;
  part: number | null;
  category: string | null;
  rank: number | null;
  level: number | null;
};

export type MenuItems = { game_version: string; items: MenuItem[]; notes: string[] };

export type MenuSkills = { game_version: string; skills: MenuSkill[]; notes: string[] };

export type Member = Record<string, unknown>;

export type Team = Record<string, unknown> & { members: Member[] };

export type EquipEntry = Record<string, unknown>;

export type EquipRow = { slot: string; entry: EquipEntry };

export type BreakdownEntry = Record<string, unknown> & { stage?: string; source?: string; value?: unknown; name?: string };

export type StatRow = Record<string, unknown> & {
  ability_id: number;
  name: string;
  kind: string;
  display: string;
  bracket?: string | null;
  suffixes?: string[];
  listed?: boolean;
  breakdown?: BreakdownEntry[];
};

export type CountRecord = Record<string, unknown> & { source?: string; skill_id?: number; value?: number };

export type CountRelatedSkill = Record<string, unknown> & { skill_id?: number; name?: string };

export type CountAreaEntry = Record<string, unknown> & {
  name?: string;
  max?: number;
  preemptive?: number;
  display?: string;
  max_rows?: CountRecord[];
  preemptive_rows?: CountRecord[];
  related_skills?: CountRelatedSkill[];
  related_order?: string;
};

export type SkillOnOff = { id: number; name: string; sources: string[] };

export type PreviewMember = Record<string, unknown> & {
  preview_counts?: Record<string, number>;
  name?: string;
  conditions?: Record<string, unknown>;
  stats?: StatRow[];
  skill_slots?: Record<string, number>;
  equipment_slots?: Record<string, number>;
  items?: Array<Record<string, unknown>>;
  skills_on?: SkillOnOff[];
  skills_off?: SkillOnOff[];
  counts?: Record<string, Record<string, number>>;
  counts_area?: Record<string, CountAreaEntry>;
  unsupported?: Record<string, Record<string, Array<Record<string, unknown>>>>;
  notes?: string[];
};

export type Preview = {
  game_version: string;
  module?: string;
  switches?: Record<string, string>;
  doc_silent_choices?: string[];
  terms_not_implemented?: string[];
  environment?: Record<string, unknown>;
  members: PreviewMember[];
};
