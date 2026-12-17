import type { GameObjects } from 'phaser';
import { BaseScene } from './BaseScene';
import type { CharacterState } from '../core/state';
import { activeCharacter, rewardEntries } from '../core/arena';
import { STARTER_BLUEPRINT } from '../core/firstEntry';
import { itemOf } from '../core/character';
import { getBlueprint, getItem, hasBlueprint, itemModel } from '../data/catalog';
import type { CharacterBlueprint } from '../data/types';
import { store } from '../game/store';
import { battleGraphics, saveBattleGraphics, type ArenaTheme } from '../game/battleGraphics';
import { SCENE, type OpponentSceneData } from './keys';
import { Button } from '../ui/Button';
import { fullscreenButton } from '../ui/IconControls';
import { graphicsSettings } from '../ui/GraphicsSettings';
import { arenaEntryButtons } from '../ui/ArenaEntryButtons';
import { arenaSeriesPicker } from '../ui/ArenaSeriesPicker';
import { arenaTip, arenaTipPanel } from '../ui/BattleTips';
import type { ArenaEnvironmentScene } from './ArenaEnvironmentScene';
import { starterDialog } from '../ui/FirstEntryDialogs';
import { fighterName } from '../ui/FighterName';
import { lobbyMedallions } from '../ui/Medallion';
import { lobbyTitle } from '../ui/ScreenHeader';
import { text } from '../ui/text';
import { ARENA_FOREGROUND, WOOD_COLOR as COLOR, GAME_TITLE, GAME_W, SCREEN_CONTENT_BOTTOM, WOOD_STAT_COLOR as STAT_COLOR } from '../ui/theme';
import { lobbyFighterView } from '../ui/LobbyFighterView';
import { skinColorOf, skinPatternOf } from '../data/skins';
import { net } from '../net/client';
import { Modal } from '../ui/Modal';
import { pvpEntryDialog } from '../ui/PvpDialogs';
import { panel } from '../ui/Panel';
import { uiIcon } from '../ui/UiIcon';
import { FACE_RIGHT } from '../render/anim';
import type { DebugScene } from './DebugScene';
import { showFullscreenControl } from '../mobile';

export { activeCharacter } from '../core/arena';

type MenuCaptions = Record<'text' | 'quiet', GameObjects.Text[]>;

export class MainMenuScene extends BaseScene {
  constructor() {
    super(SCENE.menu);
  }

  create() {
    const settings = battleGraphics();
    const theme = settings.arenaTheme;
    this.setupScreen({ back: null });
    const [, version] = lobbyTitle(this, GAME_W / 2, 14, GAME_TITLE,
      `Прототип · Версия ${__APP_VERSION__}${net.playerName ? ` · Игрок ${net.playerName}` : ''}`);
    const captions: MenuCaptions = { text: [], quiet: [version] };
    const tipIndex = (this.registry.get('lobby.tipIndex') as number | undefined) ?? 0;
    const tipMessage = arenaTip('lobby', tipIndex);
    const tip = arenaTipPanel(this, GAME_W / 2, 216, theme);
    tip.show(settings.showTips ? tipMessage : undefined);
    this.registry.set('lobby.tipIndex', tipIndex + 1);
    if (showFullscreenControl()) fullscreenButton(this, GAME_W - 35, 46);

    const medallions = lobbyMedallions(this, {
      character: () => this.openTab('characters'),
      blueprint: () => this.openTab('blueprints'),
      rating: () => this.openTab('rating'),
      inventory: () => this.openTab('inventory'),
      journal: () => this.showInbox(true),
      settings: () => {
        let graphics = battleGraphics();
        graphicsSettings(this, graphics, (next) => {
          const modelChanged = next.mode !== graphics.mode || next.resolution !== graphics.resolution
            || next.shadows !== graphics.shadows || next.antialias !== graphics.antialias;
          const themeChanged = next.arenaTheme !== graphics.arenaTheme;
          saveBattleGraphics(next);
          graphics = next;
          if (themeChanged) applyTheme(next.arenaTheme);
          tip.show(next.showTips ? tipMessage : undefined);
          if (modelChanged) refreshFighterGraphics?.();
        });
      },
    });
    const applyTheme = (arenaTheme: ArenaTheme) => {
      this.scene.get<ArenaEnvironmentScene>(SCENE.environment).setTheme(arenaTheme);
      tip.setTheme(arenaTheme);
      const foreground = ARENA_FOREGROUND[arenaTheme];
      for (const medallion of medallions) medallion.setLabelColor(foreground.text);
      for (const label of captions.text) label.setColor(foreground.text);
      for (const label of captions.quiet) label.setColor(foreground.quiet);
    };
    const c = activeCharacter(store.state);
    const refreshFighterGraphics = c && hasBlueprint(c.blueprintId) ? this.activeFighter(c, captions) : undefined;
    if (!refreshFighterGraphics) this.noFighter(captions);
    applyTheme(theme);

    this.addDevPanel();
    if (store.state.firstEntry === 'starter') starterDialog(this, async take => {
      await store.request('chooseStarter', take);
      if (store.state.firstEntry === 'starter') return false;
      if (this.scene.isActive()) {
        if (!take && !store.state.characters.length) this.go(SCENE.craft, { blueprintId: STARTER_BLUEPRINT });
        else this.scene.restart();
      }
      return true;
    });
  }

  /** Модель со снаряжением, имя, смена бойца вне серии и кнопки арены. */
  private activeFighter(c: CharacterState, captions: MenuCaptions) {
    const s = store.state;
    const cx = GAME_W / 2;
    const bp = getBlueprint(c.blueprintId) as CharacterBlueprint;
    const run = s.arenaRun;
    const createView = (character: CharacterState, yaw: number) => {
      const broken = new Set(character.brokenBlocks);
      const items = bp.slots.map((_, i) => character.equipment[i] ? itemOf(character.equipment[i]) : null);
      return lobbyFighterView(this, cx, 370, {
        blocks: bp.blocks,
        yaw,
        colorOf: (i) => skinColorOf(character.blueprintId, character.skinId, i) ?? STAT_COLOR[character.blockStats[i]],
        pattern: skinPatternOf(character.blueprintId, character.skinId),
        lookOf: (i) => (broken.has(i) ? 'broken' : 'solid'),
        slots: bp.slots,
        equipped: items.map((it) => it ? itemModel(it.id, 'itemLevel' in it ? it.itemLevel : 1) : null),
        slotEffects: items.map((it) => it?.kind === 'weapon' ? it.ability.effects : undefined),
      }).setDepth(-1);
    };
    let view = createView(c, FACE_RIGHT);
    const replaceView = (character: CharacterState) => {
      const yaw = view.currentYaw;
      view.destroy();
      view = createView(character, yaw);
    };
    if (run) {
      captions.quiet.push(text(this, cx, 157, 'В СЕРИИ АРЕНЫ', { size: 14, letterSpacing: 2 }).setOrigin(0.5, 0));
    } else {
      const { title, reward } = arenaSeriesPicker(this, cx, 119, this.selectedSeriesLength, (length) => { this.selectedSeriesLength = length; });
      captions.quiet.push(title, reward);
    }
    const entryY = SCREEN_CONTENT_BOTTOM - 72;
    fighterName(this, cx, entryY - 81, 476, c.name);
    // Модель обновляется при смене снаряжения и восстановлении кубов.
    let shownBroken = c.brokenBlocks.join(',');
    let shownEquipment = c.equipment;
    this.watch((st) => {
      const cur = st.characters.find((x) => x.uid === c.uid);
      if (!cur) return;
      const key = cur.brokenBlocks.join(',');
      if (cur.equipment !== shownEquipment) {
        shownEquipment = cur.equipment;
        replaceView(cur);
      } else if (key !== shownBroken) {
        const br = new Set(cur.brokenBlocks);
        view.setLookOf((i) => (br.has(i) ? 'broken' : 'solid'));
      }
      shownBroken = key;
    });

    // сменить активного — только вне серии и если бойцов несколько
    const chars = s.characters.filter((x) => hasBlueprint(x.blueprintId));
    if (!run && chars.length > 1) {
      const k = chars.findIndex((x) => x.uid === c.uid);
      const pick = (d: number) => {
        const next = chars[(k + d + chars.length) % chars.length];
        store.act('setActiveCharacter', next.uid);
        this.scene.restart();
      };
      for (const d of [-1, 1]) {
        new Button(this, cx + d * 325, 381, '', {
          variant: 'beige', width: 60, height: 52, icon: uiIcon(this, d < 0 ? 'left' : 'right', 'dark', 26), onClick: () => pick(d),
        });
      }
      captions.quiet.push(text(this, cx, entryY - 42, `${k + 1} / ${chars.length}`, { size: 12 }).setOrigin(0.5, 1));
    }

    // В сериях с игроками боец и его снаряжение под риском, в сериях с ботами всё сохраняется.
    // Идёт серия — одна кнопка «Продолжить».
    if (run) {
      new Button(this, cx, entryY, run.mode === 'players' ? 'Продолжить · игроки' : 'Продолжить серию', {
        variant: 'brown', width: 380, height: 72, size: 28,
        onClick: () => this.go(SCENE.opponent, { charUid: run.charUid } satisfies OpponentSceneData),
      });
    } else {
      const { progress } = arenaEntryButtons(this, cx, entryY, s.botVictories ?? 0,
        () => this.go(SCENE.opponent, { charUid: c.uid } satisfies OpponentSceneData),
        () => pvpEntryDialog(this, () => this.go(SCENE.rivals)));
      if (progress) captions.text.push(progress);
    }
    const a = store.arena;
    captions.quiet.push(text(this, cx, SCREEN_CONTENT_BOTTOM, `рейтинг ${a.rating} · побед ${a.wins} · поражений ${a.losses}`, { size: 13 }).setOrigin(0.5, 1));
    this.showInbox();
    return () => {
      const current = store.state.characters.find((character) => character.uid === c.uid);
      if (current) replaceView(current);
    };
  }

  /** Журнал нападений: кто вызывал бойца, пока игрока не было. Показывается один раз. */
  private showInbox(manual = false) {
    const inbox = store.arena.inbox;
    if (!inbox.length) {
      if (manual) {
        const m = new Modal(this, { title: 'Журнал арены', width: 460, height: 206 });
        m.card.content.add(text(this, m.card.innerW / 2, 40, 'Новых нападений пока нет.', { size: 16 }).setOrigin(0.5));
      }
      return;
    }
    const shown = inbox.slice(-6).reverse();
    const rewards = inbox.some((e) => e.reward);
    // закрытие окна — журнал прочитан: сервер кладёт награды в инвентарь и очищает журнал
    const m = new Modal(this, { title: 'Пока тебя не было', width: 620, height: 200 + shown.length * 44, onClose: () => void store.call(() => net.claimInbox()) });
    const w = m.card.innerW;
    shown.forEach((e, k) => {
      const y = 4 + k * 44;
      const reward = e.reward ? ` · награда: ${rewardEntries(e.reward).map((i) => `${getItem(i.itemId).name.toLowerCase()} ×${i.count}`).join(', ')}` : '';
      m.card.content.add(text(this, 0, y, `${e.attacker} напал — ${e.won ? 'твой боец отбился' : 'твой боец проиграл'}`, { size: 15, weight: 700, color: e.won ? COLOR.win : COLOR.lose }));
      m.card.content.add(text(this, 0, y + 20, `рейтинг ${e.ratingDelta > 0 ? '+' : ''}${e.ratingDelta}${reward}`, { size: 13, color: COLOR.inkQuiet }));
    });
    if (inbox.length > shown.length) m.card.content.add(text(this, w, 4, `и ещё ${inbox.length - shown.length}`, { size: 12, color: COLOR.inkQuiet }).setOrigin(1, 0));
    m.card.content.add(new Button(this, w / 2, m.card.innerH - 30, rewards ? 'Забрать' : 'Понятно', { width: 200, height: 46, size: 20, onClick: () => m.close() }));
  }

  /** Бойцов нет — предложить собрать первого. */
  private noFighter(captions: MenuCaptions) {
    const cx = GAME_W / 2;
    captions.text.push(text(this, cx, 360, 'Собери первого персонажа', { kind: 'display', size: 32 }).setOrigin(0.5, 0));
    captions.quiet.push(text(this, cx, 404, 'Персонаж собирается из кубов по чертежу — после сборки он сразу готов к бою.', { size: 15 }).setOrigin(0.5, 0));
    new Button(this, cx, 480, 'Создать персонажа', {
      variant: 'brown', width: 340, height: 66, size: 30,
      onClick: () => {
        this.registry.set('blueprints.tab', 'character');
        this.openTab('blueprints');
      },
    });
  }

  private addDevPanel() {
    const buttons = [
      ['uiKit', 'UI-кит', () => this.go(SCENE.uiKit)],
      ['models', 'Модели', () => this.go(SCENE.models)],
      ['battleTest', 'Тест боя', () => this.go(SCENE.battleTest)],
      ['debug', 'DEBUG', () => this.scene.get<DebugScene>(SCENE.debug).toggle()],
    ] as const;
    const enabled = buttons.filter(([flag]) => net.devTools[flag] === true);
    if (!enabled.length) return;

    const buttonWidth = 108;
    const buttonHeight = 38;
    const padding = 6;
    const gap = 4;
    const columns = Math.min(2, enabled.length);
    const rows = Math.ceil(enabled.length / columns);
    const width = columns * buttonWidth + (columns - 1) * gap + padding * 2;
    const height = rows * buttonHeight + (rows - 1) * gap + padding * 2;
    const x = GAME_W - width - 16;
    const y = SCREEN_CONTENT_BOTTOM - height;
    panel(this, x, y, width, height, 'brown');
    enabled.forEach(([, label, onClick], index) => {
      const bx = x + padding + buttonWidth / 2 + (index % columns) * (buttonWidth + gap);
      const by = y + padding + buttonHeight / 2 + Math.floor(index / columns) * (buttonHeight + gap);
      new Button(this, bx, by, label, { variant: 'beige', width: buttonWidth, height: buttonHeight, onClick });
    });
  }
}
