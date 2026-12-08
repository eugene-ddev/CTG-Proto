import { arenaFighterPicker } from '../ui/ArenaFighterPicker';
import { screenNavigation, screenTitle, type NavTab, type ScreenTitleOpts } from '../ui/ScreenHeader';
import Phaser from 'phaser';
import { DEFAULT_SERIES_LENGTH, isSeriesLength } from '../core/arena';
import { cubeCount } from '../core/state';
import type { CraftTarget } from '../core/craftTarget';
import { drawArenaBackground, solidBackground } from '../ui/Background';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { pvpExitDialog } from '../ui/PvpDialogs';
import { isTyping } from '../ui/TextField';
import { text } from '../ui/text';
import { COLOR, setWoodTheme } from '../ui/theme';
import { SCENE, type SceneKey } from './keys';
import { store } from '../game/store';
import type { PlayerState } from '../core/state';
import type { Card } from '../ui/Panel';
import type { SeriesLength } from '../data/types';
import type { OpponentSceneData } from './keys';

export interface HeaderOpts extends ScreenTitleOpts {
  backgroundColor?: number;
  /** Куда ведёт кнопка «Назад» и ESC. null — кнопки нет. */
  back?: SceneKey | null;
  backData?: object;
  /** Шапка показывает навигацию для предпросмотра отдельного экрана в UI-ките. */
  preview?: boolean;
}

const FADE_MS = 140;
const CRAFT_TARGET_KEY = 'craft.target';
const SERIES_LENGTH_KEY = 'arena.selectedLength';

/** Общая основа экранов: фон, шапка, переходы с затемнением. */
export abstract class BaseScene extends Phaser.Scene {
  private leaving = false;

  protected setupScreen(opts: HeaderOpts) {
    this.leaving = false;
    setWoodTheme(this, true);
    // контекст сборки живёт только в «Чертежах» и крафте — любой другой экран его сбрасывает
    if (!opts.preview && this.scene.key !== SCENE.blueprints && this.scene.key !== SCENE.craft) this.setCraftTarget(null);
    if (opts.backgroundColor === undefined) drawArenaBackground(this);
    else solidBackground(this, opts.backgroundColor);
    this.cameras.main.fadeIn(FADE_MS, 0, 0, 0);

    if (opts.tab) {
      screenNavigation(this, opts.tab, (tab) => this.openTab(tab), opts.preview, opts.preview ? undefined : store.state.arenaRun?.fight);
    }
    screenTitle(this, opts);

    const back = opts.back === undefined ? (opts.tab ? null : SCENE.menu) : opts.back;
    if (back) {
      const leave = () => this.go(back, opts.backData);
      new Button(this, 96, 52, back === SCENE.uiKit ? 'К UI-киту' : back === SCENE.menu ? 'В меню' : 'Назад', {
        variant: 'beige',
        width: 150,
        height: 46,
        onClick: leave,
      });
      this.input.keyboard?.on('keydown-ESC', () => {
        // открытая модалка сама обработает ESC
        if (!this.children.list.some((c) => c instanceof Modal) && !isTyping(this)) leave();
      });
    }
  }



  /** Для какой ячейки бойца идёт сборка (пришли «+» → «К чертежам»). */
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

  /** Переход на другую сцену с затемнением. */
  go(key: SceneKey, data?: object) {
    if (this.leaving) return;
    this.leaving = true;
    const cam = this.cameras.main;
    cam.resetFX(); // fade-in мог ещё идти — без сброса fadeOut будет проигнорирован
    cam.fadeOut(FADE_MS, 0, 0, 0);
    cam.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => this.scene.start(key, data));
  }

  /** Плашка-заглушка: что появится на этом экране и на каком этапе. */
  protected stubNote(x: number, y: number, stage: string, what: string, width = 420) {
    const t = text(this, x, y, `${stage}\n${what}`, { size: 15, color: COLOR.inkQuiet, align: 'center', wrap: width });
    return t.setOrigin(0.5);
  }
}
