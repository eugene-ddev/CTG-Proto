import { arenaFighterPicker } from '../ui/ArenaFighterPicker';
import { screenNavigation, screenTitle, type NavTab, type ScreenTitleOpts } from '../ui/ScreenHeader';
import Phaser from 'phaser';
import { DEFAULT_SERIES_LENGTH, isSeriesLength } from '../core/arena';
import { cubeCount } from '../core/state';
import type { CraftTarget } from '../core/craftTarget';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { pvpExitDialog } from '../ui/PvpDialogs';
import { isTyping } from '../ui/TextField';
import { text } from '../ui/text';
import { ARENA_FOREGROUND, screenArenaTheme, setScreenArenaTheme, setWoodTheme, surfacePalette, type ContentSurface } from '../ui/theme';
import { SCENE, type SceneKey } from './keys';
import { store } from '../game/store';
import type { ArenaTheme } from '../game/battleGraphics';
import type { PlayerState } from '../core/state';
import type { Card } from '../ui/Panel';
import type { SeriesLength } from '../data/types';
import type { OpponentSceneData } from './keys';
import type { ArenaEnvironmentScene } from './ArenaEnvironmentScene';
import { anchorToEdge, centerViewport } from '../ui/viewport';

export interface HeaderOpts extends ScreenTitleOpts {
  /** Куда ведёт кнопка «Назад» и ESC. null — кнопки нет. */
  back?: SceneKey | null;
  backData?: object;
  /** Шапка показывает навигацию для предпросмотра отдельного экрана в UI-ките. */
  preview?: boolean;
  previewTheme?: ArenaTheme;
}

const FADE_MS = 140;
const CRAFT_TARGET_KEY = 'craft.target';
const SERIES_LENGTH_KEY = 'arena.selectedLength';

/** Общая основа экранов: шапка и переходы поверх окружения. */
export abstract class BaseScene extends Phaser.Scene {
  private leaving = false;

  protected get contentSurface(): ContentSurface {
    return 'arena';
  }

  protected get screenPalette() {
    return surfacePalette(this, this.contentSurface);
  }
  protected get arenaForeground() {
    return ARENA_FOREGROUND[screenArenaTheme(this)];
  }

  protected setupScreen(opts: HeaderOpts) {
    this.leaving = false;
    centerViewport(this);
    setWoodTheme(this, true);
    setScreenArenaTheme(this, opts.previewTheme);
    this.scene.get<ArenaEnvironmentScene>(SCENE.environment).setTheme(screenArenaTheme(this));
    // контекст сборки живёт только в «Чертежах» и крафте — любой другой экран его сбрасывает
    if (!opts.preview && this.scene.key !== SCENE.blueprints && this.scene.key !== SCENE.craft) this.setCraftTarget(null);
    const camera = this.cameras.main.setAlpha(0);
    this.tweens.add({ targets: camera, alpha: 1, duration: FADE_MS });

    if (opts.tab) {
      screenNavigation(this, opts.tab, (tab) => this.openTab(tab), opts.preview, opts.preview ? undefined : store.state.arenaRun?.fight);
    }
    screenTitle(this, { ...opts, foreground: this.arenaForeground });

    const back = opts.back === undefined ? (opts.tab ? null : SCENE.menu) : opts.back;
    if (back) {
      const leave = () => this.go(back, opts.backData);
      anchorToEdge(new Button(this, 96, 52, back === SCENE.uiKit ? 'К UI-киту' : back === SCENE.menu ? 'В меню' : 'Назад', {
        variant: 'beige',
        width: 150,
        height: 46,
        onClick: leave,
      }), 'left', 21);
      this.input.keyboard?.on('keydown-ESC', () => {
        // открытая модалка сама обработает ESC
        if (!this.children.list.some((c) => c instanceof Modal) && !isTyping(this)) leave();
      });
    }
  }



  /** Для какой ячейки бойца идёт сборка. */
  protected get craftTarget(): CraftTarget | null {
    return (this.registry.get(CRAFT_TARGET_KEY) as CraftTarget | null | undefined) ?? null;
  }

  protected setCraftTarget(t: CraftTarget | null) {
    this.registry.set(CRAFT_TARGET_KEY, t);
  }

  protected get selectedSeriesLength(): SeriesLength {
    const length: unknown = this.registry.get(SERIES_LENGTH_KEY);
    return isSeriesLength(length) ? length : DEFAULT_SERIES_LENGTH;
  }

  protected set selectedSeriesLength(length: SeriesLength) {
    this.registry.set(SERIES_LENGTH_KEY, length);
  }

  /** Перейти в раздел. «Арена»: идущая серия (даже до первого боя) — продолжить, иначе — выбор бойца. */
  protected openTab(tab: NavTab) {
    if (tab === 'arena') {
      const run = store.state.arenaRun;
      if (run) return this.scene.key === SCENE.opponent ? undefined : this.go(SCENE.opponent, { charUid: run.charUid });
      return this.openArenaPicker();
    }
    const key = { menu: SCENE.menu, inventory: SCENE.inventory, blueprints: SCENE.blueprints, characters: SCENE.characters, rating: SCENE.leaderboard }[tab];
    // активная вкладка из вложенного экрана (крафт → «Чертежи») ведёт в корень раздела
    if (this.scene.key !== key) this.go(key);
  }

  /** Выбор бойца для арены: по умолчанию — последний выбранный. */
  protected openArenaPicker() {
    arenaFighterPicker(this, store.state.characters, store.state.lastArenaCharacterId,
      (charUid) => this.go(SCENE.opponent, { charUid } satisfies OpponentSceneData),
      () => this.go(SCENE.blueprints));
  }

  protected leavePvpRun() {
    pvpExitDialog(this, async () => {
      await store.request('endRun');
      if (store.state.arenaRun?.mode === 'players') return false;
      if (this.scene.isActive()) this.go(SCENE.menu);
      return true;
    });
  }

  /** Вызвать fn сейчас и при каждом изменении состояния; отписка — при выходе из сцены. */
  protected watch(fn: (s: PlayerState) => void, source = store) {
    fn(source.state);
    const unsub = source.subscribe(fn);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, unsub);
  }

  /** «КУБЫ · N» в правом верхнем углу карточки. */
  protected bindCubes(card: Card) {
    this.watch((s) => card.setAside(`Кубы · ${cubeCount(s)}`));
  }

  /** Окна сцен плавно сменяют друг друга поверх общего фона. */
  go(key: SceneKey, data?: object) {
    if (this.leaving) return;
    this.leaving = true;
    const cam = this.cameras.main;
    this.tweens.killTweensOf(cam);
    this.tweens.add({ targets: cam, alpha: 0, duration: FADE_MS, onComplete: () => this.scene.start(key, data) });
  }

  /** Плашка-заглушка: что появится на этом экране и на каком этапе. */
  protected stubNote(x: number, y: number, stage: string, what: string, width = 420) {
    const t = text(this, x, y, `${stage}\n${what}`, { size: 15, color: this.arenaForeground.quiet, align: 'center', wrap: width });
    return t.setOrigin(0.5);
  }
}
