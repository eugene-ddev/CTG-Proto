import Phaser from 'phaser';
import type { ActionArgs, ActionName } from '../core/actions';
import type { OnboardingSession } from '../core/onboarding';
import { createOnboardingBattleV1 } from '../core/onboardingBattle';
import { getItem } from '../data/catalog';
import { ARTIFACT_MANA_COST } from '../data/artifacts';
import { ARTIFACT_TRIGGER_LABEL, STAT_LABEL, STAT_LABEL_GEN } from '../data/labels';
import { requestOnboarding, routeOnboarding, skipOnboarding } from '../game/onboardingFlow';
import type { PreparationTask } from '../game/onboardingPreparation';
import { tutorialGuide, type TutorialTarget } from './TutorialGuide';

type Target = PreparationTask | 'playerModel' | 'enemyModel' | 'belt' | 'bottle' | 'enemyInfo'
  | 'playerInfo' | 'equippedSlot' | 'dialog';
type Widget = { active: boolean; getBounds(): Phaser.Geom.Rectangle };
type Action = Extract<ActionName, 'onboardingStartFight' | 'onboardingDrinkPotion' | 'onboardingSetFocus'
  | 'onboardingEquip' | 'onboardingSetTrigger'>;

/** Локальные действия меняют только вид штатных панелей; сервер подтверждает каждое изменение бойца. */
export class OpponentTutorial {
  readonly scenario = createOnboardingBattleV1();
  private readonly widgets = new Map<Target, Widget>();
  private guide?: ReturnType<typeof tutorialGuide>;
  private waiting = false;
  private correction = false;

  constructor(private readonly scene: Phaser.Scene, readonly session: OnboardingSession, public task: PreparationTask) {
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.guide?.destroy());
  }

  get potion() {
    const step = this.session.step;
    return step === 'healArmor' ? this.scenario.healAfterFirst[0] : this.scenario.healAfterSecond[step === 'healIntelligence' ? 0 : 1];
  }
  get sword() { return this.session.step === 'equipSword'; }
  get gift() { return this.sword ? this.scenario.swordGrant : this.scenario.artifactGrant; }
  get slot() { return this.sword ? this.scenario.swordSlot : this.scenario.artifactSlot; }

  bind(id: Target, widget: Widget) { this.widgets.set(id, widget); }
  bindArea(id: Target, parent: Phaser.GameObjects.Container, area: { x: number; y: number; w: number; h: number }) {
    const zone = this.scene.add.zone(area.x, area.y, area.w, area.h).setOrigin(0);
    parent.add(zone);
    this.bind(id, zone);
  }
  allows(task: PreparationTask) { return !this.waiting && this.task === task; }

  async submit<K extends Action>(name: K, ...args: ActionArgs<K>) {
    if (this.waiting) return;
    this.waiting = true;
    const ok = await requestOnboarding(this.scene, name, ...args);
    if (ok && this.scene.scene.isActive()) routeOnboarding(this.scene);
    else this.waiting = false;
  }

  wrongPotion() {
    this.correction = true;
    this.show('drink');
  }

  show(task: PreparationTask) {
    this.task = task;
    this.guide?.destroy();
    const { message, active, visible } = this.prompt();
    this.guide = tutorialGuide(this.scene, { message, onSkip: () => skipOnboarding(this.scene),
      targets: () => {
        const targets: TutorialTarget[] = [];
        for (const id of [...(visible ?? []), ...active]) {
          const widget = this.widgets.get(id);
          if (!widget?.active) continue;
          const { x, y, width, height } = widget.getBounds();
          targets.push({ x, y, width, height, interactive: active.includes(id) });
        }
        return targets;
      },
    });
  }

  private prompt(): { message: string; active: Target[]; visible?: Target[] } {
    const attempt = this.session.attempt;
    const { focusStat, artifactSettings } = this.scenario;
    const name = getItem(this.gift.itemId).name;
    switch (this.task) {
      case 'fight': {
        const messages = [
          'Нажми «В бой». Варан сам выбирает доступное оружие и атакует.',
          'Кубы брони восстановлены. Запусти бой с Дровосеком.',
          `Варан ищет первую характеристику в фокусе, у которой ещё есть целые кубы. Сейчас это ${STAT_LABEL[focusStat]}. Начни реванш.`,
          'Хранитель начнёт бой с этой руной. Нажми «В бой» и проследи за её первым срабатыванием.',
          'На карточке меча виден эффект его камня. Запусти реванш и посмотри, как изменится удар.',
          'Фиал настроен. Запусти последний повтор и проследи за своими кубами и маной.',
        ];
        return { message: messages[attempt], active: ['fight'],
          visible: attempt === 2 ? ['focus', 'enemyModel'] : attempt === 3 ? ['enemyInfo']
            : attempt === 4 ? ['playerInfo'] : ['playerModel', 'enemyModel'] };
      }
      case 'enemyArtifact': return { message: 'У Хранителя есть артефакт. Нажми на его руну под моделью и посмотри, как она усиливает атаку.',
        active: ['enemyArtifact'], visible: ['enemyModel'] };
      case 'drink': {
        const stat = STAT_LABEL_GEN[this.potion];
        const first = this.session.step === 'healArmor';
        return {
          message: this.correction ? `Зелье осталось в стаке. Нужен пузырек ${stat}. Нажми подсвеченный значок.`
            : first ? `Победа оставила разбитые кубы. Нажми пузырек ${stat}, чтобы восстановить кубы этой характеристики.`
            : `Перед боем с Хранителем восстанови кубы ${stat}. Найди подходящий пузырек на поясе Варана.`,
          active: this.correction || first ? ['bottle'] : ['belt'],
          visible: this.correction || first ? ['playerModel', 'belt'] : ['playerModel'],
        };
      }
      case 'focus': return { message: `Перетащи плашку «${STAT_LABEL[focusStat]}» влево на первое место или нажимай её стрелку влево. Кубы этой характеристики подсвечены на сопернике.`,
        active: ['focus'], visible: ['enemyModel'] };
      case 'bag': return { message: `Открой рюкзак Варана. Там лежит ${this.sword ? 'меч с Камнем огня' : name}.`, active: ['bag'] };
      case 'gift': return { message: this.sword ? 'Выбери выданный меч с Камнем огня, чтобы увидеть его эффект.' : `Выбери «${name}» в рюкзаке.`,
        active: ['gift', 'equippedSlot'] };
      case 'equip': return { message: this.sword ? 'Камень добавляет к удару горение. Замени прежний меч в левой руке.'
        : `Установи «${name}» в подсвеченный слот артефакта.`, active: ['gift', 'equip', 'equippedSlot'], visible: ['playerInfo'] };
      case 'worn': return { message: 'Фиал яда надет. Нажми на его значок под моделью своего Варана.', active: ['worn'] };
      case 'configure': return { message: 'Открой «Настроить триггер» на карточке надетого Фиала.', active: ['configure'], visible: ['playerInfo'] };
      case 'stat': return { message: `Фиал реагирует на потерю своих кубов. Выбери «${STAT_LABEL[artifactSettings.stat]}».`,
        active: ['stat'], visible: ['dialog'] };
      case 'threshold': return { message: `Выбери «${ARTIFACT_TRIGGER_LABEL[artifactSettings.trigger]}». Расход — ${ARTIFACT_MANA_COST[artifactSettings.trigger]} маны.`,
        active: ['threshold'], visible: ['dialog'] };
      case 'save': return { message: 'Сверь порог с числом разбитых кубов, а расход — с запасом маны. Сохрани настройку.',
        active: ['save'], visible: ['dialog'] };
    }
  }
}
