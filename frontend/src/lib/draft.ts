import { readTeam, TeamShapeError } from "./team.ts";
import type { Team } from "./types.ts";

export const DRAFT_KEY = "artesnaut.team.draft.v1";

export function readDraft(storage?: Pick<Storage, "getItem">): Team | null {
  const raw = (storage ?? window.localStorage).getItem(DRAFT_KEY);
  if (raw === null) return null;
  const { team, converted } = readTeam(JSON.parse(raw));
  if (converted || typeof team.game_version !== "string" || !team.game_version.trim()) {
    throw new TeamShapeError("下書きのチーム形式またはゲームバージョンが不正です。");
  }
  return team;
}

export function writeDraft(team: Team, storage?: Pick<Storage, "setItem">): boolean {
  try {
    (storage ?? window.localStorage).setItem(DRAFT_KEY, JSON.stringify(team));
    return true;
  } catch {
    return false;
  }
}

export function clearDraft(storage?: Pick<Storage, "removeItem">): boolean {
  try {
    (storage ?? window.localStorage).removeItem(DRAFT_KEY);
    return true;
  } catch {
    return false;
  }
}
