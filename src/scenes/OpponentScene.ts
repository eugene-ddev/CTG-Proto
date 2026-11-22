import { fighterInputOf, fightSetup } from '../core/fight';
import { ratingDeltas } from '../core/rating';
import { SERIES_LENGTH, lossRule, retriesLeft, seriesRetries } from '../core/arena';
import { CUBE_ID } from '../core/state';
import Phaser from 'phaser';
import { BaseScene } from './BaseScene';
import { SCENE, type BattleSceneData, type OpponentSceneData } from './keys';
import { ARENA, getBlueprint, getItem, hasItem } from '../data/catalog';
import type { CharacterBlueprint, EquipmentItem, Stat } from '../data/types';
import { BlockChip, Slot } from '../ui/Slot';
import { attachTooltip } from '../ui/Tooltip';
import { createItemIcon } from '../ui/ItemIcon';
import { hintIcon } from '../ui/HintIcon';
import { fighterCard } from '../ui/FighterCard';
import { createFighter, digPreview, normalizeTarget, type Fighter } from '../core/battle';
import { bagSlots, itemOf, rucksackItemId } from '../core/character';
import { type Opponent } from '../core/opponent';
import { randomSeed } from '../core/rng';
import type { CharacterState } from '../core/state';
import { store } from '../game/store';
import { Button } from '../ui/Button';
import { text } from '../ui/text';
import { TEX } from '../ui/textures';
import { WOOD_COLOR as COLOR, GAME_W } from '../ui/theme';
import type { ModelView } from '../ui/modelView';
import { Modal } from '../ui/Modal';
import { openRucksack } from '../ui/RucksackModal';
import { woodCard } from '../ui/woodTextures';

/** Плашки приоритета атаки. */
const FOCUS_X = 40;
const FOCUS_Y = 532;
const FOCUS_W = GAME_W - 2 * FOCUS_X;
const FOCUS_H = 90;
const CHIP_X0 = FOCUS_X + 24;
const CHIP_GAP = 10;
const CHIP_W = (FOCUS_W - 48 - 5 * CHIP_GAP) / 6;
const CHIP_H = 46;
const CHIP_STEP = CHIP_W + CHIP_GAP;
const CHIP_Y = FOCUS_Y + FOCUS_H / 2;
const TITLE_Y = 54;
const FOOTER_Y = 656;
const ICON_BUTTON_W = 60;
const ICON_BUTTON_H = 54;

const pct = (v: number) => `${(v * 100).toFixed(1).replace('.0', '')}%`;

/** Вход для боя из персонажа игрока. */
export const playerFighterInput = fighterInputOf;

/**
 * «Новый противник»: кто против нас (бот той же категории) и в каком порядке бить его блоки.
 * Порядок сохраняется у персонажа.
 */
export class OpponentScene extends BaseScene {
  private charUid = '';
  private starting = false;
  private oppSeed = 0;
  private except?: string;
  private opp!: Opponent;
  private targetRows!: Phaser.GameObjects.Container;
  /** Модель противника — подсветка статы и предпросмотр раскопки. */
  private enemyView?: ModelView;
  private enemyF?: Fighter;
  /** Стата, кубы которой подсвечены (наведение/перетаскивание плашки). */
  private highlight: Stat | null = null;
  /** Весь путь раскопки — порядок, в котором будут разбиты кубы противника, и его полоса над моделью. */
  private preview: number[] = [];
  private pathGfx?: Phaser.GameObjects.Graphics;

  constructor() {
    super(SCENE.opponent);
  }

  init(data: OpponentSceneData) {
    // идёт серия — только её боец
    this.charUid = store.state.arenaRun?.charUid ?? data?.charUid ?? store.state.lastArenaCharacterId ?? '';
    this.oppSeed = data?.oppSeed ?? randomSeed();
    this.except = data?.except;
  }

  create() {
    const c = store.state.characters.find((x) => x.uid === this.charUid);
    // серия с игроками без выбранного соперника — к списку соперников
    if (c && store.state.arenaRun?.mode === 'players' && !store.state.arenaRun.opp) return void this.scene.start(SCENE.rivals);
    // противника выбирает сервер: пока ответа нет — экран ожидания, затем сцена открывается заново
    if (c && !store.state.arenaRun?.opp) {
      this.setupScreen({ title: 'Новый противник', titleY: TITLE_Y, kicker: 'Арена', back: null });
      const note = text(this, GAME_W / 2, 340, 'Подбор противника…', { size: 20, color: COLOR.light }).setOrigin(0.5);
      void store.request('startRun', this.charUid).then((ok) => {
        if (!this.scene.isActive()) return;
        if (ok && store.state.arenaRun?.opp) return this.scene.restart({ charUid: this.charUid } satisfies OpponentSceneData);
        note.setText('Не удалось начать серию — нет связи с сервером или серия идёт другим бойцом.');
        new Button(this, GAME_W / 2, 420, 'В меню', { width: 240, height: 52, onClick: () => this.go(SCENE.menu) });
      });
      return;
    }
    const run = store.state.arenaRun;
    const pvp = run?.opp?.player;
    const rating = pvp && ratingDeltas(pvp.myRating, pvp.rating);
    // экран подготовки к бою — без табов главного меню: выход — кнопкой слева внизу
    this.setupScreen({
      title: 'Новый противник',
      titleY: TITLE_Y,
      kicker: pvp ? `Бой с игроком · бой ${run?.fight ?? 1} из ${SERIES_LENGTH} · без дополнительных попыток` : `Арена · бой ${run?.fight ?? 1} из ${SERIES_LENGTH} · попыток ${retriesLeft(run)}/${seriesRetries()}`,
      subtitle: [
        pvp && rating && `рейтинг ${pvp.myRating} · победа +${rating.win} · поражение ${rating.lose}`,
        run?.wins && `побед: ${run.wins}`,
      ].filter(Boolean).join(' · '),
      back: c && run ? null : SCENE.menu,
    });
    if (!c || !run) {
      this.add.existing(this.stubNote(640, 360, 'Бойца нет', 'Выбери бойца вкладкой «Арена».'));
      return;
    }
    // выход с арены — кнопка со стрелкой; после побед спросит подтверждение (лут остаётся у бойца)
    const exit = new Button(this, 70, FOOTER_Y, '', { variant: 'beige', width: ICON_BUTTON_W, height: ICON_BUTTON_H, onClick: () => this.leaveRun() });
    exit.addAt(this.add.image(-1, -2, TEX.arrowBackBrown).setScale(1.1), exit.getIndex(exit.hit));
    attachTooltip(exit.hit, () => ({ title: run.wins ? 'Забрать лут и выйти' : 'Выйти с арены', note: run.wins ? 'Серия закончится без награды; лут в рюкзаке остаётся у бойца.' : 'Серия закончится, боец вернётся в лобби.' }));
    const bp = getBlueprint(c.blueprintId) as CharacterBlueprint;
    // противник — из состояния (бот по зерну сервера или снимок бойца другого игрока)
    this.opp = fightSetup(store.state)!.opp;
    this.oppSeed = this.opp.seed;
    const enemy = createFighter('enemy', this.opp);
    const me = createFighter('player', playerFighterInput(c));

    // свой боец слева, противник справа — лицом друг к другу
    fighterCard(this, 40, 132, 590, 372, 'Твой боец', me, bp.name, c.equipment.map((e) => (e && hasItem(e.itemId) ? (itemOf(e) as EquipmentItem).itemLevel : null)));
    const ec = fighterCard(this, 650, 132, 590, 372, pvp ? `Игрок ${pvp.name}` : 'Противник', enemy, this.opp.pattern, this.opp.weaponLevels);
    this.enemyView = ec.view;
    this.enemyF = enemy;
    this.highlight = null;
    this.preview = [];
    // полоса пути — над моделью; модель можно вращать, поэтому перерисовка каждый кадр
    this.pathGfx = this.add.graphics().setDepth(5);
    const follow = () => this.drawPath();
    this.events.on(Phaser.Scenes.Events.UPDATE, follow);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.events.off(Phaser.Scenes.Events.UPDATE, follow));

    // приоритет атаки: горизонтальные плашки, порядок меняется перетаскиванием
    const priority = text(this, FOCUS_X, 518, 'ПРИОРИТЕТ АТАКИ', { kind: 'display', size: 23, color: COLOR.title }).setOrigin(0, 0.5);
    hintIcon(this, priority.x + priority.width + 18, priority.y, () => ({
      title: 'Приоритет атаки',
      note: 'Перетащи плашки, чтобы задать порядок. Боец атакует спереди в сторону кубов самой левой доступной статы. Наведи на плашку, чтобы подсветить её кубы. Белая линия покажет порядок разбития.',
    }), 0x8a6a48).setScale(1.4);
    woodCard(this, FOCUS_W, FOCUS_H, 0.32).setPosition(FOCUS_X, FOCUS_Y);
    this.targetRows = this.add.container(0, 0);
    this.renderTarget(c, enemy);

    // рюкзак — кнопка с иконкой сумки и заполненностью
    const bagBtn = new Button(this, 140, FOOTER_Y, '', {
      variant: 'beige',
      width: ICON_BUTTON_W,
      height: ICON_BUTTON_H,
      onClick: () => {
        const m = openRucksack(this, c.uid, { note: lossRule(run.mode) === 'drop' ? 'Между боями: выпить зелье, сменить оружие. При поражении оружие и содержимое рюкзака пропадают.' : 'Между боями: выпить зелье, сменить оружие.' });
        m.once(Phaser.GameObjects.Events.DESTROY, () => this.sys.isActive() && this.scene.restart({ charUid: c.uid, oppSeed: this.oppSeed, except: this.except } satisfies OpponentSceneData));
      },
    });
    const bagItemId = rucksackItemId(c);
    const bagIcon = createItemIcon(this, getItem(bagItemId), 38) as Phaser.GameObjects.Components.Transform & Phaser.GameObjects.GameObject;
    bagIcon.setPosition(0, -3);
    bagBtn.addAt(bagIcon, bagBtn.getIndex(bagBtn.hit));
    const bagCells = bagSlots(c);
    if (bagCells.length) bagBtn.addAt(text(this, 24, 20, `${bagCells.filter(Boolean).length}/${bagCells.length}`, { kind: 'mono', size: 10, weight: 700, color: COLOR.ink }).setOrigin(1, 1), bagBtn.getIndex(bagBtn.hit));
    attachTooltip(bagBtn.hit, () => ({ title: 'Рюкзак и зелья', note: 'Выпить зелье, сменить оружие, улучшить зелья и рюкзак.' }));
    const rewards = new Button(this, GAME_W - FOCUS_X - ICON_BUTTON_W / 2, FOOTER_Y, '', {
      variant: 'beige', width: ICON_BUTTON_W, height: ICON_BUTTON_H, onClick: () => this.showSeriesRewards(),
    });
    const chest = this.add.graphics({ y: -2 });
    chest.fillStyle(0x4a2a12).fillRoundedRect(-15, -12, 30, 24, 4);
    chest.fillStyle(0xb57633).fillRoundedRect(-12, -9, 24, 18, 2);
    chest.lineStyle(2, 0x4a2a12).lineBetween(-13, -1, 13, -1);
    chest.fillStyle(0xf2b312).fillRoundedRect(-4, -4, 8, 8, 2);
    rewards.addAt(chest, rewards.getIndex(rewards.hit));
    attachTooltip(rewards.hit, () => ({ title: 'Награды за серию' }));
    new Button(this, GAME_W / 2, FOOTER_Y, 'В бой', {
      width: 280,
      height: 60,
      size: 32,
      onClick: () => {
        // зерно боя выдаёт сервер; сцена боя берёт противника и зерно из состояния
        if (this.starting) return;
        this.starting = true;
        void store.request('startFight').then((ok) => {
          this.starting = false;
          if (!this.scene.isActive()) return;
          if (ok) this.go(SCENE.battle, { charUid: c.uid } satisfies BattleSceneData);
          else this.cameras.main.shake(120, 0.003);
        });
      },
    });
  }

  private showSeriesRewards() {
    const { cubes, drops } = ARENA.reward;
    const available = drops.filter((d) => hasItem(d.itemId) && d.weight > 0);
    const totalWeight = available.reduce((sum, d) => sum + d.weight, 0);
    const modal = new Modal(this, { title: 'Награды за серию', width: 520, height: 145 + available.length * 36 });
    const { content, innerW: w } = modal.card;
    const heading = available.length
      ? `За ${SERIES_LENGTH} победы — ${cubes} кубов и один предмет из списка.`
      : `За ${SERIES_LENGTH} победы — ${cubes} кубов.`;
    const cubeIcon = new Slot(this, 16, 16, { size: 32 });
    cubeIcon.setContent(createItemIcon(this, getItem(CUBE_ID), 24));
    content.add([cubeIcon, text(this, 44, 7, heading, { size: 16 })]);
    available.forEach((drop, i) => {
      const it = getItem(drop.itemId);
      const [min, max] = drop.count;
      const y = 49 + 36 * i;
      const icon = new Slot(this, 16, y + 15, { size: 30 });
      icon.setContent(createItemIcon(this, it, 22));
      content.add([
        icon,
        text(this, 44, y + 5, it.name, { size: 16 }),
        text(this, w - 68, y + 5, min === max ? `×${min}` : `×${min}–${max}`, { size: 15 }).setOrigin(1, 0),
        text(this, w, y + 5, pct(drop.weight / totalWeight), { size: 15, color: COLOR.inkQuiet }).setOrigin(1, 0),
      ]);
    });
  }

  /** Выйти из серии: осколки — в кошелёк, лут остаётся в рюкзаке. */
  private leaveRun() {
    const run = store.state.arenaRun;
    if (!run?.wins) {
      store.act('endRun');
      return this.go(SCENE.menu);
    }
    const m = new Modal(this, { title: 'Завершить серию?', width: 520, height: 290 });
    const w = m.card.innerW;
    m.card.content.add(
      text(this, w / 2, 6, `Лут в рюкзаке остаётся у бойца. Награда за серию — только за все ${SERIES_LENGTH} победы.\nПри выходе все кубы и заряды зелий восстановятся.`, { size: 15, align: 'center', wrap: w }).setOrigin(0.5, 0),
    );
    m.card.content.add(new Button(this, w / 2 - 115, 130, 'Остаться', { variant: 'beige', width: 210, height: 48, size: 20, onClick: () => m.close() }));
    m.card.content.add(
      new Button(this, w / 2 + 115, 130, 'Забрать и выйти', {
        variant: 'success',
        width: 210,
        height: 48,
        size: 18,
        onClick: () => {
          store.act('endRun');
          this.go(SCENE.menu);
        },
      }),
    );
  }

  /** Подсветить кубы статы на модели противника (остальные полупрозрачны — видно и внутренние); null — снять. */
  private setHighlight(stat: Stat | null) {
    if (stat === this.highlight) return;
    this.highlight = stat;
    this.refreshLook();
  }

  private refreshLook() {
    const f = this.enemyF;
    const v = this.enemyView;
    if (!f || !v) return;
    const stat = this.highlight;
    v.setLookOf((i) => (!f.blocks[i].alive || (stat && f.blocks[i].stat !== stat) ? 'broken' : 'solid'));
    v.setOutlineOf((i) => (stat && f.blocks[i].alive && f.blocks[i].stat === stat ? COLOR.highlight : undefined));
  }

  private updatePreview(order: readonly Stat[], enemy: Fighter) {
    this.preview = digPreview(order, enemy, enemy.blocks.length);
  }

  /** Белая линия проходит через кубы в порядке, заданном фокусом атаки. */
  private drawPath() {
    const g = this.pathGfx;
    const v = this.enemyView;
    if (!g || !v?.active) return;
    g.clear();
    if (!this.highlight || !this.preview.length) return;
    const points = this.preview.map((i) => v.blockWorldPos(i));
    for (let j = 1; j < points.length; j++) {
      const a = points[j - 1], b = points[j];
      g.lineStyle(4, 0x140a02, 0.4).lineBetween(a.x, a.y, b.x, b.y);
      g.lineStyle(1.5, 0xffffff, 0.95).lineBetween(a.x, a.y, b.x, b.y);
    }
    const first = points[0];
    g.fillStyle(0x140a02, 0.8).fillCircle(first.x, first.y, 5);
    g.fillStyle(0xffffff, 1).fillCircle(first.x, first.y, 3.5);
  }

  /** Плашки стат в ряд: номер, цвет, название, сколько таких кубов у противника. Перетаскиванием меняется порядок. */
  private renderTarget(c: CharacterState, enemy: Fighter) {
    this.targetRows.removeAll(true);
    const saved = normalizeTarget(c.target);
    const present = (s: Stat) => enemy.cubeTotals[s] > 0;
    const available = saved.filter(present);
    const order = [...available, ...saved.filter((s) => !present(s))];
    const lastAvailable = available.length - 1;
    const slotX = (k: number) => CHIP_X0 + CHIP_W / 2 + k * CHIP_STEP;
    const chips = new Map<Stat, { box: BlockChip; arrows: Button[] }>();
    let dragging = false;
    const saveOrder = () => {
      // Позиции отсутствующих статов пригодятся в бою с другим противником.
      let i = 0;
      store.act('setTarget', c.uid, saved.map((stat) => present(stat) ? order[i++] : stat));
    };
    const layout = (except?: Stat) => {
      order.forEach((s, k) => {
        const ch = chips.get(s)!;
        ch.box.setRank(k + 1);
        ch.arrows[0]?.setEnabled(k > 0);
        ch.arrows[1]?.setEnabled(k < lastAvailable);
        if (s === except) return;
        this.tweens.killTweensOf(ch.box);
        this.tweens.add({ targets: ch.box, x: slotX(k), duration: 140, ease: 'Cubic.easeOut' });
      });
      this.updatePreview(order, enemy);
    };
    order.forEach((s, k) => {
      const n = enemy.cubeTotals[s];
      const box = new BlockChip(this, slotX(k), CHIP_Y, s, k + 1, CHIP_W, CHIP_H, n);
      this.targetRows.add(box);
      const arrows: Button[] = [];
      chips.set(s, { box, arrows });
      if (!n) return;
      for (const d of [-1, 1]) {
        const button = new Button(this, d < 0 ? 38 : 71, 0, d < 0 ? '‹' : '›', {
          variant: 'wood', width: 30, height: 29, size: 19,
          onClick: () => {
            const from = order.indexOf(s);
            const to = from + d;
            if (to < 0 || to > lastAvailable) return;
            [order[from], order[to]] = [order[to], order[from]];
            layout();
            saveOrder();
          },
        }).setEnabled(d < 0 ? k > 0 : k < lastAvailable);
        arrows.push(button);
        box.add(button);
      }
      box.setSize(CHIP_W, CHIP_H).setInteractive({ draggable: true, useHandCursor: true });
      // наведение — подсветка кубов этой статы у противника
      box.on('pointerover', () => this.setHighlight(s));
      box.on('pointerout', () => !dragging && this.setHighlight(null));

      box.on('dragstart', () => {
        dragging = true;
        this.setHighlight(s);
        this.targetRows.bringToTop(box);
        this.tweens.killTweensOf(box);
        box.setScale(1.06);
        box.setGrabbed(true);
        this.input.setDefaultCursor('grabbing');
      });
      box.on('drag', (_p: Phaser.Input.Pointer, dragX: number) => {
        box.x = Phaser.Math.Clamp(dragX, slotX(0), slotX(lastAvailable));
        const k2 = Math.round((box.x - slotX(0)) / CHIP_STEP);
        const cur = order.indexOf(s);
        if (k2 !== cur) {
          order.splice(cur, 1);
          order.splice(k2, 0, s);
          layout(s);
        }
      });
      box.on('dragend', () => {
        dragging = false;
        box.setScale(1);
        box.setGrabbed(false);
        this.input.setDefaultCursor('default');
        this.tweens.add({ targets: box, x: slotX(order.indexOf(s)), duration: 120, ease: 'Cubic.easeOut' });
        layout(s);
        this.setHighlight(null);
        saveOrder();
      });
    });
    this.updatePreview(order, enemy);
  }
}
