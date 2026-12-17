import { crossButton } from '../ui/CrossButton';
import { selectTextTab, textTab } from '../ui/TextControl';
import Phaser from 'phaser';
import { PARCHMENT_ID, itemCount } from '../core/state';
import { UNLOCK_COST, isUnlocked, missingBlueprintPrerequisite } from '../core/craft';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { BaseScene } from './BaseScene';
import { SCENE, type CraftSceneData } from './keys';
import { BLUEPRINT_KIND_LABEL, ROTATION_BLUEPRINTS, blueprintGroup, blueprintsByKind, getBlueprint } from '../data/catalog';
import type { Blueprint, BlueprintKind } from '../data/types';
import { Card } from '../ui/Panel';
import { BlueprintList } from '../ui/BlueprintList';
import { canAffordBlueprint } from '../ui/BlueprintTile';
import { ScrollArea } from '../ui/ScrollArea';
import { text } from '../ui/text';
import { WOOD_COLOR as COLOR, GAME_W, SCREEN_CONTENT_BOTTOM, TAB_PANEL_TOP } from '../ui/theme';
import { store } from '../game/store';
import { targetLabel } from '../core/craftTarget';
import { practiceBlueprintId, practiceFighter, practiceModuleActive } from '../core/onboardingPractice';
import { practiceGuide, practiceRequest } from '../game/practiceGuide';
import { practiceWeaponTerms } from '../game/practiceCraftView';

type Tab = BlueprintKind | 'all';
const KINDS = Object.keys(BLUEPRINT_KIND_LABEL) as BlueprintKind[];
const TABS: Tab[] = ['all', ...KINDS];
const TAB_KEY = 'blueprints.tab';
const GROUP_KEY = 'blueprints.group';
const LIST_Y = 40;
const SCROLL_MARGIN = 14;

const tabLabel = (t: Tab) => (t === 'all' ? 'Все' : BLUEPRINT_KIND_LABEL[t]);
const tabItems = (t: Tab) => t === 'all' ? ROTATION_BLUEPRINTS() : blueprintsByKind(t);

/** Все чертежи игры по вкладкам: персонажи, оружие, камни, артефакты, сумки. */
export class BlueprintsScene extends BaseScene {
  private card!: Card;
  private tabs = new Map<Tab, Phaser.GameObjects.Text>();
  private tab: Tab = 'all';
  private scroll!: ScrollArea;
  private list!: BlueprintList;
  private guide?: ReturnType<typeof practiceGuide>;
  private requesting = false;

  constructor() {
    super(SCENE.blueprints);
  }

  create() {
    // экземпляр сцены переиспользуется между заходами — сбрасываем ссылки на прошлые объекты
    this.requesting = false;
    this.guide = undefined;
    this.tabs.clear();
    const target = this.craftTarget;
    const forWhom = target ? targetLabel(store.state, target) : null;
    if (target && !forWhom) this.setCraftTarget(null);
    this.setupScreen({ title: 'Чертежи', tab: 'blueprints' });
    if (forWhom) this.targetLine(forWhom);
    const w = 900;
    this.card = new Card(this, (GAME_W - w) / 2, TAB_PANEL_TOP, w, SCREEN_CONTENT_BOTTOM - TAB_PANEL_TOP, {
      title: 'Список чертежей', aside: 'Кубы', transparent: true,
    });
    this.bindCubes(this.card);

    let x = 0;
    for (const tab of TABS) {
      // вкладка без чертежей (камни — только из наград) не показывается
      if (!tabItems(tab).length) continue;
      const t = textTab(this, x, 0, `${tabLabel(tab)} ${tabItems(tab).length}`, 20, () => {
        if (tab !== this.tab && !this.requesting) {
          this.showTab(tab);
          this.showGuide();
        }
      }, this.contentSurface);
      this.card.content.add(t);
      this.tabs.set(tab, t);
      x += t.width + 26;
    }
    const bounds = this.card.content.getWorldTransformMatrix();
    this.scroll = new ScrollArea(this, bounds.tx, bounds.ty + LIST_Y, this.card.innerW - SCROLL_MARGIN, this.card.innerH - LIST_Y, true, this.contentSurface);
    this.list = new BlueprintList(this.scroll, {
      stateOf: (bp) => ({
        locked: !isUnlocked(store.state, bp.id),
        prerequisite: missingBlueprintPrerequisite(store.state, bp),
        affordable: canAffordBlueprint(bp, store.state),
      }),
      onSelect: (bp) => {
        if (this.requesting) return;
        if (isUnlocked(store.state, bp.id)) void this.enterCraft(bp);
        else this.confirmUnlock(bp);
      },
      onToggle: (group) => {
        this.registry.set(GROUP_KEY, group ?? null);
        this.guide?.destroy();
        if (practiceModuleActive(store.state, 'blueprints')) {
          this.time.delayedCall(350, () => {
            if (this.scroll.active) this.showGuide();
          });
        }
      },
      surface: this.contentSurface,
    });

    if (practiceModuleActive(store.state, 'blueprints') && store.state.onboarding?.hintsEnabled) {
      this.showPracticeBlueprint();
    } else {
      this.showTab(this.registry.get(TAB_KEY) ?? 'all', this.registry.get(GROUP_KEY) ?? undefined);
    }
    let unlocked = store.state.unlockedBlueprints.join();
    this.watch((s) => {
      const next = s.unlockedBlueprints.join();
      if (next !== unlocked) {
        unlocked = next;
        this.list.refresh();
      } else this.list.updateAffordability();
    });
  }

  /** «Сборка для: Имя · Правая рука ×» — после крафта будет «Надеть». × — забыть ячейку. */
  private targetLine(label: string) {
    const y = 90;
    const t = text(this, GAME_W / 2 - 14, y, `Сборка для: ${label}`, { size: 17, color: this.arenaForeground.text }).setOrigin(0.5, 0);
    const x = t.x + t.width / 2 + 18;
    const clear = crossButton(this, x, y + 11, () => {
      this.setCraftTarget(null);
      t.destroy();
      clear.destroy();
    }, 'Сбросить: собирать без привязки к ячейке', 11);
  }

  private showTab(tab: Tab, expanded?: string) {
    if (!this.tabs.has(tab)) tab = 'all';
    const groups = [...new Map(tabItems(tab).map((bp) => {
      const group = blueprintGroup(bp);
      return [group.id, group] as const;
    })).values()];
    const open = (g: typeof groups[number]) => g.blueprints.some((bp) => isUnlocked(store.state, bp.id));
    groups.sort((a, b) => KINDS.indexOf(a.blueprints[0].kind) - KINDS.indexOf(b.blueprints[0].kind)
      || Number(open(b)) - Number(open(a)));
    const expandedGroup = groups.find((group) => group.id === expanded && group.blueprints.length > 1);
    this.tab = tab;
    this.registry.set(TAB_KEY, tab);
    this.registry.set(GROUP_KEY, expandedGroup?.id ?? null);
    for (const [k, t] of this.tabs) selectTextTab(t, k === tab, this.contentSurface);
    this.scroll.scrollTo(0);
    this.list.show(groups, expandedGroup?.id);
    if (expandedGroup) this.list.reveal(expandedGroup.blueprints[0]);
  }

  private showPracticeBlueprint() {
    const bp = getBlueprint(practiceBlueprintId(store.state));
    this.showTab(bp.kind, blueprintGroup(bp).id);
    this.list.reveal(bp);
    this.showGuide();
  }

  private isPracticeChoice(bp: Blueprint) {
    return practiceModuleActive(store.state, 'blueprints') && practiceBlueprintId(store.state) === bp.id;
  }

  private async enterCraft(bp: Blueprint) {
    if (this.isPracticeChoice(bp)) {
      this.requesting = true;
      const confirmed = await practiceRequest(this, 'onboardingChooseBlueprint', bp.id);
      this.requesting = false;
      if (!confirmed || !this.scene.isActive()) return;
    }
    this.go(SCENE.craft, { blueprintId: bp.id } satisfies CraftSceneData);
  }

  private showGuide() {
    this.guide?.destroy();
    if (!practiceModuleActive(store.state, 'blueprints')) return;
    const bp = getBlueprint(practiceBlueprintId(store.state));
    const tile = this.list.tiles.get(bp.id);
    const group = blueprintGroup(bp);
    if (!tile?.visible || !this.scroll.fullyVisible(tile.getBounds()) ||
      (group.blueprints.length > 1 && this.registry.get(GROUP_KEY) !== group.id)) {
      this.guide = practiceGuide(this, 'blueprints', {
        message: `Найди чертёж «${bp.name}» во вкладке «${tabLabel(bp.kind)}».`,
        targets: () => [],
        nextLabel: 'К чертежу', onNext: () => this.showPracticeBlueprint(),
      });
      return;
    }
    const locked = !isUnlocked(store.state, bp.id);
    const fallback = !locked && itemCount(store.state, PARCHMENT_ID) < UNLOCK_COST;
    const action = locked ? `Открытие стоит ${UNLOCK_COST} перг.` : fallback ? 'Пергамент закончился. Этот чертёж уже открыт.' : 'Чертёж открыт.';
    const bounds = () => [tile.getBounds()];
    this.guide = practiceGuide(this, 'blueprints', {
      panels: [{
        id: 'blueprints.models', message: 'Светлые модели уже открыты. Для затемнённых нужен чистый пергамент. На открытой модели указана цена сборки в кубах.',
        targets: () => [...this.list.tiles.values()].filter(t => t.visible)
          .map(t => t.getBounds()).filter(b => this.scroll.fullyVisible(b)),
      }],
      message: `${action} ${practiceWeaponTerms(bp, practiceFighter(store.state), store.state)} Нажми «${bp.name}».`,
      targets: bounds,
    });
  }

  /** Закрытый чертёж: открыть за чистый пергамент (выпадает за серию арены). */
  private confirmUnlock(bp: Blueprint) {
    const have = itemCount(store.state, PARCHMENT_ID);
    const lesson = this.isPracticeChoice(bp);
    const prerequisite = missingBlueprintPrerequisite(store.state, bp);
    this.guide?.destroy();
    const m = new Modal(this, { title: 'Чертёж закрыт', width: 480, height: prerequisite ? 192 : lesson ? 340 : 280,
      onClose: () => this.showGuide() });
    this.scroll.setActive(false);
    m.once(Phaser.GameObjects.Events.DESTROY, () => this.scroll.setActive(true));
    const w = m.card.innerW;
    m.card.content.add(text(this, w / 2, 4, `«${bp.name}»`, { kind: 'display', size: 22 }).setOrigin(0.5, 0));
    if (prerequisite) {
      m.card.content.add(text(this, w / 2, 48, `Сначала открой чертёж «${prerequisite.name}».`, {
        size: 15, align: 'center', wrap: w,
      }).setOrigin(0.5, 0));
      return;
    }
    const price = `Открывается чистым пергаментом: нужно ${UNLOCK_COST}, есть ${have}.\nПергамент выпадает за пройденную серию арены.`;
    const terms = text(this, w / 2, 42, lesson ? `${price}\n\n${practiceWeaponTerms(bp, practiceFighter(store.state), store.state)}` : price, {
      size: 15, align: 'center', color: have >= UNLOCK_COST ? COLOR.ink : COLOR.lose, wrap: w,
    }).setOrigin(0.5, 0);
    const buttonY = lesson ? 182 : 134;
    const cancel = new Button(this, w / 2 - 110, buttonY, 'Отмена', { variant: 'beige', width: 200, height: 48, size: 20, onClick: () => m.close() });
    const unlock = new Button(this, w / 2 + 110, buttonY, `Открыть · ${UNLOCK_COST}`, {
      width: 200, height: 48, size: 20,
      onClick: async () => {
        if (this.requesting) return;
        this.guide?.destroy();
        m.destroy();
        this.requesting = true;
        const ok = lesson ? await practiceRequest(this, 'unlockBlueprint', bp.id) : store.act('unlockBlueprint', bp.id);
        this.requesting = false;
        if (!this.scene.isActive() || (lesson && !ok)) return;
        if (ok && lesson) this.showPracticeBlueprint();
        else this.showGuide();
      },
    }).setEnabled(have >= UNLOCK_COST);
    m.card.content.add([terms, cancel, unlock]);
    if (lesson) this.guide = practiceGuide(this, 'blueprints', {
      message: 'Проверь цену сборки и требование оружия. При открытии спишется только пергамент.',
      targets: () => [terms.getBounds(), cancel.hit.getBounds(), unlock.hit.getBounds()],
    });
  }
}
