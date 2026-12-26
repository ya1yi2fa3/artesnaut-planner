import { MAX_MEMBERS, newMember } from "./team.ts";
import type { Menu, Team } from "./types.ts";

export { MAX_MEMBERS };
export type RosterAction = "add" | "duplicate" | "remove" | "forward" | "back";

export function editRoster(team: Team, index: number, action: RosterAction, menu: Menu): { team: Team; selected: number } | null {
  const members = team.members.slice();
  if (!Number.isInteger(index) || !members[index]) return null;
  let selected = index;
  if (action === "add" || action === "duplicate") {
    if (members.length >= MAX_MEMBERS) return null;
    selected = members.length;
    members.push(structuredClone(action === "add" ? newMember(menu) : members[index]));
  } else if (action === "remove") {
    if (members.length === 1) return null;
    members.splice(index, 1);
    selected = Math.min(index, members.length - 1);
  } else {
    selected += action === "forward" ? -1 : 1;
    if (!members[selected]) return null;
    [members[index], members[selected]] = [members[selected], members[index]];
  }
  return { team: { ...team, members }, selected };
}
