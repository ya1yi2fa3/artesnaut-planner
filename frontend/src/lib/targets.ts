export type TargetOptions = {
  game_version: string;
  monsters: { id: number; name: string }[];
  difficulties: string[];
};

export function targetSearch(monsters: TargetOptions["monsters"], query: string) {
  const term = query.trim();
  const matches = matchingMonsters(monsters, term);
  if (!term) return { matches, selected: undefined };
  const exact = matches.filter(m => String(m.id) === term || m.name === term);
  const selected = exact.length === 1 ? exact[0] : matches.length === 1 ? matches[0] : undefined;
  return { matches, selected };
}

export function matchingMonsters(monsters: TargetOptions["monsters"], query: string) {
  const term = query.trim();
  return term ? monsters.filter(m => m.name.includes(term) || String(m.id) === term) : monsters;
}
