import type Phaser from 'phaser';
import type { CharacterState } from '../core/state';
import { getBlueprint, getItem, hasItem } from '../data/catalog';
import { Button } from './Button';
import { characterTile } from './CharacterTile';
import { Modal } from './Modal';
import { Pager } from './Pager';
import { text } from './text';

export function arenaFighterPicker(
  scene: Phaser.Scene, chars: readonly CharacterState[], lastSelected: string | null | undefined,
  onSelect: (uid: string) => void, onBlueprints: () => void,
) {
  if (!chars.length) {
    const modal = new Modal(scene, { title: 'Арена', width: 560, height: 300 });
    const w = modal.card.innerW;
    modal.card.content.add(text(scene, w / 2, 40, 'Бойцов пока нет.\nПерсонаж собирается в «Чертежах» — после сборки он сразу готов к бою.', { size: 17, align: 'center', wrap: w }).setOrigin(0.5, 0));
    modal.card.content.add(new Button(scene, w / 2 - 120, 160, 'Закрыть', { variant: 'beige', width: 210, height: 52, onClick: () => modal.close() }));
    modal.card.content.add(new Button(scene, w / 2 + 120, 160, 'К чертежам', { width: 210, height: 52, onClick: () => onBlueprints() }));
    return modal;
  }
  let selected = chars.some((c) => c.uid === lastSelected) ? lastSelected! : chars[0].uid;
  const perPage = 4;
  const rows = Math.min(perPage, chars.length);
  const modal = new Modal(scene, { title: 'Выбор бойца', width: 600, height: 170 + rows * 76 + (chars.length > perPage ? 30 : 0) });
  const body = modal.card.content;
  const w = modal.card.innerW;
  const list = scene.add.container(0, 0);
  body.add(list);
  let page = Math.floor(chars.findIndex((c) => c.uid === selected) / perPage);
  const draw = () => {
    list.removeAll(true);
    chars.slice(page * perPage, (page + 1) * perPage).forEach((c, k) => {
      const bp = getBlueprint(c.blueprintId);
      const y = k * 76;
      const on = c.uid === selected;
      const hands = c.equipment.filter((e) => e && hasItem(e.itemId) && getItem(e.itemId).kind === 'weapon').map((e) => getItem(e!.itemId).name);
      list.add(characterTile(scene, 0, y, w, {
        name: c.name, blueprintId: c.blueprintId, skinId: c.skinId, blocks: bp.blocks, blockStats: c.blockStats, selected: on,
        summary: `${bp.name} · ${hands.length ? hands.join(', ') : 'без оружия — кулаки'}`,
        onSelect: () => { selected = c.uid; draw(); },
      }));
    });
  };
  draw();
  const by = rows * 76 + 8;
  if (chars.length > perPage) {
    const pager = new Pager(scene, w / 2, by + 6, (p) => {
      page = p;
      pager.set(p, Math.ceil(chars.length / perPage));
      draw();
    });
    pager.set(page, Math.ceil(chars.length / perPage));
    body.add(pager);
  }
  const yb = by + (chars.length > perPage ? 54 : 34);
  body.add(new Button(scene, w / 2 - 130, yb, 'Отмена', { variant: 'beige', width: 230, height: 52, onClick: () => modal.close() }));
  body.add(
    new Button(scene, w / 2 + 130, yb, 'К противнику', {
      width: 230,
      height: 52,
      onClick: () => {
        onSelect(selected);
      },
    }),
  );
  return modal;
}
