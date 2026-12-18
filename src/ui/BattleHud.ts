import type Phaser from 'phaser';
import { STAT_SHORT } from '../data/labels';
import type { EffectId, Stat } from '../data/types';
import { ResourceBar } from './ResourceBar';
import { text } from './text';
import { ARENA_FOREGROUND, DEPTH, WOOD_COLOR as COLOR, WOOD_STAT_COLOR as STAT_COLOR } from './theme';
import { attachTooltip, type TooltipContent } from './Tooltip';

const BAR_W = 250;
const ICON = { w: 42, h: 24, gap: 6, y: 140 };

export const BATTLE_EQUIPMENT_SLOT_SIZE = 52;
export const BATTLE_EQUIPMENT_SLOT_GAP = 8;

export const EFFECT_STATUS = {
  shield: { label: 'ЩИТ', color: 0x5f9fe8 },
  burn: { label: 'ГОР', color: 0xe8661a },
  poison: { label: 'ЯД', color: 0x3fae2c },
  freeze: { label: 'ЛЁД', color: 0x6cc4ec },
} satisfies Record<EffectId, { label: string; color: number }>;

export const STUN_STATUS = { key: 'stun', label: 'ОГЛ', color: 0xc9a227 };

export interface StatusIcon {
  key: string;
  label: string;
  color: number;
  slash?: boolean;
  count?: number;
  tooltip: () => TooltipContent;
}

export function fighterHud(scene: Phaser.Scene, edge: number, y: number, fighter: string, right = false,
  foreground: { text: string; quiet: string } = ARENA_FOREGROUND.dark) {
  const ox = right ? 1 : 0;
  const barX = right ? edge - BAR_W : edge;
  const name = text(scene, edge, y + 16, fighter, { kind: 'display', size: 24, color: foreground.text }).setOrigin(ox, 0);
  const critText = text(scene, edge, y + 44, '', { size: 11, color: foreground.quiet }).setOrigin(ox, 0);
  const dodgeText = text(scene, edge, y + 44, '', { size: 11, color: foreground.quiet }).setOrigin(ox, 0);
  const hp = new ResourceBar(scene, barX, y + 62, BAR_W, 14, COLOR.hp, 'КБ', true);
  const st = new ResourceBar(scene, barX, y + 79, BAR_W, 11, COLOR.stamina, 'ВН', true);
  const mp = new ResourceBar(scene, barX, y + 93, BAR_W, 11, COLOR.mana, 'МН', true);
  // полоса целей под барами: характеристики бойца в порядке атаки соперника, ширина — по числу кубов (куда целит соперник)
  const targets = scene.add.container(barX, y + 110);
  const status = scene.add.container(0, y + ICON.y);
  return { name, critText, dodgeText, hp, st, mp, targets, status };
}

export function drawBattleStatus(scene: Phaser.Scene, container: Phaser.GameObjects.Container, edge: number, right: boolean, icons: readonly StatusIcon[]) {
  icons.forEach((ic, k) => {
    const step = ICON.w + ICON.gap;
    const x = right ? edge - ICON.w - k * step : edge + k * step;
    const g = scene.add.graphics();
    g.fillStyle(0x16171a, 0.9).fillRoundedRect(x, 0, ICON.w, ICON.h, 4);
    g.fillStyle(ic.color, 1).fillRoundedRect(x + 2, 2, ICON.w - 4, ICON.h - 4, 3);
    const label = text(scene, x + ICON.w / 2, ICON.h / 2, ic.label, { kind: 'mono', size: 11, weight: 700, color: '#ffffff' }).setOrigin(0.5).setStroke('#000000', 3);
    const parts: Phaser.GameObjects.GameObject[] = [g, label];
    if (ic.slash) {
      // перечёркнуто: тёмная подложка + светлая черта, видна на любом цвете характеристики
      g.lineStyle(5, 0x000000, 0.85).lineBetween(x + 4, ICON.h - 3, x + ICON.w - 4, 3);
      g.lineStyle(2, 0xffffff, 1).lineBetween(x + 4, ICON.h - 3, x + ICON.w - 4, 3);
    }
    if (ic.count) parts.push(text(scene, x + ICON.w - 2, ICON.h + 1, `×${ic.count}`, { kind: 'mono', size: 10, weight: 700, color: COLOR.light }).setOrigin(1, 0.5).setStroke('#000000', 3));
    const hit = scene.add.rectangle(x, 0, ICON.w, ICON.h, 0x000000, 0).setOrigin(0).setInteractive();
    attachTooltip(hit, ic.tooltip);
    parts.push(hit);
    container.add(parts);
  });
}

export function drawBattleTargets(scene: Phaser.Scene, box: Phaser.GameObjects.Container, segments: ReadonlyArray<{ st: Stat; n: number; alive: number }>, width = 250) {
  box.removeAll(true);
  const segs = segments.filter((segment) => segment.n > 0);
  if (!segs.length) return;
  const total = segs.reduce((sum, segment) => sum + segment.n, 0);
  const H = 18;
  const gap = 3;
  const current = segs.find((x) => x.alive > 0)?.st;
  const usable = width - gap * (segs.length - 1);
  const g = scene.add.graphics();
  box.add(g);
  let x = 0;
  for (const sg of segs) {
    const w = (usable * sg.n) / total;
    const c = STAT_COLOR[sg.st];
    g.fillStyle(c, 0.22).fillRect(x, 0, w, H);
    g.fillStyle(c, 1).fillRect(x, 0, (w * sg.alive) / sg.n, H);
    const on = sg.st === current;
    g.lineStyle(on ? 2 : 1, on ? COLOR.highlight : 0x000000, on ? 1 : 0.35).strokeRect(x, 0, w, H);
    if (w > 34) box.add(text(scene, x + w / 2, H / 2, w > 70 ? `${STAT_SHORT[sg.st]} ${sg.alive}/${sg.n}` : `${sg.alive}`, { kind: 'mono', size: 10, weight: 700, color: '#ffffff' }).setOrigin(0.5).setStroke('#000000', 3));
    if (on) g.fillStyle(COLOR.highlight, 1).fillTriangle(x + w / 2 - 6, H + 9, x + w / 2 + 6, H + 9, x + w / 2, H + 2);
    x += w + gap;
  }
}

export function battleTurnMarker(scene: Phaser.Scene, x: number, y: number, visible = false) {
  const marker = scene.add.container(x, y).setDepth(DEPTH.ui);
  const arrow = scene.add.graphics();
  arrow.fillStyle(COLOR.highlight, 1).fillTriangle(-17, -10, 17, -10, 0, 12);
  arrow.lineStyle(2, 0x2b1a0a, 0.8).strokeTriangle(-17, -10, 17, -10, 0, 12);
  const label = text(scene, 0, -32, 'ХОДИТ', { kind: 'display', size: 28, color: COLOR.title }).setOrigin(0.5).setStroke('#140a02', 4);
  const cue = scene.add.container(0, 0, [arrow, label]);
  marker.add(cue);
  scene.tweens.add({ targets: cue, y: 8, duration: 450, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  marker.setVisible(visible);
  return marker;
}

export function battleSlotDivider(scene: Phaser.Scene, x: number, y: number, color: number = ARENA_FOREGROUND.dark.divider) {
  return scene.add.rectangle(x, y, 2, 64, color, 0.35);
}

export function battleCooldown(scene: Phaser.Scene, x: number, y: number) {
  return text(scene, x, y, '', { kind: 'display', size: 24, color: '#ffffff' }).setOrigin(0.5).setStroke('#000000', 4);
}
