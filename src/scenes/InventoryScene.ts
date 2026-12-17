import { cubeEntries, type CubeAmounts } from '../data/cubes';
import { kitUpgradeButton, openUpgradeDialog, weaponUpgradeButton } from '../ui/EquipmentUpgrade';
import { disassemblyDialog } from '../ui/DisassemblyDialog';
import { Modal } from '../ui/Modal';
import { selectTextTab, textControl, textTab } from '../ui/TextControl';
import Phaser from 'phaser';
import { BaseScene } from './BaseScene';
import { SCENE, type CharactersSceneData } from './keys';
import { getBlueprint, getItem } from '../data/catalog';
import { itemRefundCubes, disassemblyCubesOf } from '../core/craft';
import { itemDescription, itemRows } from '../data/labels';
import { fillItemInfo } from '../ui/itemInfo';
import { ScrollArea } from '../ui/ScrollArea';
import type { Item, ItemKind } from '../data/types';
import { cellInfo, JEWELER_ID, kitUpgradeInfo, upgradeInfo, type UpgradeTarget } from '../core/upgrade';
import { openGemPicker } from '../ui/GemPicker';
import { withUpgrade } from '../ui/upgradeTip';
import type { InventoryEntry, PlayerState } from '../core/state';
import { enableSlotDrag } from '../ui/bagDrag';
import { itemOf, type SlotRef } from '../core/character';
import { store } from '../game/store';
import { practiceFighter, practiceInventoryEntry, practiceModuleActive, practiceTrophyId } from '../core/onboardingPractice';
import { practiceGuide, practiceRequest } from '../game/practiceGuide';
import { Button } from '../ui/Button';
import { createItemIcon } from '../ui/ItemIcon';
import { Card, dottedLine } from '../ui/Panel';
import { Pager } from '../ui/Pager';
import { Slot } from '../ui/Slot';
import { text } from '../ui/text';
import { GAME_W, SCREEN_CONTENT_BOTTOM, TAB_PANEL_TOP } from '../ui/theme';
import { anchorToEdge } from '../ui/viewport';
import { Tooltip } from '../ui/Tooltip';

type Filter = 'all' | ItemKind;
const FILTERS: Array<[Filter, string]> = [
  ['all', 'Всё'],
  ['weapon', 'Оружие'],
  ['artifact', 'Артефакты'],
  ['gem', 'Камни'],
  ['potion', 'Зелья'],
  ['bag', 'Рюкзаки'],
  ['resource', 'Ресурсы'],
];
const FILTER_KEY = 'inventory.filter';
const COLS = 9;
const ROWS = 4;
const PER_PAGE = COLS * ROWS;
const SLOT = 72;
const ROW_GAP = 10;
const PANEL_MARGIN = 40;
const PANEL_GAP = 40;
const PANEL_H = SCREEN_CONTENT_BOTTOM - TAB_PANEL_TOP;
const DETAILS_W = 324;
const DETAILS_X = GAME_W - PANEL_MARGIN - DETAILS_W;
const FOOTER_INSET = 44;

/** Чертёж предмета (для разборки). */
const blueprintOf = (id: string) => {
  const bpId = getItem(id).blueprintId;
  return bpId ? getBlueprint(bpId) : undefined;
};

/** Запись для показа: лежит в инвентаре или надета на персонажа (where). */
interface ViewEntry extends InventoryEntry {
  /** slot — надето в ячейку снаряжения; bagCell — лежит в рюкзаке персонажа. */
  where?: { charUid: string; charName: string; slot?: SlotRef; bagCell?: number; slotName: string };
}

/** Всё, что есть у игрока: инвентарь + надетое на персонажей (руки, артефакты, рюкзак). */
function allEntries(s: PlayerState): ViewEntry[] {
  // только то, что лежит в инвентаре: надетое и содержимое рюкзаков видно в «Персонажах»
  return [...s.inventory];
}

export class InventoryScene extends BaseScene {
  private filter: Filter = 'all';
  private page = 0;
  private selected: string | null = null;
  /** Режим выбора нескольких: клик отмечает предмет; Ctrl/Shift+клик включает режим сразу. */
  private multi = false;
  private picked = new Set<string>();
  private multiBtn!: Button;
  private grid!: Phaser.GameObjects.Container;
  private columnStep = 0;
  private tabs = new Map<Filter, Phaser.GameObjects.Text>();
  private pager!: Pager;
  private details!: Card;
  private detailBody!: Phaser.GameObjects.Container;
  private empty!: Phaser.GameObjects.Text;
  private guide?: { destroy(): void };
  private itemArea?: ScrollArea;
  private inspectedUid?: string;

  constructor() {
    super(SCENE.inventory);
  }

  create() {
    this.tabs.clear();
    this.selected = null;
    this.inspectedUid = undefined;
    this.multi = false;
    this.picked = new Set();
    this.setupScreen({ title: 'Инвентарь', tab: 'inventory' });

    const list = new Card(this, PANEL_MARGIN, TAB_PANEL_TOP, DETAILS_X - PANEL_GAP - PANEL_MARGIN, PANEL_H, {
      title: 'Предметы', aside: 'Кубы', transparent: true,
    });
    anchorToEdge(list, 'left', PANEL_MARGIN);
    this.bindCubes(list);
    let x = 0;
    for (const [f, label] of FILTERS) {
      const t = textTab(this, x, 0, label, 19, () => this.setFilter(f), this.contentSurface);
      list.content.add(t);
      this.tabs.set(f, t);
      x += t.width + 44;
    }
    this.columnStep = (list.innerW - SLOT) / (COLS - 1);
    this.grid = this.add.container(SLOT / 2, 44 + SLOT / 2);
    list.content.add(this.grid);
    this.empty = text(this, list.innerW / 2, 200, '', { size: 16, color: this.screenPalette.inkQuiet, align: 'center' }).setOrigin(0.5);
    // свой порядок сбрасывается в «по типу и имени»
    const sortLink = textControl(this, list.innerW, 2, 'СОРТИРОВАТЬ', {
      size: 13, color: this.screenPalette.inkQuiet, letterSpacing: 1, hoverColor: this.screenPalette.ink, onClick: () => store.act('sortInventory'),
    }).setOrigin(1, 0);
    list.content.add(sortLink);
    list.content.add(this.empty);
    const footerY = list.innerH - FOOTER_INSET;
    this.pager = new Pager(this, list.innerW / 2, footerY, (p) => this.setPage(p));
    list.content.add(this.pager);
    // колесо над карточкой предмета — её прокрутка, а не листание сетки
    this.input.on('wheel', (p: Phaser.Input.Pointer, _o: unknown, _dx: number, dy: number) => {
      if (this.cameras.main.getWorldPoint(p.x, p.y).x < list.x + list.innerW) this.pager.flip(dy > 0 ? 1 : -1);
    });

    this.details = new Card(this, DETAILS_X, TAB_PANEL_TOP, DETAILS_W, PANEL_H, { title: 'Предмет', transparent: true });
    anchorToEdge(this.details, 'right', PANEL_MARGIN);
    this.detailBody = this.add.container(0, 0);
    this.details.content.add(this.detailBody);

    // выбор нескольких предметов — разобрать разом
    this.multiBtn = new Button(this, list.innerW - 110, footerY, 'Выбрать несколько', {
      variant: 'beige', width: 220, height: 42, size: 16,
      onClick: () => this.setMulti(!this.multi),
    });
    list.content.add(this.multiBtn);
    this.input.keyboard?.on('keydown-ESC', () => this.multi && !this.children.list.some((c) => c instanceof Modal) && this.setMulti(false));
    this.filter = (this.registry.get(FILTER_KEY) as Filter | undefined) ?? 'all';
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { this.guide?.destroy(); this.guide = undefined; });
    this.watch((s) => this.render(s));
  }

  private setFilter(f: Filter) {
    this.filter = f;
    this.page = 0;
    this.registry.set(FILTER_KEY, f);
    this.render(store.state);
  }

  private setPage(p: number) {
    this.page = p;
    this.render(store.state);
  }

  private visible(s: PlayerState) {
    // порядок — свой у игрока: меняется перетаскиванием, новые предметы — в конец, «Сортировать» — по типу и имени
    return allEntries(s).filter((e) => this.filter === 'all' || getItem(e.itemId).kind === this.filter);
  }

  private render(s: PlayerState) {
    Tooltip.for(this).hide();
    const lesson = practiceModuleActive(s, 'inventory');
    const trophy = lesson ? practiceInventoryEntry(s) : undefined;
    const guided = lesson && s.onboarding?.hintsEnabled && !s.arenaRun;
    if (guided && trophy) {
      if (this.filter !== 'all' && this.filter !== getItem(trophy.itemId).kind) this.filter = 'all';
      this.page = Math.floor(this.visible(s).findIndex(e => e.uid === trophy.uid) / PER_PAGE);
      this.multi = false;
    }
    for (const [f, t] of this.tabs) {
      const all = allEntries(s);
      const n = f === 'all' ? all.length : all.filter((e) => getItem(e.itemId).kind === f).length;
      t.setText(`${FILTERS.find(([k]) => k === f)![1]} ${n}`.toUpperCase());
      selectTextTab(t, f === this.filter, this.contentSurface);
    }
    // раскладка вкладок после смены текста
    let x = 0;
    for (const t of this.tabs.values()) {
      t.setX(x);
      x += t.width + 30;
    }

    const entries = this.visible(s);
    const pages = Math.max(1, Math.ceil(entries.length / PER_PAGE));
    this.page = Math.min(this.page, pages - 1);
    this.pager.set(this.page, pages);
    if (this.selected && !allEntries(s).some((e) => e.uid === this.selected)) this.selected = null;
    for (const uid of [...this.picked]) if (!s.inventory.some((e) => e.uid === uid)) this.picked.delete(uid);
    this.multiBtn.setCaption(this.multi ? 'Готово' : 'Выбрать несколько');

    this.grid.removeAll(true);
    const pageEntries = entries.slice(this.page * PER_PAGE, (this.page + 1) * PER_PAGE);
    const cells: Slot[] = [];
    for (let i = 0; i < PER_PAGE; i++) {
      const e = pageEntries[i];
      const x = Math.round((i % COLS) * this.columnStep);
      const y = Math.floor(i / COLS) * (SLOT + ROW_GAP);
      if (!e) {
        const empty = new Slot(this, x, y, { size: SLOT }).setAlpha(0.55);
        this.grid.add(empty);
        cells.push(empty);
        continue;
      }
      const item = itemOf(e);
      const slot = new Slot(this, x, y, {
        size: SLOT,
        caption: e.where ? `${e.where.bagCell !== undefined ? 'в рюкз.' : 'на'} ${e.where.charName}`.slice(0, 14) : undefined,
        tooltip: () =>
          withUpgrade(
            {
              title: item.name,
              rows: itemRows(item).map((r) => [r.label, r.value, r.color] as [string, string, string?]),
              note: e.where ? `${e.where.bagCell !== undefined ? 'Лежит у' : 'Надето:'} «${e.where.charName}», ${e.where.slotName.toLowerCase()}.` : itemDescription(item),
            },
            item,
          ),
        onClick: () => this.select(e.uid),
      });
      slot.setContent(createItemIcon(this, item, SLOT - (e.where ? 28 : 24)), e.count).setItemGems(item);
      if (e.where) slot.setAccent(0x6b8f3a);
      if (this.multi) {
        if (this.picked.has(e.uid)) {
          slot.setPicked(true);
        }
      } else slot.setSelected(e.uid === this.selected);
      this.grid.add(slot);
      cells.push(slot);
    }
    // перетаскивание: на другой предмет — поменять местами (тот же ресурс — в стопку), на пустую ячейку — в конец
    if (!this.multi) {
      enableSlotDrag(this, cells, cells.map((_, i) => (pageEntries[i] ? getItem(pageEntries[i].itemId) : null)), SLOT - 18, (from, to) => {
        const a = pageEntries[from];
        if (!a) return;
        store.act('moveInventory', a.uid, pageEntries[to]?.uid ?? null);
      });
    }

    this.empty.setText(
      entries.length ? '' : this.filter === 'all' ? 'Инвентарь пуст.\nПредметы собираются в «Чертежах».' : 'В этой вкладке пусто.',
    );
    this.empty.setVisible(!entries.length);
    this.renderDetails(s);
    this.guide?.destroy();
    this.guide = undefined;
    const inspected = this.inspectedUid && s.inventory.find(e => e.uid === this.inspectedUid);
    if (inspected && this.selected === inspected.uid && !s.arenaRun && s.onboarding?.hintsEnabled &&
        s.onboarding.modules.inventory === 'completed' && practiceModuleActive(s, 'blueprints')) {
      const nav = this.children.getByName('nav.blueprints') as Button;
      this.guide = practiceGuide(this, 'blueprints', {
        message: itemDescription(itemOf(inspected)), nextLabel: 'К чертежам', onNext: () => this.go(SCENE.blueprints),
        targets: () => [nav.hit.getBounds(), ...(this.itemArea ? [this.itemArea.viewportBounds()] : [])],
      });
      return;
    }
    if (!guided) return;
    if (!trophy) {
      const fighter = practiceFighter(s);
      if (!fighter || !practiceTrophyId(s)) {
        this.guide = practiceGuide(this, 'inventory', {
          message: 'Учебный трофей недоступен. Ты можешь перейти к чертежам.',
          targets: () => [], passive: true, onNext: () => this.go(SCENE.blueprints), nextLabel: 'К чертежам',
        });
        return;
      }
      const tab = this.children.getByName('nav.characters') as Button;
      this.guide = practiceGuide(this, 'inventory', {
        message: 'Сначала переложи трофей из рюкзака бойца в общий инвентарь.',
        targets: () => [tab.hit.getBounds()], onNext: () => this.go(SCENE.characters, { charUid: fighter.uid }), nextLabel: 'К бойцу',
      });
      return;
    }
    const slot = cells[pageEntries.findIndex(e => e.uid === trophy.uid)];
    const opened = this.selected === trophy.uid;
    this.guide = practiceGuide(this, 'inventory', {
      panels: [{ id: 'inventory.grid', message: 'Здесь лежат общие предметы. Каждый боец может взять их в лобби.',
        targets: () => [this.grid.getBounds()] }],
      message: opened ? itemDescription(itemOf(trophy)) : `Открой карточку трофея «${itemOf(trophy).name}».`,
      targets: opened ? () => this.itemArea ? [this.itemArea.viewportBounds()] : [] : () => [slot.hit.getBounds()],
    });
  }

  private confirmDisassembly(uid: string, name: string, refund: CubeAmounts) {
    disassemblyDialog(this, 'Разобрать?', `«${name}» разберётся на кубы.`, refund, () => store.act('disassembleItem', uid));
  }

  private select(uid: string) {
    const ev = this.input.activePointer.event as MouseEvent | undefined;
    const s = store.state;
    const trophy = practiceModuleActive(s, 'inventory') ? practiceInventoryEntry(s) : undefined;
    const guidedTrophy = !!s.onboarding?.hintsEnabled && trophy?.uid === uid && !s.arenaRun;
    const mod = !guidedTrophy && !!(ev && (ev.ctrlKey || ev.shiftKey || ev.metaKey));
    if (mod && !this.multi) {
      this.multi = true;
      this.picked = new Set(this.selected ? [this.selected] : []);
    }
    if (this.multi) {
      if (this.picked.has(uid)) this.picked.delete(uid);
      else this.picked.add(uid);
    } else this.selected = uid;
    const inspected = !this.multi && trophy?.uid === uid;
    if (inspected) this.inspectedUid = uid;
    this.render(store.state);
    if (inspected) void practiceRequest(this, 'onboardingInspectItem', uid);
  }

  private setMulti(on: boolean) {
    this.multi = on;
    this.picked = new Set(on && this.selected ? [this.selected] : []);
    this.render(store.state);
  }

  /** Панель справа в режиме выбора: сколько выбрано, сколько вернётся, разобрать разом. */
  private renderPicked(s: PlayerState) {
    const w = this.details.innerW;
    const footerY = this.details.innerH - FOOTER_INSET;
    const picked = s.inventory.filter((e) => this.picked.has(e.uid));
    const pieces = picked.reduce((n, e) => n + e.count, 0);
    const refund = disassemblyCubesOf(s, this.picked);
    const total = cubeEntries(refund).reduce((sum, [, count]) => sum + count, 0);
    const noBp = picked.filter((e) => !blueprintOf(e.itemId));
    this.detailBody.add(text(this, 0, 0, 'ВЫБРАНО', { size: 12, color: this.screenPalette.inkQuiet, letterSpacing: 1 }));
    this.detailBody.add(text(this, 0, 18, picked.length ? `${picked.length} предм. · ${pieces} шт.` : 'Ничего', { surface: this.contentSurface, kind: 'display', size: 22 }));
    const byName = new Map<string, number>();
    for (const e of picked) byName.set(getItem(e.itemId).name, (byName.get(getItem(e.itemId).name) ?? 0) + e.count);
    if (picked.length) {
      const area = new ScrollArea(this, 0, 56, w - 14, footerY - 182, false, this.contentSurface);
      this.detailBody.add(area);
      let y = 0;
      for (const [name, n] of byName) {
        const label = text(this, 0, 0, name, { surface: this.contentSurface, size: 13, wrap: area.w - 50 });
        const count = text(this, area.w, 0, `×${n}`, { surface: this.contentSurface, kind: 'mono', size: 13 }).setOrigin(1, 0);
        const lineY = Math.max(18, label.height + 2);
        area.content.add(this.add.container(0, y, [label, count, dottedLine(this, 0, lineY, area.w, this.screenPalette.divider)]));
        y += lineY + 4;
      }
      area.layout(y);
    } else {
      this.detailBody.add(text(this, 0, 56, 'Клик по предмету — отметить.\nCtrl/Shift+клик — то же из обычного режима.\nСтопки разбираются целиком.', { size: 13, color: this.screenPalette.inkQuiet, wrap: w }));
    }
    const visible = this.visible(s).slice(this.page * PER_PAGE, (this.page + 1) * PER_PAGE);
    const allOnPage = visible.length > 0 && visible.every((e) => this.picked.has(e.uid));
    this.detailBody.add(
      new Button(this, w / 2, footerY - 100, allOnPage ? 'Снять выбор' : 'Выбрать всё на странице', {
        variant: 'beige', width: w, height: 40, size: 16,
        onClick: () => {
          for (const e of visible) (allOnPage ? this.picked.delete(e.uid) : this.picked.add(e.uid));
          this.render(store.state);
        },
      }),
    );
    if (noBp.length) this.detailBody.add(text(this, w / 2, footerY - 66, `Без чертежа не разберутся: ${noBp.length}`, { size: 12, color: this.screenPalette.lose }).setOrigin(0.5));
    this.detailBody.add(text(this, w / 2, footerY - 34, picked.length ? `Вернётся ${total} куб.` : '', { size: 12, color: this.screenPalette.inkQuiet }).setOrigin(0.5));
    this.detailBody.add(
      new Button(this, w / 2, footerY, 'Разобрать выбранное', {
        variant: 'danger', width: w, height: 44, size: 18,
        onClick: () => this.confirmMany(picked.length, pieces, refund),
      }).setEnabled(picked.some((entry) => !!blueprintOf(entry.itemId))),
    );
  }

  private confirmMany(n: number, pieces: number, refund: CubeAmounts) {
    disassemblyDialog(this, 'Разобрать выбранное?', `${n} предм. (${pieces} шт.) разберутся на кубы.`, refund, () => {
      const ids = [...this.picked];
      this.picked.clear();
      store.act('disassembleMany', ids);
    });
  }

  private renderDetails(s: PlayerState) {
    this.detailBody.removeAll(true);
    this.itemArea = undefined;
    if (this.multi) return this.renderPicked(s);
    const w = this.details.innerW;
    const entry = allEntries(s).find((e) => e.uid === this.selected);
    if (!entry) {
      this.detailBody.add(text(this, w / 2, 160, 'Выбери предмет\nв сетке слева.\n\nПеретащи — поменять местами.', { size: 16, color: this.screenPalette.inkQuiet, align: 'center', wrap: w }).setOrigin(0.5));
      return;
    }
    const item: Item = itemOf(entry);
    const invTarget = { kind: 'inv', uid: entry.uid } as const;
    const up = item.kind === 'weapon' && !entry.where ? upgradeInfo(s, invTarget) : null;
    const upgrade = up && !up.reason ? up : null;
    // камни — и у надетого оружия, и у лежащего в рюкзаке бойца: там, где оно сейчас
    const where = entry.where;
    const gemTarget: UpgradeTarget = !where ? invTarget
      : where.bagCell !== undefined ? { kind: 'bag', charUid: where.charUid, cell: where.bagCell }
        : { kind: 'equip', charUid: where.charUid, slot: typeof where.slot === 'number' ? where.slot : -1 };
    const cell = item.kind === 'weapon' ? cellInfo(s, gemTarget) : null;
    const gems = cell ? {
      locked: !!where && s.arenaRun?.charUid === where.charUid,
      onCell: (k: number) => void openGemPicker(this, gemTarget, k),
      onAddCell: cell.cells < cell.max ? () => {
        openUpgradeDialog(this, JEWELER_ID, cell.ok, () => store.act('addGemCell', gemTarget));
      } : undefined,
    } : undefined;
    const kit = !where && (item.kind === 'bag' || item.kind === 'potion') ? kitUpgradeInfo(s, invTarget, item.kind) : null;
    const footerY = this.details.innerH - FOOTER_INSET;
    const footerHeight = where ? 128 : kit ? 112 : item.kind === 'weapon' ? 38 : 54;
    const area = new ScrollArea(this, 0, 0, w - 14, footerY - footerHeight, false, this.contentSurface);
    this.itemArea = area;
    this.detailBody.add(area);
    fillItemInfo(this, area, item, { surface: this.contentSurface, count: entry.count, gems });
    if (where) {
      const inBag = where.bagCell !== undefined;
      this.detailBody.add(text(this, w / 2, footerY - 100, `${inBag ? 'Лежит у' : 'Надето:'} «${where.charName}»\n${where.slotName}`, { size: 13, color: this.screenPalette.ink, align: 'center' }).setOrigin(0.5));
      this.detailBody.add(
        new Button(this, w / 2, footerY - 48, inBag ? 'Вынуть в инвентарь' : 'Снять', {
          variant: 'beige', width: w, height: 40, size: 18,
          onClick: () => (inBag ? store.act('takeFromBag', where.charUid, where.bagCell!) : store.act('unequip', where.charUid, where.slot!)),
        }),
      );
      this.detailBody.add(
        new Button(this, w / 2, footerY, 'К персонажу', {
          width: w, height: 40, size: 18,
          onClick: () => this.go(SCENE.characters, { charUid: where.charUid } satisfies CharactersSceneData),
        }),
      );
      return;
    }
    const potion = item.kind === 'potion';
    const refund = itemRefundCubes({ ...entry, count: potion ? entry.count : 1 });
    const total = cubeEntries(refund).reduce((sum, [, count]) => sum + count, 0);
    if (kit) this.detailBody.add(kitUpgradeButton(this, w / 2, footerY - 84, w, kit, () =>
      store.act(potion ? 'upgradePotion' : 'upgradeRucksack', invTarget)));
    if (item.kind === 'weapon') {
      const bw = upgrade ? (w - 10) / 2 : w;
      if (upgrade) this.detailBody.add(weaponUpgradeButton(this, bw / 2, footerY, bw, upgrade, () =>
        store.act('upgradeWeapon', invTarget), 44));
      this.detailBody.add(
        new Button(this, w - bw / 2, footerY, `Разобрать · +${total}`, {
          variant: 'danger', width: bw, height: 44, size: 16,
          onClick: () => this.confirmDisassembly(entry.uid, item.name, refund),
        }).setEnabled(!!item.blueprintId),
      );
      return;
    }
    this.detailBody.add(
      new Button(this, w / 2, footerY, 'Разобрать', {
        variant: 'danger',
        width: w,
        height: 44,
        size: 18,
        onClick: () => this.confirmDisassembly(entry.uid, potion && entry.count > 1 ? `${item.name} ×${entry.count}` : item.name, refund),
      }).setEnabled(!!item.blueprintId),
    );
    this.detailBody.add(
      text(this, w / 2, footerY - 34, `Вернётся ${total} куб.${entry.count > 1 ? potion ? ' за стак' : ' за 1 шт.' : ''}`, { size: 12, color: this.screenPalette.inkQuiet }).setOrigin(0.5),
    );
  }
}
