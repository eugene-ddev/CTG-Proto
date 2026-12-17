import type Phaser from 'phaser';
import { itemOf } from '../core/character';
import { MAX_ARTIFACT_LEVEL } from '../data/artifacts';
import { COMBAT, ITEMS, getItem } from '../data/catalog';
import { STAT_LABEL } from '../data/labels';
import { STATS, type Item, type ItemKind } from '../data/types';
import { chestIcon, createItemIcon, fistIcon } from './ItemIcon';
import type { Card } from './Panel';
import { statCube } from './StatCube';
import { text } from './text';
import { WOOD_COLOR } from './theme';
import { uiIcon, type UiIconName } from './UiIcon';

type IconSample = readonly [string, () => Phaser.GameObjects.GameObject];

type ItemGroup = { title: string; items: Item[] };
const ITEM_GROUPS: ReadonlyArray<readonly [ItemKind, string]> = [
  ['weapon', 'Оружие'], ['artifact', 'Артефакты'], ['gem', 'Камни'],
  ['potion', 'Зелья'], ['bag', 'Рюкзаки'], ['resource', 'Ресурсы'],
];

export function itemIconGroups(): ItemGroup[] {
  return ITEM_GROUPS.map(([kind, title]) => ({
    title,
    items: ITEMS.filter((item) => item.kind === kind).flatMap((item) => {
      if (item.kind !== 'weapon' && item.kind !== 'artifact') return [item];
      const count = item.kind === 'weapon' ? COMBAT.weaponLevels.max : MAX_ARTIFACT_LEVEL;
      return Array.from({ length: count }, (_, i) => itemOf({ itemId: item.id, level: i + 1 }));
    }),
  })).filter((group) => group.items.length > 0);
}

function drawIcons(scene: Phaser.Scene, content: Phaser.GameObjects.Container, width: number, icons: readonly IconSample[], columns: number, rowHeight: number) {
  const step = width / columns;
  icons.forEach(([label, create], i) => {
    const x = (i % columns + 0.5) * step;
    const y = 22 + Math.floor(i / columns) * rowHeight;
    const icon = scene.add.container(x, y, [create()]);
    const caption = text(scene, x, y + 23, label, { size: 12, align: 'center', wrap: step - 8 }).setOrigin(0.5, 0);
    content.add([icon, caption]);
  });
}

/** Только пиктограммы из игровых элементов, без подложек и зон нажатия. */
export function interfaceIconGallery(scene: Phaser.Scene, card: Card) {
  const icons: ReadonlyArray<readonly [UiIconName, string]> = [
    ['left', 'Назад'], ['right', 'Вперёд'], ['close', 'Закрыть'], ['settings', 'Настройки'], ['list', 'Меню боя'],
    ['plus', 'Добавить'], ['minus', 'Уменьшить'], ['info', 'Подсказка'], ['check', 'Выбрано'], ['character', 'Персонажи'],
    ['expand', 'На весь экран'], ['collapse', 'Свернуть экран'], ['blueprint', 'Чертежи'], ['rating', 'Рейтинг'], ['journal', 'Журнал'],
  ];
  const gap = 20;
  const width = (card.innerW - gap) / 2;
  card.content.add(scene.add.rectangle(width + gap / 2, 114, 1, 200, 0x8a6a48, 0.35));
  (['light', 'dark'] as const).forEach((tone, i) => {
    const x = i * (width + gap);
    const group = scene.add.container(x, 28);
    const label = text(scene, x + width / 2, 0, tone === 'light' ? 'Светлые' : 'Тёмные', {
      size: 15, weight: 700, color: WOOD_COLOR.ink,
    }).setOrigin(0.5, 0);
    card.content.add([label, group]);
    drawIcons(scene, group, width, icons.map(([name, title]): IconSample => [title, () => uiIcon(scene, name, tone, 34)]), 5, 63);
  });
}

export function voxelIconGallery(scene: Phaser.Scene, card: Card) {
  drawIcons(scene, card.content, card.innerW, [
    ['Кулак', () => fistIcon(scene, 40)],
    ['Сундук', () => chestIcon(scene, 46)],
    ['Рюкзак', () => createItemIcon(scene, getItem('rucksack'), 40)],
    ...STATS.map((stat): IconSample => [STAT_LABEL[stat], () => statCube(scene, 0, 0, 26, stat)]),
  ], 3, 72);
}

export function itemIconGallery(scene: Phaser.Scene, card: Card, items: readonly Item[]) {
  drawIcons(scene, card.content, card.innerW, items.map((item): IconSample => [
    'itemLevel' in item ? `${item.name} · ${item.itemLevel}` : item.name,
    () => createItemIcon(scene, item, 38),
  ]), 10, 78);
}
