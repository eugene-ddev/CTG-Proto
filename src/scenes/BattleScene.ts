import { editBattleTestFighter } from '../ui/BattleTestFighterEditor';
import { EFFECT_STATUS, STUN_STATUS, battleCooldown, battleSlotDivider, battleTurnMarker, drawBattleStatus, drawBattleTargets, fighterHud, type StatusIcon } from '../ui/BattleHud';
import { announceDisabledStat, battleFloat, burst, damageNumber, healNumber, splash } from '../ui/BattleEffects';
import { battleMenuButton } from '../ui/IconControls';
import { battleLog, battlePause } from '../ui/BattleDialogs';
import { PVP_LOSS_WARNING } from '../ui/PvpDialogs';
import Phaser from 'phaser';
import { BaseScene } from './BaseScene';
import { createRunBattle, resolveFight, type FightInputs } from '../core/fight';
import { focusResult } from '../game/practiceStrategy';
import { lossRule, type RivalInfo } from '../core/arena';
import { SCENE, type BattleSceneData, type CharactersSceneData, type OpponentSceneData } from './keys';
import { COMBAT, EFFECTS, getBlueprint, getItem, hasItem, itemModel, weaponStrike } from '../data/catalog';
import { skinColorOf, skinPatternOf } from '../data/skins';
import { ARTIFACT_GLOW, EFFECT_TINT, FACE_LEFT, FACE_RIGHT, attackStyleOf, type ArtifactBlockGlow, type AttackStyle } from '../render/anim';
import { PATTERN_LABEL, STAT_LABEL, STAT_LABEL_GEN, STAT_SHORT, disabledEffect, effectParts, patternDescription, statDisabledTitle, turns, weaponPerkText } from '../data/labels';
import type { ArtifactEffect, EffectId, Stat, Vec3, WeaponPattern } from '../data/types';
import { FIST, THRESHOLDS, createBattle, critOf, dodgeOf, patternOf, perkOf, slotDamageValue, step, type BattleEvent, type BattleState, type Fighter, type Side } from '../core/battle';
import { seriesLength, seriesRetries, retriesLeft, rewardEntries, surrenderRun, type FightOutcome, type LootEntry, type SeriesReward } from '../core/arena';
import { bagSlots } from '../core/character';
import type { OnboardingSession } from '../core/onboarding';
import { itemDescription, itemRows } from '../data/labels';
import { store } from '../game/store';
import { onboardingView, requestOnboarding, routeOnboarding, skipOnboarding } from '../game/onboardingFlow';
import { battleCue, onboardingLootTask, replaySavedBattle, resultLesson } from '../game/onboardingBattleView';
import { Button } from '../ui/Button';
import { BattleArtifactFx } from '../ui/BattleArtifactFx';
import { BattleResultModal } from '../ui/BattleResultModal';
import { arenaTip, arenaTipPanel, BATTLE_TIP_SLOT_GAP } from '../ui/BattleTips';
import { battleLootSlots } from '../ui/BattleLootBags';
import { createItemIcon, fistIcon } from '../ui/ItemIcon';
import { Modal } from '../ui/Modal';
import { ResourceBar } from '../ui/ResourceBar';
import { Slot } from '../ui/Slot';
import { drawStunOrbit, stunOrbitGraphics } from '../ui/StunOrbit';
import { Tooltip } from '../ui/Tooltip';
import { tutorialGuide, tutorialSkipButton, type TutorialTarget } from '../ui/TutorialGuide';
import { withUpgrade } from '../ui/upgradeTip';
import { text } from '../ui/text';
import { ARENA_FOREGROUND, WOOD_COLOR as COLOR, DEPTH, GAME_H, GAME_W, SCREEN_CONTENT_BOTTOM, WOOD_STAT_COLOR as STAT_COLOR } from '../ui/theme';
import { VoxelView, type BlockLook } from '../ui/VoxelView';
import { DEFAULT_ARENA_PITCH } from '../render3d/Arena3D';
import { Battle3DLayer, webglAvailable } from '../render3d/Battle3DLayer';
import type { AttackCtx, Fighter3D } from '../render3d/Fighter3D';
import { addBattleTestCameraControls, DEFAULT_BATTLE_TEST_VIEW, type BattleTestCameraView } from '../ui/BattleTestCamera';
import { battleTestInput, loadBattleTestFighters, saveBattleTestFighters, type BattleTestFighter } from '../game/battleTestSetup';
import { battleGraphics, type ArenaTheme } from '../game/battleGraphics';

/** Пауза между ходами, мс (TurnDelay клиента — 0.35 с; в прототипе медленнее, чтобы успеть рассмотреть). */
const TURN_MS = [1500, 760];
/** Длительность клипа удара, мс (в клиенте 1 с; в прототипе медленнее). Урон — в момент попадания (~0.58 клипа). */
const ATTACK_MS = [1250, 640];
const HIT_PATTERN_MS = [560, 400];
/** Рассыпание проигравшего и пауза перед окном итога (×1, ×2). */
const CRUMBLE_MS = [1500, 900];
const RESULT_PAUSE_MS = [700, 400];
/** Срабатывание артефакта, мс. */
const ARTIFACT_MS = [466, 246];
const ARTIFACT_CAST_MS = [540, 340];
const TRANSFER_MS = { lifesteal: [330, 205], reflect: [560, 350] };
/** Уворот, мс (CharacterEvade — 0.83 с). */
const EVADE_MS = [760, 400];
/** Раскладка: слоты внизу по центру, лог слева снизу, полоски в шапке. */
const SLOT_SIZE = 52;
const SLOT_Y = SCREEN_CONTENT_BOTTOM - SLOT_SIZE / 2 - 8; // ореол выделения выступает за слот
const SLOT_STEP = 60;
const SLOT_GAP = 40;
/** Пауза после пропущенного хода, мс — чтобы было видно, что боец стоит. */
const SKIP_MS = [2000, 1000];
/** Сколько держится надпись «ХАРАКТЕРИСТИКА ОТКЛЮЧЕНА», мс; следующий ход ждёт её. */
const DISABLE_MS = [1600, 1000];
/** Ячейка лута и награды в окне итога. */
const LOOT_CELL = 58;
const LOOT_GAP = 8;

/** Модель бойца в бою: 2D-изометрия (VoxelView) или 3D (Fighter3D). */
interface FighterView {
  readonly x: number;
  playAttack(slot: number, style: AttackStyle, dur: number, onHit?: () => void, ctx?: AttackCtx): number;
  blockWorldPos(index: number): { x: number; y: number };
  projectBodyPoint(point: Vec3): { x: number; y: number };
  slotWorldPos(index: number): { x: number; y: number } | null;
  playEvade(dur: number): unknown;
  playArtifact(slot: number, dur: number, color: number): unknown;
  setArtifactActive(slot: number, kind: ArtifactEffect['kind'] | null): unknown;
  setWeaponBoosted(active: boolean): unknown;
  setArtifactBlockGlows(blocks: ReadonlyMap<number, ArtifactBlockGlow>): unknown;
  playCrumble(dur?: number): number;
  flashBlock(index: number, color: number, ms?: number): unknown;
  showHitPattern(cells: ReadonlyMap<number, number>, duration: number): void;
  setLookOf(fn: (index: number) => BlockLook): unknown;
  redraw(): unknown;
  /** Только 3D: удар пришёл в бойца / куб получил урон — эффекты рисует сама сцена. */
  struck?(block: number, outcome: 'hit' | 'evade' | 'shield', crit: boolean): void;
  damaged?(block: number, source: string, spread: boolean): void;
  /** Эффект на кубе или на бойце (block null) появился либо прошёл. */
  setEffect(block: number | null, effect: EffectId, on: boolean): void;
}

interface SideView {
  fighter: Fighter;
  view: FighterView;
  hp: ResourceBar;
  st: ResourceBar;
  mp: ResourceBar;
  slots: Slot[];
  cds: Phaser.GameObjects.Text[];
  /** Ряд иконок состояния под барами (отключённые характеристики и эффекты), перестраивается при смене набора. */
  status: Phaser.GameObjects.Container;
  statusKey: string;
  /** Отключённые характеристики, уже показанные на экране (событие disable — в момент попадания). */
  shownDisabled: Stat[];
  /** Строка под именем: крит и уворот — отдельными текстами, чтобы красить отключённое. */
  critText: Phaser.GameObjects.Text;
  dodgeText: Phaser.GameObjects.Text;
  edge: number;
  right: boolean;
  /** Полоса целей (только у противника). */
  targets?: Phaser.GameObjects.Container;
  baseX: number;
  /** Какие кубы живы на момент последнего пересчёта граней. */
  aliveKey: string;
  /**
   * Какие кубы показаны живыми. Состояние боя считается сразу за весь ход, а на экране куб
   * пропадает только в момент попадания (событие break показывается в точке импакта клипа).
   */
  shownAlive: boolean[];
  shownArtifacts: Map<number, number>;
  spentArtifacts: Set<number>;
  shownEffects: Map<EffectId, Map<number | null, string | undefined>>;
  stunnedAt: number | null;
  stunCenter: Vec3;
  name: Phaser.GameObjects.Text;
  /** Маркер «ходит» над моделью. */
  marker: Phaser.GameObjects.Container;
  /** Слот, которым боец действует в этом ходу (подсветка). */
  activeSlot: number | null;
}

export interface BattleTestData {
  back?: typeof SCENE.menu | typeof SCENE.login | typeof SCENE.uiKit;
  uiKitBack?: typeof SCENE.menu | typeof SCENE.login;
  fighters?: Record<Side, BattleTestFighter>;
  camera?: BattleTestCameraView;
}

const SKIP_TEXT = {
  blocked: 'действие заблокировано', stamina: 'не хватает выносливости', mana: 'не хватает маны',
  cooldown: 'слот в откате', nothing: 'слот недоступен', stunned: 'оглушён',
};

/** Пошаговый бой и его локальный ручной режим. */
export class BattleScene extends BaseScene {
  private data_!: BattleSceneData;
  private test?: Required<BattleTestData>;
  private b!: BattleState;
  private sides!: Record<Side, SideView>;
  private turnText!: Phaser.GameObjects.Text;
  private lines: string[] = [];
  private timer?: Phaser.Time.TimerEvent;
  private paused = false;
  private speed = 0;
  private speedBtn!: Button;
  /** Игрок сдался в окне итога, не тратя повторы. */
  private surrenderedRun = false;
  private ended = false;
  /** Когда закрыли паузу: тот же ESC не должен сразу открыть её снова. */
  private resumedAt = -1;
  /** Чей сейчас ход (последний ходивший; до первого хода — игрок). */
  private active: Side = 'player';
  private skipped = false;
  private surrendered = false;
  /** Итог боя для серии (считается один раз). undefined — ещё не подведён, null — вне серии. */
  private outcome?: FightOutcome | null;
  /** Рюкзак и снаряжение противника — его лут. */
  /** Лут побеждённого: забирается перетаскиванием в рюкзак, пока игрок на этом экране. */
  /** Лут побеждённого — в состоянии игрока (забирается действием lootTake). */
  private get loot(): LootEntry[] {
    return store.state.loot?.entries ?? [];
  }
  private mode: 'bots' | 'players' = 'bots';
  private rival?: RivalInfo;
  private steps = 0;
  /** Ход уже рассчитан, а события ещё показываются. */
  private playingTurn = false;
  private hitPatternUntil = 0;
  private artifactFx!: BattleArtifactFx;
  private stunFx?: Phaser.GameObjects.Graphics;
  /** 3D-рендер боя (three.js); нет — бой рисуется 2D-изометрией. */
  private layer3d?: Battle3DLayer;
  private arenaTheme: ArenaTheme = 'dark';
  private tutorial?: OnboardingSession;
  private practiceFocus?: Parameters<typeof focusResult>[0];
  private guide?: { destroy(): void };
  private cueMessage = '';
  private shownCues = new Set<number>();
  private highlightedLines = new Set<number>();
  private dialogOpen = false;
  private pendingFinish = false;
  private requestPending = false;
  private generation = 0;

  constructor(key: typeof SCENE.battle | typeof SCENE.battleTest = SCENE.battle) {
    super(key);
  }

  init(data: BattleSceneData | BattleTestData) {
    const testData = data as BattleTestData | undefined;
    this.test = this.scene.key === SCENE.battleTest
      ? {
        back: testData?.back ?? SCENE.menu,
        uiKitBack: testData?.uiKitBack ?? SCENE.menu,
        fighters: testData?.fighters ?? loadBattleTestFighters(),
        camera: testData?.camera ?? { ...DEFAULT_BATTLE_TEST_VIEW },
      }
      : undefined;
    this.data_ = data as BattleSceneData;
  }

  create() {
    const graphics = battleGraphics();
    this.arenaTheme = graphics.arenaTheme;
    const foreground = ARENA_FOREGROUND[this.arenaTheme];
    this.practiceFocus = undefined;
    this.tutorial = this.test ? undefined : store.state.onboarding?.session;
    this.guide = undefined;
    this.dialogOpen = this.pendingFinish = this.requestPending = false;
    this.cueMessage = '';
    this.shownCues.clear();
    this.highlightedLines.clear();
    this.lines = [];
    this.paused = false;
    this.ended = false;
    this.skipped = false;
    this.surrendered = false;
    this.playingTurn = false;
    this.timer = undefined;
    this.hitPatternUntil = 0;
    this.stunFx = undefined;
    this.resumedAt = -1;
    this.speed = (this.registry.get('battle.speed') as number | undefined) ?? 0;
    this.outcome = undefined;
    this.surrenderedRun = false;
    if (this.tutorial) {
      this.events.on('onboarding-dialog', this.onTutorialDialog, this);
      this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
        this.generation++;
        this.events.off('onboarding-dialog', this.onTutorialDialog, this);
      });
    }
    if (this.test) {
      const { player, enemy } = this.test.fighters;
      this.setupScreen({ title: 'Тест боя', titleY: 35, back: null });
      this.b = createBattle(1, battleTestInput(player), battleTestInput(enemy));
      // В ручном режиме каждая пустая рука доступна для отдельного удара.
      for (const f of [this.b.player, this.b.enemy]) {
        for (const slot of f.slots) if (slot.type === 'Hand' && !slot.item) slot.ability = FIST;
      }
    } else {
      const state = this.tutorial ? onboardingView(store.state) : store.state;
      const run = state.arenaRun;
      const fight = this.tutorial?.result ? this.tutorial.result.opponent.scriptedBot?.charName : undefined;
      const kicker = this.tutorial && fight ? `ОБУЧЕНИЕ · ${fight}`
        : `${this.tutorial ? 'ОБУЧЕНИЕ · ' : ''}БОЙ ${run?.fight ?? 1} ИЗ ${seriesLength(run)}`;
      this.setupScreen({ title: 'Арена', kicker, back: null });
      if (this.tutorial?.result) {
        const replay = replaySavedBattle(state, this.tutorial);
        this.ended = true;
        this.showTutorialResult(this.tutorial, replay);
        return;
      }
      if (this.tutorial && this.tutorial.step !== 'fighting') return routeOnboarding(this);
      const c = state.characters.find(x => x.uid === (this.tutorial?.charUid ?? this.data_?.charUid));
      // Сервер фиксирует бойца, противника и зерно для повторного расчёта боя.
      const made = c && createRunBattle(state);
      if (!made) {
        this.add.existing(c
          ? this.stubNote(640, 360, 'Бой не начат', 'Вернись к противнику и нажми «В бой».')
          : this.stubNote(640, 360, 'Бойца нет', 'Выбери бойца кнопкой «Арена» в меню.'));
        new Button(this, 640, 460, 'В меню', { width: 220, height: 52, onClick: () => this.go(SCENE.menu) });
        return;
      }
      this.b = made.battle;
      const practice = state.onboarding?.practice;
      if (!this.tutorial && state.onboarding?.hintsEnabled && practice?.fightSeed !== undefined &&
        practice.fightSeed === run?.battleSeed && run.charUid === practice.charUid && !run.retriesUsed && run.mode === 'bots') {
        this.practiceFocus = { target: [...this.b.player.target], enemyStats: this.b.enemy.blocks.filter(b => b.alive).map(b => b.stat) };
      }
      this.mode = run?.mode ?? 'bots';
      this.rival = run?.opp?.player;
      // Ушли с экрана победы — незабранный лут пропадает.
      if (!this.tutorial) this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => store.state.loot && store.act('lootClose'));
    }
    this.layer3d = undefined;
    if (graphics.mode === '3d' && webglAvailable()) {
      this.layer3d = new Battle3DLayer(this, GAME_W, GAME_H, graphics,
        () => !this.playingTurn && !this.paused && !this.dialogOpen && !this.ended && !this.b.over);
      // 3D использует свой ракурс на окружение под заголовком и интерфейсом.
      const firstText = this.children.list.findIndex((o) => o instanceof Phaser.GameObjects.Text);
      if (firstText >= 0) this.children.moveTo(this.layer3d.image, firstText);
    }
    this.active = this.b.next;
    this.steps = 0;

    const firstTurn = this.b.next === 'player' ? 'Первый ход за вами' : 'Первым ходит соперник';
    const caption = this.test ? 'Нажми на слот, чтобы сделать ход' : this.mode === 'players' ? firstTurn.toUpperCase() : 'ХОД 0';
    this.turnText = text(this, GAME_W / 2, 106, caption, { kind: 'mono', size: 15, color: foreground.text }).setOrigin(0.5, 0);
    this.sides = { player: this.buildSide(this.b.player), enemy: this.buildSide(this.b.enemy) };
    this.artifactFx = new BattleArtifactFx(this);
    this.stunFx = stunOrbitGraphics(this);
    if (this.layer3d)
      for (const sv of Object.values(this.sides)) {
        // камера подбирается, когда на сцене оба бойца — подписи над моделями ставим после
        sv.baseX = sv.view.x;
        sv.marker.setX(sv.view.x);
      }
    // разделитель между слотами бойцов
    battleSlotDivider(this, GAME_W / 2, SLOT_Y, foreground.divider);

    new Button(this, 114, GAME_H - 72, 'Лог боя', {
      variant: 'wood', width: 188, height: 46, size: 17, onClick: () => this.showLog(),
    });

    if (this.test) {
      if (this.arenaTheme === 'dark') this.turnText.setStroke('#251509', 3);
      this.buildTestCamera(this.test.camera);
      this.buildTestControls(this.test);
      this.push(`${this.b.player.name} против ${this.b.enemy.name}. Ручное управление.`);
      this.refresh();
      return;
    }

    // скорость боя — кнопкой справа внизу (над меткой DEBUG); то же переключается в меню паузы
    this.speedBtn = new Button(this, GAME_W - 16 - 78, GAME_H - 72, '', { variant: 'beige', width: 156, height: 44, size: 18, onClick: () => this.toggleSpeed() });
    this.speedBtn.setCaption(this.speedCaption());
    if (this.tutorial) {
      new Button(this, GAME_W - 94, GAME_H - 128, 'К итогу боя', { variant: 'wood', width: 156, height: 44,
        onClick: () => { if (!this.dialogOpen && !this.ended) this.finishTutorialBattle(); } });
      this.cueMessage = 'Оба бойца ходят автоматически. Можно ускорить бой или сразу открыть его итог.';
      this.setTutorialGuide(this.cueMessage);
    } else {
      if (graphics.showTips) {
        const slotsTop = SLOT_Y - SLOT_SIZE / 2;
        const tip = arenaTipPanel(this, GAME_W / 2, slotsTop - BATTLE_TIP_SLOT_GAP, this.arenaTheme, { anchor: 'bottom' });
        tip.root.setDepth(DEPTH.ui);
        tip.show(arenaTip('battle', this.b.seed));
      }
      battleMenuButton(this, GAME_W - 44, 44, () => this.pause());
      this.input.keyboard?.on('keydown-ESC', () => !this.ended && !this.children.list.some((o) => o instanceof Modal) && this.pause());
    }

    this.push(`${this.b.player.name} против ${this.b.enemy.name}. ${firstTurn}.`);
    // вышел покалеченным: характеристика могла перейти порог ещё до боя
    for (const f of [this.b.player, this.b.enemy]) {
      // характеристики без кубов в сборке отключены с начала — одной строкой; разбитые до боя — отдельно
      const none = f.disabled.filter((s) => f.cubeTotals[s] === 0);
      if (none.length) this.push(`${this.who(f.side)}: нет кубов — ${none.map((s) => `${statDisabledTitle(s).toLowerCase()} (${disabledEffect(s)})`).join(', ')}.`, true);
      for (const s of f.disabled) if (f.cubeTotals[s] > 0) this.push(`${this.who(f.side)}: ${statDisabledTitle(s).toLowerCase()} ещё до боя — ${disabledEffect(s)}.`, true);
    }
    this.refresh();
    const go = text(this, GAME_W / 2, 330, 'В БОЙ!', { kind: 'display', size: 72, color: COLOR.title }).setOrigin(0.5).setDepth(DEPTH.ui);
    if (this.arenaTheme === 'light') go.setStroke('#281509', 5);
    this.tweens.add({ targets: go, alpha: 0, scale: 1.4, delay: 500, duration: 400, onComplete: () => go.destroy() });
    this.schedule(1000);
  }

  update() {
    const g = this.stunFx;
    if (!g) return;
    g.clear();
    for (const { view, stunnedAt, stunCenter } of Object.values(this.sides)) {
      if (stunnedAt !== null) drawStunOrbit(g, (point) => view.projectBodyPoint(point), stunCenter, this.time.now - stunnedAt);
    }
  }

  private buildTestCamera(view: BattleTestCameraView) {
    const sides = Object.values(this.sides);
    const arena = this.layer3d?.arena;
    if (arena) {
      const fighters = sides.map((side) => {
        const model = side.view as Fighter3D;
        return { side, model, initialY: model.screenCentre().y };
      });
      addBattleTestCameraControls(this, view, () => {
        arena.setCameraView(view.yaw, view.tilt, view.zoom);
        for (const { side, model, initialY } of fighters) {
          const point = model.screenCentre();
          side.baseX = point.x;
          side.marker.setPosition(point.x, Phaser.Math.Clamp(168 + point.y - initialY, 155, 465));
        }
      }, DEFAULT_ARENA_PITCH);
      return;
    }
    addBattleTestCameraControls(this, view, () => {
      for (const { view: fighter, right } of sides) {
        (fighter as VoxelView).setScale(view.zoom).setYaw((right ? FACE_LEFT : FACE_RIGHT) - view.yaw);
      }
    });
  }

  private buildTestControls(test: Required<BattleTestData>) {
    const restart = () => {
      Tooltip.for(this).hide();
      this.scene.restart(test);
    };
    const fromKit = test.back === SCENE.uiKit;
    const leave = () => this.go(test.back, fromKit ? { back: test.uiKitBack, tab: 'graphics' } : undefined);
    const h = GAME_H - 72;
    for (const [side, x] of [['player', 114], ['enemy', GAME_W - 114]] as const) {
      new Button(this, x, h - 100, `Настроить Варана ${side === 'player' ? 1 : 2}`, {
        variant: 'beige', width: 188, height: 42, size: 16,
        onClick: () => {
          if (this.playingTurn) return;
          editBattleTestFighter(this, test.fighters[side], (setup) => {
            test.fighters[side] = setup;
            if (!fromKit) saveBattleTestFighters(test.fighters);
            restart();
          });
        },
      });
      new Button(this, x, h - 50, 'Ход без атаки', {
        variant: 'wood', width: 188, height: 42, size: 16, onClick: () => this.testTurn(side, null),
      });
    }
    new Button(this, GAME_W / 2, SLOT_Y - 66, 'Сбросить бой', {
      variant: 'beige', width: 196, height: 43, size: 17, onClick: restart,
    });
    const backCaption = fromKit ? 'К UI-киту' : test.back === SCENE.menu ? 'В меню' : 'К экрану входа';
    new Button(this, GAME_W - 114, h, backCaption, {
      variant: 'wood', width: 188, height: 46, size: 17, onClick: leave,
    });
    this.input.keyboard?.on('keydown-ESC', () => {
      if (!this.children.list.some((o) => o instanceof Modal)) leave();
    });
  }

  private testTurn(side: Side, slot: number | null) {
    if (this.paused || this.playingTurn || this.b.over) return;
    Tooltip.for(this).hide();
    const events = step(this.b, { side, slot });
    this.playingTurn = true;
    this.play(events, () => {
      this.playingTurn = false;
      this.refresh();
      const skip = events.find((e) => e.t === 'skip');
      if (this.b.over) this.turnText.setText(`${this.who(this.b.over.winner)} победил · сбрось бой для повтора`);
      else if (skip) this.turnText.setText(`${this.who(side)} · ${SKIP_TEXT[skip.reason]}`);
    });
  }

  // ───────────── построение ─────────────

  private buildSide(f: Fighter): SideView {
    const right = f.side === 'enemy';
    // шапка бойца: имя и полоски у верхнего края; справа отступ под бургер
    const edge = right ? GAME_W - 88 : 28;
    const { name, critText, dodgeText, hp, st, mp, targets, status } = fighterHud(this, edge, 0, f.name, right, ARENA_FOREGROUND[this.arenaTheme]);
    const cx = right ? 950 : 330;
    const bp = getBlueprint(f.blueprintId);
    const blocks = bp.blocks;
    const xs = blocks.map((b) => b.pos[0]), zs = blocks.map((b) => b.pos[2]);
    const stunCenter: Vec3 = [
      (Math.min(...xs) + Math.max(...xs)) / 2,
      Math.max(...blocks.map((b) => b.pos[1])) + 2,
      (Math.min(...zs) + Math.max(...zs)) / 2,
    ];
    const shownAlive = f.blocks.map((b) => b.alive);
    const view: FighterView = this.layer3d
      ? this.layer3d.arena.addFighter({
        side: f.side,
        blueprintId: f.blueprintId,
        skinId: f.skinId,
        blocks,
        slots: bp.kind === 'character' ? bp.slots : [],
        equipped: f.slots.map((s) => itemModel(s.item?.id, s.item?.itemLevel)),
        colorOf: (i) => skinColorOf(f.blueprintId, f.skinId, i) ?? STAT_COLOR[f.blocks[i].stat],
        pattern: skinPatternOf(f.blueprintId, f.skinId),
        alive: (i) => shownAlive[i],
        slotEffects: f.slots.map((s) => s.ability?.effects),
      })
      : new VoxelView(this, cx, 372, {
      blocks,
      width: 520,
      height: 300,
      // оружие и артефакты на модели — по слотам чертежа, как в клиенте
      slots: bp.kind === 'character' ? bp.slots : undefined,
      slotMarkers: false,
      reserve: 1,
      equipped: f.slots.map((s) => itemModel(s.item?.id, s.item?.itemLevel)),
      slotEffects: f.slots.map((s) => s.ability?.effects),
      idle: true,
      maxBlockPx: 40,
      // перёд модели (+Z) на экране: 180° — вправо-вниз, 270° — влево-вниз → бойцы смотрят друг на друга
      yaw: right ? FACE_LEFT : FACE_RIGHT,
      interactive: !this.test && !this.tutorial,
      colorOf: (i) => skinColorOf(f.blueprintId, f.skinId, i) ?? STAT_COLOR[f.blocks[i].stat],
        pattern: skinPatternOf(f.blueprintId, f.skinId),
      lookOf: (i) => (shownAlive[i] ? 'solid' : 'broken'),
    });
    // слоты рук и артефактов
    const slots: Slot[] = [];
    const cds: Phaser.GameObjects.Text[] = [];
    // пустые слоты артефактов пока скрыты; места считаются только по видимым
    const shown = f.slots.map((s) => s.type === 'Hand' || !!s.item);
    const n = shown.filter(Boolean).length;
    f.slots.forEach((s, slotIndex) => {
      const place = shown.slice(0, slotIndex).filter(Boolean).length;
      // слоты обоих бойцов рядом внизу по центру, через черту; руки — с краю
      const sx = right ? GAME_W / 2 + SLOT_GAP + (n - 1 - place) * SLOT_STEP : GAME_W / 2 - SLOT_GAP - (n - 1 - place) * SLOT_STEP;
      const label = s.type === 'Hand' ? (s.isLeftHand ? 'Л' : 'П') : 'А';
      const slot = new Slot(this, sx, SLOT_Y, {
        size: SLOT_SIZE,
        label,
        tooltip: () => this.slotTooltip(f, slotIndex),
        onClick: this.test && s.ability ? () => this.testTurn(f.side, slotIndex) : undefined,
      });
      if (s.item) slot.setContent(createItemIcon(this, s.item, 34)).setItemGems(s.item);
      else if (s.type === 'Hand') slot.setContent(fistIcon(this));
      const cd = battleCooldown(this, sx, SLOT_Y);
      if (!shown[slotIndex]) {
        slot.setVisible(false);
        cd.setVisible(false);
      }
      slots.push(slot);
      cds.push(cd);
    });
    // маркер «ходит»: золотой треугольник с подписью над моделью
    const marker = battleTurnMarker(this, cx, 168);
    return { fighter: f, view, hp, st, mp, slots, cds, status, statusKey: '', shownDisabled: [...f.disabled], critText, dodgeText, edge, right, baseX: view.x, aliveKey: f.blocks.map((b) => (b.alive ? 1 : 0)).join(''), shownAlive, shownArtifacts: new Map(), spentArtifacts: new Set(), shownEffects: new Map(), stunnedAt: null, stunCenter, name, marker, activeSlot: null, targets };
  }

  private slotTooltip(f: Fighter, k: number) {
    const s = f.slots[k];
    const a = s.ability;
    if (!a) return { title: 'Пустой слот артефакта' };
    if (s.artifact && s.item) {
      const { settings } = s.artifact;
      const { shownArtifacts, spentArtifacts } = this.sides[f.side];
      const shown = shownArtifacts.get(k);
      const rows: Array<[string, string]> = itemRows(s.item, settings).map(({ label, value }) => [label, value]);
      rows.push(['Статус', shown ? `Зарядов осталось ${shown}` : spentArtifacts.has(k) ? 'Неактивен' : this.test ? 'Клик или триггер' : 'Ожидает триггера']);
      return withUpgrade({ title: s.item.name, rows, note: s.item.description }, s.item);
    }
    const rows: Array<[string, string]> = [];
    if (a.type !== 'ApplyEffect') {
      // Число ударов с учётом свойств уровня оружия.
      const hits = s.item ? weaponStrike(s.item).hits : a.hits ?? 1;
      rows.push(['Урон', `${Math.round(slotDamageValue(f, s) * 10) / 10}${hits > 1 ? ` × ${hits}` : ''}${s.item ? ` · ур. ${s.item.itemLevel}` : ''}`]);
      rows.push(['Удар', `${PATTERN_LABEL[patternOf(s)]}: ${patternDescription(patternOf(s), perkOf(s.item))}`]);
      if (s.item && s.item.itemLevel >= 2) rows.push([`Ур. ${Math.min(3, s.item.itemLevel)}`, weaponPerkText(s.item.id, patternOf(s), Math.min(3, s.item.itemLevel))]);
    }
    rows.push(['Кулдаун', `${Math.max(1, a.cooldown)}`]);
    if (a.staminaCost) rows.push(['Выносливость', String(a.staminaCost)]);
    if (a.manaCost) rows.push(['Мана', String(a.manaCost)]);
    for (const e of a.effects) rows.push([EFFECTS[e].name, effectParts(e).join('; ') || '—']);
    const note = s.item ? undefined : 'Оружия нет — удар кулаком.';
    return withUpgrade({ title: s.item?.name ?? (s.ability ? 'Кулак' : 'Пустая рука'), rows, note }, s.item);
  }

  // ───────────── цикл ─────────────

  private schedule(ms = TURN_MS[this.speed]) {
    this.timer?.remove();
    this.timer = this.time.delayedCall(ms, () => this.tick());
  }

  private tick() {
    if (this.dialogOpen || this.paused || this.ended || this.playingTurn || this.b.over) return;
    const start = this.time.now;
    this.skipped = false;
    const events = step(this.b);
    this.steps++;
    const hold = events.some((e) => e.t === 'disable') ? DISABLE_MS[this.speed] : 0;
    this.playingTurn = true;
    this.play(events, () => {
      this.playingTurn = false;
      this.refresh();
      if (this.b.over) {
        this.timer = this.time.delayedCall(Math.max(hold, this.hitPatternUntil - this.time.now), () => this.finish());
      } else if (!this.paused) {
        const turnMs = this.skipped ? SKIP_MS[this.speed] : TURN_MS[this.speed];
        this.schedule(Math.max(hold + 250, turnMs - (this.time.now - start)));
      }
    });
  }

  // ───────────── отрисовка событий ─────────────

  private isAnimatedEvent(event: BattleEvent): boolean {
    return event.t === 'attack' || event.t === 'artifactTransfer'
      || (event.t === 'artifact' && this.sides[event.side].fighter.slots[event.slot].artifact?.effect.kind === 'inflict');
  }

  /**
   * Урон появляется при попадании клинка или сферы, лечение — по прилёте потока к бойцу.
   */
  private play(events: BattleEvent[], done: () => void) {
    if (this.ended || !this.sys.isActive()) return;
    const i = events.findIndex((e) => this.isAnimatedEvent(e));
    if (i < 0) {
      this.present(events);
      done();
      return;
    }
    this.present(events.slice(0, i));
    const cue = events[i];
    if (cue.t === 'artifact') {
      this.playArtifactCast(cue, events.slice(i + 1), done);
      return;
    }
    if (cue.t === 'artifactTransfer') {
      const owner = this.sides[cue.from];
      const from = owner.view;
      const to = this.sides[cue.from === 'player' ? 'enemy' : 'player'].view;
      const mirror = cue.kind === 'reflect' ? [...owner.shownArtifacts.keys()].find((k) => owner.fighter.slots[k].artifact?.effect.kind === 'reflect') : undefined;
      this.refresh();
      const arrival = () => {
        if (this.ended || !this.sys.isActive()) return;
        if (cue.kind === 'reflect') {
          const p = to.blockWorldPos(cue.toBlock);
          battleFloat(this, p.x, p.y - 85, 'ОТРАЖЕНИЕ', '#e2cdff', 22);
        }
        this.play(events.slice(i + 1), done);
      };
      this.artifactFx.fly(cue.kind, () => from.blockWorldPos(cue.fromBlock), () => to.blockWorldPos(cue.toBlock), TRANSFER_MS[cue.kind][this.speed], arrival, mirror === undefined ? undefined : () => from.slotWorldPos(mirror));
      return;
    }
    if (cue.t !== 'attack') return;
    const atk = cue;
    const sv = this.sides[atk.side];
    this.highlightSlot(atk.side, atk.slot);
    const slot = sv.fighter.slots[atk.slot];
    const ctx: AttackCtx = {
      itemId: slot?.item?.id,
      pattern: slot ? patternOf(slot) : undefined,
      target: this.layer3d ? (this.sides[atk.side === 'player' ? 'enemy' : 'player'].view as Fighter3D) : undefined,
      block: atk.block,
      outcome: atk.outcome,
      crit: atk.crit,
      effects: slot?.ability?.effects,
    };
    this.refresh();
    sv.view.playAttack(atk.slot, attackStyleOf(slot?.item?.id), ATTACK_MS[this.speed], () => {
      if (this.ended || !this.sys.isActive()) return;
      const next = events.findIndex((e, k) => k > i && this.isAnimatedEvent(e));
      this.present(next < 0 ? events.slice(i) : events.slice(i, next));
      if (next < 0) done();
      else this.play(events.slice(next), done);
    }, ctx);
  }

  private playArtifactCast(cue: Extract<BattleEvent, { t: 'artifact' }>, events: BattleEvent[], done: () => void) {
    this.present([cue]);
    const from = this.sides[cue.side].view;
    const targetSide = cue.side === 'player' ? 'enemy' : 'player';
    const to = this.sides[targetSide].view;
    const effect = this.sides[cue.side].fighter.slots[cue.slot].artifact?.effect;
    if (effect?.kind !== 'inflict') {
      this.play(events, done);
      return;
    }
    // После активации журнал сразу перечисляет клетки, на которые лёг эффект артефакта.
    const blocks: number[] = [];
    const applies = (event: BattleEvent | undefined): event is Extract<BattleEvent, { t: 'effect' }> =>
      event?.t === 'effect' && event.source === 'artifact' && event.side === targetSide && event.effect === effect.element;
    let applied = 0;
    for (; applied < events.length; applied++) {
      const event = events[applied];
      const next = events[applied + 1];
      if (applies(event) && event.block !== null) blocks.push(event.block);
      else if (!(event.t === 'expire' && event.side === targetSide && applies(next) && next.block === event.block)) break;
    }
    if (!blocks.length) {
      this.play(events, done);
      return;
    }
    this.refresh();
    const color = EFFECT_TINT[effect.element];
    const targets = blocks.map((block) => () => to.blockWorldPos(block));
    this.artifactFx.cast(color, () => from.slotWorldPos(cue.slot) ?? { x: from.x, y: 330 }, targets, ARTIFACT_CAST_MS[this.speed], () => {
      if (this.ended || !this.sys.isActive()) return;
      this.present(events.slice(0, applied), cue.item);
      const points = targets.map((at) => at());
      const x = points.reduce((sum, p) => sum + p.x, 0) / points.length;
      const y = Math.min(...points.map((p) => p.y));
      battleFloat(this, x, y - 42, `${EFFECTS[effect.element].name.toUpperCase()} · ${cue.item}`, `#${color.toString(16)}`, 22);
      this.refresh();
      this.play(events.slice(applied), done);
    });
  }

  private syncArtifactBlockGlows(sv: SideView) {
    const shieldedStats = new Set<Stat>();
    let reflects = false;
    for (const index of sv.shownArtifacts.keys()) {
      const artifact = sv.fighter.slots[index].artifact;
      if (artifact?.effect.kind === 'shield') shieldedStats.add(artifact.settings.stat);
      if (artifact?.effect.kind === 'reflect') reflects = true;
    }
    const blocks = new Map<number, ArtifactBlockGlow>();
    for (const { index, stat } of sv.fighter.blocks) {
      if (!sv.shownAlive[index]) continue;
      const shielded = shieldedStats.has(stat);
      if (shielded) blocks.set(index, reflects ? 'both' : 'shield');
      else if (reflects) blocks.set(index, 'reflect');
    }
    sv.view.setArtifactBlockGlows(blocks);
  }

  private showArtifact(side: Side, slot: number, active: boolean) {
    const sv = this.sides[side];
    const artifact = sv.fighter.slots[slot].artifact;
    if (!artifact) return;
    const { effect, charges } = artifact;
    if (active) sv.shownArtifacts.set(slot, charges);
    else {
      sv.shownArtifacts.delete(slot);
      sv.spentArtifacts.add(slot);
    }
    sv.view.setArtifactActive(slot, active ? effect.kind : null);
    if (effect.kind === 'shield' || effect.kind === 'reflect') this.syncArtifactBlockGlows(sv);
    if (effect.kind === 'damageBoost') {
      sv.view.setWeaponBoosted([...sv.shownArtifacts.keys()].some((index) => sv.fighter.slots[index].artifact?.effect.kind === 'damageBoost'));
    }
    this.artifactFx.setSources(Object.values(this.sides).flatMap(({ fighter, view, shownArtifacts }) => [...shownArtifacts.keys()].flatMap((index) => {
      const effect = fighter.slots[index].artifact?.effect;
      if (!effect) return [];
      const weapons = effect.kind === 'damageBoost' ? fighter.slots.flatMap((s, i) => s.item?.kind === 'weapon' ? [() => view.slotWorldPos(i)] : []) : [];
      return [{ kind: effect.kind, at: () => view.slotWorldPos(index), weapons }];
    })));
  }

  private present(events: BattleEvent[], artifactName?: string) {
    let hit: { pattern: WeaponPattern; crit: boolean; armored: boolean; pierced: boolean } | undefined;
    let healCount = 0;
    for (const e of events) {
      switch (e.t) {
        case 'turn':
          this.active = e.side;
          this.sides.player.activeSlot = null;
          this.sides.enemy.activeSlot = null;
          this.turnText.setText(`ХОД ${e.turn} · ${e.side === 'player' ? this.b.player.name : this.b.enemy.name}`);
          this.refreshIndicator();
          break;
        case 'attack': {
          const atk = this.sides[e.side];
          const def = this.sides[e.side === 'player' ? 'enemy' : 'player'];
          const slot = atk.fighter.slots[e.slot];
          const pattern = slot ? patternOf(slot) : 'carry';
          hit = { pattern, crit: e.crit, armored: e.absorbed > 0, pierced: (perkOf(slot?.item).armorIgnore ?? (pattern === 'precise' ? COMBAT.patterns.precise.armorIgnore : 0)) > 0 };
          const where = def.view.blockWorldPos(e.block);
          if (e.outcome === 'evade') {
            def.view.playEvade(EVADE_MS[this.speed]);
            battleFloat(this, where.x, where.y, 'УВОРОТ', '#e6e2d8');
          }
          else if (e.outcome === 'shield') battleFloat(this, where.x, where.y, 'ЩИТ', '#7fb8ff');
          if (def.view.struck) def.view.struck(e.block, e.outcome, e.crit);
          else if (e.outcome === 'hit') splash(this, where.x, where.y, e.crit);
          else if (e.outcome === 'shield') splash(this, where.x, where.y, false, 0x7fb8ff);
          // В пакете события одного удара, включая перенос урона на соседние кубы.
          const cells = new Map<number, number>();
          for (const event of events) {
            if (event.t !== 'damage' || event.source !== 'attack' || event.side !== def.fighter.side) continue;
            cells.set(event.block, 0xffffff);
          }
          const duration = HIT_PATTERN_MS[this.speed];
          def.view.showHitPattern(cells, duration);
          this.hitPatternUntil = cells.size ? this.time.now + duration : 0;
          this.push(this.describeAttack(e));
          break;
        }
        case 'damage': {
          const sv = this.sides[e.side];
          const p = sv.view.blockWorldPos(e.block);
          const strike = e.source === 'attack' && !e.spread ? hit : undefined;
          const crit = strike?.crit;
          const color = e.boost ? '#ffbc4b' : e.source === 'reflect' ? '#c3baff' : e.source === 'burn' ? '#ff8a1f' : e.source === 'poison' ? '#7dff4f' : e.source === 'freeze' ? '#7fd4ff' : crit ? '#ffd21f' : e.spread ? '#ff7d6b' : '#ffffff';
          damageNumber(this, p.x, p.y, e.damage, color, e.spread, e.side, strike, e.boost);
          if (sv.view.damaged) sv.view.damaged(e.block, e.source, e.spread);
          else {
            if (e.source !== 'attack') sv.view.flashBlock(e.block, e.source === 'reflect' ? ARTIFACT_GLOW.reflect : e.source === 'burn' ? 0xff8a2a : e.source === 'poison' ? 0x8af06a : 0xffffff);
            // осколки цвета куба: от удара — больше, от перетекшего урона и эффектов — меньше
            burst(this, p.x, p.y, STAT_COLOR[sv.fighter.blocks[e.block].stat], e.source === 'attack' && !e.spread ? 9 : 4, e.spread ? 0.6 : 1);
          }
          if (e.source !== 'attack' && !e.spread) {
            const label = e.source === 'reflect' ? 'отражение' : e.source === 'freeze' ? 'оттаивание' : EFFECTS[e.source].name.toLowerCase();
            this.push(`${this.who(e.side)}: ${label} −${Math.round(e.damage)} блоку.`);
          }
          break;
        }
        case 'break': {
          const sv = this.sides[e.side];
          if (!this.layer3d) {
            this.cameras.main.shake(80, 0.002);
            const p = sv.view.blockWorldPos(e.block);
            burst(this, p.x, p.y, STAT_COLOR[e.stat], 16, 1.5); // куб разлетелся
          }
          sv.shownAlive[e.block] = false;
          sv.view.setLookOf((i) => (sv.shownAlive[i] ? 'solid' : 'broken'));
          if (sv.shownArtifacts.size) this.syncArtifactBlockGlows(sv);
          this.push(`${this.who(e.side)} теряет куб ${STAT_LABEL_GEN[e.stat]} (−1).`);
          break;
        }
        case 'heal': {
          const sv = this.sides[e.side];
          if (e.restored) {
            sv.shownAlive[e.block] = true;
            sv.view.setLookOf((i) => (sv.shownAlive[i] ? 'solid' : 'broken'));
            if (sv.shownArtifacts.size) this.syncArtifactBlockGlows(sv);
          }
          healNumber(this, () => sv.view.blockWorldPos(e.block), e.hp, Math.min(healCount++, 4) * 85);
          this.push(`${this.who(e.side)} ${e.restored ? `восстанавливает куб ${STAT_LABEL_GEN[sv.fighter.blocks[e.block].stat]}` : `лечит куб на ${Math.round(e.hp)} HP`}.`);
          break;
        }
        case 'enable': {
          const sv = this.sides[e.side];
          sv.shownDisabled = sv.shownDisabled.filter((stat) => stat !== e.stat);
          this.push(`${this.who(e.side)}: ${STAT_LABEL[e.stat].toLowerCase()} снова работает.`);
          break;
        }
        case 'stun': {
          const sv = this.sides[e.side];
          sv.stunnedAt = this.time.now;
          const { x, y } = sv.view.projectBodyPoint(sv.stunCenter);
          battleFloat(this, x, y - 32, 'ОГЛУШЁН', COLOR.title, 30);
          if (this.layer3d) this.layer3d.arena.shake(0.5);
          else this.cameras.main.shake(160, 0.004);
          this.push(`${this.who(e.side)} оглушён — пропустит следующий ход.`);
          break;
        }
        case 'disable': {
          const sv = this.sides[e.side];
          if (!sv.shownDisabled.includes(e.stat)) sv.shownDisabled.push(e.stat);
          announceDisabledStat(this, this.sides[e.side].baseX, e.stat, DISABLE_MS[this.speed]);
          this.push(`${this.who(e.side)}: ${statDisabledTitle(e.stat).toLowerCase()} — ${disabledEffect(e.stat)}.`);
          break;
        }
        case 'effect': {
          const sv = this.sides[e.side];
          const active = sv.shownEffects.get(e.effect) ?? new Map();
          active.set(e.block, e.source === 'artifact' ? artifactName : undefined);
          sv.shownEffects.set(e.effect, active);
          sv.view.setEffect(e.block, e.effect, true);
          if (!e.refreshed && e.source !== 'artifact') this.push(`${this.who(e.side)}: ${EFFECTS[e.effect].name.toLowerCase()}${e.block === null ? '' : ' на блоке'}.`);
          break;
        }
        case 'expire':
          this.sides[e.side].shownEffects.get(e.effect)?.delete(e.block);
          this.sides[e.side].view.setEffect(e.block, e.effect, false);
          if (e.effect === 'shield') this.push(`${this.who(e.side)}: щит погас.`);
          break;
        case 'artifact': {
          const sv = this.sides[e.side];
          const artifact = sv.fighter.slots[e.slot].artifact;
          const effect = artifact?.effect;
          this.highlightSlot(e.side, e.slot);
          if (effect?.kind === 'inflict') sv.spentArtifacts.add(e.slot);
          else if (effect) this.showArtifact(e.side, e.slot, true);
          const color = effect?.kind === 'inflict' ? EFFECT_TINT[effect.element] : ARTIFACT_GLOW[effect?.kind ?? 'shield'];
          sv.view.playArtifact(e.slot, ARTIFACT_MS[this.speed], color);
          let detail = '';
          if (e.area && effect?.kind === 'inflict') detail = ` · ${EFFECTS[effect.element].name.toLowerCase()} · радиус ${e.area.radius} · кубов: ${e.area.cubes} (${this.who(e.side === 'player' ? 'enemy' : 'player')})`;
          if (effect?.kind === 'damageBoost') detail = ` · урон оружия ×${effect.multiplier}`;
          this.push(`${this.who(e.side)} активирует «${e.item}»${detail}.`);
          break;
        }
        case 'artifactCharge': {
          const sv = this.sides[e.side];
          sv.shownArtifacts.set(e.slot, e.remaining);
          sv.cds[e.slot].setText(String(e.remaining));
          break;
        }
        case 'artifactExpire':
          this.showArtifact(e.side, e.slot, false);
          this.sides[e.side].cds[e.slot].setText('');
          this.refreshIndicator();
          this.push(`${this.who(e.side)}: действие «${e.item}» закончилось.`);
          break;
        case 'skip': {
          this.skipped = true;
          const sv = this.sides[e.side];
          if (e.reason === 'stunned') sv.stunnedAt = null;
          battleFloat(this, sv.baseX, 330, 'ПРОПУСК ХОДА', COLOR.light, 22, true);
          const why = this.test ? SKIP_TEXT[e.reason] : { ...SKIP_TEXT, blocked: 'под щитом — не атакует', cooldown: 'всё в откате', nothing: 'нечем бить' }[e.reason];
          this.push(`${this.who(e.side)} пропускает ход: ${why}.`, true);
          break;
        }
        case 'end':
          for (const sv of Object.values(this.sides)) sv.stunnedAt = null;
          break;
      }
      if (this.tutorial) this.presentTutorialCue(e);
    }
  }

  /** Подсветить слот, которым боец действует в этом ходу. */
  private highlightSlot(side: Side, k: number) {
    const sv = this.sides[side];
    sv.activeSlot = k;
    this.refreshIndicator();
    const slot = sv.slots[k];
    if (!slot) return;
    this.tweens.killTweensOf(slot);
    slot.setScale(1);
    this.tweens.add({ targets: slot, scale: 1.15, duration: 120, yoyo: true });
  }

  private describeAttack(e: Extract<BattleEvent, { t: 'attack' }>): string {
    const who = this.who(e.side);
    if (e.outcome === 'evade') return `${who} — ${e.weapon}: промах, уворот.`;
    if (e.outcome === 'shield') return `${who} — ${e.weapon}: удар в щит.`;
    const armor = e.absorbed > 0.05 ? `, броня −${Math.round(e.absorbed)}` : '';
    return `${who} — ${e.weapon}: ${Math.round(e.damage * 10) / 10} урона${e.crit ? ' (крит ×2)' : ''}${armor}.`;
  }

  private who(side: Side) {
    return side === 'player' ? this.b.player.name : this.b.enemy.name;
  }

  /** Строка под именем: «крит X% · уворот Y%», отключённое — цветом поражения. */
  private drawCritDodge(sv: SideView) {
    const f = sv.fighter;
    const { quiet } = ARENA_FOREGROUND[this.arenaTheme];
    const offLuck = sv.shownDisabled.includes('Luck') || critOf(f) === 0;
    const offDex = sv.shownDisabled.includes('Dexterity') || dodgeOf(f) === 0;
    sv.critText.setText(`крит ${offLuck ? 0 : (critOf(f) * 100).toFixed(1)}%`).setColor(offLuck ? COLOR.lose : quiet);
    sv.dodgeText.setText(`уворот ${offDex ? 0 : (dodgeOf(f) * 100).toFixed(1)}%`).setColor(offDex ? COLOR.lose : quiet);
    const gap = 10;
    if (sv.right) sv.critText.setX(sv.edge - sv.dodgeText.width - gap);
    else sv.dodgeText.setX(sv.edge + sv.critText.width + gap);
  }

  /** Иконки под барами: отключённые характеристики, затем эффекты. Перестраиваются только при смене набора. */
  private drawStatus(sv: SideView) {
    const f = sv.fighter;
    const icons: StatusIcon[] = sv.shownDisabled.map((s) => ({
      key: `off-${s}`,
      label: STAT_SHORT[s],
      color: STAT_COLOR[s],
      slash: true,
      tooltip: () => ({
        title: statDisabledTitle(s),
        rows: [
          ['Потеряно', disabledEffect(s), COLOR.lose],
          ['Кубы', `разбито ${f.cubeBroken[s]} из ${f.cubeTotals[s]}`],
          ['Порог', `больше ${Math.round(THRESHOLDS.share * 100)}% кубов`],
        ],
        note: 'До конца боя.',
      }),
    }));
    for (const id of ['shield', 'burn', 'poison', 'freeze'] as EffectId[]) {
      const active = sv.shownEffects.get(id);
      if (!active?.size) continue;
      const list = [...active].filter(([block]) => block === null || sv.shownAlive[block]);
      if (!list.length) continue;
      const sources = [...new Set(list.flatMap(([, source]) => source ? [source] : []))];
      icons.push({
        key: `fx-${id}-${list.length}-${sources.join(',')}`,
        ...EFFECT_STATUS[id],
        count: list.length > 1 ? list.length : undefined,
        tooltip: () => ({
          title: EFFECTS[id].name,
          rows: [
            ...(id === 'shield' ? [] : ([['Блоков', String(list.length)]] as Array<[string, string]>)),
            ...sources.map((name): [string, string] => ['Источник', name]),
            ['Осталось', turns(Math.max(0, ...f.effects.filter((e) => e.id === id && active.has(e.block)).map((e) => e.remaining)))],
          ],
          note: id === 'shield' ? 'Физический урон не проходит, но владелец не атакует, пока стоит купол.' : `${effectParts(id).join('; ')}.`,
        }),
      });
    }
    if (sv.stunnedAt !== null) icons.push({ ...STUN_STATUS, tooltip: () => ({ title: 'Оглушён', note: 'Пропустит свой следующий ход (булава ур. 2–3).' }) });
    const key = icons.map((i) => i.key).join('|');
    if (key === sv.statusKey) return;
    sv.statusKey = key;
    Tooltip.for(this).hide();
    sv.status.removeAll(true);
    drawBattleStatus(this, sv.status, sv.edge, sv.right, icons);
  }

  private push(line: string, quiet = false) {
    this.lines.push(quiet ? `· ${line}` : line);
  }

  private showLog() {
    if ((this.tutorial && (this.ended || this.dialogOpen)) || this.children.list.some((o) => o instanceof Modal)) return;
    this.paused = true;
    if (this.tutorial) this.showTutorialSkip();
    battleLog(this, this.lines, () => {
      this.resume();
      if (this.tutorial) {
        this.setTutorialGuide(this.cueMessage);
        if (this.pendingFinish) this.finishTutorialBattle();
      } else if (this.ended) this.time.delayedCall(0, () => this.showResult());
    }, this.highlightedLines);
  }

  private refresh() {
    for (const side of ['player', 'enemy'] as Side[]) {
      const sv = this.sides[side];
      const f = sv.fighter;
      // полоска КБ — по показанным кубам: уменьшается в момент попадания, а не раньше
      sv.hp.set(sv.shownAlive.filter(Boolean).length, f.blocks.length);
      sv.st.set(f.stamina, f.maxStamina);
      sv.mp.set(f.mana, f.maxMana);
      // разбитые кубы перестают закрывать грани соседей — пересчитать видимость, иначе останутся дыры
      const alive = f.blocks.map((b) => (b.alive ? 1 : 0)).join('');
      if (alive !== sv.aliveKey && !this.playingTurn) {
        // догнать состояние, когда все удары хода уже показаны (страховка — обычно кубы гасит событие break)
        sv.aliveKey = alive;
        f.blocks.forEach((b, i) => (sv.shownAlive[i] = b.alive));
        sv.view.setLookOf((i) => (sv.shownAlive[i] ? 'solid' : 'broken'));
        if (sv.shownArtifacts.size) this.syncArtifactBlockGlows(sv);
      } else sv.view.redraw();
      f.slots.forEach((s, k) => {
        if (s.artifact?.spent && !this.playingTurn) {
          if (sv.shownArtifacts.has(k)) {
            if (s.artifact.remaining > 0) sv.shownArtifacts.set(k, s.artifact.remaining);
            else this.showArtifact(side, k, false);
          } else sv.spentArtifacts.add(k);
        }
        const count = s.artifact ? sv.shownArtifacts.get(k) ?? 0 : s.cooldown;
        sv.cds[k].setText(count > 0 ? String(count) : '');
      });
      this.drawCritDodge(sv);
      this.drawStatus(sv);
      if (sv.targets) this.drawTargets(sv, side === 'enemy' ? this.b.player.target : this.b.enemy.target);
    }
    this.refreshIndicator();
  }

  /**
   * Полоса целей бойца: по сегменту на каждую его характеристику в порядке атаки соперника, ширина — доля кубов,
   * заливка — живые кубы (по показанному на экране состоянию). Стрелка — над характеристикой, которую бьют сейчас.
   */
  private drawTargets(sv: SideView, order: readonly Stat[]) {
    const f = sv.fighter;
    drawBattleTargets(this, sv.targets!, order.map((st) => ({
      st, n: f.cubeTotals[st], alive: f.blocks.filter((b) => b.stat === st && sv.shownAlive[b.index]).length,
    })));
  }

  /** Чей ход, подсветка слота этого хода и готовность артефактов. */
  private refreshIndicator() {
    const { active, quiet } = ARENA_FOREGROUND[this.arenaTheme];
    for (const side of ['player', 'enemy'] as Side[]) {
      const sv = this.sides[side];
      const f = sv.fighter;
      const isActive = this.active === side && !this.b.over && (!this.test || this.b.turn > 0);
      sv.name.setColor(isActive ? active : quiet);
      sv.marker.setVisible(isActive);
      f.slots.forEach((s, k) => {
        const kind = s.artifact?.effect.kind;
        const spent = sv.spentArtifacts.has(k);
        const accent = spent ? null : kind && sv.shownArtifacts.has(k) ? ARTIFACT_GLOW[kind] : sv.activeSlot === k ? COLOR.highlight : null;
        sv.slots[k].setAlpha(spent ? 0.38 : 1).setAccent(accent);
      });
    }
  }

  // ───────────── пауза и конец ─────────────

  private speedCaption() {
    return `Скорость ×${this.speed + 1}`;
  }

  /** Скорость боя ×1 / ×2: действует со следующего хода, запоминается на следующие бои. */
  private toggleSpeed() {
    this.speed = 1 - this.speed;
    this.registry.set('battle.speed', this.speed);
    this.speedBtn.setCaption(this.speedCaption());
  }

  private showTutorialSkip() {
    this.guide?.destroy();
    this.guide = tutorialSkipButton(this, () => skipOnboarding(this))
      .setPosition(104, SCREEN_CONTENT_BOTTOM - 21).setDepth(DEPTH.modal + 1);
  }

  private setTutorialGuide(message: string, targets?: () => TutorialTarget[]) {
    if (!store.state.onboarding?.hintsEnabled) return this.showTutorialSkip();
    this.guide?.destroy();
    this.guide = tutorialGuide(this, { message, targets: targets ?? (() => []), passive: !targets,
      placement: targets ? undefined : 'top', onSkip: () => skipOnboarding(this) });
  }

  private presentTutorialCue(event: BattleEvent) {
    const cue = battleCue(this.tutorial!.attempt, this.b.turn, event, this.b);
    if (!cue || this.shownCues.has(cue.index)) return;
    this.shownCues.add(cue.index);
    this.cueMessage = `Ход ${this.b.turn}. ${cue.message}`;
    this.highlightedLines.add(this.lines.length);
    this.push(this.cueMessage);
    if (!this.paused && !this.dialogOpen) this.setTutorialGuide(this.cueMessage);
  }

  private onTutorialDialog(open: boolean) {
    this.dialogOpen = open;
    if (open || this.paused || this.tutorial?.step !== 'fighting') return;
    if (this.pendingFinish) this.finishTutorialBattle();
    else if (!this.ended) {
      this.setTutorialGuide(this.cueMessage);
      if (!this.playingTurn && !this.b.over) this.schedule(250);
    }
  }

  /** Старт уже подтверждён сервером. Кнопка ускоренного просмотра и конец анимации завершают тот же бой. */
  private finishTutorialBattle() {
    this.ended = true;
    this.timer?.remove();
    this.pendingFinish = this.dialogOpen || this.paused;
    if (this.pendingFinish || this.requestPending) return;
    this.setTutorialGuide('Сохраняем результат боя…');
    void this.tutorialAction('onboardingFinishFight');
  }

  private async tutorialAction(name: 'onboardingFinishFight' | 'onboardingContinue' | 'onboardingLootClose' | 'onboardingLootTake', from?: number, to?: number) {
    if (this.requestPending || this.dialogOpen) return;
    const generation = this.generation;
    this.requestPending = true;
    const accepted = name === 'onboardingLootTake'
      ? await requestOnboarding(this, name, from!, to)
      : await requestOnboarding(this, name);
    if (generation !== this.generation || !this.sys.isActive()) return;
    if (accepted && !this.dialogOpen) routeOnboarding(this);
    else this.requestPending = false;
  }

  private showTutorialResult(session: OnboardingSession, replay: BattleState | null) {
    const result = session.result!;
    const win = result.winner === 'player';
    const view = onboardingView(store.state);
    const fighter = view.characters[0];
    const task = onboardingLootTask(session, fighter);
    const m = new BattleResultModal(this, { won: win, looting: win, seriesReward: !!result.reward });
    const w = m.card.innerW;
    m.renderSummary(`Ходов: ${result.turns} · Кубы Варана: ${result.playerCubes} · Кубы соперника: ${result.enemyCubes}`);
    const lesson = m.addLesson(resultLesson(session, replay));
    let y = lesson.y + lesson.height + 12;
    if (!win) {
      const retries = retriesLeft(session.run);
      const retryNote = retries === 0 ? 'Выдан последний повтор.' : `Повтор выдан. После него в запасе ещё ${retries === 1 ? '1 повтор' : `${retries} повтора`}.`;
      m.resultContent.add(text(this, w / 2, y + 10, retryNote, { size: 15, weight: 700 }).setOrigin(.5, 0));
      m.addActions({ label: retries ? 'Повторить бой' : 'Последний повтор', onClick: () => void this.tutorialAction('onboardingContinue') });
      this.showTutorialSkip();
      return;
    }
    if (result.reward) y = this.rewardSection(m.resultContent, w, y, result.reward);
    const hint = task.lootIndex >= 0 ? 'Нажми на трофей или перетащи его в рюкзак.'
      : task.trophy ? 'Трофей в твоём рюкзаке.' : 'В этой встрече идём дальше с набором.';
    const bag = bagSlots(fighter);
    const slots = battleLootSlots(this, m.resultContent, w, y, m.footerY - 38 - y, {
      loot: session.loot?.entries ?? [], bag, lesson: { ...task, hint },
      onTake: (from, to) => void this.tutorialAction('onboardingLootTake', from, to),
    });
    const last = session.attempt === 5;
    const close = m.addActions({
      label: last ? task.lootIndex >= 0 ? 'Уйти без руны' : 'Завершить серию' : 'Следующий соперник', size: 18,
      onClick: () => { if (task.canClose) void this.tutorialAction('onboardingLootClose'); },
    }).setEnabled(task.canClose);
    if (!task.trophy) {
      this.showTutorialSkip();
      return;
    }
    const first = session.attempt === 0;
    const message = task.bagIndex >= 0
      ? first ? 'Ювелирный набор теперь в твоём рюкзаке. Можно идти к следующему сопернику.'
        : 'Руна сокрушения в рюкзаке Варана. Заверши серию, чтобы вернуться к бойцу.'
      : first ? 'Перенеси Ювелирный набор в свой рюкзак. Он откроет ячейку для камня в оружии.'
        : 'Забери Руну сокрушения. Если уйти без руны, трофей пропадёт.';
    this.setTutorialGuide(message, () => {
      const bounds = lesson.getBounds();
      const targets: TutorialTarget[] = [{ x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height, interactive: false }];
      if (task.lootIndex >= 0) {
        targets.push(slots.lootCells[task.lootIndex].hit.getBounds());
        slots.bagCells.forEach((s, i) => { if (!bag[i]) targets.push(s.hit.getBounds()); });
      } else if (task.bagIndex >= 0) {
        const { x, y, width, height } = slots.bagCells[task.bagIndex].hit.getBounds();
        targets.push({ x, y, width, height, interactive: false });
      }
      if (task.canClose) targets.push(close.hit.getBounds());
      return targets;
    });
  }

  /** Меню боя (бургер / ESC): пауза, скорость, сдаться, выйти. */
  private pause() {
    if (this.time.now - this.resumedAt < 150) return; // тот же ESC, что закрыл окно
    if (this.children.list.some((o) => o instanceof Modal)) return; // уже открыто окно
    // бой окончен (итог закрыли крестиком или он ещё не показан) — бургер открывает итог
    if (this.ended) return this.showResult();
    if (this.b.over) return;
    this.paused = true;
    battlePause(this, {
      summary: `Ход ${this.b.turn} · seed ${this.b.seed}`,
      speed: this.speedCaption(), onClose: () => this.resume(),
      onSpeed: () => { this.toggleSpeed(); return this.speedCaption(); },
      onSurrender: () => {
        this.b.over = { winner: 'enemy', reason: 'death' };
        this.push('Ты сдался.');
        this.finish(true);
      },
      onLeave: () => {
        this.paused = false;
        this.confirmLeave();
      },
    });
  }

  /** Выход с арены посреди боя засчитывается поражением. */
  private confirmLeave() {
    if (this.ended) return this.go(SCENE.menu);
    const wasPaused = this.paused;
    this.paused = true;
    const m = new Modal(this, {
      title: 'Выйти с арены?',
      width: 480,
      height: 260,
      onClose: () => {
        if (!wasPaused) this.resume();
      },
    });
    const w = m.card.innerW;
    const inSeries = !!store.state.arenaRun;
    const note = inSeries && lossRule(this.mode) === 'drop' ? PVP_LOSS_WARNING :
      inSeries ? 'Серия закончится поражением.' : 'Бой будет засчитан поражением.';
    m.card.content.add(text(this, w / 2, 10, note, { size: 16, align: 'center', wrap: w }).setOrigin(0.5, 0));
    m.card.content.add(new Button(this, w / 2 - 105, 110, 'Остаться', { variant: 'beige', width: 190, height: 48, size: 20, onClick: () => m.close() }));
    m.card.content.add(
      new Button(this, w / 2 + 105, 110, 'Выйти', {
        width: 190,
        height: 48,
        size: 20,
        onClick: () => {
          // выход посреди боя — поражение со всеми последствиями серии
          if (!this.b.over) this.b.over = { winner: 'enemy', reason: 'death' };
          this.settle();
          // выход с арены — конец серии, повторы не тратятся
          if (this.outcome?.retry) store.act('surrenderRun');
          this.go(SCENE.menu);
        },
      }),
    );
  }

  private resume() {
    if (!this.paused) return;
    this.paused = false;
    this.resumedAt = this.time.now;
    if (!this.test && !this.ended && !this.playingTurn && !this.b.over) this.schedule(250);
  }

  private finish(surrender = false) {
    if (this.ended) return;
    this.ended = true;
    this.timer?.remove();
    this.surrendered = surrender;
    if (surrender) this.artifactFx.clear();
    for (const sv of Object.values(this.sides)) {
      if (sv.stunnedAt !== null) {
        sv.stunnedAt = null;
        this.drawStatus(sv);
      }
      for (const slot of sv.shownArtifacts.keys()) {
        sv.view.setArtifactActive(slot, null);
        sv.spentArtifacts.add(slot);
        sv.cds[slot].setText('');
        if (sv.activeSlot === slot) sv.activeSlot = null;
      }
      sv.shownArtifacts.clear();
      sv.view.setWeaponBoosted(false);
      sv.view.setArtifactBlockGlows(new Map());
    }
    this.artifactFx.setSources([]);
    this.refreshIndicator();
    if (!this.tutorial) this.settle();
    // проигравший рассыпается; окно итога — когда он осыплется, с паузой
    const loser = this.b.over?.winner === 'player' ? 'enemy' : 'player';
    const crumble = this.sides[loser].view.playCrumble(CRUMBLE_MS[this.speed]);
    this.time.delayedCall(crumble + RESULT_PAUSE_MS[this.speed], () => {
      if (!this.sys.isActive()) return;
      if (this.tutorial) this.finishTutorialBattle();
      else this.showResult();
    });
  }

  /** Подвести итог боя в серии: поломки бойца, лут или потери. Один раз. */
  private settle() {
    if (this.outcome !== undefined || !this.b?.over) return;
    // Клиент и сервер пересчитывают бой по общим правилам. При сдаче передаётся номер хода.
    const natural = this.b.log.some((ev) => ev.t === 'end');
    const inputs: FightInputs = natural ? {} : { stopAfter: this.steps };
    const out = resolveFight(store.state, inputs);
    if (out) store.act('finishFight', inputs);
    this.outcome = out;
  }

  /** Окно итога боя; можно закрыть и открыть снова бургером. */
  private showResult() {
    if (!this.b?.over || this.children.list.some((o) => o instanceof Modal)) return;
    const win = this.b.over.winner === 'player';
    const out = this.outcome ?? null;
    const looting = win && !!out;
    const m = new BattleResultModal(this, { won: win, looting, seriesReward: !!out?.reward });
    const render = () => this.resultBody(m, render);
    render();
    if (looting || out?.retry) {
      const unsub = store.subscribe(() => m.active && render());
      m.once(Phaser.GameObjects.Events.DESTROY, unsub);
    }
  }

  private resultBody(m: BattleResultModal, rerender: () => void) {
    const win = this.b.over!.winner === 'player';
    const reason = this.surrendered ? 'сдача' : this.b.over!.reason === 'turns' ? `лимит ${this.b.turn} ходов — по живым кубам` : 'все кубы разбиты';
    const out = this.outcome ?? null;
    const w = m.card.innerW;
    const by = m.footerY;
    const body = m.resultContent;
    const add = (o: Phaser.GameObjects.GameObject) => body.add(o);
    const p = this.b.player;
    const pend = this.rival ? store.state.pvpPending : null;
    const ratingNote = this.rival && pend ? ` · рейтинг ${pend.delta > 0 ? '+' : ''}${pend.delta} → ${Math.max(0, this.rival.myRating + pend.delta)}` : '';
    m.renderSummary(`${reason} · ходов: ${this.b.turn} · кубы бойца: ${p.aliveBlocks}/${p.blocks.length}${ratingNote}`);
    const lesson = this.practiceFocus && focusResult(this.practiceFocus, this.b.log);
    const afterLesson = lesson ? 110 + m.addLesson(lesson).height : 102;
    const defeatTip = !win && !this.test && battleGraphics().showTips ? arenaTip('defeat', this.b.seed) : undefined;
    if (win && out) {
      const y = out.reward ? this.rewardSection(body, w, afterLesson, out.reward) : afterLesson;
      const bagsBottom = by - (out.reward ? 84 : 56);
      this.lootSection(body, w, y, bagsBottom - y);
      if (out.reward) {
        add(text(this, 0, bagsBottom + 8, 'Серия окончена. Все кубы восстановлены. Лут забери в рюкзак до выхода.', { size: 13, color: COLOR.inkQuiet, wrap: w }));
      }
    } else if (out?.lostCharacter !== undefined) {
      m.addDefeatTip(defeatTip, m.addCharacterLoss(out.lostCharacter, this.rival?.name));
    } else {
      const lines: Array<[string, string]> = [];
      if (!win && out?.retry) {
        const left = retriesLeft(store.state.arenaRun);
        lines.push(['Попытка', `Бой можно переиграть: тот же противник, боец вернётся как до боя, ничего не пропадёт. Осталось попыток: ${left} из ${seriesRetries()}.`]);
        lines.push(['Сдаться', 'Серия закончится поражением. Боец и всё его снаряжение сохранятся.']);
      } else if (!win && out) {
        lines.push(['Сохранено', 'Боец, его снаряжение и содержимое рюкзака.']);
        if (this.mode === 'bots' && !this.surrenderedRun) lines.push(['', `Попытки закончились (${seriesRetries()} из ${seriesRetries()}).`]);
      } else lines.push(['', 'Бой вне серии — итог не сохраняется.']);
      m.addDefeatTip(defeatTip, m.addNotes(lines, afterLesson));
    }
    if (win && out && this.loot.length) {
      add(text(this, w / 2, by - 44, 'Незабранный лут пропадёт.', { size: 12, color: COLOR.lose }).setOrigin(0.5, 0));
    }
    if (win && out?.reward) {
      m.addActions({ label: 'В меню', onClick: () => this.go(SCENE.menu) });
    } else if (win && out) {
      m.addActions(
        {
          label: this.mode === 'players' ? 'Следующий соперник' : 'Следующий бой', size: 18,
          onClick: () => this.go(SCENE.opponent, { charUid: this.data_.charUid } satisfies OpponentSceneData),
        },
        {
          label: this.mode === 'players' ? 'Выйти с арены' : 'Забрать и выйти',
          variant: this.mode === 'players' ? 'danger' : 'success', size: 17,
          onClick: () => {
            if (this.mode === 'players') return this.leavePvpRun();
            store.act('endRun');
            this.go(SCENE.menu);
          },
        },
      );
    } else if (!win && out?.retry) {
      m.addActions(
        {
          label: 'Повторить бой',
          onClick: () => this.go(SCENE.opponent, { charUid: this.data_.charUid } satisfies OpponentSceneData),
        },
        {
          label: 'Сдаться', variant: 'danger',
          onClick: () => {
            const res = surrenderRun(store.state);
            if (!res || !store.act('surrenderRun')) return;
            this.outcome = res;
            this.surrenderedRun = true;
            rerender();
          },
        },
      );
    } else if (out?.lostCharacter !== undefined) {
      m.addActions({ label: 'В лобби', onClick: () => this.go(SCENE.menu) });
    } else {
      m.addActions(
        { label: 'Персонаж', onClick: () => this.go(SCENE.characters, { charUid: this.data_.charUid } satisfies CharactersSceneData) },
        { label: out ? 'В лобби' : 'В меню', variant: 'beige', onClick: () => this.go(SCENE.menu) },
      );
    }
  }

  /**
   * Лут: ячейки врага (оружие, артефакты, рюкзак, кубы) и свой рюкзак.
   * Перетащить в ячейку рюкзака — положить туда; клик — в первую подходящую. Возвращает y под секцией.
   */
  /** Награда серии — ячейками по центру под заголовком, как лут; она уже в инвентаре, ячейки только показывают. */
  private rewardSection(body: Phaser.GameObjects.Container, w: number, y0: number, reward: SeriesReward): number {
    const entries = rewardEntries(reward).filter((e) => hasItem(e.itemId) && e.count > 0);
    body.add(text(this, w / 2, y0, 'СЕРИЯ ПРОЙДЕНА · НАГРАДА УЖЕ В ИНВЕНТАРЕ', { size: 12, weight: 700, color: COLOR.win, letterSpacing: 1 }).setOrigin(0.5, 0));
    const top = y0 + 20;
    const size = Math.floor(Math.min(LOOT_CELL, (w - (entries.length - 1) * LOOT_GAP) / Math.max(1, entries.length)));
    const left = (w - (entries.length * size + (entries.length - 1) * LOOT_GAP)) / 2;
    entries.forEach((e, k) => {
      const it = getItem(e.itemId);
      const slot = new Slot(this, left + size / 2 + k * (size + LOOT_GAP), top + size / 2, {
        size,
        tooltip: () => ({ title: `${it.name} ×${e.count}`, note: `${itemDescription(it)}\n\nНаграда за серию — уже в инвентаре.` }),
      });
      slot.setContent(createItemIcon(this, it, Math.round(size * .72)), e.count);
      body.add(slot);
    });
    return top + size + 12;
  }

  private lootSection(body: Phaser.GameObjects.Container, w: number, y: number, h: number) {
    const c = store.state.characters.find(x => x.uid === this.data_.charUid);
    battleLootSlots(this, body, w, y, h, {
      loot: this.loot, bag: c ? bagSlots(c) : [],
      onTake: (from, to) => { if (!store.act('lootTake', from, to)) this.cameras.main.shake(100, 0.002); },
      onMove: (from, to) => store.act('moveInBag', this.data_.charUid, from, to),
      onDrop: (from) => store.act('lootDrop', from),
    });
  }
}
