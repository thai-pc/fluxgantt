/** Applies the difference between two `style` strings property by property. */
export function syncStyle(
  node: HTMLElement,
  prev: string | null | undefined,
  next: string | null | undefined,
): void {
  if (prev === next) return;
  const parse = (css: string | null | undefined): CSSStyleDeclaration => {
    const el = node.ownerDocument.createElement('div');
    el.style.cssText = css ?? '';
    return el.style;
  };
  const before = parse(prev);
  const after = parse(next);
  for (const name of Array.from(before)) {
    if (!after.getPropertyValue(name)) node.style.removeProperty(name);
  }
  for (const name of Array.from(after)) {
    const value = after.getPropertyValue(name);
    const priority = after.getPropertyPriority(name);
    if (value !== before.getPropertyValue(name) || priority !== before.getPropertyPriority(name)) {
      node.style.setProperty(name, value, priority);
    }
  }
}
