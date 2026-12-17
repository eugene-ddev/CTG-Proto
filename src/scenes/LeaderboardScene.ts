// «Рейтинг»: таблица лидеров боёв с игроками — место, имя, рейтинг, победы и поражения; своя строка выделена.
import { net } from '../net/client';
import { Card } from '../ui/Panel';
import { text } from '../ui/text';
import { leaderboardTable } from '../ui/LeaderboardTable';
import { SCREEN_CONTENT_BOTTOM, TAB_PANEL_TOP } from '../ui/theme';
import { BaseScene } from './BaseScene';
import { SCENE } from './keys';

export class LeaderboardScene extends BaseScene {
  constructor() {
    super(SCENE.leaderboard);
  }

  create() {
    this.setupScreen({ title: 'Рейтинг', tab: 'rating' });
    const card = new Card(this, 240, TAB_PANEL_TOP, 800, SCREEN_CONTENT_BOTTOM - TAB_PANEL_TOP, {
      title: 'Таблица лидеров', aside: ' ', transparent: true,
    });
    const note = text(this, card.innerW / 2, 200, 'Загрузка…', { size: 16, surface: card.surface }).setOrigin(0.5);
    card.content.add(note);
    net.leaderboard().then(
      (view) => this.scene.isActive() && (note.destroy(), leaderboardTable(this, card, view)),
      (e: Error) => this.scene.isActive() && note.setText(e.message),
    );
  }

}
