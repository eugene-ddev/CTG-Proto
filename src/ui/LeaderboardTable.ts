import Phaser from 'phaser';
import type { LeaderRow, LeaderboardView } from '../net/client';
import type { Card } from './Panel';
import { Pager } from './Pager';
import { text } from './text';
import { surfacePalette } from './theme';

const ROW_H = 26;
const PER_PAGE = 12;

export function leaderboardTable(scene: Phaser.Scene, card: Card, view: LeaderboardView) {
  let page = 0;
  const w = card.innerW;
  const c = card.content;
  const { surface } = card;
  const palette = surfacePalette(scene, surface);
  card.setAside(`игроков: ${view.total}${view.me ? ` · твоё место: ${view.me.rank}` : ''}`);
  const cols = { rank: 50, name: 82, rating: w - 300, wins: w - 180, losses: w - 60 };
  const head = (x: number, label: string, right = false) => c.add(text(scene, x, 0, label, { size: 12, color: palette.inkQuiet, letterSpacing: 1 }).setOrigin(right ? 1 : 0, 0));
  head(cols.rank, 'МЕСТО', true);
  head(cols.name, 'ИГРОК');
  head(cols.rating, 'РЕЙТИНГ', true);
  head(cols.wins, 'ПОБЕД', true);
  head(cols.losses, 'ПОРАЖЕНИЙ', true);
  const body = scene.add.container(0, 26);
  c.add(body);
  const row = (r: LeaderRow, y: number) => {
    if (r.me) {
      const bg = scene.add.graphics();
      bg.fillStyle(0xf2b312, 0.28).fillRoundedRect(-6, y - 4, w + 12, ROW_H - 2, 4);
      body.add(bg);
    }
    const weight = r.me ? 700 : 400;
    body.add(text(scene, cols.rank, y, String(r.rank), { kind: 'mono', size: 15, weight, surface }).setOrigin(1, 0));
    body.add(text(scene, cols.name, y, r.me ? `${r.name} · ты` : r.name, { size: 16, weight, surface }));
    body.add(text(scene, cols.rating, y, String(r.rating), { kind: 'mono', size: 15, weight: 700, surface }).setOrigin(1, 0));
    body.add(text(scene, cols.wins, y, String(r.wins), { kind: 'mono', size: 15, color: palette.win }).setOrigin(1, 0));
    body.add(text(scene, cols.losses, y, String(r.losses), { kind: 'mono', size: 15, color: palette.lose }).setOrigin(1, 0));
  };
  const pages = Math.max(1, Math.ceil(view.top.length / PER_PAGE));
  const draw = () => {
    body.removeAll(true);
    if (!view.top.length) {
      body.add(text(scene, w / 2, 170, 'В таблице пока никого.', { size: 16, surface }).setOrigin(0.5));
      return;
    }
    page = Phaser.Math.Clamp(page, 0, pages - 1);
    const rows = view.top.slice(page * PER_PAGE, (page + 1) * PER_PAGE);
    rows.forEach((r, k) => row(r, k * ROW_H));
    let y = rows.length * ROW_H;
    // своё место ниже показанных первых — строки вокруг него
    if (view.around.length && page === pages - 1) {
      body.add(text(scene, w / 2, y + 2, '· · ·', { size: 14, color: palette.inkQuiet }).setOrigin(0.5, 0));
      y += ROW_H;
      view.around.slice(0, Math.max(0, Math.floor((card.innerH - 70 - y) / ROW_H))).forEach((r, k) => row(r, y + k * ROW_H));
    }
    if (pages > 1) {
      const pager = new Pager(scene, w / 2, card.innerH - 42, (p) => { page = p; draw(); });
      body.add(pager.set(page, pages));
    }
  };
  draw();
}
