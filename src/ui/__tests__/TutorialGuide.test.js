import { describe, expect, it, vi } from 'vitest';
import { guideBlocksPoint, guideShade, guideNotePosition } from '../TutorialGuide';

vi.mock('phaser', () => ({ default: {} }));
vi.mock('../Button', () => ({ Button: class {} }));
vi.mock('../Panel', () => ({ panel: () => ({}) }));
vi.mock('../Tooltip', () => ({ Tooltip: {} }));

const view = { x: 0, y: 0, width: 120, height: 80 };
const source = { x: -10, y: 10, width: 40, height: 50 };
const destination = { x: 20, y: 35, width: 42, height: 55 };
const model = { x: 53, y: 5, width: 58, height: 40, interactive: false };

describe('учебная подсветка', () => {
  it('оставляет объединение всех целей открытым даже при наложении и обрезке по краю', () => {
    const shade = guideShade(view, [source, destination, model]);
    let incorrect = 0;
    for (let x = 0; x < 120; x++) for (let y = 0; y < 80; y++) {
      const inHole = (x < 30 && y >= 10 && y < 60) || (x >= 20 && x < 62 && y >= 35)
        || (x >= 53 && x < 111 && y >= 5 && y < 45);
      const layers = shade.filter(r => x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height);
      if (layers.length !== (inHole ? 0 : 1)) incorrect++;
    }
    expect(incorrect).toBe(0);
  });

  it('пропускает ввод в обе интерактивные зоны, включая пересечения с обзорной', () => {
    const targets = [source, destination, model];
    expect(guideBlocksPoint(targets, 5, 15)).toBe(false);
    expect(guideBlocksPoint(targets, 55, 37)).toBe(false);
    expect(guideBlocksPoint(targets, 93, 30)).toBe(true);
    expect(guideBlocksPoint(targets, 44, 27)).toBe(true);
    expect(guideBlocksPoint([], 44, 27)).toBe(false);
  });

  it('освобождает верхнюю часть экрана, когда там находится цель', () => {
    const target = { x: 0, y: 0, width: 120, height: 39 };
    const note = guideNotePosition(view, 96, 20, [target]);
    expect(note.y).toBeGreaterThanOrEqual(39);
    expect(note.y + 20).toBeLessThanOrEqual(80);
  });
});
