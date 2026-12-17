import Phaser from 'phaser';
import { Button } from './Button';
import { panel } from './Panel';
import { text } from './text';
import { COLOR, DEPTH, SCREEN_BOTTOM_MARGIN, usesWoodTheme, WOOD_COLOR } from './theme';
import { Tooltip } from './Tooltip';
import { viewportLeft } from './viewport';

/** Мировые координаты от левого верхнего угла, например slot.hit.getBounds(). */
export interface TutorialTarget {
  x: number;
  y: number;
  width: number;
  height: number;
  interactive?: boolean;
}

interface TutorialGuideOptions {
  message: string;
  targets: () => readonly TutorialTarget[];
  onSkip?: () => void;
  onMute?: () => void;
  onNext?: () => void;
  nextLabel?: string;
  /** Пояснение во время анимации боя, кнопки и игровое поле остаются доступными. */
  passive?: boolean;
  placement?: 'top' | 'bottom';
}

export const TUTORIAL_DIALOG_DEPTH = DEPTH.tooltip + 200;
const guides = new WeakMap<Phaser.Game, { destroy(): void }>();
const SKIP_WIDTH = 172;

export function tutorialSkipButton(scene: Phaser.Scene, onSkip: () => void) {
  return new Button(scene, 0, 0, 'Пропустить обучение', {
    width: SKIP_WIDTH, height: 42, size: 15, variant: 'beige', onClick: onSkip,
  });
}

function intersection(a: TutorialTarget, b: TutorialTarget): TutorialTarget | null {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const width = Math.min(a.x + a.width, b.x + b.width) - x;
  const height = Math.min(a.y + a.height, b.y + b.height) - y;
  return width > 0 && height > 0 ? { x, y, width, height, interactive: b.interactive } : null;
}

export function guideBlocksPoint(targets: readonly TutorialTarget[], x: number, y: number) {
  return targets.length > 0 && !targets.some(r => r.interactive !== false &&
    x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height);
}

/** Дополнение объединения прямоугольников. Полосы никогда не перекрываются в полупрозрачном слое. */
export function guideShade(view: TutorialTarget, targets: readonly TutorialTarget[]): TutorialTarget[] {
  const holes = targets.map(r => intersection(view, r)).filter(r => r !== null);
  const edges = Array.from(new Set([view.x, view.x + view.width, ...holes.flatMap(r => [r.x, r.x + r.width])])).sort((a, b) => a - b);
  const pieces: TutorialTarget[] = [];
  for (let i = 1; i < edges.length; i++) {
    const x = edges[i - 1];
    const width = edges[i] - x;
    let y = view.y;
    const inBand = holes.filter(r => r.x < edges[i] && r.x + r.width > x).sort((a, b) => a.y - b.y);
    for (const r of inBand) {
      if (r.y > y) pieces.push({ x, y, width, height: r.y - y });
      y = Math.max(y, r.y + r.height);
    }
    if (y < view.y + view.height) pieces.push({ x, y, width, height: view.y + view.height - y });
  }
  return pieces;
}

/** Бережём кликабельные цели в первую очередь, затем обзорные. */
export function guideNotePosition(view: TutorialTarget, width: number, height: number, targets: readonly TutorialTarget[], placement?: 'top' | 'bottom', bottomMargin = 10) {
  const margin = 10;
  const top = view.y + margin;
  const bottom = Math.max(top, view.y + view.height - height - bottomMargin);
  const centerX = view.x + (view.width - width) / 2;
  const xs = [centerX, view.x + margin, view.x + view.width - width - margin];
  const ys = placement ? [placement === 'top' ? top : bottom] : [bottom, top];
  let best = { x: centerX, y: ys[0] };
  let leastBlocked = Infinity;
  for (const y of ys) for (const x of xs) {
    let blocked = 0;
    for (const target of targets) {
      const overlap = intersection({ x, y, width, height }, target);
      if (overlap) blocked += (overlap.width * overlap.height) / (target.width * target.height) * (target.interactive === false ? 1 : 100);
    }
    if (blocked < leastBlocked) {
      leastBlocked = blocked;
      best = { x, y };
    }
  }
  return best;
}

export function tutorialGuide(scene: Phaser.Scene, opts: TutorialGuideOptions): { destroy(): void } {
  guides.get(scene.game)?.destroy();
  Tooltip.for(scene).hide();
  const colors = usesWoodTheme(scene) ? WOOD_COLOR : COLOR;
  const root = scene.add.container(0, 0).setDepth(DEPTH.tooltip - 100);
  const shade = scene.add.graphics();
  const guard = scene.add.zone(0, 0, 1, 1).setOrigin(0);
  const note = scene.add.container(0, 0);
  const noteWidth = Math.min(700, scene.scale.width - 20);
  const extended = !!opts.onMute;
  const message = text(scene, 16, 0, opts.message, { size: 17, weight: 600, wrap: noteWidth - (extended ? 32 : SKIP_WIDTH + 48) }).setOrigin(0, 0.5);
  const noteHeight = extended ? message.height + 72 : Math.max(66, message.height + 26);
  message.setY(extended ? 10 + message.height / 2 : noteHeight / 2);
  const surface = scene.add.zone(0, 0, noteWidth, noteHeight).setOrigin(0).setInteractive();
  const rowY = extended ? noteHeight - 28 : noteHeight / 2;
  const skip = opts.onSkip && tutorialSkipButton(scene, opts.onSkip).setPosition(noteWidth - SKIP_WIDTH / 2 - 12, rowY);
  note.add([panel(scene, 0, 0, noteWidth, noteHeight, 'light'), surface, message]);
  if (skip) note.add(skip);
  if (opts.onMute) note.add(new Button(scene, noteWidth - SKIP_WIDTH - 119, rowY, 'Отключить подсказки', {
    width: 194, height: 42, size: 15, variant: 'beige', onClick: opts.onMute,
  }));
  if (opts.onNext) note.add(new Button(scene, skip ? 127 : noteWidth - SKIP_WIDTH / 2 - 12, rowY, opts.nextLabel ?? 'Далее', {
    width: skip ? 226 : SKIP_WIDTH, height: 42, size: 16, variant: 'success', onClick: opts.onNext,
  }));
  root.add([shade, guard, note]);

  const keyboard = scene.input.manager.keyboard;
  const keyboardEnabled = keyboard?.enabled;
  let targets: TutorialTarget[] = [];
  let previousWidth = 0;
  let previousHeight = 0;
  let suspended = false;
  const blockedPresses = new Set<Phaser.Input.Pointer>();
  guard.setInteractive({}, (_area: unknown, x: number, y: number) => {
    if (opts.passive || !targets.length) return false;
    // У некоторых штатных слотов действие висит на одном pointerup. Не отпускаем
    // в них указатель, если его нажатие поймал экран обучения (включая мультитач).
    for (const p of blockedPresses) if (p.worldX === x && p.worldY === y) return true;
    return guideBlocksPoint(targets, x, y);
  });
  const blockPress = (p: Phaser.Input.Pointer, _x: number, _y: number, event: Phaser.Types.Input.EventData) => {
    blockedPresses.add(p);
    event.stopPropagation();
  };
  const release = (p: Phaser.Input.Pointer) => { blockedPresses.delete(p); };
  guard.on('pointerdown', blockPress);
  surface.on('pointerdown', blockPress);
  for (const target of [guard, surface, ...(skip ? [skip.hit] : [])]) {
    target.on('wheel', (_p: unknown, _dx: number, _dy: number, _dz: number, e: Phaser.Types.Input.EventData) => e.stopPropagation());
  }
  scene.input.on('pointerup', release);
  scene.input.on('pointerupoutside', release);

  const draw = () => {
    if (suspended) return;
    const { width, height } = scene.scale;
    const view = { x: viewportLeft(scene), y: 0, width, height };
    const next = opts.targets().map(r => intersection(view, r)).filter(r => r !== null);
    const unchanged = width === previousWidth && height === previousHeight && next.length === targets.length && next.every((r, i) => {
      const p = targets[i];
      return r.x === p.x && r.y === p.y && r.width === p.width && r.height === p.height && r.interactive === p.interactive;
    });
    if (unchanged) return;
    targets = next;
    previousWidth = width;
    previousHeight = height;
    if (keyboard && keyboardEnabled !== undefined) keyboard.enabled = keyboardEnabled && (extended && !!opts.passive || !opts.passive && !targets.length);
    shade.clear();
    if (!opts.passive && targets.length) {
      shade.fillStyle(0x000000, 0.6);
      for (const r of guideShade(view, targets)) shade.fillRect(r.x, r.y, r.width, r.height);
      shade.lineStyle(2, colors.highlight, 1);
      for (const r of targets) shade.strokeRect(r.x, r.y, r.width, r.height);
    }
    const pos = guideNotePosition(view, noteWidth, noteHeight, targets, opts.placement, SCREEN_BOTTOM_MARGIN);
    note.setPosition(pos.x, pos.y);
  };
  const dialog = (open: boolean) => {
    suspended = open;
    root.setVisible(!open);
    blockedPresses.clear();
    if (open && keyboard) keyboard.enabled = false;
    if (!open) {
      previousWidth = 0;
      draw();
    }
  };
  draw();
  scene.events.on(Phaser.Scenes.Events.POST_UPDATE, draw);
  scene.events.on('onboarding-dialog', dialog);
  const game = scene.game;
  const cleanup = () => {
    scene.events.off(Phaser.Scenes.Events.POST_UPDATE, draw);
    scene.events.off('onboarding-dialog', dialog);
    scene.input.off('pointerup', release);
    scene.input.off('pointerupoutside', release);
    if (keyboard && keyboardEnabled !== undefined) keyboard.enabled = keyboardEnabled;
    guides.delete(game);
  };
  root.once(Phaser.GameObjects.Events.DESTROY, cleanup);
  const handle = { destroy: () => root.destroy() };
  guides.set(game, handle);
  return handle;
}
