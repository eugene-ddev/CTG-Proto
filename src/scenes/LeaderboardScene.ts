// «Рейтинг»: таблица лидеров боёв с игроками — место, имя, рейтинг, победы и поражения; своя строка выделена.
import { store } from '../game/store';
import { net } from '../net/client';
import { Card } from '../ui/Panel';
import { text } from '../ui/text';
import { leaderboardTable } from '../ui/LeaderboardTable';
import { BaseScene } from './BaseScene';
import { SCENE } from './keys';

export class LeaderboardScene extends BaseScene {
  constructor() {
    super(SCENE.leaderboard);
  }

  create() {
    const a = store.arena;
    this.setupScreen({
      title: 'Рейтинг',
      tab: 'rating',
      subtitle: `твой рейтинг ${a.rating} · побед ${a.wins} · поражений ${a.losses} · меняется в боях с игроками: победа над сильным даёт больше`,
    });
    const card = new Card(this, 240, 146, 800, 540, { title: 'Таблица лидеров', aside: ' ' });
    const note = text(this, card.innerW / 2, 200, 'Загрузка…', { size: 16 }).setOrigin(0.5);
    card.content.add(note);
    net.leaderboard().then(
      (view) => this.scene.isActive() && (note.destroy(), leaderboardTable(this, card, view)),
      (e: Error) => this.scene.isActive() && note.setText(e.message),
    );
  }

}
