import type Phaser from 'phaser';
import { BaseScene } from './BaseScene';
import { SCENE, type CharactersSceneData } from './keys';
import { itemOf } from '../core/character';
import { createFighter } from '../core/battle';
import { defaultCounts, emptyCounts } from '../core/stats';
import { ROTATION_BLUEPRINTS, blueprintCost, getItem, itemModel, weaponStrike } from '../data/catalog';
import { STAT_LABEL, disabledEffect, effectDescription, itemDescription, itemRows, statDisabledTitle } from '../data/labels';
import type { Blueprint, CharacterBlueprint, EquipmentItem, Item, Stat } from '../data/types';
import { Button } from '../ui/Button';
import { battleResultBanner } from '../ui/BattleResultBanner';
import { battleLootBags } from '../ui/BattleLootBags';
import { hintIcon } from '../ui/HintIcon';
import { createItemIcon } from '../ui/ItemIcon';
import { Medallion, lobbyMedallions, type MedallionIcon } from '../ui/Medallion';
import { Modal } from '../ui/Modal';
import { Pager } from '../ui/Pager';
import { Card, panel } from '../ui/Panel';
import { ResourceBar } from '../ui/ResourceBar';
import { ScrollArea } from '../ui/ScrollArea';
import { BlockChip, Slot } from '../ui/Slot';
import { StatAllocator } from '../ui/StatAllocator';
import { text } from '../ui/text';
import { TextField } from '../ui/TextField';
import { WOOD, WOOD_COLOR as COLOR, WOOD_STAT_COLOR } from '../ui/theme';
import { Tooltip, attachTooltip, type TooltipContent } from '../ui/Tooltip';
import { withUpgrade } from '../ui/upgradeTip';
import { VoxelView } from '../ui/VoxelView';
import { weaponRow } from '../ui/WeaponRow';
import { woodCard, type ButtonVariant } from '../ui/woodTextures';
import { workbench } from '../ui/Workbench';
import { modelView, PEDESTAL_SPIN_SPEED } from '../ui/modelView';
import { fighterCard } from '../ui/FighterCard';
import { fighterPlaque } from '../ui/FighterPlaque';

const WEAPON_ID = 'rustySword';
const GEMS = ['fireGem', 'iceGem'];
const GEM_CELLS = 3;
const FOCUS: Stat[] = ['Armor', 'Strength', 'Dexterity'];
const FIGHTERS = ['Варан', 'Лобстер'];
const PAGES = 3;
const TABS = [
  ['lobby', 'Лобби'], ['basics', 'Основы'], ['components', 'Компоненты'], ['battle', 'Бой'], ['layouts', 'Раскладки'], ['character', 'Персонаж'],
] as const;
type KitTab = typeof TABS[number][0];
const CARD_Y = 174;
const CARD_H = 526;
const STAT_SWATCHES = Object.values(WOOD_STAT_COLOR);

const itemTip = (item: Item): TooltipContent =>
  withUpgrade({ title: item.name, rows: itemRows(item).map((r) => [r.label, r.value, r.color] as [string, string, string?]), note: itemDescription(item) } as TooltipContent, item);

/** Витрина компонентов интерфейса на данных каталога: кнопки, листание, ячейки предметов, камни, статы. */
export class UiKitScene extends BaseScene {
  private examples!: Phaser.GameObjects.Container;
  private tabs: Button[] = [];
  private back: typeof SCENE.login | typeof SCENE.menu = SCENE.menu;
  private chosenFighter = 0;

  constructor() {
    super(SCENE.uiKit);
  }

  init(data?: { back?: typeof SCENE.login | typeof SCENE.menu }) {
    this.back = data?.back ?? SCENE.menu;
    this.chosenFighter = 0;
  }

  create() {
    this.setupScreen({ title: 'Карманная арена', kicker: `UI-КИТ · ${__APP_VERSION__}`, back: this.back });
    this.examples = this.add.container(0, 0);
    this.tabs = TABS.map(([tab, title], i) => new Button(this, 250 + i * 156, 135, title, {
      variant: 'wood', width: 144, height: 46, size: 16, onClick: () => this.showTab(tab),
    }));
    this.showTab('lobby');
  }

  private selectTab(tab: KitTab) {
    Tooltip.for(this).hide();
    this.examples.removeAll(true);
    this.tabs.forEach((button, i) => button.setVariant(TABS[i][0] === tab ? 'brown' : 'wood'));
  }

  private showTab(tab: KitTab, won = true) {
    if (tab === 'character') {
      this.go(SCENE.characters, { previewBack: this.back } satisfies CharactersSceneData);
      return;
    }
    this.selectTab(tab);
    if (tab === 'lobby') {
      this.lobby();
    } else if (tab === 'basics') {
      this.palette(this.card(36, 356, 'Палитра'));
      this.typography(this.card(410, 424, 'Типографика и навигация'));
      this.fighter(this.card(852, 392, 'Цвета кубов'));
    } else if (tab === 'components') {
      this.controls(this.card(36, 388, 'Управление'));
      this.items(this.card(442, 404, 'Предметы'));
      this.stats(this.card(864, 380, 'Ресурсы и статы'));
    } else if (tab === 'battle') {
      this.battleHud(this.card(36, 398, 'Боевой HUD'));
      this.battleResult(this.card(452, 792), won);
    } else if (tab === 'layouts') {
      this.workshop(this.card(36, 432, 'Сборка на верстаке'));
      this.gearAndFocus(this.card(486, 392, 'Персонаж и фокус'));
      this.rivalsList(this.card(896, 348, 'Соперники'));
    }
  }

  private lobby() {
    const c = this.examples;
    const fighters = ROTATION_BLUEPRINTS().filter((bp) => bp.kind === 'character');
    const fighter = fighters[this.chosenFighter];
    if (!fighter) return;
    c.add([
      this.add.rectangle(36, CARD_Y, 1208, CARD_H, 0x130902, 0.28).setOrigin(0),
      text(this, 640, 220, 'Cuber The Game', { kind: 'display', size: 64, color: COLOR.title }).setOrigin(0.5).setStroke('#281509', 6),
      this.fighterModel(fighter, 640, 344, 495, 230, 46, 180, true),
    ]);
    const plaque = fighterPlaque(this, 640, 484, 446, fighter.name);
    plaque.setDetails(`Кубы ${fighter.blocks.length}/${fighter.blocks.length}`);
    c.add(plaque.plate);
    if (fighters.length > 1) {
      for (const delta of [-1, 1]) {
        c.add(new Button(this, 640 + delta * 258, 381, delta < 0 ? '‹' : '›', {
          variant: 'beige', width: 60, height: 52, size: 32, onClick: () => {
            this.chosenFighter = (this.chosenFighter + delta + fighters.length) % fighters.length;
            this.showTab('lobby');
          },
        }));
      }
    }

    c.add(lobbyMedallions(this, {
      character: () => this.showTab('character'),
      blueprint: () => this.showTab('layouts'),
      rating: () => this.lobbyInfo('Рейтинг', 'Твоё место 3 · рейтинг 1048 · побед 7 · поражений 4'),
      inventory: () => this.showTab('components'),
      journal: () => this.lobbyInfo('Журнал арены', 'Кремень напал · твой боец отбился · рейтинг +16'),
    }));
    c.add([
      new Button(this, 475, 623, 'С ботами', { variant: 'wood', width: 310, height: 76, size: 25, onClick: () => this.opponentPreview(fighter, false) }),
      new Button(this, 805, 623, 'С игроками', { width: 310, height: 76, size: 25, onClick: () => this.opponentPreview(fighter, true) }),
      text(this, 640, 673, 'Рейтинг 1048 · побед 7 · поражений 4', { size: 15, color: COLOR.light, weight: 500 }).setOrigin(0.5).setStroke('#231208', 2),
    ]);
  }

  private fighterModel(bp: CharacterBlueprint, x: number, y: number, w: number, h: number, maxBlockPx: number, yaw: number, turntable = false) {
    const hands = bp.slots.findIndex((slot) => slot.type === 'Hand');
    const stats = this.fighterBlocks(bp);
    return modelView(this, x, y, {
      blocks: bp.blocks, width: w, height: h, maxBlockPx, interactive: true, yaw,
      pedestal: turntable, spinSpeed: turntable ? PEDESTAL_SPIN_SPEED : undefined,
      slots: bp.slots, slotMarkers: false,
      equipped: bp.slots.map((_, i) => i === hands ? itemModel('rustySword', 2) ?? null : null),
      colorOf: (i) => WOOD_STAT_COLOR[stats[i]],
    });
  }

  private fighterBlocks(bp: CharacterBlueprint) {
    const counts = defaultCounts(bp);
    return (Object.keys(counts) as Stat[]).flatMap((stat) => Array<Stat>(counts[stat]).fill(stat));
  }

  private lobbyInfo(title: string, details: string) {
    const modal = new Modal(this, { title, width: 530, height: 234 });
    const { content, innerW: w } = modal.card;
    content.add(text(this, w / 2, 30, details, { size: 16, align: 'center', wrap: w }).setOrigin(0.5));
    content.add(new Button(this, w / 2, 102, 'Закрыть', { variant: 'beige', width: 184, height: 48, onClick: () => modal.close() }));
  }

  private opponentPreview(fighter: CharacterBlueprint, pvp: boolean) {
    this.selectTab('lobby');
    const c = this.examples;
    const rival = ROTATION_BLUEPRINTS().find((bp) => bp.kind === 'character' && bp.id !== fighter.id);
    if (rival?.kind !== 'character') return;
    c.add(text(this, 640, 177, 'Новый противник', { kind: 'display', size: 43, color: COLOR.title }).setOrigin(0.5, 0).setStroke('#26150d', 5));
    const fighters = [[fighter, 40, 'player', 'Твой боец'], [rival, 650, 'enemy', 'Противник']] as const;
    for (const [bp, x, side, title] of fighters) {
      let hand = 0;
      const equipment = bp.slots.map((slot) => slot.type === 'Hand'
        ? itemOf(hand++ === 0 ? { itemId: 'rustyAxe', level: 2, cells: 1, gems: ['fireGem'] } : { itemId: 'rustySword' }) as EquipmentItem
        : null);
      const f = createFighter(side, { name: bp.name, blueprintId: bp.id, blockStats: this.fighterBlocks(bp), equipment });
      const { card } = fighterCard(this, x, 231, 590, 324, title, f, `${bp.name} · оружие ур. 2 и 1`, equipment.map((item) => item?.itemLevel ?? null));
      c.add(card);
    }
    const order = Object.keys(WOOD_STAT_COLOR) as Stat[];
    const track = this.add.container(0, 0);
    const focusY = 558;
    const focusH = 76;
    const chipY = focusY + focusH / 2;
    c.add(woodCard(this, 846, focusH, 0.28).setPosition(217, focusY));
    c.add(text(this, 211, chipY, 'ФОКУС', { size: 13, weight: 700, color: COLOR.light }).setOrigin(1, 0.5).setStroke('#23140d', 2));
    c.add(track);
    const draw = () => {
      track.removeAll(true);
      order.forEach((stat, i) => {
        const x = 302 + i * 135;
        const chip = new BlockChip(this, x - 17, chipY, stat, i + 1, 92, 42);
        const shift = new Button(this, x + 44, chipY, '›', {
          variant: 'beige', width: 35, height: 36, size: 21, onClick: () => {
            [order[i], order[i + 1]] = [order[i + 1], order[i]];
            draw();
          },
        }).setEnabled(i < order.length - 1);
        track.add([chip, shift]);
      });
    };
    draw();
    c.add([
      new Button(this, 174, 669, 'К выбору бойца', { variant: 'wood', width: 198, height: 48, size: 15, onClick: () => this.showTab('lobby') }),
      new Button(this, 640, 669, 'В бой', { width: 266, height: 63, size: 22, onClick: () => this.arenaPreview(fighter, rival, pvp) }),
    ]);
  }

  private arenaPreview(fighter: CharacterBlueprint, rival: CharacterBlueprint, pvp: boolean) {
    this.selectTab('battle');
    const c = this.examples;
    c.add(this.add.rectangle(36, CARD_Y, 1208, CARD_H, 0x130902, 0.38).setOrigin(0));
    c.add(text(this, 640, 187, 'Арена', { kind: 'display', size: 53, color: COLOR.title }).setOrigin(0.5, 0).setStroke('#261409', 5));
    c.add(text(this, 640, 253, pvp ? 'С игроками · ход 3' : 'С ботами · ход 3', { size: 16, color: COLOR.light }).setOrigin(0.5).setStroke('#29140c', 2));

    const hud = (bp: CharacterBlueprint, x: number, hp: number, stamina: number) => {
      c.add(text(this, x, 192, bp.name, { kind: 'display', size: 26, color: COLOR.light }).setStroke('#29140b', 3));
      const stats: Array<[string, number, number, number]> = [
        ['КБ', hp, bp.blocks.length, COLOR.hp], ['ВН', stamina, 12, COLOR.stamina], ['МН', 2, 4, COLOR.mana],
      ];
      stats.forEach(([stat, value, max, color], i) => c.add(new ResourceBar(this, x, 226 + i * 22, 239, 18, color, stat, true).set(value, max)));
    };
    hud(fighter, 67, fighter.blocks.length - 2, 9);
    hud(rival, 959, rival.blocks.length - 6, 7);
    c.add([
      this.fighterModel(fighter, 397, 442, 420, 214, 32, 165).setScale(1.25),
      this.fighterModel(rival, 884, 442, 400, 214, 32, 4).setScale(1.18),
      text(this, 642, 345, '−57 КРИТ!', { kind: 'display', size: 56, color: COLOR.title }).setOrigin(0.5).setStroke('#31190b', 7),
      panel(this, 482, 582, 316, 82, 'brown'),
    ]);
    for (let i = 0; i < 4; i++) {
      const item = i === 0 ? getItem('rustySword') : i === 1 ? getItem('magicShieldArtifact') : null;
      const slot = new Slot(this, 529 + i * 74, 623, { size: 61, alternate: i % 2 === 1, tooltip: () => item ? itemTip(item) : null });
      if (item) slot.setContent(this.slotIcon(item, slot.size));
      c.add(slot);
    }
    let active = false;
    const badge = text(this, 640, 551, '', { size: 15, weight: 700, color: COLOR.light }).setOrigin(0.5).setStroke('#24140d', 4);
    const shield: Medallion = new Medallion(this, 1134, 596, 'Магический щит', 'shield', () => {
      active = !active;
      shield.setSelected(active);
      badge.setText(active ? 'МАГИЧЕСКИЙ ЩИТ' : '');
    }).setScale(1.12);
    c.add([
      badge, shield,
      new Button(this, 130, 625, 'Свиток', { variant: 'wood', width: 143, height: 59, size: 17, onClick: () => this.showDemoLog() }),
      new Button(this, 1133, 333, 'Пауза', { variant: 'wood', width: 128, height: 43, size: 14, onClick: () => this.showDemoPause() }),
      new Button(this, 905, 625, 'Итог боя', { width: 168, height: 52, size: 16, onClick: () => this.showTab('battle') }),
    ]);
  }

  private card(x: number, w: number, title?: string) {
    const card = new Card(this, x, CARD_Y, w, CARD_H, { title });
    this.examples.add(card);
    return card;
  }

  private palette(card: Card) {
    const c = card.content;
    const w = (card.innerW - 12) / 2;
    const swatches = [
      ['Мореный дуб', WOOD.table],
      ['Рама', WOOD.frame],
      ['Латунь', WOOD.brass],
      ['Пергамент', WOOD.parchment],
      ['Главное действие', '#f5b731'],
      ['Подтверждение', '#2b8a3e'],
      ['Опасность', '#9e2a22'],
      ['Основной текст', COLOR.ink],
    ];
    swatches.forEach(([name, hex], i) => {
      const x = (i % 2) * (w + 12);
      const y = Math.floor(i / 2) * 104;
      c.add(this.add.rectangle(x, y, w, 54, Number.parseInt(hex.slice(1), 16)).setOrigin(0).setStrokeStyle(1, 0x9e7951, 0.65));
      c.add(text(this, x, y + 62, name, { size: 13, weight: 700 }));
      c.add(text(this, x, y + 80, hex.toUpperCase(), { size: 11, color: COLOR.inkQuiet }));
    });
  }

  private typography(card: Card) {
    const c = card.content;
    const w = card.innerW;
    this.label(card, 0, 'NOZHIK · ЗАГОЛОВКИ И ИМЕНА БОЙЦОВ');
    c.add(text(this, 0, 16, 'Новый противник', { kind: 'display', size: 39 }));
    this.label(card, 74, 'RUBIK · ИНТЕРФЕЙС И ЦИФРЫ');
    c.add(text(this, 0, 95, 'Экипировка бойца', { size: 22, weight: 700 }));
    c.add(text(this, 0, 126, 'Кубы 38/38 · бой 2 из 3 · рейтинг 1048', { size: 14 }));
    c.add(text(this, 0, 149, 'Описание предмета и вторичные подписи', { size: 12, color: COLOR.inkQuiet }));
    c.add(panel(this, 0, 185, w, 234, 'brown'));
    c.add(text(this, w / 2, 199, 'НАВИГАЦИЯ', { size: 12, weight: 700, color: COLOR.lightQuiet, letterSpacing: 1 }).setOrigin(0.5, 0));
    const icons: Array<[string, MedallionIcon]> = [
      ['Персонажи', 'character'], ['Инвентарь', 'inventory'], ['Чертежи', 'blueprint'],
      ['Рейтинг', 'rating'], ['Журнал', 'journal'],
    ];
    const medals: Medallion[] = [];
    icons.forEach(([title, icon], i) => {
      const step = 114;
      const x = i < 3 ? w / 2 + (i - 1) * step : w / 2 + (i - 3.5) * step;
      const y = i < 3 ? 249 : 352;
      const medal = new Medallion(this, x, y, title, icon, () => medals.forEach((entry) => entry.setSelected(entry === medal))).setScale(0.84);
      medals.push(medal);
      c.add(medal);
    });
    medals[0].setSelected(true);
  }

  private fighter(card: Card) {
    const c = card.content;
    const w = card.innerW;
    const bp = ROTATION_BLUEPRINTS().find((b) => b.kind === 'character');
    if (bp?.kind === 'character') {
      c.add(panel(this, 0, 0, w, 230, 'brown'));
      c.add(modelView(this, w / 2, 86, {
        blocks: bp.blocks, width: w - 30, height: 148, maxBlockPx: 26, interactive: true, yaw: 180, pedestal: true,
        colorOf: (i) => STAT_SWATCHES[Math.floor(i * STAT_SWATCHES.length / bp.blocks.length)],
      }));
      c.add(text(this, w / 2, 205, bp.name, { kind: 'display', size: 22, color: COLOR.light }).setOrigin(0.5));
    }
    (Object.keys(WOOD_STAT_COLOR) as Stat[]).forEach((stat, i) => {
      const x = (i % 2) * (w / 2);
      const y = 251 + Math.floor(i / 2) * 57;
      c.add(this.add.rectangle(x, y + 5, 34, 34, WOOD_STAT_COLOR[stat]).setOrigin(0).setStrokeStyle(1, 0x5c3d26, 0.6));
      c.add(text(this, x + 43, y + 3, STAT_LABEL[stat], { size: 13, weight: 700 }));
      c.add(text(this, x + 43, y + 23, `#${WOOD_STAT_COLOR[stat].toString(16).padStart(6, '0').toUpperCase()}`, { size: 11, color: COLOR.inkQuiet }));
    });
  }

  private label(card: Card, y: number, value: string) {
    card.content.add(text(this, 0, y, value, { size: 12, color: COLOR.inkQuiet, letterSpacing: 1 }));
  }

  private controls(card: Card) {
    const c = card.content;
    const w = card.innerW;
    const bw = (w - 12) / 2;
    const feedback = text(this, 0, 174, '', { size: 12, color: COLOR.inkQuiet, wrap: w });
    const action = (col: number, row: number, title: string, variant: ButtonVariant, onClick: () => void = () => { feedback.setText(`Выбрано: ${title}`); }) => {
      const button = new Button(this, bw / 2 + col * (bw + 12), 30 + row * 51, title, {
        variant, width: bw, height: 44, size: 15, onClick,
      });
      c.add(button);
      return button;
    };
    action(0, 0, 'В бой', 'brown');
    action(1, 0, 'В лобби', 'beige');
    action(0, 1, 'Автосборка', 'success');
    action(1, 1, 'С ботами', 'wood');
    action(0, 2, 'Разобрать', 'danger', () => this.confirmDemo());
    action(1, 2, 'Недоступно', 'brown').setEnabled(false);
    c.add(feedback);

    this.label(card, 196, 'ПОЛЕ ВВОДА И ЛИСТАНИЕ');
    c.add(new TextField(this, 0, 215, { width: 166, height: 44, value: FIGHTERS[0], maxLength: 16, placeholder: 'Имя бойца' }));
    let fighter = 0;
    const fighterName = text(this, w - 78, 237, FIGHTERS[fighter], { size: 13, weight: 700 }).setOrigin(0.5);
    const flip = (dir: number) => {
      fighter = (fighter + dir + FIGHTERS.length) % FIGHTERS.length;
      fighterName.setText(FIGHTERS[fighter]);
    };
    c.add([
      woodCard(this, 153, 44).setPosition(w - 154, 215),
      fighterName,
      new Button(this, w - 132, 237, '‹', { variant: 'wood', width: 39, height: 38, size: 22, onClick: () => flip(-1) }),
      new Button(this, w - 24, 237, '›', { variant: 'wood', width: 39, height: 38, size: 22, onClick: () => flip(1) }),
    ]);
    const pager = new Pager(this, 77, 284, (page) => pager.set(page, PAGES));
    pager.set(0, PAGES);
    c.add(pager);
    const remove = new Button(this, w - 68, 284, '×', { variant: 'danger', width: 39, height: 38, size: 19, onClick: () => this.confirmDemo() });
    const hint = new Button(this, w - 23, 284, '?', { variant: 'wood', width: 39, height: 38, size: 18, onClick: () => this.lobbyInfo('Подсказка', 'У закрытого чертежа вместо цены показан статус.') });
    attachTooltip(remove.hit, () => ({ title: 'Разобрать предмет' }));
    attachTooltip(hint.hit, () => ({ title: 'Подсказка о чертежах' }));
    c.add([remove, hint]);

    this.label(card, 310, 'ЧЕРТЕЖИ · ОТКРЫТ И ЗАКРЫТ');
    const weapons = ROTATION_BLUEPRINTS().filter((bp) => bp.kind === 'weapon');
    const tileW = (w - 8) / 2;
    if (weapons[0]) c.add(this.blueprintTile(weapons[0], 0, 331, tileW, 94, false));
    if (weapons[1]) c.add(this.blueprintTile(weapons[1], tileW + 8, 331, tileW, 94, true));
  }

  private confirmDemo() {
    const modal = new Modal(this, { title: 'Разобрать предмет?', width: 472, height: 250 });
    const c = modal.card.content;
    const w = modal.card.innerW;
    c.add(text(this, w / 2, 30, 'Ты получишь 4 куба.', { size: 16 }).setOrigin(0.5));
    c.add([
      new Button(this, w / 4, 113, 'Отмена', { variant: 'beige', width: 190, height: 48, onClick: () => modal.close() }),
      new Button(this, w * 3 / 4, 113, 'Разобрать', { variant: 'danger', width: 190, height: 48, onClick: () => modal.close() }),
    ]);
  }

  /** Плитка чертежа, как в «Чертежах»: закрытая — бледная модель и «ЗАКРЫТ» вместо цены. */
  private blueprintTile(bp: Blueprint, x: number, y: number, w: number, h: number, locked: boolean) {
    const tile = this.add.container(x, y);
    const footerY = h - 25;
    const view = new VoxelView(this, w / 2, 43, { blocks: bp.blocks, width: 68, height: 44, maxBlockPx: 13, neutral: true });
    const cost = text(this, w - 28, footerY, locked ? 'ЗАКРЫТ' : `${blueprintCost(bp)} куб.`, { size: 11, weight: 700, color: locked ? COLOR.lose : COLOR.ink }).setOrigin(1, 0.5);
    const name = text(this, 28, footerY, bp.name, { size: 13, weight: 700, color: locked ? COLOR.inkQuiet : COLOR.ink }).setOrigin(0, 0.5);
    if (locked) view.setAlpha(0.55);
    tile.add([woodCard(this, w, h, 0.31), view, name, cost]);
    return tile;
  }

  private slotIcon(item: Item, slotSize: number) {
    return createItemIcon(this, item, Math.round(slotSize * 0.52));
  }

  private items(card: Card) {
    const c = card.content;
    const w = card.innerW;
    const slotWith = (x: number, y: number, size: number, item: Item, count?: number, selected = false) => {
      const slot: Slot = new Slot(this, x, y, { size, tooltip: () => itemTip(item), onClick: () => slot.setSelected(selected = !selected) });
      slot.setContent(this.slotIcon(item, slot.size), count).setItemGems(item).setSelected(selected);
      c.add(slot);
      return slot;
    };

    this.label(card, 0, 'ОРУЖИЕ · УРОВНИ И КАМНИ');
    // уровень виден по модели; точки в углу — ячейки камней: пустые и с камнями
    slotWith(38, 58, 76, itemOf({ itemId: WEAPON_ID, level: 1 }));
    slotWith(38 + 84, 58, 76, itemOf({ itemId: WEAPON_ID, level: 2, cells: 1 }));
    slotWith(38 + 168, 58, 76, itemOf({ itemId: WEAPON_ID, level: 3, cells: GEM_CELLS, gems: GEMS }));
    c.add(new Slot(this, w - 38, 58, { size: 76, label: 'Рука', tooltip: () => ({ title: 'Пустой слот', note: 'Перетащи оружие из инвентаря или рюкзака.' }) }));

    this.label(card, 106, 'СТОПКА, СУМКА, ВЫБОР И ЦЕЛЬ');
    const step = (w - 60) / 4;
    slotWith(30, 158, 60, getItem('restoreArmorVial'), 3);
    slotWith(30 + step, 158, 60, getItem('whetstone'), 12);
    slotWith(30 + step * 2, 158, 60, getItem('pouch'));
    slotWith(30 + step * 3, 158, 60, getItem('rustyDagger'), undefined, true);
    c.add(new Slot(this, 30 + step * 4, 158, { size: 60, tooltip: () => ({ title: 'Цель перетаскивания', note: 'Зелёная рамка — сюда можно положить.' }) }).setAccent(0x3fa535));

    this.label(card, 198, `КАМНИ · ${GEMS.length} / ${GEM_CELLS}`);
    for (let cell = 0; cell < GEM_CELLS; cell++) {
      const gem = GEMS[cell] ? getItem(GEMS[cell]) : null;
      const slot = new Slot(this, 23 + cell * 54, 241, {
        size: 46,
        tooltip: () => (gem ? { title: gem.name, note: itemDescription(gem) } : { title: 'Пустая ячейка', note: 'Клик — выбрать камень.' }),
      });
      if (gem) slot.setContent(this.slotIcon(gem, slot.size));
      c.add(slot);
    }
    // описание эффекта — у первого камня; остальные — в подсказках ячеек
    const firstGem = getItem(GEMS[0]);
    if (firstGem.kind === 'gem') {
      c.add(text(this, 172, 218, firstGem.name, { size: 12, weight: 700 }));
      c.add(text(this, 172, 234, firstGem.effects.map(effectDescription).join(' '), { size: 11, color: COLOR.inkQuiet, wrap: w - 172 }));
    }

    this.label(card, 284, 'СТРОКА ОРУЖИЯ В РУКЕ');
    const inHand = itemOf({ itemId: WEAPON_ID, level: 2 });
    if (inHand.kind === 'weapon') {
      const ability = inHand.ability;
      const strike = weaponStrike(inHand);
      const damage = ability.damage * strike.multiplier;
      c.add(weaponRow(this, 0, 304, w, { label: 'Л', name: inHand.name, level: inHand.itemLevel, damage, hits: strike.hits, cooldown: ability.cooldown, details: `~${Math.round((damage * strike.hits) / Math.max(1, ability.cooldown))}/ход · ${ability.staminaCost} вын.` }).row);
    }

    this.label(card, 366, 'ФОКУС АТАКИ');
    FOCUS.forEach((stat, i) => c.add(new BlockChip(this, 54 + i * ((w - 108) / 2), 405, stat, i + 1, 104, 40)));
  }

  private stats(card: Card) {
    const c = card.content;
    const w = card.innerW;
    const bars: Array<[number, string, number]> = [
      [COLOR.hp, 'КБ', 100],
      [COLOR.stamina, 'ВН', 64],
      [COLOR.mana, 'МН', 30],
    ];
    bars.forEach(([color, name, value], i) => c.add(new ResourceBar(this, 0, i * 32, w, 26, color, name).set(value, 100)));

    // строка «метка — значение» с пояснением под значком «?»
    const row = (y: number, label: string, value: string, hint: TooltipContent) => {
      const valueText = text(this, w, y, value, { kind: 'mono', size: 13, color: COLOR.lose }).setOrigin(1, 0);
      c.add([text(this, 0, y, label, { size: 13 }), valueText, hintIcon(this, w - valueText.width - 12, y + 8, () => hint)]);
    };
    row(102, 'Крит', '0%', { title: 'Крита нет', note: 'Крит работает, пока есть хотя бы один живой куб Силы и не отключена Удача.' });
    row(122, 'Сила', 'отключена', { title: statDisabledTitle('Strength'), note: `Нет кубов Силы: ${disabledEffect('Strength')}.` });

    c.add(new StatAllocator(this, 0, 152, w, { total: 20, initial: { ...emptyCounts(), Armor: 6, Strength: 5, Dexterity: 3, Stamina: 4, Luck: 2 } }));

    c.add(text(this, 0, 395, 'Распредели 20 кубов по шести статам.', { size: 12, color: COLOR.inkQuiet, wrap: w }));
  }

  private battleHud(card: Card) {
    const c = card.content;
    const w = card.innerW;
    c.add(panel(this, 0, 0, w, 201, 'brown'));
    c.add(text(this, 16, 12, 'Варан', { kind: 'display', size: 27, color: COLOR.light }));
    c.add(text(this, w - 16, 23, 'ХОД 3', { size: 12, weight: 700, color: COLOR.lightQuiet }).setOrigin(1, 0));
    const bars: Array<[string, number, number, number]> = [
      ['КБ', 16, 22, COLOR.hp], ['ВН', 7, 12, COLOR.stamina], ['МН', 2, 4, COLOR.mana],
    ];
    bars.forEach(([name, value, total, color], i) => c.add(new ResourceBar(this, 16, 51 + i * 29, w - 32, 23, color, name).set(value, total)));
    const badge = text(this, w / 2, 169, 'ПРОПУСК ХОДА', { size: 14, weight: 700, color: COLOR.light }).setOrigin(0.5);
    c.add([panel(this, 16, 152, w - 32, 34, 'brown'), badge]);
    this.label(card, 221, 'УРОН И КРИТ');
    c.add(panel(this, 0, 242, w, 92, 'brown'));
    c.add(text(this, w * 0.28, 287, '57', { kind: 'display', size: 36, color: COLOR.light }).setOrigin(0.5).setStroke('#1f140e', 6));
    c.add(text(this, w * 0.72, 287, '132', { kind: 'display', size: 47, color: COLOR.title }).setOrigin(0.5).setStroke('#37190f', 7));
    c.add(new Button(this, 60, 391, 'Свиток', {
      variant: 'wood', width: 120, height: 48, size: 15, onClick: () => this.showDemoLog(),
    }));
    let shielding = false;
    const shield: Medallion = new Medallion(this, w / 2, 373, 'Артефакт', 'shield', () => {
      shielding = !shielding;
      shield.setSelected(shielding);
      badge.setText(shielding ? 'МАГИЧЕСКИЙ ЩИТ' : 'ПРОПУСК ХОДА');
    }, COLOR.inkQuiet).setScale(0.77);
    c.add(shield);
    c.add(new Button(this, w - 60, 391, 'Пауза', {
      variant: 'wood', width: 120, height: 48, size: 15, onClick: () => this.showDemoPause(),
    }));
  }

  private showDemoLog() {
    const m = new Modal(this, { title: 'Журнал боя', width: 560, height: 310 });
    const log = m.card.content;
    const messages = ['Ход 1 · Удар на 57 урона', 'Ход 2 · Ответный крит на 132', 'Ход 3 · Пропуск хода'];
    messages.forEach((message, i) => log.add(text(this, 0, i * 38, message, { size: 16, color: i === 2 ? COLOR.lose : COLOR.ink })));
    log.add(new Button(this, m.card.innerW / 2, 171, 'Закрыть', { variant: 'beige', width: 176, height: 46, onClick: () => m.close() }));
  }

  private showDemoPause() {
    const m = new Modal(this, { title: 'Пауза', width: 448, height: 244 });
    m.card.content.add(text(this, m.card.innerW / 2, 24, 'Бой приостановлен', { size: 16 }).setOrigin(0.5));
    m.card.content.add(new Button(this, m.card.innerW / 2, 108, 'Продолжить', { width: 224, height: 48, onClick: () => m.close() }));
  }

  private battleResult(card: Card, won: boolean) {
    const c = card.content;
    const w = card.innerW;
    const footerY = card.innerH - 35;
    battleResultBanner(this, c, w, 122, won, won ? 'Ходов 12 · кубы бойца 16/22 · рейтинг +18' : 'Ходов 12 · кубы бойца 0/22 · рейтинг −14');
    c.add(new Button(this, 113, footerY, won ? 'Показать поражение' : 'Показать победу', {
      variant: 'beige', width: 226, height: 48, size: 15, onClick: () => this.showTab('battle', !won),
    }));
    if (!won) {
      c.add(panel(this, 0, 140, w, 177, 'insetBeige'));
      c.add(text(this, 22, 163, 'ПОВТОР БОЯ', { size: 16, weight: 700 }));
      c.add(text(this, 22, 202, 'Бой можно переиграть с тем же соперником.\nКубы и снаряжение вернутся к состоянию перед боем.', { size: 15, wrap: w - 44 }).setLineSpacing(6));
      c.add(new Button(this, w - 122, footerY, 'Повторить бой', { width: 244, height: 48, size: 16, onClick: () => this.showTab('battle', false) }));
      return;
    }
    const loot = ['rustySword', 'iceGem', 'whetstone'];
    const layout = battleLootBags(this, c, w, 140, footerY - 175, {
      loot: loot.length, capacity: loot.length, used: 0,
    }, 'Клик по предмету — забрать.');
    const inventory = loot.map((_, i) => {
      const { x, y } = layout.position('player', i);
      return new Slot(this, x, y, { size: layout.cell, alternate: true });
    });
    c.add(inventory);
    let taken = 0;
    loot.forEach((id, i) => {
      const item = getItem(id);
      const { x, y } = layout.position('opponent', i);
      const slot = new Slot(this, x, y, {
        size: layout.cell, alternate: true, tooltip: () => itemTip(item), onClick: () => {
          slot.setVisible(false);
          slot.hit.disableInteractive();
          const target = inventory[taken++];
          target.setContent(this.slotIcon(item, target.size));
          layout.playerTitle.setText(`РЮКЗАК БОЙЦА · ${taken}/${loot.length}`);
          if (taken === loot.length) layout.opponentHint.setText('Всё забрано.');
        },
      });
      slot.setContent(this.slotIcon(item, slot.size));
      c.add(slot);
    });
    c.add(new Button(this, w - 122, footerY, 'Следующий бой', { width: 244, height: 48, size: 16, onClick: () => this.showTab('lobby') }));
  }

  private workshop(card: Card) {
    const c = card.content;
    const w = card.innerW;
    const bp = ROTATION_BLUEPRINTS().find((b) => b.kind === 'character');
    if (bp?.kind !== 'character') return;
    c.add(workbench(this, 0, 0, w, 271));
    const filled = Math.round(bp.blocks.length * 0.62);
    const colors = Object.values(WOOD_STAT_COLOR);
    const view = modelView(this, w / 2, 137, {
      blocks: bp.blocks, width: w - 65, height: 174, maxBlockPx: 34, yaw: 180, interactive: true,
      colorOf: (i) => colors[Math.floor(i * colors.length / bp.blocks.length)],
      lookOf: (i) => i < filled ? 'solid' : 'ghost',
    });
    c.add(view);
    const total = bp.blocks.length;
    const state = text(this, 0, 298, `СОБРАНО ${filled} / ${total}`, { size: 14, weight: 700 });
    c.add(state);
    const create = new Button(this, w - 86, 381, 'Создать', { width: 172, height: 48, size: 16, onClick: () => state.setText('ПЕРСОНАЖ СОБРАН') }).setEnabled(false);
    const auto = new Button(this, 86, 381, 'Автосборка', { variant: 'success', width: 172, height: 48, size: 16, onClick: () => {
      view.setLookOf(() => 'solid');
      state.setText(`СОБРАНО ${total} / ${total}`);
      create.setEnabled(true);
      auto.setEnabled(false);
    } });
    c.add([auto, create]);
  }

  private gearAndFocus(card: Card) {
    const c = card.content;
    const w = card.innerW;
    const order = [...FOCUS];
    this.label(card, 0, 'ФОКУС АТАКИ');
    c.add(woodCard(this, w, 128, 0.31).setPosition(0, 23));
    const track = this.add.container(0, 0);
    c.add(track);
    const draw = () => {
      track.removeAll(true);
      const step = w / order.length;
      order.forEach((stat, i) => {
        const x = (i + 0.5) * step;
        track.add(new BlockChip(this, x, 62, stat, i + 1, 92, 42));
        for (const delta of [-1, 1]) {
          const move = (from: number, to: number) => {
            [order[from], order[to]] = [order[to], order[from]];
            draw();
          };
          const to = i + delta;
          track.add(new Button(this, x + delta * 24, 112, delta < 0 ? '‹' : '›', {
            variant: 'wood', width: 43, height: 36, size: 22, onClick: () => move(i, to),
          }).setEnabled(to >= 0 && to < order.length));
        }
      });
    };
    draw();

    this.label(card, 157, 'КАРТОЧКА ПЕРСОНАЖА');
    const pane = this.add.container(0, 0);
    c.add(pane);
    const bw = (w - 10) / 2;
    const gear = new Button(this, bw / 2, 199, 'Снаряжение', { width: bw, height: 42, size: 14, onClick: () => setPane(false) });
    const stats = new Button(this, w - bw / 2, 199, 'Статы и пресеты', { width: bw, height: 42, size: 14, onClick: () => setPane(true) });
    c.add([gear, stats]);
    const setPane = (showStats: boolean) => {
      pane.removeAll(true);
      gear.setVariant(showStats ? 'beige' : 'brown');
      stats.setVariant(showStats ? 'brown' : 'beige');
      pane.add(panel(this, 0, 232, w, 184, 'insetBeige'));
      if (showStats) {
        pane.add(text(this, 16, 247, 'Сила 8 · Ловкость 7 · Выносливость 7', { size: 13, weight: 700 }));
        pane.add(text(this, 16, 277, 'ПРЕСЕТ 1', { size: 12, color: COLOR.inkQuiet }));
        pane.add(new Button(this, w / 2, 365, 'Применить пресет', { width: w - 32, height: 44, onClick: () => {
          const m = new Modal(this, { title: 'Применить пресет?', width: 475, height: 240 });
          m.card.content.add(text(this, 0, 14, 'Будет надет меч из инвентаря.', { size: 15 }));
          m.card.content.add(new Button(this, m.card.innerW / 2, 106, 'Применить', { variant: 'success', width: 180, height: 44, onClick: () => m.close() }));
        } }));
        return;
      }
      const weapon = getItem('rustySword');
      const bag = getItem('pouch');
      pane.add([
        new Slot(this, 62, 307, { size: 65, label: 'Л. рука', tooltip: () => itemTip(weapon) }).setContent(this.slotIcon(weapon, 65)),
        new Slot(this, w / 2, 307, { size: 65, label: 'П. рука' }),
        new Slot(this, w - 62, 307, { size: 65, label: 'Рюкзак', tooltip: () => itemTip(bag) }).setContent(this.slotIcon(bag, 65)),
      ]);
    };
    setPane(false);
  }

  private rivalsList(card: Card) {
    const c = card.content;
    const w = card.innerW;
    const rows = new ScrollArea(this, 0, 23, w - 12, 336);
    c.add(rows);
    const names = ['Кремень', 'Базальт', 'Янтарь', 'Гранит', 'Обсидиан', 'Рубин', 'Сланец', 'Кварц'];
    const selected = text(this, 0, 0, 'СОПЕРНИКИ · 8', { size: 12, weight: 700, color: COLOR.inkQuiet });
    c.add(selected);
    names.forEach((name, i) => {
      const row = this.add.container(0, i * 56);
      row.add([
        panel(this, 0, 0, rows.w, 52, 'insetBeige'),
        text(this, 10, 7, name, { size: 14, weight: 700 }),
        text(this, 10, 28, `Рейтинг ${1112 - i * 23}`, { size: 11, color: COLOR.inkQuiet }),
        new Button(this, rows.w - 56, 26, 'Вызвать', { width: 96, height: 35, size: 12, onClick: () => selected.setText(`ВЫБРАН · ${name.toUpperCase()}`) }),
      ]);
      rows.content.add(row);
    });
    rows.layout(names.length * 56);
    c.add([
      new Button(this, 53, 391, 'Выше', { variant: 'beige', width: 106, height: 44, size: 14, onClick: () => rows.scrollBy(-56) }),
      new Button(this, w - 53, 391, 'Ниже', { variant: 'beige', width: 106, height: 44, size: 14, onClick: () => rows.scrollBy(56) }),
    ]);
  }
}
