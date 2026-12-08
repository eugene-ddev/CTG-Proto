import Phaser from 'phaser';
import type { ArtifactEffect } from '../data/types';
import { ARTIFACT_GLOW } from '../render/anim';
import { DEPTH } from './theme';

type Point = { x: number; y: number };
type Anchor = () => Point | null;

interface ArtifactSource {
  kind: ArtifactEffect['kind'];
  at: Anchor;
  weapons: Anchor[];
}

interface Flight {
  kind: 'lifesteal' | 'reflect' | 'inflict';
  color: number;
  from: () => Point;
  targets: Array<() => Point>;
  via?: Anchor;
  start: number;
  duration: number;
}

const TAU = 2 * Math.PI;

/** Ореолы, связи с оружием и перенос энергии поверх обеих камер боя. */
export class BattleArtifactFx {
  private readonly g: Phaser.GameObjects.Graphics;
  private sources: ArtifactSource[] = [];
  private flight?: Flight;
  private arrival?: { targets: Point[]; color: number; start: number };
  private timer?: Phaser.Time.TimerEvent;

  constructor(private readonly scene: Phaser.Scene) {
    this.g = scene.add.graphics().setDepth(DEPTH.ui - 1).setBlendMode(Phaser.BlendModes.ADD);
    scene.events.on(Phaser.Scenes.Events.UPDATE, this.draw, this);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      scene.events.off(Phaser.Scenes.Events.UPDATE, this.draw, this);
      this.clear();
    });
  }

  setSources(sources: ArtifactSource[]) {
    this.sources = sources;
  }

  fly(kind: 'lifesteal' | 'reflect', from: () => Point, to: () => Point, duration: number, onArrival: () => void, via?: Anchor) {
    this.launch({ kind, color: ARTIFACT_GLOW[kind], from, targets: [to], duration, via }, onArrival);
  }

  cast(color: number, from: () => Point, targets: Array<() => Point>, duration: number, onArrival: () => void) {
    this.launch({ kind: 'inflict', color, from, targets, duration }, onArrival);
  }

  private launch(flight: Omit<Flight, 'start'>, onArrival: () => void) {
    this.flight = { ...flight, start: this.scene.time.now };
    this.timer = this.scene.time.delayedCall(flight.duration, () => {
      this.flight = undefined;
      this.timer = undefined;
      this.arrival = { targets: flight.targets.map((to) => to()), color: flight.color, start: this.scene.time.now };
      onArrival();
    });
  }

  clear() {
    this.timer?.remove();
    this.timer = undefined;
    this.sources = [];
    this.flight = undefined;
    this.arrival = undefined;
    if (this.g.active) this.g.clear();
  }

  private draw() {
    const now = this.scene.time.now;
    this.g.clear();
    for (const { kind, at, weapons } of this.sources) {
      const origin = at();
      if (!origin) continue;
      const color = ARTIFACT_GLOW[kind];
      const pulse = 0.5 + Math.sin(now / 185) * 0.5;
      this.glow(origin, color, 28 + 4 * pulse, 0.26 + 0.08 * pulse);
      for (let i = 0; i < 3; i++) {
        const angle = now / 400 + i * TAU / 3;
        this.g.fillStyle(color, 0.42 + pulse * 0.23).fillCircle(origin.x + Math.cos(angle) * 26, origin.y + Math.sin(angle) * 18, 1.6);
      }
      for (const weapon of weapons) {
        const end = weapon();
        if (end) this.drawAura(origin, end, color, now);
      }
    }
    if (this.arrival) {
      const { targets, color, start } = this.arrival;
      const u = (now - start) / 240;
      if (u >= 1) this.arrival = undefined;
      else for (const at of targets) {
        this.g.lineStyle(2.5, color, 0.9 * (1 - u)).strokeCircle(at.x, at.y, 6 + 26 * u);
        this.glow(at, color, 24 * (1 - u / 2), 0.85 * (1 - u));
      }
    }
    if (this.flight) this.drawFlight(this.flight, now);
  }

  private glow(at: Point, color: number, radius: number, strength: number) {
    for (let i = 4; i >= 1; i--) {
      this.g.fillStyle(color, strength * (5 - i) / 13).fillCircle(at.x, at.y, radius * i / 4);
    }
  }

  private drawAura(from: Point, to: Point, color: number, now: number) {
    const dx = to.x - from.x, dy = to.y - from.y;
    const length = Math.hypot(dx, dy);
    if (length < 4) return;
    const point = (u: number, strand: number) => {
      const bend = Math.sin(Math.PI * u) * (-12 + 7 * Math.sin(u * TAU + now / 220 + strand));
      return new Phaser.Math.Vector2(from.x + dx * u - dy / length * bend, from.y + dy * u + dx / length * bend);
    };
    for (let strand = 0; strand < 2; strand++) {
      const path = Array.from({ length: 17 }, (_, i) => point(i / 16, strand * Math.PI));
      this.g.lineStyle(7, color, 0.16).strokePoints(path);
      this.g.lineStyle(1.9, strand ? 0xffefd0 : color, 0.72).strokePoints(path);
    }
    for (let i = 0; i < 5; i++) {
      const u = (now / 740 + i / 5) % 1;
      const p = point(u, i % 2 * Math.PI);
      this.g.fillStyle(0xffe8a6, 0.82).fillCircle(p.x, p.y, 2.3);
    }
    this.glow(to, color, 15, 0.4);
  }

  private drawFlight({ kind, color, from, targets, via, start, duration }: Flight, now: number) {
    const u = Phaser.Math.Clamp((now - start) / duration, 0, 1);
    const origin = from();
    const mirror = via?.();
    const reflect = kind === 'reflect';
    const cast = kind === 'inflict';
    const arc = (a: Point, b: Point, t: number, lift: number): Point => ({
      x: Phaser.Math.Linear(a.x, b.x, t),
      y: Phaser.Math.Linear(a.y, b.y, t) - Math.sin(Math.PI * t) * lift,
    });
    this.glow(origin, color, 22, (1 - u) * 0.46);
    const bounce = 0.28;
    if (mirror && u >= bounce && u < bounce + 0.38) {
      const pulse = (u - bounce) / 0.38;
      this.glow(mirror, color, 40, 1 - pulse);
      this.g.lineStyle(3, 0xf3edff, 0.9 * (1 - pulse)).strokeCircle(mirror.x, mirror.y, 10 + 25 * pulse);
    }
    for (const to of targets) {
      const goal = to();
      const point = (t: number, spread = 0) => {
        if (mirror && t < bounce) return arc(origin, mirror, t / bounce, 14);
        if (mirror) return arc(mirror, goal, (t - bounce) / (1 - bounce), 70);
        return arc(origin, goal, t, (reflect ? 64 : cast ? 56 : 34) + spread);
      };
      const count = cast ? 8 : 13;
      for (let i = count; i >= 1; i--) {
        const t = u - i * (reflect ? 0.016 : 0.027);
        if (t < 0) continue;
        const p = point(t, reflect || cast ? 0 : Math.sin(i + now / 110) * 13);
        const strength = (count + 1 - i) / count;
        this.g.fillStyle(color, 0.74 * strength).fillCircle(p.x, p.y, 1.8 + 4.5 * strength);
      }
      const head = point(u);
      this.glow(head, color, reflect ? 35 : 24, 0.9);
      this.g.fillStyle(reflect ? 0xf3edff : 0xffffff, 0.94).fillCircle(head.x, head.y, reflect ? 9 : 5);
      if (reflect) this.g.lineStyle(2, color, 0.9).strokeCircle(head.x, head.y, 14 + Math.sin(now / 40) * 1.5);
    }
  }
}
