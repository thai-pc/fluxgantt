/** `items` sorted by the insertion position each one has in `pos`. */
export const inOrder = <T extends object>(pos: WeakMap<T, number>, items: Iterable<T> = []): T[] =>
  [...items].sort((a, b) => pos.get(a)! - pos.get(b)!);
