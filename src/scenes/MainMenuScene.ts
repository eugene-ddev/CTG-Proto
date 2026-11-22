import { BaseScene } from './BaseScene';
import type { CharacterState } from '../core/state';
import { SERIES_LENGTH, activeCharacter, fullRegenIn } from '../core/arena';
import { itemOf } from '../core/character';
import { getBlueprint, getItem, hasBlueprint, itemModel } from '../data/catalog';
import type { CharacterBlueprint } from '../data/types';
import { store } from '../game/store';
import { SCENE, type OpponentSceneData } from './keys';
import { Button } from '../ui/Button';
import { fighterPlaque } from '../ui/FighterPlaque';
import { lobbyMedallions } from '../ui/Medallion';
import { text } from '../ui/text';
import { WOOD_COLOR as COLOR, GAME_W, GAME_H, WOOD_STAT_COLOR as STAT_COLOR } from '../ui/theme';
import { modelView, PEDESTAL_SPIN_SPEED } from '../ui/modelView';
import { skinColorOf, skinPatternOf } from '../data/skins';
import { net } from '../net/client';
import { Modal } from '../ui/Modal';
import { FACE_RIGHT } from '../render/anim';

/** «3:05», «1:02:10». */
const mmss = (ms: number) => {
  const t = Math.ceil(ms / 1000);
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), sec = String(t % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
};

export { activeCharacter } from '../core/arena';

export class MainMenuScene extends BaseScene {
  constructor() {
    super(SCENE.menu);
  }

  create() {
    this.setupScreen({
      title: 'Cuber The Game', titleY: 87, back: null,
      kicker: `Прототип · Версия ${__APP_VERSION__}${net.playerName ? ` · Игрок ${net.playerName}` : ''}`,
    });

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

    this.devLink(24, 'UI-КИТ →', () => this.go(SCENE.uiKit));
    this.devLink(130, 'МОДЕЛИ →', () => this.go(SCENE.models));
  }

  /** Активный боец: модель со снаряжением, имя, кубы; стрелки — сменить (вне серии); «Персонаж» и «Арена». */
  private activeFighter(c: CharacterState) {
    const s = store.state;
    const cx = GAME_W / 2;
    const bp = getBlueprint(c.blueprintId) as CharacterBlueprint;
    const run = s.arenaRun;
    const broken = new Set(c.brokenBlocks);
    const view = modelView(this, cx, 346, {
      blocks: bp.blocks,
      width: 495,
      height: 218,
      maxBlockPx: 46,
      interactive: true,
      yaw: FACE_RIGHT,
      pedestal: true,
      spinSpeed: PEDESTAL_SPIN_SPEED,
      colorOf: (i) => skinColorOf(c.blueprintId, c.skinId, i) ?? STAT_COLOR[c.blockStats[i]],
      pattern: skinPatternOf(c.blueprintId, c.skinId),
      lookOf: (i) => (broken.has(i) ? 'broken' : 'solid'),
      slots: bp.slots,
      slotMarkers: false,
      equipped: bp.slots.map((_, i) => {
        const e = c.equipment[i];
        const it = e ? itemOf(e) : null;
        return it ? itemModel(it.id, 'itemLevel' in it ? it.itemLevel : 1) : null;
      }),
    });
    text(this, cx, 195, run ? 'В СЕРИИ АРЕНЫ' : 'АКТИВНЫЙ БОЕЦ', { size: 14, color: COLOR.lightQuiet, letterSpacing: 2 }).setOrigin(0.5, 0);
    const plaque = fighterPlaque(this, cx, 488, 548, c.name);
    // кубы чинятся со временем — модель и подпись обновляются сами
    let shownBroken = c.brokenBlocks.join(',');
    const refresh = () => {
      const st = store.state;
      const cur = st.characters.find((x) => x.uid === c.uid);
      if (!cur) return;
      const key = cur.brokenBlocks.join(',');
      if (key !== shownBroken) {
        shownBroken = key;
        const br = new Set(cur.brokenBlocks);
        view.setLookOf((i) => (br.has(i) ? 'broken' : 'solid'));
      }
      const r = st.arenaRun?.charUid === cur.uid ? st.arenaRun : null;
      const alive = cur.blockStats.length - cur.brokenBlocks.length;
      const all = fullRegenIn(st, cur, store.now());
      const regen = cur.brokenBlocks.length && !r && all !== null ? ` · все через ${mmss(all)}` : '';
      plaque.setDetails(
        `${bp.name} · кубы ${alive}/${cur.blockStats.length}${regen}${r ? ` · бой ${r.fight}/${SERIES_LENGTH}` : ''}`,
        cur.brokenBlocks.length && r ? ' · не чинятся, пока на арене' : '',
      );
    };
    this.watch(refresh);
    this.time.addEvent({ delay: 1000, loop: true, callback: refresh });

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
        new Button(this, cx + d * 275, 381, d < 0 ? '‹' : '›', {
          variant: 'beige', width: 60, height: 52, size: 32, onClick: () => pick(d),
        });
      }
      text(this, cx, 586, `${k + 1} / ${chars.length}`, { size: 12, color: COLOR.lightQuiet }).setOrigin(0.5, 0);
    }

    // два вида серий: с ботами (при поражении всё остаётся) и с игроками (рейтинг; при поражении оружие и содержимое рюкзака пропадают).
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
        onClick: () => this.go(SCENE.rivals),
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

  /** Служебная ссылка внизу меню. */
  private devLink(x: number, label: string, onClick: () => void) {
    const t = text(this, x, GAME_H - 34, label, { size: 15, color: COLOR.lightQuiet, letterSpacing: 1 })
      .setInteractive({ useHandCursor: true })
      .on('pointerup', onClick);
    t.on('pointerover', () => t.setColor(COLOR.title)).on('pointerout', () => t.setColor(COLOR.lightQuiet));
  }
}
