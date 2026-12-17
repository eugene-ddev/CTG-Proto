// «Соперники»: список игроков для боя. Бой идёт с активным бойцом соперника (со снимком — хозяин может быть не
// в игре); у каждого — сколько рейтинга даст победа и сколько отнимет поражение.
import { rivalRow, RIVAL_ROW_HEIGHT } from '../ui/RivalRow';
import Phaser from 'phaser';
import { activeCharacter, lossRule, rankedArenaUnlocked, seriesLength } from '../core/arena';
import type { SeriesLength } from '../data/types';
import { store } from '../game/store';
import { net, type RivalList } from '../net/client';
import { Button } from '../ui/Button';
import { PVP_LOSS_WARNING } from '../ui/PvpDialogs';
import { Card } from '../ui/Panel';
import { Pager } from '../ui/Pager';
import { text } from '../ui/text';
import { SCREEN_CONTENT_BOTTOM } from '../ui/theme';
import { BaseScene } from './BaseScene';
import { SCENE, type OpponentSceneData } from './keys';

const PER_PAGE = 3;

export class RivalsScene extends BaseScene {
  private page = 0;
  private busy = false;

  constructor() {
    super(SCENE.rivals);
  }

  create() {
    this.busy = false;
    const s = store.state;
    const run = s.arenaRun?.mode === 'players' ? s.arenaRun : null;
    if (!run && !rankedArenaUnlocked(s)) return void this.scene.start(SCENE.menu);
    const length = run ? seriesLength(run) : this.selectedSeriesLength;
    // соперник уже выбран — к нему
    if (run?.opp) return void this.scene.start(SCENE.opponent, { charUid: run.charUid } satisfies OpponentSceneData);
    const c = activeCharacter(s);
    this.setupScreen({
      title: 'Рейтинговая арена',
      kicker: run ? `Бой с игроками · бой ${run.fight} из ${length} · побед ${run.wins}` : `Бой с игроками · боёв в серии ${length}`,
      subtitle: `Твой рейтинг ${store.arena.rating}${lossRule('players') === 'drop' ? ` · ${PVP_LOSS_WARNING}` : ''}`,
      back: run ? null : SCENE.menu,
    });
    if (run) {
      new Button(this, 150, SCREEN_CONTENT_BOTTOM - 25, 'Выйти с арены', {
        variant: 'beige', width: 220, height: 50, size: 18,
        onClick: () => this.leavePvpRun(),
      });
    }
    const card = new Card(this, 140, 150, 1000, 500, { title: 'Выбери соперника', aside: c ? `твой боец · ${c.name}` : '', transparent: true });
    const note = text(this, card.innerW / 2, 200, c ? 'Загрузка списка…' : 'Сначала собери бойца.', { size: 16, surface: card.surface }).setOrigin(0.5);
    card.content.add(note);
    if (!c || (s.arenaRun && !run)) {
      if (s.arenaRun && !run) note.setText('Идёт серия с ботами — закончи её, чтобы драться с игроками.');
      return;
    }
    net.opponents().then(
      (list) => {
        store.setArena(list.me);
        if (this.scene.isActive()) (note.destroy(), this.renderList(card, list, c.uid, length));
      },
      (e: Error) => this.scene.isActive() && note.setText(e.message),
    );
  }

  private renderList(card: Card, list: RivalList, charUid: string, length: SeriesLength) {
    const body = this.add.container(0, 0);
    card.content.add(body);
    const w = card.innerW;
    const pager = new Pager(this, w / 2, card.innerH - 20, (p) => { this.page = p; draw(); });
    card.content.add(pager);
    const draw = () => {
      body.removeAll(true);
      const pages = Math.max(1, Math.ceil(list.opponents.length / PER_PAGE));
      this.page = Phaser.Math.Clamp(this.page, 0, pages - 1);
      pager.set(this.page, pages);
      if (!list.opponents.length) {
        body.add(text(this, w / 2, 190, 'Других игроков с бойцом пока нет.\nОткрой игру вторым игроком: добавь ?profile=имя в адрес страницы.', { size: 16, align: 'center', surface: card.surface }).setOrigin(0.5));
        return;
      }
      list.opponents.slice(this.page * PER_PAGE, (this.page + 1) * PER_PAGE).forEach((r, k) => rivalRow(this, body, r, k * RIVAL_ROW_HEIGHT, w, () => this.challenge(r.userId, charUid, length), card.surface));
    };
    draw();
  }

  private challenge(userId: string, charUid: string, length: SeriesLength) {
    if (this.busy) return;
    this.busy = true;
    void store.call(() => net.challenge(userId, charUid, length)).then((ok) => {
      this.busy = false;
      if (!this.scene.isActive()) return;
      if (ok) this.go(SCENE.opponent, { charUid } satisfies OpponentSceneData);
      else this.cameras.main.shake(120, 0.003);
    });
  }
}
