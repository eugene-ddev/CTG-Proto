import type Phaser from 'phaser';

/** Уменьшает ширину переноса, пока число строк остаётся прежним. */
export function balancedWordWrap(value: string, label: Phaser.GameObjects.Text): string {
  const maxWidth = label.style.wordWrapWidth;
  if (!maxWidth || !value) return value;
  const { context } = label;
  const wrap = (width: number) => label.advancedWordWrap(value, context, width);
  let widest = maxWidth;
  let balanced = wrap(widest);
  const lines = balanced.split('\n').length;
  if (lines === 1) return balanced;

  // Перенос сохраняет слова целиком, если они помещаются в максимальную ширину.
  let narrowest = Math.ceil(Math.max(...value.trim().split(/\s+/).map(word => context.measureText(word).width)));
  while (narrowest < widest) {
    const width = Math.floor((narrowest + widest) / 2);
    const candidate = wrap(width);
    if (candidate.split('\n').length > lines) narrowest = width + 1;
    else {
      balanced = candidate;
      widest = width;
    }
  }
  return balanced;
}
