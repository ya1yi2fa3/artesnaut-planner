export type TargetOptions = {
  game_version: string;
  monsters: { id: number; name: string }[];
  difficulties: string[];
};

export function matchingMonsters(monsters: TargetOptions["monsters"], query: string) {
  const term = query.trim();
  return term ? monsters.filter(m => m.name.includes(term) || String(m.id) === term) : monsters;
}
