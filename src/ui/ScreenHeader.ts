import type Phaser from 'phaser';
import { Button } from './Button';
import { text } from './text';
import { GAME_W, WOOD_COLOR } from './theme';

export type NavTab = 'menu' | 'inventory' | 'blueprints' | 'characters' | 'arena' | 'rating';

export interface ScreenTitleOpts {
  title?: string;
  titleY?: number;
  /** Строка над заголовком. Без заголовка остаётся в компактной шапке. */
  kicker?: string;
  subtitle?: string;
  foreground?: { text: string; quiet: string };
  tab?: NavTab;
}

const NAV: Array<[NavTab, string]> = [
  ['menu', 'Арена'],
  ['inventory', 'Инвентарь'],
  ['blueprints', 'Чертежи'],
  ['characters', 'Персонаж'],
  ['rating', 'Рейтинг'],
];

function displayTitle(scene: Phaser.Scene, x: number, y: number, title: string, size: number) {
  return text(scene, x, y, title, { kind: 'display', size, color: WOOD_COLOR.title })
    .setOrigin(0.5, 0).setStroke('#281509', 4);
}

export function lobbyTitle(scene: Phaser.Scene, x: number, y: number, title: string, kicker?: string) {
  const heading = displayTitle(scene, x, y + 32, title, 60);
  if (!kicker) return [heading];
  const caption = text(scene, x, y, kicker, { size: 13, color: WOOD_COLOR.lightQuiet }).setOrigin(0.5, 0);
  return [heading, caption];
}

export function screenTitle(scene: Phaser.Scene, opts: ScreenTitleOpts) {
  if (opts.tab || !opts.title) {
    const sub = [opts.kicker, opts.subtitle].filter(Boolean).join(' · ');
    if (sub) {
      const line = text(scene, GAME_W / 2, opts.tab ? 98 : 26, sub, { size: 17, color: opts.foreground?.text ?? WOOD_COLOR.light }).setOrigin(0.5, 0);
      if (!opts.tab) line.setScale(Math.min(1, (GAME_W - 320) / line.width));
    }
    return;
  }
  if (opts.kicker) text(scene, GAME_W / 2, 26, opts.kicker, { size: 18, color: opts.foreground?.quiet ?? WOOD_COLOR.lightQuiet, letterSpacing: 1 }).setOrigin(0.5, 0);
  displayTitle(scene, GAME_W / 2, opts.titleY ?? 46, opts.title, 52);
  if (opts.subtitle) text(scene, GAME_W / 2, 108, opts.subtitle, { size: 18, color: opts.foreground?.text ?? WOOD_COLOR.light }).setOrigin(0.5, 0);
}

export function screenNavigation(scene: Phaser.Scene, active: NavTab, onSelect: (tab: NavTab) => void, preview = false, fight?: number) {
  const width = 168;
  const gap = 8;
  const start = GAME_W / 2 - (NAV.length - 1) * (width + gap) / 2;
  NAV.forEach(([tab, label], i) => {
    const selected = tab === active || (tab === 'menu' && active === 'arena');
    const caption = tab === 'menu' && fight !== undefined ? `Арена · бой ${fight}` : label;
    new Button(scene, start + i * (width + gap), 46, caption, {
      variant: selected ? 'brown' : 'wood', width, height: 54, size: caption.length > 10 ? 17 : 22,
      onClick: () => onSelect(tab),
    }).setName(`nav.${tab}`).setDepth(1).setEnabled(!preview || selected);
  });
}
