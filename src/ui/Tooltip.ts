import Phaser from 'phaser';
import { isDragRelease, setDragging } from './dragGuard';
import { panel, dottedLine } from './Panel';
import { text } from './text';
import { COLOR, DEPTH, GAME_W, SCREEN_CONTENT_BOTTOM, WOOD_COLOR, usesWoodTheme } from './theme';
import { createSpreadView } from './SpreadView';
import { createItemIcon } from './ItemIcon';
import { PATTERN_LABEL } from '../data/labels';
import type { Item, WeaponPattern, WeaponPerk } from '../data/types';
import { viewportLeft } from './viewport';

export interface TooltipContent {
  title?: string;
  /** Строки «метка — значение», как в «Характеристиках слота». */
  rows?: Array<[label: string, value: string, color?: string, icon?: Item]>;
  note?: string;
  /** Подробности под зажатым Alt (у оружия — прокачка). Есть — внизу подсказка «Alt — …». */
  alt?: TooltipContent;
  /** Что показывает alt — для подсказки внизу («прокачка»). */
  altLabel?: string;
  /** Схема удара оружия — рисуется кубами после строк (вместо строки «Удар»). */
  strike?: { pattern: WeaponPattern; perk?: WeaponPerk; desc: string };
  /** Уровни прокачки (Alt): подпись, схема удара, описание; on — уровень взят (тёмный), иначе бледнее. */
  levels?: Array<{ label: string; desc: string; on: boolean } & ({ pattern: WeaponPattern; perk?: WeaponPerk } | { icon: Item })>;
}

const WIDTH = 260;
/** Ещё не взятые уровни прокачки — бледнее обычного «тихого» текста. */
const LEVEL_PALE = '#b39a7c';
const registry = new WeakMap<Phaser.Scene, Tooltip>();

// Alt зажат — открытые тултипы показывают alt-вариант. Слушаем окно: Phaser-клавиатура теряет keyup при смене фокуса.
let altHeld = false;
const live = new Set<Tooltip>();
function setAlt(v: boolean) {
  if (altHeld === v) return;
  altHeld = v;
  for (const t of live) t.refresh();
}
if (typeof window !== 'undefined') {
  // preventDefault — иначе Alt в Chrome/Firefox на Windows уводит фокус в меню браузера
  window.addEventListener('keydown', (e) => { if (e.key === 'Alt') { e.preventDefault(); setAlt(true); } });
  window.addEventListener('keyup', (e) => { if (e.key === 'Alt') { e.preventDefault(); setAlt(false); } });
  window.addEventListener('blur', () => setAlt(false));
}

/** Одна всплывашка на сцену, следует за курсором. */
export class Tooltip {
  private root: Phaser.GameObjects.Container;
  private last: { target: Phaser.GameObjects.GameObject; content: TooltipContent; x: number; y: number } | null = null;

  static for(scene: Phaser.Scene): Tooltip {
    let t = registry.get(scene);
    if (!t) {
      const tip = new Tooltip(scene);
      t = tip;
      registry.set(scene, tip);
      live.add(tip);
      const checkTarget = () => tip.checkTarget();
      scene.events.on(Phaser.Scenes.Events.POST_UPDATE, checkTarget);
      scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
        scene.events.off(Phaser.Scenes.Events.POST_UPDATE, checkTarget);
        registry.delete(scene);
        live.delete(tip);
      });
    }
    return t;
  }

  private constructor(private scene: Phaser.Scene) {
    this.root = scene.add.container(0, 0).setDepth(DEPTH.tooltip).setVisible(false);
  }

  private checkTarget() {
    if (this.last && !canShowTooltip(this.last.target)) this.hide();
  }

  /** Перерисовать открытый тултип (зажали / отпустили Alt). */
  refresh() {
    this.checkTarget();
    if (this.last && this.root.visible && this.root.active) {
      const { target, content, x, y } = this.last;
      this.show(target, content, x, y);
    }
  }

  show(target: Phaser.GameObjects.GameObject, base: TooltipContent, x: number, y: number) {
    this.last = { target, content: base, x, y };
    const content = altHeld && base.alt ? base.alt : base;
    const altHint = base.alt ? (content === base ? `Зажми Alt — ${base.altLabel ?? 'подробнее'}` : null) : null;
    this.root.removeAll(true);
    const s = this.scene;
    const wood = usesWoodTheme(s);
    const palette = wood ? WOOD_COLOR : COLOR;
    const pad = 14;
    const items: Phaser.GameObjects.GameObject[] = [];
    let cy = pad;

    if (content.title) {
      const title = text(s, pad, cy - 2, content.title, {
        kind: wood ? 'body' : 'display', size: wood ? 18 : 20, weight: wood ? 700 : undefined,
        wrap: wood ? WIDTH - pad * 2 : undefined,
      });
      items.push(title);
      cy += wood ? title.height + 10 : 28;
    }
    for (const [label, value, color, icon] of content.rows ?? []) {
      const labelX = icon ? pad + 25 : pad;
      if (icon) {
        const view = createItemIcon(s, icon, 23);
        items.push(view.setPosition(pad + 10, cy + 8));
      }
      const l = text(s, labelX, cy, label.toUpperCase(), { size: 13, color: palette.inkQuiet });
      items.push(l);
      const v = text(s, WIDTH - pad, cy - 1, value, { kind: 'mono', size: 14, color: color ?? palette.ink }).setOrigin(1, 0);
      if (v.width > WIDTH - pad - labelX - l.width - 12) {
        // длинное значение не влезает справа от метки — переносим под неё, по ширине тултипа
        v.setOrigin(0, 0).setPosition(pad, cy + 18).setWordWrapWidth(WIDTH - pad * 2, true).setLineSpacing(2);
        cy += 18 + v.height + 2;
      } else {
        cy += 20;
      }
      items.push(v);
      items.push(dottedLine(s, pad, cy - 3, WIDTH - pad, 0x9a7a58));
      cy += 4;
    }
    if (content.strike) {
      const { pattern, perk, desc } = content.strike;
      cy += 2;
      items.push(text(s, pad, cy, `УДАР · ${PATTERN_LABEL[pattern].toUpperCase()}`, { size: 13, color: palette.inkQuiet }));
      cy += 18;
      items.push(createSpreadView(s, WIDTH / 2, cy + 46, WIDTH - pad * 2, 92, pattern, perk));
      cy += 96;
      const d = text(s, pad, cy, desc, { size: 12, color: palette.ink, wrap: WIDTH - pad * 2 });
      items.push(d);
      cy += d.height + 4;
    }
    for (const [k, lv] of (content.levels ?? []).entries()) {
      if (k) {
        cy += 8;
        items.push(dottedLine(s, pad, cy, WIDTH - pad, 0x9a7a58));
        cy += 10;
      }
      const color = lv.on ? palette.ink : LEVEL_PALE;
      if ('icon' in lv) {
        const size = 44;
        const icon = createItemIcon(s, lv.icon, size);
        items.push(icon.setPosition(pad + size / 2, cy + size / 2).setAlpha(lv.on ? 1 : 0.65));
        const left = pad + size + 10;
        items.push(text(s, left, cy, lv.label, { size: 14, weight: 700, color }));
        const d = text(s, left, cy + 20, lv.desc, { size: 13, color, wrap: WIDTH - pad - left });
        items.push(d);
        cy += Math.max(size, 20 + d.height);
        continue;
      }
      items.push(text(s, pad, cy, lv.label, { size: 14, weight: 700, color }));
      cy += 22;
      items.push(createSpreadView(s, WIDTH / 2, cy + 38, WIDTH - pad * 2, 76, lv.pattern, lv.perk).setAlpha(lv.on ? 1 : 0.45));
      cy += 82;
      const d = text(s, pad, cy, lv.desc, { size: 13, color, wrap: WIDTH - pad * 2 }).setLineSpacing(3);
      items.push(d);
      cy += d.height;
    }
    if (content.note) {
      cy += 4;
      const n = text(s, pad, cy, content.note, { size: 13, color: palette.inkQuiet, wrap: WIDTH - pad * 2 });
      items.push(n);
      cy += n.height;
    }
    if (altHint) {
      cy += 6;
      const n = text(s, pad, cy, altHint, { size: 12, color: palette.inkQuiet, wrap: WIDTH - pad * 2 }).setAlpha(0.8);
      items.push(n);
      cy += n.height;
    }
    const h = cy + pad;
    this.root.add([panel(s, 0, 0, WIDTH, h, 'light'), ...items]);

    // справа-снизу от курсора, но не за краем экрана
    const px = x + 18 + WIDTH > GAME_W - viewportLeft(s) ? x - 18 - WIDTH : x + 18;
    const py = Math.min(y + 18, SCREEN_CONTENT_BOTTOM - h);
    this.root.setPosition(px, Math.max(8, py)).setVisible(true);
  }

  hide(target?: Phaser.GameObjects.GameObject) {
    if (target && this.last?.target !== target) return;
    this.last = null;
    this.root.setVisible(false);
  }
}

const TOUCH_HOLD_MS = 500;
const TOUCH_MOVE_PX = 14;

function canShowTooltip(target: Phaser.GameObjects.GameObject): boolean {
  if (!target.input?.enabled) return false;
  for (let object: Phaser.GameObjects.GameObject | null = target; object; object = object.parentContainer) {
    if ('visible' in object && !object.visible) return false;
  }
  return true;
}

/** На мыши — по наведению, на тачскрине — по удержанию. null — не показывать. */
export function attachTooltip(target: Phaser.GameObjects.GameObject, content: () => TooltipContent | null) {
  const scene = target.scene;
  let press: { id: number; x: number; y: number; shown: boolean } | null = null;
  let timer: Phaser.Time.TimerEvent | undefined;

  const cancelTimer = () => {
    timer?.remove(false);
    timer = undefined;
  };
  const cancelPress = () => {
    cancelTimer();
    press = null;
  };
  const hide = () => registry.get(scene)?.hide(target);
  const showAt = (p: Phaser.Input.Pointer, c: TooltipContent) => {
    const world = scene.cameras.main.getWorldPoint(p.x, p.y);
    Tooltip.for(scene).show(target, c, world.x, world.y);
  };
  const show = (p: Phaser.Input.Pointer) => {
    if (!canShowTooltip(target) || isDragRelease(scene)) return;
    const c = content();
    if (c) showAt(p, c);
    else hide();
  };
  const down = (p: Phaser.Input.Pointer) => {
    if (!p.wasTouch || press) return;
    registry.get(scene)?.hide();
    press = { id: p.id, x: p.x, y: p.y, shown: false };
    timer = scene.time.delayedCall(TOUCH_HOLD_MS, () => {
      timer = undefined;
      if (!press || press.id !== p.id || !p.isDown || !canShowTooltip(target) || isDragRelease(scene)) return cancelPress();
      const c = content();
      if (!c) return cancelPress();
      press.shown = true;
      // Все клики в UI проверяют dragGuard: отпускание после чтения подсказки действие не выполняет.
      setDragging(scene, true);
      showAt(p, c);
    });
  };
  const move = (p: Phaser.Input.Pointer) => {
    if (!p.wasTouch) return show(p);
    if (!press || p.id !== press.id || press.shown) return;
    if (Math.hypot(p.x - press.x, p.y - press.y) > TOUCH_MOVE_PX) cancelPress();
  };
  const out = (p: Phaser.Input.Pointer) => {
    if (!p.wasTouch) return hide();
    if (press && p.id === press.id && !press.shown) cancelPress();
  };
  const release = (p: Phaser.Input.Pointer) => {
    if (!press || p.id !== press.id) return;
    const shown = press.shown;
    cancelPress();
    if (!shown) return;
    hide();
    // GameObject pointerup идёт раньше глобального: клик уже подавлен. Снимаем флаг после всех его обработчиков.
    scene.time.delayedCall(0, () => setDragging(scene, false));
  };
  const dragstart = () => {
    hide();
    if (press && !press.shown) cancelPress();
  };

  target.on('pointerover', (p: Phaser.Input.Pointer) => { if (!p.wasTouch) show(p); });
  target.on('pointerdown', down);
  target.on('pointermove', move);
  target.on('pointerout', out);
  target.on('dragstart', dragstart);
  scene.input.on('pointerup', release);
  scene.input.on('pointerupoutside', release);
  target.once(Phaser.GameObjects.Events.DESTROY, () => {
    const shown = press?.shown;
    cancelPress();
    scene.input.off('pointerup', release);
    scene.input.off('pointerupoutside', release);
    hide();
    if (shown) setDragging(scene, false);
  });
}
