import { characterPotionButton, characterRucksackButton, characterSettingsButton } from '../ui/CharacterShortcuts';
import { fighterName } from '../ui/FighterName';
import { interfaceIconGallery, itemIconGallery, itemIconGroups, voxelIconGallery } from '../ui/IconGallery';
import { ARENA_ICON_BUTTON, backIconButton, rewardsButton, rucksackShortcutButton } from '../ui/IconControls';
import { arenaFighterPicker } from '../ui/ArenaFighterPicker';
import { arenaSeriesPicker } from '../ui/ArenaSeriesPicker';
import { attackFocus } from '../ui/AttackFocus';
import { AttackPath } from '../ui/AttackPath';
import { battleLog, battlePause } from '../ui/BattleDialogs';
import { announceDisabledStat, burst, damageNumber, healNumber, splash } from '../ui/BattleEffects';
import { STUN_STATUS, battleCooldown, battleTurnMarker, drawBattleStatus, drawBattleTargets, fighterHud } from '../ui/BattleHud';
import { editBattleTestFighter } from '../ui/BattleTestFighterEditor';
import { characterTile } from '../ui/CharacterTile';
import { disassemblyDialog } from '../ui/DisassemblyDialog';
import { leaderboardTable } from '../ui/LeaderboardTable';
import { loginForm } from '../ui/LoginForm';
import { rivalRow } from '../ui/RivalRow';
import { rucksackPanel, rucksackWidget } from '../ui/RucksackPanel';
import { VariantChip } from '../ui/VariantChip';
import { versusMark } from '../ui/VersusMark';
import { defaultBattleTestFighters } from '../game/battleTestSetup';
import { DEFAULT_BATTLE_GRAPHICS } from '../game/battleGraphics';
import type Phaser from 'phaser';
import { BaseScene } from './BaseScene';
import { SCENE, type CharactersSceneData, type OpponentSceneData } from './keys';
import { snapshotOf } from '../core/arena';
import { bagSlots, characterStats, itemOf, rucksackItemId } from '../core/character';
import { DEFAULT_TARGET } from '../core/battle';
import { potionItemOf } from '../core/state';
import { emptyCounts } from '../core/stats';
import { ROTATION_BLUEPRINTS, equipmentAbility, getBlueprint, getItem, weaponPerk, weaponStrike } from '../data/catalog';
import { STAT_LABEL, effectDescription, itemDescription, itemRows } from '../data/labels';
import { STATS, type Item, type Stat } from '../data/types';
import { characterPreviewState, opponentPreviewState } from '../game/characterPreviewState';
import { Store } from '../game/store';
import { Button } from '../ui/Button';
import { battleResultBanner } from '../ui/BattleResultBanner';
import { BattleResultModal } from '../ui/BattleResultModal';
import { battleLootBags } from '../ui/BattleLootBags';
import { BLUEPRINT_TILE_W, BlueprintTile } from '../ui/BlueprintTile';
import { fillCharacterInfo } from '../ui/CharacterInfo';
import { graphicsSettings } from '../ui/GraphicsSettings';
import { FONT } from '../ui/fonts';
import { createItemIcon } from '../ui/ItemIcon';
import { fillItemInfo } from '../ui/itemInfo';
import { openItemPicker } from '../ui/ItemPicker';
import { Modal } from '../ui/Modal';
import { Medallion } from '../ui/Medallion';
import { pvpEntryDialog, pvpExitDialog } from '../ui/PvpDialogs';
import { Pager } from '../ui/Pager';
import { Card, panel, type PanelVariant } from '../ui/Panel';
import { openRucksack } from '../ui/RucksackModal';
import { ScrollArea } from '../ui/ScrollArea';
import { COMBAT_STAT_DESCRIPTION, STAT_DESCRIPTION, openStatInfo, statInfoButton } from '../ui/StatInfo';
import { lobbyTitle } from '../ui/ScreenHeader';
import { Slot } from '../ui/Slot';
import { createSpreadView } from '../ui/SpreadView';
import { StatAllocator } from '../ui/StatAllocator';
import { Stepper } from '../ui/Stepper';
import { text } from '../ui/text';
import { TextField } from '../ui/TextField';
import { GAME_TITLE, GAME_W, WOOD, WOOD_COLOR as COLOR, WOOD_STAT_COLOR } from '../ui/theme';
import { Tooltip, type TooltipContent } from '../ui/Tooltip';
import { withUpgrade } from '../ui/upgradeTip';
import { weaponRow } from '../ui/WeaponRow';
import { WOOD_TEX, type ButtonVariant } from '../ui/woodTextures';
import { modelView } from '../ui/modelView';

const WEAPON_ID = 'rustySword';
const GEMS = ['fireGem', 'iceGem'];
const GEM_CELLS = 3;
const FIGHTERS = ['Варан', 'Лобстер'];
const PAGES = 3;
const TABS = [
  ['colors', 'Цвета и фоны'],
  ['typography', 'Типография'],
  ['controls', 'Элементы управления'],
  ['panels', 'Панели и модалки'],
  ['graphics', 'Графика'],
  ['widgets', 'Виджеты и элементы'],
] as const;
type KitTab = typeof TABS[number][0];
type KitPreview = 'fx' | 'login';
const CARD_Y = 174;
const CARD_H = 536;
const STAT_SWATCHES = Object.values(WOOD_STAT_COLOR);
const RATING_EXAMPLES = [
  { rank: 1, userId: 'basalt', name: 'Базальт', rating: 1086, wins: 9, losses: 4, me: false },
  { rank: 2, userId: 'flint', name: 'Кремень', rating: 1048, wins: 7, losses: 4, me: true },
  { rank: 3, userId: 'amber', name: 'Янтарь', rating: 1014, wins: 4, losses: 5, me: false },
];
const STAT_INFO_EXAMPLE = { title: 'Сила', value: '6', description: STAT_DESCRIPTION.Strength };

const itemTip = (item: Item): TooltipContent =>
  withUpgrade({ title: item.name, rows: itemRows(item).map((r) => [r.label, r.value, r.color] as [string, string, string?]), note: itemDescription(item) } as TooltipContent, item);

/** Витрина компонентов интерфейса на данных каталога: кнопки, листание, ячейки предметов, камни, статы. */
export class UiKitScene extends BaseScene {
  private examples!: Phaser.GameObjects.Container;
  private tabs: Button[] = [];
  private back: typeof SCENE.login | typeof SCENE.menu = SCENE.menu;
  private initialTab: KitTab = 'colors';

  constructor() {
    super(SCENE.uiKit);
  }

  init(data?: { back?: typeof SCENE.login | typeof SCENE.menu; tab?: KitTab }) {
    this.back = data?.back ?? SCENE.menu;
    this.initialTab = data?.tab ?? 'colors';
  }

  create() {
    this.setupScreen({ title: 'Карманная арена', kicker: `UI-КИТ · ${__APP_VERSION__}`, back: this.back });
    this.examples = this.add.container(0, 0);
    const step = (GAME_W - 72) / TABS.length;
    this.tabs = TABS.map(([tab, title], i) => new Button(this, 36 + (i + 0.5) * step, 135, title, {
      variant: 'wood', width: step - 8, height: 46, size: 15, onClick: () => this.showTab(tab),
    }));
    this.showTab(this.initialTab);
  }

  private selectTab(tab: KitTab) {
    Tooltip.for(this).hide();
    this.examples.removeAll(true);
    this.tabs.forEach((button, i) => button.setVariant(TABS[i][0] === tab ? 'brown' : 'wood'));
  }

  private showTab(tab: KitTab) {
    this.selectTab(tab);
    switch (tab) {
      case 'colors':
        this.palette(this.card(36, 356, 'Палитра'));
        this.backgrounds(this.card(410, 424, 'Фон арены'));
        this.fighter(this.card(852, 392, 'Цвета кубов'));
        break;
      case 'typography':
        this.typography(this.card(36, 1208, 'Шрифты и текст'));
        break;
      case 'controls':
        this.controlExamples();
        break;
      case 'panels':
        this.panels(this.card(36, 388, 'Панели и модалки'));
        this.framedPanel(this.card(442, 404, 'Основная панель'));
        this.modalExamples(this.card(864, 380, 'Модальные окна'));
        break;
      case 'graphics':
        this.graphicsExamples();
        break;
      case 'widgets':
        this.widgets();
        break;
    }
  }

  private showPreview(preview: KitPreview) {
    this.selectTab(preview === 'login' ? 'controls' : 'graphics');
    switch (preview) {
      case 'fx':
        this.effectExamples();
        break;
      case 'login': {
        const status = text(this, GAME_W / 2, 570, '', { size: 15, color: COLOR.light }).setOrigin(0.5);
        const form = loginForm(this, GAME_W / 2 - 246, 220, 16, (value) => {
          status.setText(value.trim().length >= 3 ? `Имя игрока · ${value.trim()}` : 'Имя — от 3 до 16 символов.');
        });
        this.examples.add([form, status]);
        break;
      }
    }
  }

  private sampleNote(title: string, details: string) {
    const modal = new Modal(this, { title, width: 530, height: 234 });
    const { content, innerW: w } = modal.card;
    content.add(text(this, w / 2, 30, details, { size: 16, align: 'center', wrap: w }).setOrigin(0.5));
    content.add(new Button(this, w / 2, 102, 'Закрыть', { variant: 'beige', width: 184, height: 48, onClick: () => modal.close() }));
  }

  private card(x: number, w: number, title?: string, height = CARD_H) {
    const card = new Card(this, x, CARD_Y, w, height, { title });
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
      ['Акцент', COLOR.title],
      ['Победа', COLOR.win],
      ['Поражение', COLOR.lose],
      ['Основной текст', COLOR.ink],
    ];
    swatches.forEach(([name, hex], i) => {
      const x = (i % 2) * (w + 12);
      const y = Math.floor(i / 2) * 94;
      c.add(this.add.rectangle(x, y, w, 54, Number.parseInt(hex.slice(1), 16)).setOrigin(0).setStrokeStyle(1, 0x9e7951, 0.65));
      c.add(text(this, x, y + 62, name, { size: 13, weight: 700 }));
      c.add(text(this, x, y + 80, hex.toUpperCase(), { size: 11, color: COLOR.inkQuiet }));
    });
  }

  private backgrounds(card: Card) {
    this.textureSample(card, WOOD_TEX.table, 'Деревянный фон', 0, 0, card.innerW, 218);
  }

  private typography(card: Card) {
    const c = card.content;
    const w = card.innerW;
    const split = w / 2 + 26;
    this.label(card, 0, `${FONT.display.toUpperCase()} · ЗАГОЛОВКИ И ИМЕНА БОЙЦОВ`);
    c.add(text(this, 0, 23, 'Новый противник', { kind: 'display', size: 52 }));
    c.add(text(this, 0, 112, 'Варан', { kind: 'display', size: 27 }));
    c.add(panel(this, 0, 180, split - 48, 150, 'brown'));
    c.add(fighterName(this, (split - 48) / 2, 224, split - 88, FIGHTERS[0]));
    c.add(text(this, 20, 251, 'Бой 2 из 3 · рейтинг 1048', { size: 16, color: COLOR.light }));
    c.add(text(this, 20, 281, 'Сводка и вторичные подписи', { size: 13, color: COLOR.lightQuiet }));
    c.add(text(this, split, 0, `${FONT.woodUi.toUpperCase()} · ИНТЕРФЕЙС И ЦИФРЫ`, { size: 12, color: COLOR.inkQuiet, letterSpacing: 1 }));
    c.add(text(this, split, 30, 'Экипировка бойца', { size: 22, weight: 700 }));
    c.add(text(this, split, 77, 'Кубы 38/38 · бой 2 из 3 · рейтинг 1048', { size: 16 }));
    c.add(text(this, split, 118, 'Описание предмета и вторичные подписи', { size: 13, color: COLOR.inkQuiet }));
    c.add(text(this, split, 180, `${FONT.body.toUpperCase()} · ПОЛЕ ВВОДА`, { size: 12, color: COLOR.inkQuiet, letterSpacing: 1 }));
    c.add(new TextField(this, split, 208, { width: w - split, height: 44, value: 'Варан', placeholder: 'Имя бойца' }));
    c.add(panel(this, split, 275, w - split, 138, 'brown'));
    c.add(lobbyTitle(this, (split + w) / 2, 285, GAME_TITLE, `Прототип · Версия ${__APP_VERSION__}`));
  }

  private characterShortcuts(card: Card) {
    const character = characterPreviewState().characters[0];
    if (!character) return;
    const { content, innerW: w } = card;
    const row = this.add.container(0, 0);
    const value = text(this, w / 2, 274, '', { size: 12, color: COLOR.ink }).setOrigin(0.5);
    content.add([row, value]);
    let active = '';
    const pick = (key: string, label: string) => {
      active = active === key ? '' : key;
      value.setText(active ? label : '');
      draw();
    };
    const draw = () => {
      row.removeAll(true);
      row.add([
        characterRucksackButton(this, w / 4, 38, rucksackItemId(character), active === 'bag',
          () => pick('bag', 'Рюкзак'), () => this.showBagPreview()),
        characterSettingsButton(this, w * 3 / 4, 38, () => this.sampleNote('Настройки персонажа', 'Переименование, редактирование и разбор.')),
        text(this, w / 4, 73, 'Рюкзак', { size: 12, color: COLOR.ink }).setOrigin(0.5),
        text(this, w * 3 / 4, 73, 'Настройки', { size: 12, color: COLOR.ink }).setOrigin(0.5),
      ]);
      STATS.forEach((stat, i) => {
        const item = potionItemOf(character, stat);
        const x = (i % 3 + 0.5) * w / 3;
        const y = 124 + Math.floor(i / 3) * 79;
        row.add([
          characterPotionButton(this, x, y, item, active === stat, () => pick(stat, item.name)),
          text(this, x, y + 34, STAT_LABEL[stat], { size: 11, color: COLOR.ink }).setOrigin(0.5),
        ]);
      });
    };
    draw();
  }

  private fighter(card: Card) {
    const c = card.content;
    const w = card.innerW;
    const bp = ROTATION_BLUEPRINTS().find((b) => b.kind === 'character');
    if (bp?.kind === 'character') {
      c.add(panel(this, 0, 0, w, 202, 'brown'));
      c.add(modelView(this, w / 2, 86, {
        blocks: bp.blocks, width: w - 30, height: 148, maxBlockPx: 26, interactive: true, yaw: 180, pedestal: 'fit',
        colorOf: (i) => STAT_SWATCHES[Math.floor(i * STAT_SWATCHES.length / bp.blocks.length)],
      }));
      c.add(text(this, w / 2, 181, bp.name, { kind: 'display', size: 22, color: COLOR.light }).setOrigin(0.5));
    }
    (Object.keys(WOOD_STAT_COLOR) as Stat[]).forEach((stat, i) => {
      const x = (i % 2) * (w / 2);
      const y = 222 + Math.floor(i / 2) * 53;
      c.add(this.add.rectangle(x, y + 5, 34, 34, WOOD_STAT_COLOR[stat]).setOrigin(0).setStrokeStyle(1, 0x5c3d26, 0.6));
      c.add(text(this, x + 43, y + 3, STAT_LABEL[stat], { size: 13, weight: 700 }));
      c.add(text(this, x + 43, y + 23, `#${WOOD_STAT_COLOR[stat].toString(16).padStart(6, '0').toUpperCase()}`, { size: 11, color: COLOR.inkQuiet }));
    });
  }

  private label(card: Card, y: number, value: string) {
    card.content.add(text(this, 0, y, value, { size: 12, color: COLOR.inkQuiet, letterSpacing: 1 }));
  }

  private controlExamples() {
    const width = GAME_W - 72;
    const cardWidth = 496;
    const list = new ScrollArea(this, 36, CARD_Y, width, CARD_H, true);
    this.examples.add(list);

    let y = 0;
    const section = (title: string, height: number, render: (card: Card) => void) => {
      const card = new Card(this, (width - cardWidth) / 2, y, cardWidth, height, { title });
      list.content.add(card);
      render(card);
      y += height + 24;
    };
    section('Кнопки и ввод', 566, (card) => this.controls(card));
    section('Слайдеры', 446, (card) => this.sliders(card));
    section('Круглые кнопки', 434, (card) => this.characterShortcuts(card));
    section('Медальон главного экрана', 290, (card) => {
      const { content, innerW: w } = card;
      content.add([
        panel(this, 0, 0, w, 148, 'brown'),
        new Medallion(this, w / 2, 60, 'Настройки', 'settings', () => this.showGraphicsSettingsDemo()),
      ]);
    });

    list.layout(y - 24);
  }

  private controls(card: Card) {
    const c = card.content;
    const w = card.innerW;
    const bw = (w - 12) / 2;
    const feedback = text(this, 0, 184, '', { size: 12, color: COLOR.inkQuiet, wrap: bw }).setOrigin(0, 0.5);
    const action = (col: number, row: number, title: string, variant: ButtonVariant, onClick: () => void = () => { feedback.setText(`Выбрано: ${title}`); }) => {
      const button = new Button(this, bw / 2 + col * (bw + 12), 22 + row * 54, title, {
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
    c.add([feedback, new Button(this, w - bw / 2, 184, 'Форма входа', {
      variant: 'beige', width: bw, height: 32, size: 12, onClick: () => this.showPreview('login'),
    })]);

    this.label(card, 220, 'ПОЛЕ ВВОДА И ВЫБОР');
    const fieldY = 244;
    const fieldH = 44;
    const stepperWidth = 154;
    c.add(new TextField(this, 0, fieldY, { width: w - stepperWidth - 10, height: fieldH, value: FIGHTERS[0], maxLength: 16, placeholder: 'Имя бойца' }));
    let fighter = 0;
    const stepper = new Stepper(this, w - stepperWidth / 2, fieldY + fieldH / 2, stepperWidth, fieldH, (dir) => {
      fighter = (fighter + dir + FIGHTERS.length) % FIGHTERS.length;
      stepper.setCaption(FIGHTERS[fighter]);
    }, { size: 13, weight: 700 });
    c.add(stepper.setCaption(FIGHTERS[fighter]));
    const shortcutY = fieldY + fieldH + 20 + ARENA_ICON_BUTTON.height / 2;
    const infoY = shortcutY + ARENA_ICON_BUTTON.height / 2 + 22;
    c.add([
      backIconButton(this, w / 6, shortcutY, () => this.sampleNote('Выход с арены', 'Эта кнопка завершает серию.')),
      rucksackShortcutButton(this, w / 2, shortcutY, getItem('rucksack'), 1, 6, () => this.showBagPreview()),
      rewardsButton(this, w * 5 / 6, shortcutY, () => this.sampleNote('Награды за серию', 'Награда выдаётся после завершения серии.')),
      panel(this, 0, infoY - 16, bw, 32, 'insetBeige'),
      panel(this, w - bw, infoY - 16, bw, 32, 'brown'),
      text(this, 12, infoY, 'Тёмная иконка', { size: 14 }).setOrigin(0, 0.5),
      text(this, w - bw + 12, infoY, 'Светлая иконка', { size: 14, color: COLOR.light }).setOrigin(0, 0.5),
      statInfoButton(this, bw - 16, infoY, STAT_INFO_EXAMPLE, 'dark'),
      statInfoButton(this, w - 16, infoY, STAT_INFO_EXAMPLE, 'light'),
    ]);
  }

  private sliders(card: Card) {
    card.content.add(new StatAllocator(this, 0, 0, card.innerW, {
      total: 22,
      initial: { ...emptyCounts(), Armor: 6, Strength: 5, Dexterity: 3, Stamina: 4, Luck: 2 },
    }));
    this.label(card, 243, 'ВАРИАНТЫ СБОРКИ');
    const options = [['Броня', WOOD_STAT_COLOR.Armor], ['Сила', WOOD_STAT_COLOR.Strength], ['Ловкость', WOOD_STAT_COLOR.Dexterity]] as const;
    const width = (card.innerW - 16) / options.length;
    const chips = options.map(([name, tint], i) => new VariantChip(this, i * (width + 8), 265, width, name, tint,
      () => chips.forEach((chip, k) => chip.setSelected(i === k))));
    chips[0].setSelected(true);
    card.content.add(chips);

  }

  private panels(card: Card) {
    const variants: Array<[PanelVariant, string, string]> = [
      ['beige', 'Пергамент', COLOR.ink],
      ['brown', 'Деревянная рама', COLOR.light],
      ['framedParchment', 'Рама с пергаментом', COLOR.ink],
      ['insetBeige', 'Углубление на панели', COLOR.ink],
      ['leather', 'Кожа', COLOR.light],
    ];
    variants.forEach(([variant, label, color], i) => {
      const y = i * 57;
      card.content.add([
        panel(this, 0, y, card.innerW, 46, variant),
        text(this, 24, y + 23, label, { size: 15, color }).setOrigin(0, 0.5),
      ]);
    });
    this.label(card, 291, 'КОЖА НА БОЛЬШОЙ ПОВЕРХНОСТИ');
    card.content.add(panel(this, 0, 314, card.innerW, 81, 'leather'));
  }

  private framedPanel(card: Card) {
    const { content, innerW: w } = card;
    content.add(new Card(this, 0, 0, w, 245, {
      title: 'Снаряжение',
      info: 'Экипированное оружие определяет урон и зону удара. Артефакты дают эффекты, которые срабатывают при заданных условиях.',
    }));
    content.add(rucksackPanel(this, 0, 265, w, 130, 3, 12));
  }

  private modalExamples(card: Card) {
    const half = (card.innerW - 8) / 2;
    const preview = (x: number, y: number, label: string, onClick: () => void) => new Button(this, x, y, label, {
      variant: 'beige', width: half, height: 42, size: 15, onClick,
    });
    card.content.add([
      preview(half / 2, 23, 'Разбор предмета', () => this.confirmDemo()),
      preview(half / 2, 76, 'Выбор бойца', () => this.showArenaPicker()),
      preview(card.innerW - half / 2, 23, 'Вход в PvP', () => pvpEntryDialog(this, () => {})),
      preview(card.innerW - half / 2, 76, 'Выход из PvP', () => pvpExitDialog(this, async () => true)),
    ]);
    this.previewButton(card, 129, 'Настройки графики', () => this.showGraphicsSettingsDemo());
    card.content.add([
      preview(half / 2, 182, 'Лог боя', () => this.showDemoLog()),
      preview(card.innerW - half / 2, 182, 'Пауза', () => this.showDemoPause()),
    ]);
    this.previewButton(card, 235, 'Настройки тестового бойца', () => {
      editBattleTestFighter(this, defaultBattleTestFighters().enemy, () => {});
    });
    this.previewButton(card, 288, 'Экран персонажа', () => this.showCharacterPreview());
    this.previewButton(card, 341, 'Описание статы', () => openStatInfo(this, {
      title: 'Крит', value: '0%', description: COMBAT_STAT_DESCRIPTION.Crit, warning: 'Нет живых кубов Силы.',
    }));
    this.previewButton(card, 394, 'Выбор предмета', () => openItemPicker(this, {
      title: 'Артефакт 2 — артефакт',
      entries: [
        { item: getItem('reflectionArtifact'), count: 1, source: 'rucksack', pick: () => {} },
        { item: getItem('lifestealArtifact'), count: 1, source: 'inventory', pick: () => {} },
      ],
      tooltip: ({ item }) => itemTip(item),
      emptyText: 'В инвентаре и рюкзаке нет подходящих артефактов.',
    }));
  }

  private showGraphicsSettingsDemo() {
    graphicsSettings(this, DEFAULT_BATTLE_GRAPHICS, () => {});
  }

  private showArenaPicker() {
    const chars = characterPreviewState().characters;
    const modal = arenaFighterPicker(this, chars, chars[0]?.uid, () => modal.close(), () => {
      modal.close();
      this.showTab('widgets');
    });
  }

  private showBagPreview() {
    const state = characterPreviewState();
    const character = state.characters[0];
    if (character) openRucksack(this, character.uid, { playerStore: new Store(state) });
  }

  private confirmDemo() {
    disassemblyDialog(this, 'Разобрать?', '«Меч» разберётся на кубы.', 4, () => {});
  }

  private textureSample(card: Card, key: string, label: string, x: number, y: number, w: number, h: number) {
    const image = this.add.image(x + w / 2, y + h / 2, key);
    image.setScale(Math.min(w / image.width, h / image.height));
    if (key === WOOD_TEX.paperTile) {
      card.content.add(this.add.rectangle(image.x, image.y, image.displayWidth + 2, image.displayHeight + 2, 0x8e613b));
    }
    card.content.add([image, text(this, x + w / 2, y + h + 8, label, { size: 13 }).setOrigin(0.5, 0)]);
  }

  private textureSamples(card: Card) {
    const half = card.innerW / 2;
    const textures = [
      [WOOD_TEX.frame, 'Рама'], [WOOD_TEX.paperTile, 'Пергамент панели'],
      [WOOD_TEX.slot, 'Ячейка'], [WOOD_TEX.leather, 'Кожа'],
    ];
    textures.forEach(([key, label], i) => {
      this.textureSample(card, key, label, (i % 2) * half, Math.floor(i / 2) * 112, half, 78);
    });
    this.textureSample(card, WOOD_TEX.victory, 'Лента итога боя', 0, 232, card.innerW, 86);
  }

  private strikePatterns(card: Card) {
    [WEAPON_ID, 'rustyAxe', 'rustyClub'].forEach((id, i) => {
      const weapon = itemOf({ itemId: id, level: 2 });
      if (weapon.kind !== 'weapon') return;
      const y = i * 106;
      this.label(card, y, `${weapon.name} · ур. ${weapon.itemLevel}`);
      card.content.add(createSpreadView(this, card.innerW / 2, y + 61, card.innerW, 86, weapon.pattern ?? 'carry', weaponPerk(weapon)));
    });
  }

  private graphicsExamples() {
    const w = 1208;
    const list = new ScrollArea(this, 36, CARD_Y, w, CARD_H, true);
    this.examples.add(list);
    const add = (x: number, y: number, width: number, height: number, title: string) => {
      const card = new Card(this, x, y, width, height, { title });
      list.content.add(card);
      return card;
    };
    const iconsH = 348;
    const materialsH = 468;
    const versusW = 240;
    interfaceIconGallery(this, add(0, 0, w - versusW - 16, iconsH, 'Иконки интерфейса'));
    const versus = add(w - versusW, 0, versusW, 222, 'Знак поединка');
    versus.content.add(versusMark(this, versus.innerW / 2, versus.innerH / 2));
    let y = iconsH + 16;
    this.textureSamples(add(0, y, 388, materialsH, 'Текстуры'));
    this.strikePatterns(add(406, y, 404, materialsH, 'Кубы шаблонов удара'));
    voxelIconGallery(this, add(828, y, 380, 360, 'Кубические иконки'));
    y += materialsH + 16;
    for (const { title, items } of itemIconGroups()) {
      const h = 132 + Math.ceil(items.length / 10) * 78;
      itemIconGallery(this, add(0, y, w, h, `Иконки предметов · ${title}`), items);
      y += h + 16;
    }
    this.previewButton(add(0, y, w, 198, 'Эффекты боя'), 26, 'Открыть примеры', () => this.showPreview('fx'));
    list.layout(y + 198);
  }

  private widgets() {
    const w = 794;
    const list = new ScrollArea(this, 36, CARD_Y, GAME_W - 72, CARD_H, true);
    this.examples.add(list);
    list.content.add(attackFocus(this, 0, 29, list.w, DEFAULT_TARGET, {
      Armor: 2, Strength: 0, Dexterity: 14, Intelligence: 0, Stamina: 4, Luck: 6,
    }, { onHighlight: () => {}, onPreview: () => {}, onCommit: () => {} }));
    let y = 135;
    const x = (list.w - w) / 2;
    const section = (title: string, height: number, render: (card: Card) => void, aside?: string) => {
      const card = new Card(this, x, y, w, height, { title, aside });
      list.content.add(card);
      render(card);
      y += height + 16;
    };
    section('Подготовка к бою', 260, (card) => {
      this.previewButton(card, 23, 'Серия из 3 боёв', () => this.go(SCENE.opponent, {
        previewBack: this.back, previewSeriesLength: 3,
      } satisfies OpponentSceneData));
      this.previewButton(card, 76, 'Одиночный бой', () => this.go(SCENE.opponent, {
        previewBack: this.back, previewSeriesLength: 1,
      } satisfies OpponentSceneData));
      this.previewButton(card, 129, 'Рюкзак перед боем', () => this.go(SCENE.opponent, {
        previewBack: this.back, previewRucksack: true,
      } satisfies OpponentSceneData));
    });
    section('Настройки серии арены', 220, (card) => {
      card.content.add(panel(this, 0, 0, card.innerW, 105, 'brown'));
      card.content.add(arenaSeriesPicker(this, card.innerW / 2, 10, 3, () => {}));
    });
    section('Характеристики предмета', 420, (card) => this.itemDetails(card));
    section('Характеристики бойца', 450, (card) => this.characterDetails(card));
    section('Ячейки предметов', 500, (card) => this.items(card));
    section('Кнопки чертежей', 302, (card) => this.blueprints(card));
    section('Листание', 190, (card) => {
      const pager = new Pager(this, card.innerW / 2, 26, (page) => pager.set(page, PAGES));
      card.content.add(pager.set(0, PAGES));
    });
    section('Выбор бойца', 318, (card) => this.characterTiles(card));
    section('Рюкзак персонажа', 356, (card) => this.bagExamples(card));
    section('Боевой HUD', 451, (card) => this.battleHud(card));
    section('Победа', 315, (card) => this.resultExample(card, true));
    section('Поражение', 365, (card) => this.resultExample(card, false));
    section('Таблица лидеров', 255, (card) => this.rating(card), ' ');
    section('Соперники', 318, (card) => this.rivals(card), ' ');
    list.layout(y - 16);
  }

  private itemDetails(card: Card) {
    const area = new ScrollArea(this, 0, 0, card.innerW - 16, card.innerH);
    card.content.add(area);
    fillItemInfo(this, area, itemOf({ itemId: WEAPON_ID, level: 2 }));
  }

  private characterDetails(card: Card) {
    const character = characterPreviewState().characters[0];
    if (!character) return;
    const bp = getBlueprint(character.blueprintId);
    if (bp.kind !== 'character') return;
    const width = Math.min(270, card.innerW - 16);
    const area = new ScrollArea(this, (card.innerW - width) / 2, 0, width, card.innerH);
    card.content.add(area);
    fillCharacterInfo(this, area, character, {
      bp, stats: characterStats(bp, character.blockStats, character.brokenBlocks),
      itemAt: (slot) => {
        const entry = character.equipment[slot];
        return entry ? itemOf(entry) : null;
      },
    });
  }

  private characterTiles(card: Card) {
    const character = characterPreviewState().characters[0];
    if (!character) return;
    const bp = getBlueprint(character.blueprintId);
    if (bp.kind !== 'character') return;
    const tile = (y: number, selected: boolean) => characterTile(this, 0, y, card.innerW, {
      ...character, blocks: bp.blocks, yaw: 180, selected, active: selected, onSelect: () => this.showArenaPicker(),
    });
    card.content.add([tile(0, true), tile(100, false)]);
  }

  private bagExamples(card: Card) {
    const character = opponentPreviewState().characters[0];
    if (!character) return;
    const cells = bagSlots(character);
    const open = () => {
      let selected: number | null = null;
      const bag = rucksackWidget(this, 0, 0, card.innerW, 252, cells, {
        onSelect: (index) => {
          selected = selected === index ? null : index;
          bag.cells.forEach(({ button }, i) => button.setSelected(i === selected));
        },
        onClose: () => {
          Tooltip.for(this).hide();
          bag.root.destroy();
          const button = new Button(this, card.innerW / 2, 23, 'Открыть рюкзак', {
            variant: 'beige', width: card.innerW, height: 42, onClick: () => {
              button.destroy();
              open();
            },
          });
          card.content.add(button);
        },
      });
      card.content.add(bag.root);
    };
    open();
  }

  private rating(card: Card) {
    leaderboardTable(this, card, { total: RATING_EXAMPLES.length, me: RATING_EXAMPLES[1], top: RATING_EXAMPLES, around: [] });
  }

  private rivals(card: Card) {
    const player = characterPreviewState().characters[0];
    if (!player) return;
    [RATING_EXAMPLES[0], RATING_EXAMPLES[2]].forEach((r, i) => rivalRow(this, card.content, {
      ...r, winDelta: i === 0 ? 18 : 15, loseDelta: i === 0 ? -14 : -17, snapshot: snapshotOf(player),
    }, i * 92, card.innerW, () => card.setAside(r.name)));
  }

  private effectExamples() {
    const effects = this.card(36, 590, 'Эффекты боя');
    const x = 36 + 590 / 2;
    this.previewButton(effects, 258, 'Критический удар', () => {
      splash(this, x, 424, true);
      burst(this, x, 424, WOOD_STAT_COLOR.Strength, 10);
      damageNumber(this, x, 424, 132, COLOR.title, false, 'enemy', { pattern: 'cleave', crit: true, armored: true, pierced: false });
    });
    this.previewButton(effects, 309, 'Восстановление куба', () => healNumber(this, () => ({ x, y: 424 }), 50, 0));
    this.previewButton(effects, 360, 'Отключение статы', () => announceDisabledStat(this, x, 'Armor', 1600));
    const pathCard = this.card(644, 600, 'Линия фокуса атаки');
    const bp = ROTATION_BLUEPRINTS().find((blueprint) => blueprint.kind === 'character');
    if (!bp) return;
    const view = modelView(this, pathCard.innerW / 2, 146, {
      blocks: bp.blocks, width: pathCard.innerW - 40, height: 245, maxBlockPx: 30, yaw: 180,
    });
    pathCard.content.add(view);
    const path = new AttackPath(this);
    pathCard.once('destroy', () => path.destroy());
    this.previewButton(pathCard, 360, 'Показать или скрыть линию', () => {
      const shown = !pathCard.getData('path');
      pathCard.setData('path', shown);
      path.draw(shown ? [0, 1, 2, 3, 4].map((i) => view.blockWorldPos(i)) : []);
    });
  }

  private showCharacterPreview() {
    this.go(SCENE.characters, { previewBack: this.back } satisfies CharactersSceneData);
  }

  private blueprints(card: Card) {
    const weapons = ROTATION_BLUEPRINTS().filter((bp) => bp.kind === 'weapon').slice(0, 2);
    const x = card.innerW / 2 - BLUEPRINT_TILE_W - 8;
    weapons.forEach((bp, i) => {
      const locked = i === 1;
      const status = locked ? 'Чертёж закрыт' : 'Чертёж открыт';
      const tile = new BlueprintTile(this, x + i * (BLUEPRINT_TILE_W + 16), 0, bp, {
        locked,
        tooltip: () => ({ title: bp.name, note: status }),
        onClick: () => this.sampleNote(bp.name, status),
      });
      card.content.add(tile);
    });
  }

  private previewButton(card: Card, y: number, title: string, onClick: () => void) {
    card.content.add(new Button(this, card.innerW / 2, y, title, {
      variant: 'beige', width: card.innerW, height: 42, size: 15, onClick,
    }));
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
    const size = Math.min(76, Math.floor((w - 24) / 4));
    slotWith(size / 2, 58, size, itemOf({ itemId: WEAPON_ID, level: 1 }));
    slotWith(size / 2 + size + 8, 58, size, itemOf({ itemId: WEAPON_ID, level: 2, cells: 1 }));
    slotWith(size / 2 + 2 * (size + 8), 58, size, itemOf({ itemId: WEAPON_ID, level: 3, cells: GEM_CELLS, gems: GEMS }));
    c.add(new Slot(this, w - size / 2, 58, { size, label: 'Рука', tooltip: () => ({ title: 'Пустой слот', note: 'Перетащи оружие из инвентаря или рюкзака.' }) }));

    this.label(card, 106, 'СТОПКА, СУМКА, ВЫБОР И ЦЕЛЬ');
    const step = (w - 60) / 4;
    slotWith(30, 158, 60, getItem('restoreArmorVial'), 3);
    slotWith(30 + step, 158, 60, getItem('whetstone'), 12);
    slotWith(30 + step * 2, 158, 60, getItem('pouch'));
    slotWith(30 + step * 3, 158, 60, getItem('rustyDagger'), undefined, true).setPicked(true);
    c.add(new Slot(this, 30 + step * 4, 158, { size: 60, tooltip: () => ({ title: 'Цель перетаскивания', note: 'Зелёное свечение показывает, куда можно положить предмет.' }) }).setDropTarget(true));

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
      const ability = equipmentAbility(inHand);
      const strike = weaponStrike(inHand);
      const damage = ability.damage * strike.multiplier;
      c.add(weaponRow(this, 0, 299, w, { label: 'Л', name: inHand.name, level: inHand.itemLevel, damage, hits: strike.hits, cooldown: ability.cooldown, details: `~${Math.round((damage * strike.hits) / Math.max(1, ability.cooldown))}/ход · ${ability.staminaCost} вын.` }).row);
    }

  }

  private battleHud(card: Card) {
    const w = card.innerW;
    card.content.add(panel(this, 0, 0, w, 304, 'brown'));
    const hud = fighterHud(this, 23, 4, 'Варан');
    hud.critText.setText('крит 3.3%');
    hud.dodgeText.setText('уворот 5.1%').setX(23 + hud.critText.width + 10);
    hud.hp.set(16, 22);
    hud.st.set(7, 12);
    hud.mp.set(2, 4);
    drawBattleTargets(this, hud.targets, [{ st: 'Armor', n: 9, alive: 3 }, { st: 'Strength', n: 6, alive: 6 }, { st: 'Dexterity', n: 7, alive: 7 }]);
    drawBattleStatus(this, hud.status, 23, false, [
      { key: 'off', color: WOOD_STAT_COLOR.Armor, label: 'БР', slash: true, tooltip: () => ({ title: 'Броня отключена' }) },
      { ...STUN_STATUS, tooltip: () => ({ title: 'Оглушён' }) },
    ]);
    const marker = battleTurnMarker(this, w / 2, 228, true);
    marker.setDepth(0);
    const slot = new Slot(this, w / 2, 270, { size: 52, label: 'Л' });
    slot.setContent(this.slotIcon(getItem(WEAPON_ID), 52));
    card.content.add([...Object.values(hud), marker, slot, battleCooldown(this, w / 2, 270).setText('2')]);
  }

  private showDemoLog() {
    const events = ['Варан — меч: 57 урона.', 'Лобстер — топор: 132 урона (крит ×2).', 'Варан пропускает ход.'];
    battleLog(this, Array.from({ length: 36 }, (_, i) => `Ход ${i + 1} · ${events[i % events.length]}`));
  }

  private showDemoPause() {
    let speed = 1;
    battlePause(this, {
      summary: 'Ход 3 · seed 1', speed: 'Скорость ×1',
      onSpeed: () => { speed = speed === 1 ? 2 : 1; return `Скорость ×${speed}`; },
      onSurrender: () => this.battleResult(false), onLeave: () => {},
    });
  }

  private resultExample(card: Card, won: boolean) {
    const { content, innerW: w } = card;
    battleResultBanner(this, content, w, 112, won, won ? 'Ходов 12 · кубы бойца 16/22' : 'Ходов 12 · кубы бойца 0/22');
    content.add(new Button(this, w / 2, 145, 'Открыть окно', {
      variant: 'beige', width: 224, height: 42, onClick: () => this.battleResult(won),
    }));
    if (!won) content.add(new Button(this, w / 2, 200, 'Поражение в PvP', {
      variant: 'beige', width: 224, height: 42, onClick: () => this.battleResult(false, 'Варан'),
    }));
  }

  private battleResult(won: boolean, lostCharacter?: string) {
    const modal = new BattleResultModal(this, { won, looting: won });
    const { innerW: w } = modal.card;
    const c = modal.resultContent;
    const close = () => modal.close();
    modal.renderSummary(won ? 'все кубы разбиты · ходов: 12 · кубы бойца: 16/22' : 'все кубы разбиты · ходов: 12 · кубы бойца: 0/22');
    if (!won) {
      if (lostCharacter !== undefined) {
        modal.addCharacterLoss(lostCharacter, 'Василий');
        modal.addActions({ label: 'В лобби', onClick: close });
        return;
      }
      modal.addNotes([
        ['Попытка', 'Бой можно переиграть с тем же соперником. Боец вернётся к состоянию до боя.'],
        ['Сдаться', 'Серия закончится поражением.'],
      ]);
      modal.addActions({ label: 'Повторить бой', onClick: close }, { label: 'Сдаться', variant: 'danger', onClick: close });
      return;
    }
    const loot = ['rustySword', 'iceGem', 'whetstone'];
    const layout = battleLootBags(this, c, w, 102, modal.footerY - 56 - 102, {
      loot: loot.length, capacity: loot.length, used: 0,
    }, 'Кликни по предмету, чтобы забрать его в рюкзак.');
    const iconSize = Math.round(layout.cell * 0.69);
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
          target.setContent(createItemIcon(this, item, iconSize));
          layout.playerTitle.setText(`РЮКЗАК БОЙЦА · ${taken}/${loot.length}`);
          if (taken === loot.length) layout.opponentHint.setText('Всё забрано.');
        },
      });
      slot.setContent(createItemIcon(this, item, iconSize));
      c.add(slot);
    });
    modal.addActions({ label: 'Следующий бой', size: 18, onClick: close }, { label: 'Забрать и выйти', variant: 'success', size: 17, onClick: close });
  }

}
