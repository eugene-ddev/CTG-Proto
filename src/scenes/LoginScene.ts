// Вход в игру: сохранённый игрок входит сам, новый вводит имя. Состояние приходит с сервера.
import { store, type Remote } from '../game/store';
import { NetError, SERVER_ADDRESS, net, type PlayerView } from '../net/client';
import { Button } from '../ui/Button';
import type { Card } from '../ui/Panel';
import { loginForm } from '../ui/LoginForm';
import { welcomeDialog } from '../ui/FirstEntryDialogs';
import { text } from '../ui/text';
import { GAME_TITLE, GAME_W, SCREEN_CONTENT_BOTTOM } from '../ui/theme';
import { BaseScene } from './BaseScene';
import { SCENE } from './keys';

const NAME_MIN = 3;
const NAME_MAX = 16;

const remote: Remote = {
  act: (rev, actions) => net.act(rev, actions),
  read: () => net.readPlayer(),
  reset: () => net.resetPlayer(),
};

export class LoginScene extends BaseScene {
  private status!: Phaser.GameObjects.Text;
  private form?: Card;
  private busy = false;

  constructor() {
    super(SCENE.login);
  }

  create() {
    this.busy = false;
    this.form = undefined;
    this.setupScreen({ title: GAME_TITLE, kicker: `ВЕРСИЯ ${__APP_VERSION__}`, back: null });
    this.status = text(this, GAME_W / 2, 560, '', { size: 15, color: this.arenaForeground.text, wrap: 760, align: 'center' }).setOrigin(0.5, 0);
    text(this, GAME_W / 2, SCREEN_CONTENT_BOTTOM, `сервер ${SERVER_ADDRESS}${net.profile ? ` · профиль ${net.profile}` : ''}`, { kind: 'mono', size: 12, color: this.arenaForeground.quiet }).setOrigin(0.5, 1);
    if (net.hasSavedLogin) void this.enter();
    else this.showForm();
  }

  /** Форма нового игрока: имя и «Войти». */
  private showForm() {
    if (this.form) return;
    this.form = loginForm(this, GAME_W / 2 - 246, 220, NAME_MAX, (name) => {
      const value = name.trim();
      if (value.length < NAME_MIN) return this.say(`Имя — от ${NAME_MIN} до ${NAME_MAX} символов.`, true);
      void this.enter(value);
    }, true);
  }

  private say(message: string, error = false) {
    const foreground = this.arenaForeground;
    this.status.setText(message).setColor(error ? foreground.error : foreground.text);
  }

  /** Вход и загрузка состояния; ошибка — текст под формой и повтор. */
  private async enter(name?: string) {
    if (this.busy) return;
    this.busy = true;
    this.say('Вход…');
    let view: PlayerView;
    try {
      view = await net.login(name);
    } catch (e) {
      this.busy = false;
      if (!this.scene.isActive()) return;
      const err = e instanceof NetError ? e : new NetError(String(e), 'server');
      this.say(err.message, true);
      // сохранённый вход не прошёл (нет связи, версии) — кнопка повтора; новый игрок — форма остаётся
      if (net.hasSavedLogin && !this.form) new Button(this, GAME_W / 2, 420, 'Повторить', { width: 260, height: 52, size: 22, onClick: () => this.scene.restart() });
      return;
    }
    if (!this.scene.isActive()) return;
    store.hydrate(view, remote);
    if (store.state.firstEntry === 'welcome') {
      this.form?.destroy();
      this.form = undefined;
      this.say('');
      welcomeDialog(this, async () => {
        await store.request('acknowledgeWelcome');
        if (store.state.firstEntry === 'welcome') return false;
        if (this.scene.isActive()) this.go(SCENE.menu);
        return true;
      });
      return;
    }
    this.go(SCENE.menu);
  }
}
