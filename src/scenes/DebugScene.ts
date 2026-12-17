import { debugPanel } from '../ui/Panel';
import { textControl } from '../ui/TextControl';
import { SERVER_ADDRESS, net } from '../net/client';
import Phaser from 'phaser';
import { BLUEPRINTS, BLUEPRINT_KIND_LABEL, EFFECTS, ITEMS } from '../data/catalog';
import type { BlueprintKind } from '../data/types';
import { CUBE_ID, cubeCount, totalItemCount, type PlayerState } from '../core/state';
import { SERIES_RETRIES, activeCharacter, retriesLeft, seriesLength, seriesRetries } from '../core/arena';
import { store } from '../game/store';
import { text } from '../ui/text';
import { COLOR, GAME_W, GAME_H } from '../ui/theme';
import { SCENE } from './keys';
import { anchorToEdge, centerViewport } from '../ui/viewport';

const W = 360;
const H = 350;
const RESOURCES = ITEMS.filter((item) => item.kind === 'resource' && item.id !== CUBE_ID);
const SYNC_LABEL = { local: 'не подключён', saved: 'сохранено', saving: 'сохранение…', error: 'нет связи' } as const;
/** Предел лимита повторов в отладке. */
const MAX_RETRIES = 99;

/** Отладочная панель поверх всех сцен: состояние сохранения и читы. Кнопка DEBUG или клавиша `. */
export class DebugScene extends Phaser.Scene {
  private panel?: Phaser.GameObjects.Container;
  private info!: Phaser.GameObjects.Text;
  private resetArmed = false;
  private resetBtn!: Phaser.GameObjects.Text;
  private retriesVal!: Phaser.GameObjects.Text;
  private retriesDefault!: Phaser.GameObjects.Text;
  private resourceIndex = 0;
  private resourceLabel!: Phaser.GameObjects.Text;

  constructor() {
    super(SCENE.debug);
  }

  create() {
    centerViewport(this);
    this.panel = undefined;
    this.input.keyboard?.on('keydown-BACKTICK', (event: KeyboardEvent) => {
      if (!event.repeat) this.toggle();
    });

    const sync = text(this, GAME_W - 12, 8, '', { kind: 'mono', size: 11, color: COLOR.lightQuiet }).setOrigin(1, 0).setStroke('#251509', 2);
    anchorToEdge(sync, 'right', 12);
    const showSync = () => {
      const status = store.syncStatus;
      sync.setText(status === 'saving' ? 'сохранение…' : status === 'error' ? 'нет связи с сервером — повтор…' : '');
      sync.setColor(status === 'error' ? '#ff8a7a' : COLOR.lightQuiet);
      if (this.panel?.visible) this.render(store.state);
    };
    const unsubSync = store.onSyncStatus(showSync);
    const unsub = store.subscribe((state) => {
      if (state.onboarding?.session && this.panel?.visible) this.setOpen(false);
      if (this.panel?.visible) this.render(state);
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, unsub);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, unsubSync);
    showSync();
  }

  toggle() {
    if (net.devTools.debug !== true || store.state.onboarding?.session) return;
    this.panel ??= this.createPanel();
    this.setOpen(!this.panel.visible);
  }

  private createPanel() {
    const x = GAME_W - W - 12;
    const y = GAME_H - H - 134;
    const panel = debugPanel(this, x, y, W, H).setVisible(false);
    this.info = text(this, 14, 34, '', { kind: 'mono', size: 12, color: COLOR.light });
    this.info.setLineSpacing(3);
    panel.add([this.info, this.chip(W - 8, 8, '×', () => this.setOpen(false)).setOrigin(1, 0)]);

    const by = H - 34;
    panel.add(this.chip(14, by, '+100 кубов', () => store.act('debugAddCubes', 100)).setOrigin(0, 0.5));
    panel.add(this.chip(120, by, 'Сменить игрока', () => {
      void store.flush().then(() => {
        net.forget();
        location.reload();
      });
    }).setOrigin(0, 0.5));
    this.resetBtn = this.chip(W - 14, by, 'Сбросить', () => this.reset()).setOrigin(1, 0.5);
    panel.add(this.resetBtn);

    // лимит повторов на серию: −/+ и возврат к значению из конфига
    const ry = H - 74;
    panel.add(text(this, 14, ry, 'ПОВТОРЫ', { kind: 'mono', size: 12, color: COLOR.lightQuiet }).setOrigin(0, 0.5));
    panel.add(this.chip(100, ry, '−', () => this.stepRetries(-1)).setOrigin(0, 0.5));
    this.retriesVal = text(this, 152, ry, '', { kind: 'mono', size: 12, color: COLOR.light }).setOrigin(0.5);
    panel.add(this.retriesVal);
    panel.add(this.chip(176, ry, '+', () => this.stepRetries(1)).setOrigin(0, 0.5));
    this.retriesDefault = this.chip(W - 14, ry, `из конфига (${SERIES_RETRIES})`, () => store.setRetries(null)).setOrigin(1, 0.5);
    panel.add(this.retriesDefault);

    const resourceY = H - 114;
    this.resourceLabel = text(this, 140, resourceY, RESOURCES[this.resourceIndex].name, { kind: 'mono', size: 12, color: COLOR.light }).setOrigin(0.5);
    panel.add([
      this.chip(14, resourceY, '‹', () => this.stepResource(-1)).setOrigin(0, 0.5),
      this.resourceLabel,
      this.chip(240, resourceY, '›', () => this.stepResource(1)).setOrigin(0, 0.5),
      this.chip(W - 14, resourceY, '+1 ресурс', () => store.act('debugAddResource', RESOURCES[this.resourceIndex].id)).setOrigin(1, 0.5),
    ]);

    return panel;
  }

  private setOpen(open: boolean) {
    this.panel?.setVisible(open);
    this.disarmReset();
    if (open) this.render(store.state);
  }

  private reset() {
    if (!this.resetArmed) {
      this.resetArmed = true;
      this.resetBtn.setText('Точно сбросить?').setColor(COLOR.lose);
      this.time.delayedCall(2500, () => this.disarmReset());
      return;
    }
    this.disarmReset();
    store.reset();
  }

  private stepRetries(d: number) {
    store.setRetries(Phaser.Math.Clamp(seriesRetries() + d, 0, MAX_RETRIES));
  }

  private stepResource(delta: number) {
    this.resourceIndex = (this.resourceIndex + delta + RESOURCES.length) % RESOURCES.length;
    this.resourceLabel.setText(RESOURCES[this.resourceIndex].name);
  }

  private disarmReset() {
    this.resetArmed = false;
    this.resetBtn?.setText('Сбросить').setColor(COLOR.light);
  }

  private render(s: PlayerState) {
    const kinds = Object.keys(BLUEPRINT_KIND_LABEL) as BlueprintKind[];
    const byKind = kinds.map((k) => `${BLUEPRINT_KIND_LABEL[k].toLowerCase()} ${s.unlockedBlueprints.filter((id) => BLUEPRINTS.find((b) => b.id === id)?.kind === k).length}`);
    const active = activeCharacter(s);
    const run = s.arenaRun;
    const overridden = store.debug.retries !== undefined;
    this.retriesVal.setText(String(seriesRetries())).setColor(overridden ? COLOR.title : COLOR.light);
    this.retriesDefault.setVisible(overridden);
    const cubes = cubeCount(s);
    this.info.setText(
      [
        `ИГРОК       ${net.playerName || '— (нет входа)'}${net.profile ? ` · профиль ${net.profile}` : ''}`,
        `СЕРВЕР      ${SERVER_ADDRESS} · ${SYNC_LABEL[store.syncStatus]}`,
        `КУБЫ        ${cubes}`,
        `ИНВЕНТАРЬ   ${totalItemCount(s) - cubes} шт.`,
        `ПЕРСОНАЖИ   ${s.characters.length}`,
        `АКТИВНЫЙ    ${active ? `${active.name}, разбито ${active.brokenBlocks.length} из ${active.blockStats.length}` : '—'}`,
        `СЕРИЯ       ${run ? `бой ${run.fight} из ${seriesLength(run)}, повторов ${retriesLeft(run)} из ${seriesRetries()}` : 'нет'}`,
        `ЧЕРТЕЖИ     ${s.unlockedBlueprints.length} из ${BLUEPRINTS.length}`,
        `  ${byKind.slice(0, 3).join(', ')}`,
        `  ${byKind.slice(3).join(', ')}`,
        `КАТАЛОГ     ${ITEMS.length} предметов, ${Object.keys(EFFECTS).length} эффекта`,
      ].join('\n'),
    );
  }

  private chip(x: number, y: number, label: string, onClick: () => void) {
    return textControl(this, x, y, label, { kind: 'mono', size: 12, color: COLOR.light, hoverBackground: '#3c3d44', onClick })
      .setPadding(8, 5, 8, 5).setBackgroundColor('#2a2b30');
  }
}
