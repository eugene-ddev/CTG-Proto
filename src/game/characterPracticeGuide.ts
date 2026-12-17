import type Phaser from 'phaser';
import { artifactSettingsOf, bagSlots, characterStats, itemOf, slotDamage } from '../core/character';
import { practiceInventoryEntry, practiceTrophyCell, practiceTrophyId, practiceWeapons } from '../core/onboardingPractice';
import type { CharacterState, EquippedItem, PlayerState } from '../core/state';
import { COMBAT, getBlueprint, getItem } from '../data/catalog';
import { itemSummary, STAT_LABEL_GEN } from '../data/labels';
import type { CharacterBlueprint } from '../data/types';
import type { TutorialTarget } from '../ui/TutorialGuide';
import { practiceGuide } from './practiceGuide';
import { practicePacking } from './practicePacking';

type Surface = { getBounds(): TutorialTarget };
export interface CharacterPracticeView {
  module: 'inventory' | 'assembly';
  surfaces: ReadonlyMap<string, Surface>;
  selection: string;
  bagOpen: boolean;
  modal?: { card: Surface; entry?: Surface; kind: 'equipment' | 'gem' | 'socket' };
  startFight(): void;
  blueprints(): void;
}

function weaponSummary(e: EquippedItem, c: CharacterState) {
  const item = itemOf(e);
  if (item.kind !== 'weapon') return item.name;
  const stats = characterStats(getBlueprint(c.blueprintId) as CharacterBlueprint, c.blockStats, c.brokenBlocks);
  const damage = Math.round(slotDamage(item, stats).damage * 10) / 10;
  const gems = e.gems?.map(id => getItem(id).name).join(', ');
  const sockets = item.gemSlots ? `Ячейки камней · ${e.gems?.length ?? 0}/${item.gemSlots} занято.${gems ? ' Установлен ' + gems + '.' : ''}`
    : 'Первую ячейку камня открывает ювелирный набор.';
  const requirement = item.minStatRequired ? `нужно ${item.minStatRequired} ${STAT_LABEL_GEN[item.scalingStat]}` : 'можно надеть при любых характеристиках';
  return `${item.name} · урон ${damage}, ${requirement}. ${sockets}`;
}

export function characterPracticeGuide(scene: Phaser.Scene, s: PlayerState, c: CharacterState, view: CharacterPracticeView) {
  const { surfaces, selection } = view;
  const targets = (...ids: string[]) => () => ids.flatMap(id => {
    const obj = surfaces.get(id);
    return obj ? [obj.getBounds()] : [];
  });
  const bag = bagSlots(c);
  if (view.module === 'inventory') {
    if (practiceInventoryEntry(s)) return practiceGuide(scene, 'inventory', {
      message: 'Трофей в общем инвентаре. Открой вкладку «Инвентарь» и найди его карточку.',
      targets: targets('inventory'),
    });
    const id = practiceTrophyId(s);
    const cell = practiceTrophyCell(s);
    if (!id || cell < 0) return practiceGuide(scene, 'inventory', {
      message: 'Трофея больше нет в рюкзаке. Можно продолжить с чертежей.',
      targets: targets('blueprints'), onNext: view.blueprints, nextLabel: 'К чертежам',
    });
    if (!view.bagOpen) return practiceGuide(scene, 'inventory', {
      panels: [{ id: 'inventory.bag', message: 'У каждого бойца свой рюкзак. Между сериями его содержимое можно перенести в общий инвентарь.',
        targets: targets('bagButton') }],
      message: `Открой рюкзак бойца «${c.name}».`, targets: targets('bagButton'),
    });
    const selected = selection === 'bag.' + cell;
    const name = getItem(id).name;
    return practiceGuide(scene, 'inventory', {
      message: selected ? `Нажми «Вынуть», чтобы переложить «${name}» в общий инвентарь.` : `Выбери трофей «${name}» в рюкзаке.`,
      targets: targets(selected ? 'remove' : 'bag.' + cell),
    });
  }
  const weapons = practiceWeapons(s);
  const step = practicePacking(c, s.inventory, weapons);
  if (view.modal) {
    const modal = view.modal;
    return practiceGuide(scene, 'assembly', {
      message: {
        equipment: 'Выбери отмеченное оружие. Оно переместится в выбранную ячейку.',
        gem: 'Выбери камень, вынь установленный или закрой окно, чтобы сохранить оружие без изменений.',
        socket: 'Ювелирный набор открывает одну ячейку для камня.',
      }[modal.kind],
      targets: () => [(modal.entry ?? modal.card).getBounds()],
      passive: !modal.entry,
    });
  }
  if (step.kind === 'missing') return practiceGuide(scene, 'assembly', {
    message: 'Для сравнения нужны учебный меч и собранное оружие. Верни предметы этому бойцу или собери замену.',
    targets: targets('blueprints'), passive: true, onNext: view.blueprints, nextLabel: 'К чертежам',
  });
  if (!view.bagOpen) return practiceGuide(scene, 'assembly', {
    message: 'Открой рюкзак. Здесь можно сравнить оружие и взять запасное в бой.',
    targets: targets('bagButton'),
  });
  if (step.kind === 'unequip') {
    const selected = selection === 'hand.' + step.hand;
    return practiceGuide(scene, 'assembly', {
      message: selected ? 'Сними второе оружие в инвентарь. Затем положи его в рюкзак.' : 'Выбери второе оружие, чтобы перенести его в рюкзак.',
      targets: targets(selected ? 'remove' : 'hand.' + step.hand),
    });
  }
  if (step.kind === 'pack' || step.kind === 'equip') {
    const equip = step.kind === 'equip';
    const dest = equip ? 'hand.' + step.hand : 'bag.' + step.cell;
    const weapon = [...bag, ...s.inventory].find(e => e?.uid === step.uid)!;
    const name = itemOf(weapon).name;
    if (equip && !c.equipment[step.hand]) return practiceGuide(scene, 'assembly', {
      message: `Нажми пустую ячейку руки и выбери «${name}» в открывшемся окне.`,
      targets: targets(dest),
    });
    const occupied = !equip && !!bag[step.cell];
    const mustEmpty = !equip && bag[step.cell]?.itemId === weapon.itemId;
    const message = selection === dest ? (mustEmpty ? 'Нажми «Вынуть», чтобы освободить ячейку для другого экземпляра оружия.'
      : `Нажми «${equip || occupied ? 'Заменить' : 'Выбрать предмет'}» и выбери «${name}».`)
      : equip ? `Выбери руку бойца, чтобы надеть «${name}».`
        : `Выбери ячейку рюкзака для «${name}».${occupied ? ' Её содержимое вернётся в инвентарь.' : ''}`;
    return practiceGuide(scene, 'assembly', { message, targets: targets(selection === dest ? (mustEmpty ? 'remove' : 'picker') : dest) });
  }
  const hand = c.equipment[step.hand]!;
  const reserve = bag[step.cell]!;
  const inHand = 'hand.' + step.hand, inBag = 'bag.' + step.cell;
  const panels = [hand, reserve].map((e, i) => ({
    id: 'assembly.' + (e.uid === weapons.swordUid ? 'sword' : 'crafted'),
    message: weaponSummary(e, c), targets: targets(i ? inBag : inHand),
  }));
  const artifact = c.equipment.findIndex(e => e && itemOf(e).kind === 'artifact');
  if (artifact >= 0) {
    const item = itemOf(c.equipment[artifact]!);
    panels.push({ id: 'assembly.artifact', message: `${item.name} · ${itemSummary(item, artifactSettingsOf(c, artifact))}`,
      targets: targets('hand.' + artifact) });
  }
  const selected = selection === inHand || selection === inBag;
  const kitId = COMBAT.gemCells.itemId;
  const kitCell = bag.findIndex(e => e?.itemId === kitId);
  const needKit = kitCell >= 0 && !s.inventory.some(e => e.itemId === kitId);
  const kitTarget = 'bag.' + kitCell;
  const workingOnKit = needKit && selection === kitTarget;
  const message = workingOnKit ? 'Нажми «Вынуть». Ювелирный набор расходуется из общего инвентаря при открытии ячейки.'
    : selected ? `Кнопка «+» под оружием открывает ячейку за ювелирный набор. Чтобы перенести камень, открой занятую ячейку меча, вынь камень, затем нажми ячейку другого оружия.${needKit ? ' Сначала вынь набор из рюкзака.' : ''}`
    : `В руке — ${itemOf(hand).name}, в рюкзаке — ${itemOf(reserve).name}. Перетащи оружие между ними или оставь как есть. ${needKit ? 'Для переноса камня выбери ювелирный набор и вынь его в инвентарь.' : 'Нажми оружие для работы с камнем.'}`;
  const controls = [inHand, inBag];
  if (selected) controls.push('itemInfo');
  if (needKit) controls.push(kitTarget);
  if (workingOnKit) controls.push('remove');
  return practiceGuide(scene, 'assembly', {
    panels, message, targets: targets(...controls),
    onNext: view.startFight, nextLabel: 'К сопернику',
  });
}
