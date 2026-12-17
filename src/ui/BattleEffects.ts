import Phaser from 'phaser';
import { disabledEffect, statDisabledTitle } from '../data/labels';
import type { Stat, WeaponPattern } from '../data/types';
import type { Side } from '../core/battle';
import { shade } from '../render/iso';
import { panel } from './Panel';
import { text } from './text';
import { DEPTH, WOOD_COLOR as COLOR, WOOD_STAT_COLOR as STAT_COLOR } from './theme';

/** Разлёт кубиков-осколков цвета куба: летят вверх-в стороны и падают, вращаясь. */
export function burst(scene: Phaser.Scene, x: number, y: number, color: number, count: number, power = 1) {
  for (let i = 0; i < count; i++) {
    const size = Phaser.Math.Between(4, 8) * (power > 1 ? 1.2 : 1);
    const k = Phaser.Math.FloatBetween(0.7, 1.25);
    const c = shade(color, k);
    const r = scene.add.rectangle(x, y, size, size, c).setStrokeStyle(1, shade(color, 0.55), 0.9).setDepth(DEPTH.ui - 1);
    r.setAngle(Phaser.Math.Between(0, 90));
    const ang = Phaser.Math.FloatBetween(-Math.PI * 0.95, -Math.PI * 0.05); // вверх и в стороны
    const v = Phaser.Math.FloatBetween(90, 230) * power;
    const vx = Math.cos(ang) * v, vy = Math.sin(ang) * v;
    const g = 620;
    const life = Phaser.Math.Between(520, 820);
    const spin = Phaser.Math.Between(-540, 540);
    scene.tweens.addCounter({
      from: 0,
      to: life / 1000,
      duration: life,
      onUpdate: (tw) => {
        const t = tw.getValue() ?? 0;
        r.setPosition(x + vx * t, y + vy * t + (g * t * t) / 2);
        r.setAngle(r.angle + spin / 60);
        r.setAlpha(Math.min(1, 2.2 * (1 - (t * 1000) / life)));
      },
      onComplete: () => r.destroy(),
    });
  }
}

/** Сплэш в месте удара: вспышка, кольцо и лучи. */
export function splash(scene: Phaser.Scene, x: number, y: number, crit: boolean, color = 0xffffff) {
  const g = scene.add.graphics().setDepth(DEPTH.ui - 1);
  const rays = Array.from({ length: crit ? 10 : 7 }, (_, i) => (i / (crit ? 10 : 7)) * Math.PI * 2 + Phaser.Math.FloatBetween(-0.2, 0.2));
  const maxR = crit ? 78 : 56;
  scene.tweens.addCounter({
    from: 0,
    to: 1,
    duration: crit ? 520 : 420,
    ease: 'Cubic.easeOut',
    onUpdate: (tw) => {
      const u = tw.getValue() ?? 0;
      const a = 1 - u;
      g.clear();
      g.fillStyle(color, 0.9 * a).fillCircle(x, y, 8 + 22 * u * (1 - u) * 4 * (crit ? 1.3 : 1));
      g.fillStyle(crit ? COLOR.highlight : 0xfff3c4, 0.5 * a).fillCircle(x, y, 4 + 30 * u);
      g.lineStyle(crit ? 5 : 4, crit ? COLOR.highlight : color, a).strokeCircle(x, y, maxR * u);
      g.lineStyle(crit ? 4 : 3, color, a);
      for (const t of rays) {
        const r0 = maxR * (0.25 + 0.6 * u), r1 = maxR * (0.45 + 0.75 * u);
        g.lineBetween(x + Math.cos(t) * r0, y + Math.sin(t) * r0 * 0.75, x + Math.cos(t) * r1, y + Math.sin(t) * r1 * 0.75);
      }
    },
    onComplete: () => g.destroy(),
  });
}

/**
 * Число урона летит по параболе «с физикой»: подпрыгивает от места попадания в сторону от атакующего
 * и падает. Чем больше урон — тем крупнее число и тем оно «тяжелее»: ниже прыжок, медленнее в сторону.
 */
export function damageNumber(scene: Phaser.Scene, x: number, y: number, dmg: number, color: string, spread: boolean, side: Side, hit?: { pattern: WeaponPattern; crit: boolean; armored: boolean; pierced: boolean }, boost?: number) {
  const v = Math.round(dmg * 10) / 10;
  const heavy = Phaser.Math.Clamp(dmg / 400, 0, 1); // 0 — лёгкое, 1 — тяжёлое (400+ урона; прочность куба — 100)
  const size = spread ? 22 : Math.round((24 + 26 * heavy) * (hit?.crit ? 1.3 : 1) * 1.35);
  const label = text(scene, 0, 0, `−${v}`, { kind: 'display', size, color })
    .setOrigin(0.5)
    .setStroke('#140a02', spread ? 4 : 6)
    .setShadow(0, 3, '#000000', 4, true, true)
    .setDepth(DEPTH.ui);
  const t = scene.add.container(x, y).setDepth(DEPTH.ui);
  const fx = scene.add.graphics();
  t.add([fx, label]);
  const edge = label.width / 2;
  const h = size / 2;
  if (boost) {
    t.add(text(scene, 0, -h - 14, `РУНА ×${boost}`, { kind: 'display', size: 14, color }).setOrigin(0.5).setStroke('#140a02', 3));
  }
  if (hit?.crit) {
    fx.fillStyle(0xffb72e);
    for (let i = 0; i < 8; i++) {
      const a = (i + 0.5) * Math.PI / 4;
      fx.fillTriangle(Math.cos(a - 0.16) * edge, Math.sin(a - 0.16) * h,
        Math.cos(a + 0.16) * edge, Math.sin(a + 0.16) * h,
        Math.cos(a) * (edge + 12), Math.sin(a) * (h + 14));
    }
  }
  fx.lineStyle(3, 0xffdb9c);
  switch (hit?.pattern) {
    case 'precise':
      for (const d of [-1, 1]) {
        fx.lineBetween(d * (edge + 3), -6, d * (edge + 3), 6);
        fx.lineBetween(d * edge, 0, d * (edge + 7), 0);
      }
      break;
    case 'cleave':
      label.setAngle(-10);
      fx.lineBetween(-edge - 7, h + 3, edge + 5, -h);
      break;
    case 'pierce':
      fx.lineBetween(-edge - 14, 2, edge + 7, 2);
      fx.fillStyle(0xffdb9c).fillTriangle(edge, -3, edge + 10, 2, edge, 7);
      break;
    case 'crush':
    case 'sweep':
      label.setScale(1.14, 0.88);
      scene.tweens.add({ targets: label, scaleY: 1, duration: 180, ease: 'Back.easeOut' });
      break;
    case 'split':
      fx.fillStyle(0xffab64);
      for (const d of [-1, 1]) fx.fillTriangle(d * edge, 4, d * (edge + 9), -8, d * (edge + 6), 9);
      break;
    case 'carry':
      fx.lineBetween(-edge, h + 2, edge, h + 2);
      break;
  }
  if (hit?.armored) {
    const sx = edge * 1.15 + 22;
    fx.fillStyle(0x72baff).lineStyle(2, 0x19324c);
    fx.beginPath().moveTo(sx - 8, -9).lineTo(sx + 8, -9).lineTo(sx + 7, 2)
      .lineTo(sx, 10).lineTo(sx - 7, 2).closePath().fillPath().strokePath();
    if (hit.pierced) fx.beginPath().moveTo(sx + 2, -8).lineTo(sx - 2, -1).lineTo(sx + 1, 1).lineTo(sx - 2, 6).strokePath();
  }
  // в сторону от атакующего: урон по противнику летит вправо, по игроку — влево
  const away = side === 'enemy' ? 1 : -1;
  const vx = away * Phaser.Math.FloatBetween(90, 170) * (1 - 0.6 * heavy) * (spread ? 1.2 : 1) + Phaser.Math.FloatBetween(-20, 20);
  const vy = -Phaser.Math.FloatBetween(400, 470) * (1 - 0.25 * heavy) * (spread ? 0.8 : 1);
  const g = 800 + 200 * heavy; // тяжёлое падает быстрее
  const life = 1050;
  t.setScale(0.4);
  scene.tweens.add({ targets: t, scale: 1, duration: 140, ease: 'Back.easeOut' });
  // парабола без отскоков; лёгкое число крутится сильнее, тяжёлое почти не крутится
  const spin = away * Phaser.Math.FloatBetween(30, 90) * (1 - heavy);
  scene.tweens.addCounter({
    from: 0,
    to: life / 1000,
    duration: life,
    onUpdate: (tw) => {
      const s = tw.getValue() ?? 0;
      t.setPosition(x + vx * s, y + vy * s + (g * s * s) / 2);
      t.setAngle(spin * s);
      t.setAlpha(Math.min(1, (1 - (s * 1000) / life) * 3));
    },
    onComplete: () => t.destroy(),
  });
}

/** Крупная надпись над моделью: характеристика отключена порогом. */
export function announceDisabledStat(scene: Phaser.Scene, x: number, stat: Stat, duration: number) {
  const hex = `#${STAT_COLOR[stat].toString(16).padStart(6, '0')}`;
  const box = scene.add.container(x, 246).setDepth(DEPTH.ui + 1);
  const title = text(scene, 0, 0, statDisabledTitle(stat).toUpperCase(), { kind: 'display', size: 34, color: hex }).setOrigin(0.5).setStroke('#000000', 6);
  const sub = text(scene, 0, 32, disabledEffect(stat), { size: 16, color: COLOR.light }).setOrigin(0.5).setStroke('#000000', 4);
  box.add([title, sub]).setScale(0.6).setAlpha(0);
  scene.tweens.add({ targets: box, scale: 1, alpha: 1, duration: 180, ease: 'Back.easeOut' });
  scene.tweens.add({ targets: box, alpha: 0, y: 226, delay: duration - 320, duration: 320, ease: 'Cubic.easeIn', onComplete: () => box.destroy() });
  scene.cameras.main.shake(140, 0.003);
}

export function healNumber(scene: Phaser.Scene, position: () => { x: number; y: number }, hp: number, delay: number) {
  const amount = Math.round(hp * 10) / 10;
  const label = text(scene, 0, 0, amount ? `+${amount}` : '+<0.1', { kind: 'display', size: 30, color: '#83e29a' })
    .setOrigin(0.5, 1)
    .setStroke('#140a02', 5)
    .setShadow(0, 3, '#000000', 4, true, true)
    .setDepth(DEPTH.ui)
    .setAlpha(0);
  scene.tweens.addCounter({
    from: 0,
    to: 1,
    delay,
    duration: 1100,
    onUpdate: (tween) => {
      const progress = tween.getValue() ?? 0;
      const { x, y } = position();
      const rise = Phaser.Math.Easing.Quadratic.Out(progress);
      label.setPosition(x, y - 18 - 50 * rise)
        .setScale(0.66 + 0.34 * Phaser.Math.Easing.Back.Out(Math.min(1, progress * 7)))
        .setAlpha(Math.min(1, (1 - progress) * 3.4));
    },
    onComplete: () => label.destroy(),
  });
}

export function battleFloat(scene: Phaser.Scene, x: number, y: number, s: string, color: string, size = 20, backdrop = false) {
  const t = text(scene, x, y, s, { kind: 'display', size, color }).setOrigin(0.5).setStroke('#000000', 4).setDepth(DEPTH.ui);
  const label = backdrop
    ? scene.add.container(x, y, [panel(scene, -t.width / 2 - 16, -t.height / 2 - 6, t.width + 32, t.height + 12, 'brown'), t.setPosition(0, 0)]).setDepth(DEPTH.ui)
    : t;
  scene.tweens.add({ targets: label, y: y - 46, alpha: 0, duration: 900, ease: 'Cubic.easeOut', onComplete: () => label.destroy() });
}
