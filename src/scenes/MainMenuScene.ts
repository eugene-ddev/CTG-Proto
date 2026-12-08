import { BaseScene } from './BaseScene';
import type { CharacterState } from '../core/state';
import { activeCharacter } from '../core/arena';
import { itemOf } from '../core/character';
import { getBlueprint, getItem, hasBlueprint, itemModel } from '../data/catalog';
import type { CharacterBlueprint } from '../data/types';
import { store } from '../game/store';
import { battleGraphics, saveBattleGraphics } from '../game/battleGraphics';
import { SCENE, type OpponentSceneData } from './keys';
import { Button } from '../ui/Button';
import { fullscreenButton } from '../ui/IconControls';
import { graphicsSettings, graphicsSettingsButton } from '../ui/GraphicsSettings';
import { arenaSeriesPicker } from '../ui/ArenaSeriesPicker';
import { fighterName } from '../ui/FighterName';
import { lobbyMedallions } from '../ui/Medallion';
import { text } from '../ui/text';
import { WOOD_COLOR as COLOR, GAME_TITLE, GAME_W, GAME_H, WOOD_STAT_COLOR as STAT_COLOR } from '../ui/theme';
import { modelView, PEDESTAL_SPIN_SPEED } from '../ui/modelView';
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

export class MainMenuScene extends BaseScene {
  constructor() {
    super(SCENE.menu);
  }

  create() {
    this.setupScreen({
      title: GAME_TITLE, lobbyTitle: true, back: null,
      kicker: `Прототип · Версия ${__APP_VERSION__}${net.playerName ? ` · Игрок ${net.playerName}` : ''}`,
    });
    if (showFullscreenControl()) fullscreenButton(this, GAME_W - 35, 46);
    graphicsSettingsButton(this, GAME_W - 146, 46, () => graphicsSettings(this, battleGraphics(), saveBattleGraphics));

    lobbyMedallions(this, {
      character: () => this.openTab('characters'),
      blueprint: () => this.openTab('blueprints'),
      rating: () => this.openTab('rating'),
      inventory: () => this.openTab('inventory'),
      journal: () => this.showInbox(true),
    });
    const c = activeCharacter(store.state);
    if (c && hasBlueprint(c.blueprintId)) this.activeFighter(c);
    else this.noFighter();

    this.addDevPanel();
  }

  /** Модель со снаряжением, имя, смена бойца вне серии и кнопки арены. */
  private activeFighter(c: CharacterState) {
    const s = store.state;
    const cx = GAME_W / 2;
    const bp = getBlueprint(c.blueprintId) as CharacterBlueprint;
    const run = s.arenaRun;
    const createView = (character: CharacterState, yaw: number) => {
      const broken = new Set(character.brokenBlocks);
      const items = bp.slots.map((_, i) => character.equipment[i] ? itemOf(character.equipment[i]) : null);
      return modelView(this, cx, 370, {
        blocks: bp.blocks,
        width: 574,
        height: 324,
        maxBlockPx: 80,
        interactive: true,
        yaw,
        pedestal: 'fit',
        spinSpeed: PEDESTAL_SPIN_SPEED / 4,
        colorOf: (i) => skinColorOf(character.blueprintId, character.skinId, i) ?? STAT_COLOR[character.blockStats[i]],
        pattern: skinPatternOf(character.blueprintId, character.skinId),
        lookOf: (i) => (broken.has(i) ? 'broken' : 'solid'),
        slots: bp.slots,
        slotMarkers: false,
        idle: true,
        equipped: items.map((it) => it ? itemModel(it.id, 'itemLevel' in it ? it.itemLevel : 1) : null),
        slotEffects: items.map((it) => it?.kind === 'weapon' ? it.ability.effects : undefined),
      }).setDepth(-1);
    };
    let view = createView(c, FACE_RIGHT);
    if (run) text(this, cx, 157, 'В СЕРИИ АРЕНЫ', { size: 14, color: COLOR.lightQuiet, letterSpacing: 2 }).setOrigin(0.5, 0);
    else arenaSeriesPicker(this, cx, 119, this.selectedSeriesLength, (length) => { this.selectedSeriesLength = length; });
    fighterName(this, cx, 555, 476, c.name);
    // Модель обновляется при смене снаряжения и восстановлении кубов.
    let shownBroken = c.brokenBlocks.join(',');
    let shownEquipment = c.equipment;
    this.watch((st) => {
      const cur = st.characters.find((x) => x.uid === c.uid);
      if (!cur) return;
      const key = cur.brokenBlocks.join(',');
      if (cur.equipment !== shownEquipment) {
        shownEquipment = cur.equipment;
        const yaw = view.currentYaw;
        view.destroy();
        view = createView(cur, yaw);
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
      text(this, cx, 586, `${k + 1} / ${chars.length}`, { size: 12, color: COLOR.lightQuiet }).setOrigin(0.5, 0);
    }

    // В сериях с игроками боец и его снаряжение под риском, в сериях с ботами всё сохраняется.
    // Идёт серия — одна кнопка «Продолжить».
    if (run) {
      new Button(this, cx, 636, run.mode === 'players' ? 'Продолжить · игроки' : 'Продолжить серию', {
        variant: 'brown', width: 380, height: 72, size: 28,
        onClick: () => this.go(SCENE.opponent, { charUid: run.charUid } satisfies OpponentSceneData),
      });
    } else {
      new Button(this, cx - 170, 636, 'С ботами', {
        variant: 'wood', width: 320, height: 72, size: 26,
        onClick: () => this.go(SCENE.opponent, { charUid: c.uid } satisfies OpponentSceneData),
      });
      new Button(this, cx + 170, 636, 'С игроками', {
        variant: 'brown', width: 320, height: 72, size: 26,
        onClick: () => pvpEntryDialog(this, () => this.go(SCENE.rivals)),
      });
    }
    const a = store.arena;
    text(this, cx, 684, `рейтинг ${a.rating} · побед ${a.wins} · поражений ${a.losses}`, { size: 13, color: COLOR.lightQuiet }).setOrigin(0.5, 0);
    this.showInbox();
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
      const reward = e.reward ? ` · награда: ${e.reward.cubes} куб.${e.reward.items.map((i) => `, ${getItem(i.itemId).name.toLowerCase()} ×${i.count}`).join('')}` : '';
      m.card.content.add(text(this, 0, y, `${e.attacker} напал — ${e.won ? 'твой боец отбился' : 'твой боец проиграл'}`, { size: 15, weight: 700, color: e.won ? COLOR.win : COLOR.lose }));
      m.card.content.add(text(this, 0, y + 20, `рейтинг ${e.ratingDelta > 0 ? '+' : ''}${e.ratingDelta}${reward}`, { size: 13, color: COLOR.inkQuiet }));
    });
    if (inbox.length > shown.length) m.card.content.add(text(this, w, 4, `и ещё ${inbox.length - shown.length}`, { size: 12, color: COLOR.inkQuiet }).setOrigin(1, 0));
    m.card.content.add(new Button(this, w / 2, m.card.innerH - 30, rewards ? 'Забрать' : 'Понятно', { width: 200, height: 46, size: 20, onClick: () => m.close() }));
  }

  /** Бойцов нет — предложить собрать первого. */
  private noFighter() {
    const cx = GAME_W / 2;
    text(this, cx, 360, 'Собери первого персонажа', { kind: 'display', size: 32, color: COLOR.light }).setOrigin(0.5, 0);
    text(this, cx, 404, 'Персонаж собирается из кубов по чертежу — после сборки он сразу готов к бою.', { size: 15, color: COLOR.lightQuiet }).setOrigin(0.5, 0);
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
    const y = GAME_H - height - 28;
    panel(this, x, y, width, height, 'brown');
    enabled.forEach(([, label, onClick], index) => {
      const bx = x + padding + buttonWidth / 2 + (index % columns) * (buttonWidth + gap);
      const by = y + padding + buttonHeight / 2 + Math.floor(index / columns) * (buttonHeight + gap);
      new Button(this, bx, by, label, { variant: 'beige', width: buttonWidth, height: buttonHeight, onClick });
    });
  }
}
