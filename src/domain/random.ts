export interface RandomSource {
  nextFloat(): number;
  nextInt(bound: number): number;
  nextIntRange(from: number, until: number): number;
  nextBoolean(): boolean;
}

export const defaultRandom: RandomSource = {
  nextFloat: () => Math.random(),
  nextInt: (bound: number) => Math.floor(Math.random() * bound),
  nextIntRange: (from: number, until: number) =>
    from + Math.floor(Math.random() * (until - from)),
  nextBoolean: () => Math.random() < 0.5,
};

export function createSeededRandom(seed: number): RandomSource {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    nextFloat: () => next(),
    nextInt: (bound: number) => Math.floor(next() * bound),
    nextIntRange: (from: number, until: number) =>
      from + Math.floor(next() * (until - from)),
    nextBoolean: () => next() < 0.5,
  };
}
