export type Sequencer = {
  next: () => number;
  isCurrent: (token: number) => boolean;
};

export function createSequencer(): Sequencer {
  let current = 0;
  return {
    next: () => {
      current += 1;
      return current;
    },
    isCurrent: (token) => token === current
  };
}

export async function applyIfCurrent<T>(sequencer: Sequencer, token: number, work: Promise<T>, apply: (value: T) => void): Promise<boolean> {
  const value = await work;
  if (!sequencer.isCurrent(token)) return false;
  apply(value);
  return true;
}
