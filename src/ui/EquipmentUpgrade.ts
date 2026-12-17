import type Phaser from 'phaser';
import { getItem } from '../data/catalog';
import type { kitUpgradeInfo, UpgradeInfo } from '../core/upgrade';
import { Button } from './Button';
import { createItemIcon } from './ItemIcon';
import { Modal } from './Modal';
import { text } from './text';
import { attachTooltip } from './Tooltip';

export function openUpgradeDialog(scene: Phaser.Scene, resourceId: string, canUse: boolean, apply: () => void, cost = 1) {
  const resource = getItem(resourceId);
  const name = resource.name.toLocaleLowerCase('ru-RU');
  const amount = cost > 1 ? ` ×${cost}` : '';
  const modal = new Modal(scene, { width: 360, height: 220, showCloseIcon: false });
  const { content, innerW: w, innerH: h } = modal.card;
  const label = canUse ? `Использовать ${name}${amount}.` : `Нужен ${name}${amount}.`;
  const bw = canUse ? (w - 10) / 2 : w;
  const y = h - 22;
  content.add([
    scene.add.container(w / 2, 39, [createItemIcon(scene, resource, 76)]),
    text(scene, w / 2, 90, label, { size: 18, align: 'center', wrap: w }).setOrigin(0.5, 0),
    new Button(scene, bw / 2, y, 'Закрыть', {
      variant: 'beige', width: bw, height: 44, onClick: () => modal.close(),
    }),
  ]);
  if (canUse) {
    content.add(new Button(scene, w - bw / 2, y, 'Использовать', {
      width: bw, height: 44, onClick: () => { modal.close(); apply(); },
    }));
  }
  return modal;
}

function upgradeButton(
  scene: Phaser.Scene, x: number, y: number, width: number, label: string,
  resourceId: string, cost: number, have: number, apply: () => void, height: number,
) {
  const button = new Button(scene, x, y, label, {
    width, height, size: 15,
    onClick: () => openUpgradeDialog(scene, resourceId, have >= cost, apply, cost),
  });
  attachTooltip(button.hit, () => ({
    title: getItem(resourceId).name,
    rows: [['Нужно', String(cost)], ['Есть', String(have)]],
  }));
  return button;
}

export function kitUpgradeButton(
  scene: Phaser.Scene, x: number, y: number, width: number,
  info: NonNullable<ReturnType<typeof kitUpgradeInfo>>, apply: () => void,
) {
  return upgradeButton(scene, x, y, width, `Улучшить · ${getItem(info.itemId).name}`,
    info.resourceId, 1, info.have, apply, 40).setEnabled(!info.locked);
}

export function weaponUpgradeButton(
  scene: Phaser.Scene, x: number, y: number, width: number, info: UpgradeInfo, apply: () => void, height = 40,
) {
  return upgradeButton(scene, x, y, width, 'Улучшить', info.resourceId, info.cost, info.have, apply, height);
}
