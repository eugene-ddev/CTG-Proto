import { STATS } from '../data/types';
import { ARENA_ICON_BUTTON, backIconButton, rewardsButton, rucksackShortcutButton } from '../ui/IconControls';
import { fighterInputOf, fightSetup } from '../core/fight';
import { ratingDeltas } from '../core/rating';
import { lossRule, retriesLeft, seriesLength, seriesRetries } from '../core/arena';
import { CUBES, REWARD_CUBE_WEIGHTS } from '../data/cubes';
import { BaseScene } from './BaseScene';
import { SCENE, type BattleSceneData, type OpponentSceneData } from './keys';
import { ARENA, getItem, hasItem } from '../data/catalog';
import { Slot } from '../ui/Slot';
import { attachTooltip } from '../ui/Tooltip';
import { createItemIcon } from '../ui/ItemIcon';
import { opponentBoard } from '../ui/OpponentBoard';
import { fightButton } from '../ui/FightButton';
import { PVP_LOSS_WARNING } from '../ui/PvpDialogs';
import { bagSlots } from '../core/character';
import { opponentPreviewState } from '../game/characterPreviewState';
import { onboardingView, routeOnboarding } from '../game/onboardingFlow';
import { preparationTask } from '../game/onboardingPreparation';
import { practiceGuide, practiceRequest } from '../game/practiceGuide';
import { weaponHint } from '../game/practiceStrategy';
import { watchBattleForecast } from '../game/watchBattleForecast';
import { practiceFighter, practiceLoadoutReady, practiceModuleActive } from '../core/onboardingPractice';
import { OpponentTutorial } from '../ui/OpponentTutorial';
import { preparationOverview } from '../ui/PreparationOverview';
import { Store, store } from '../game/store';
import { Button } from '../ui/Button';
import { text } from '../ui/text';
import { WOOD_COLOR as COLOR, GAME_W, SCREEN_CONTENT_BOTTOM } from '../ui/theme';
import { Modal } from '../ui/Modal';

const BOARD_X = 40;
const BOARD_Y = 66;
const BOARD_W = GAME_W - 2 * BOARD_X;
const FOOTER_Y = SCREEN_CONTENT_BOTTOM - ARENA_ICON_BUTTON.height / 2;
const BOARD_H = FOOTER_Y - ARENA_ICON_BUTTON.height / 2 - 6 - BOARD_Y;
const FOOTER_ICON_X = BOARD_X + ARENA_ICON_BUTTON.width / 2;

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
  private playerStore = store;
  private previewBack?: OpponentSceneData['previewBack'];
  private previewRucksack = false;
  private previewOverview = false;
  private previewTheme?: OpponentSceneData['previewTheme'];

  constructor() {
    super(SCENE.opponent);
  }

  init(data?: OpponentSceneData) {
    this.previewBack = data?.previewBack;
    this.previewRucksack = !!this.previewBack && !!data?.previewRucksack;
    this.previewOverview = !!this.previewBack && !!data?.previewOverview;
    this.previewTheme = this.previewBack ? data?.previewTheme : undefined;
    this.playerStore = this.previewBack ? new Store(opponentPreviewState(data?.previewSeriesLength)) : store;
    this.starting = false;
    // идёт серия — только её боец
    const state = this.previewBack ? this.playerStore.state : onboardingView(this.playerStore.state);
    this.charUid = state.arenaRun?.charUid ?? data?.charUid ?? state.lastArenaCharacterId ?? '';
  }

  create() {
    const store = this.playerStore;
    const session = this.previewBack ? undefined : store.state.onboarding?.session;
    const task = session && preparationTask(session.step, session.attempt);
    if (session && !task) return routeOnboarding(this);
    const lesson = session && task ? new OpponentTutorial(this, session, task) : undefined;
    const state = session ? onboardingView(store.state) : store.state;
    const c = state.characters.find((x) => x.uid === this.charUid);
    const run = state.arenaRun;
    // серия с игроками без выбранного соперника — к списку соперников
    if (c && run?.mode === 'players' && !run.opp) return void this.scene.start(SCENE.rivals);
    // противника выбирает сервер: пока ответа нет — экран ожидания, затем сцена открывается заново
    if (c && !run?.opp && !this.previewBack && !lesson) {
      this.setupScreen({ kicker: 'Арена', back: null });
      const note = text(this, GAME_W / 2, 340, 'Подбор противника…', { size: 20, color: this.arenaForeground.text }).setOrigin(0.5);
      void store.request('startRun', this.charUid, run ? undefined : this.selectedSeriesLength).then((ok) => {
        if (!this.scene.isActive()) return;
        if (ok && store.state.arenaRun?.opp) return this.scene.restart({ charUid: this.charUid } satisfies OpponentSceneData);
        note.setText('Не удалось начать серию — нет связи с сервером или серия идёт другим бойцом.');
        new Button(this, GAME_W / 2, 420, 'В меню', { width: 240, height: 52, onClick: () => this.go(SCENE.menu) });
      });
      return;
    }
    const length = seriesLength(run);
    const pvp = run?.opp?.player;
    const rating = pvp && ratingDeltas(pvp.myRating, pvp.rating);
    const setup = fightSetup(state);
    // экран подготовки к бою — без табов главного меню: выход — кнопкой слева внизу
    this.setupScreen({
      kicker: pvp ? `Бой с игроком · бой ${run?.fight ?? 1} из ${length} · без дополнительных попыток` : `Арена · бой ${run?.fight ?? 1} из ${length} · попыток ${retriesLeft(run)}/${seriesRetries()}`,
      subtitle: [
        pvp && rating && `рейтинг ${pvp.myRating} · победа +${rating.win} · поражение ${rating.lose}`,
        run?.wins && `побед: ${run.wins}`,
        run && lossRule(run.mode) === 'drop' && PVP_LOSS_WARNING,
      ].filter(Boolean).join(' · '),
      back: setup ? null : this.previewBack ? SCENE.uiKit : SCENE.menu,
      backData: this.previewBack ? { back: this.previewBack, tab: 'widgets', theme: this.previewTheme } : undefined,
      preview: !!this.previewBack,
      previewTheme: this.previewTheme,
    });
    if (!setup || !c || !run) {
      this.add.existing(this.stubNote(640, 360, 'Бойца нет', 'Выбери бойца вкладкой «Арена».'));
      return;
    }
    // В PvP досрочный выход всегда требует подтверждения потерь.
    const exit = backIconButton(this, FOOTER_ICON_X, FOOTER_Y, () => {
      if (lesson) return;
      if (this.previewBack) this.go(SCENE.uiKit, { back: this.previewBack, tab: 'widgets', theme: this.previewTheme });
      else this.leaveRun();
    }).setEnabled(!lesson);
    attachTooltip(exit.hit, () => this.previewBack ? { title: 'К UI-киту' } : ({
      title: run.mode !== 'players' && run.wins ? 'Забрать лут и выйти' : 'Выйти с арены',
      note: run.mode === 'players' ? PVP_LOSS_WARNING : run.wins
        ? 'Серия закончится без награды. Лут в рюкзаке остаётся у бойца.' : 'Серия закончится, боец вернётся в лобби.',
    }));
    const bagCells = bagSlots(c);
    const bagX = FOOTER_ICON_X + ARENA_ICON_BUTTON.width + 10;
    const bagButton = rucksackShortcutButton(this, bagX, FOOTER_Y,
      c.rucksack ? getItem(c.rucksack.itemId) : null, bagCells.filter(Boolean).length, bagCells.length, () => board.toggleRucksack());
    const practice = !this.previewBack && state.onboarding?.practice?.assemblyPrepared && length === 1 &&
      run.mode === 'bots' && !run.retriesUsed && practiceFighter(state)?.uid === c.uid && practiceModuleActive(state, 'assembly');
    const guided = () => !!practice && !!store.state.onboarding?.hintsEnabled && practiceModuleActive(store.state, 'assembly');
    const board = opponentBoard(this, BOARD_X, BOARD_Y, BOARD_W, BOARD_H, setup, store, {
      tutorial: lesson,
      guidedLoadout: guided,
      enemyName: pvp?.snapshot.charName ?? setup.opp.name,
      showPotions: length > 1 || (c.brokenBlocks.length > 0 && c.consumables.some(Boolean)),
      onRucksackChange: (open, used, capacity) => {
        bagButton.setUsage(used, capacity);
        bagButton.setVariant(open ? 'brown' : 'beige');
      },
    });
    lesson?.bind('bag', bagButton.hit);
    if (this.previewRucksack) board.toggleRucksack();
    const rewards = rewardsButton(this, GAME_W - FOOTER_ICON_X, FOOTER_Y, () => {
      if (!lesson) this.showSeriesRewards();
    }).setEnabled(!lesson);
    attachTooltip(rewards.hit, () => ({ title: 'Награды за серию' }));
    let explainLoadout: (() => void) | undefined;
    const { button: fight, showForecast } = fightButton(this, GAME_W / 2, FOOTER_Y, () => {
      if (lesson) {
        if (lesson.allows('fight')) void lesson.submit('onboardingStartFight');
        return;
      }
      // зерно боя выдаёт сервер; сцена боя берёт противника и зерно из состояния
      if (this.starting) return;
      if (guided() && !practiceLoadoutReady(store.state)) {
        if (!board.rucksackBounds().length) board.toggleRucksack();
        explainLoadout?.();
        return;
      }
      this.starting = true;
      void (practice ? practiceRequest(this, 'startFight') : store.request('startFight')).then((ok) => {
        this.starting = false;
        if (!this.scene.isActive()) return;
        if (ok) this.go(SCENE.battle, { charUid: c.uid } satisfies BattleSceneData);
        else this.cameras.main.shake(120, 0.003);
      });
    });
    fight.setEnabled(!this.previewBack && (!lesson || session?.step === 'ready'));
    if (!lesson && length === 1 && !pvp && run.mode !== 'players') {
      this.events.once('shutdown', watchBattleForecast(store, showForecast));
    }
    if (lesson) {
      lesson.bind('fight', fight.hit);
      lesson.show(lesson.task);
    }
    if (practice) {
      let guide: ReturnType<typeof practiceGuide>;
      const show = (hint: boolean, pack = false) => {
        guide?.destroy();
        guide = practiceGuide(this, 'assembly', {
          message: pack ? 'Возьми одно из двух сравниваемых оружий в руку, а второе положи в рюкзак. Затем нажми «В бой».'
            : hint ? weaponHint(setup.opp.equipment) : 'Посмотри на оружие соперника. Какую характеристику хочешь ослабить первой? Можешь изменить фокус атаки или оставить текущий.',
          targets: () => {
            const modal = this.children.list.find(o => o instanceof Modal && o.depth < 900);
            if (modal instanceof Modal) return [modal.card.getBounds(), ...modal.list.slice(2).flatMap(o => 'getBounds' in o ? [(o as Button).getBounds()] : [])];
            return [board.enemyCard.getBounds(), board.focus.getBounds(), bagButton.hit.getBounds(), fight.hit.getBounds(), ...board.rucksackBounds()];
          },
          onNext: () => show(!hint), nextLabel: hint ? 'К задаче' : 'Подсказка',
        });
      };
      explainLoadout = () => show(false, true);
      show(false);
    }
    if (this.previewOverview || (!this.previewBack && !lesson && !practice && !state.preparationSeen)) {
      preparationOverview(this, board.preparationBounds, () => {
        if (!this.previewBack) store.act('seePreparation');
      });
    }
  }

  private showSeriesRewards() {
    const { cubes, dropRolls } = ARENA.reward.byLength[seriesLength(this.playerStore.state.arenaRun)];
    const { drops } = ARENA.reward;
    const available = drops.filter((d) => hasItem(d.itemId) && d.weight > 0);
    const totalWeight = available.reduce((sum, d) => sum + d.weight, 0);
    const modal = new Modal(this, { title: 'Награды за серию', width: 520, height: 180 + available.length * 36 });
    const { content, innerW: w } = modal.card;
    const heading = available.length
      ? `За серию — ${cubes} кубов и ${dropRolls} ${dropRolls === 1 ? 'бросок' : 'броска'} добычи.`
      : `За серию — ${cubes} кубов.`;
    const statsWeight = STATS.reduce((sum, stat) => sum + REWARD_CUBE_WEIGHTS[stat], 0);
    const magicWeight = REWARD_CUBE_WEIGHTS.magic;
    const cubeIcon = new Slot(this, 16, 16, { size: 32 });
    cubeIcon.setContent(createItemIcon(this, CUBES.Armor, 24));
    content.add([cubeIcon, text(this, 44, 7, heading, { size: 16 }),
      text(this, 0, 43, `Характеристики ${statsWeight}% · материалы и сущности ${100 - statsWeight - magicWeight}% · магия ${magicWeight}%`, { size: 13 })]);
    available.forEach((drop, i) => {
      const it = getItem(drop.itemId);
      const [min, max] = drop.count;
      const y = 75 + 36 * i;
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

  private leaveRun() {
    const run = store.state.arenaRun;
    if (run?.mode === 'players') return this.leavePvpRun();
    if (!run?.wins) {
      store.act('endRun');
      return this.go(SCENE.menu);
    }
    const m = new Modal(this, { title: 'Завершить серию?', width: 520, height: 290 });
    const w = m.card.innerW;
    m.card.content.add(
      text(this, w / 2, 6, 'Лут в рюкзаке остаётся у бойца. Награда за серию выдаётся за победу в последнем бою.\nПри выходе все кубы восстановятся.', { size: 15, align: 'center', wrap: w }).setOrigin(0.5, 0),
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

}
