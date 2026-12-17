import Phaser from 'phaser';
import { createFighter, normalizeTarget, slotDamageValue, type Fighter } from '../core/battle';
import { bagSlots, characterStats, requirementGap, slotLabel } from '../core/character';
import { fighterInputOf, type FightSetup } from '../core/fight';
import { EFFECTS, getBlueprint, getItem, hasItem } from '../data/catalog';
import { STAT_LABEL_GEN } from '../data/labels';
import type { CharacterBlueprint, Item, Stat } from '../data/types';
import type { Store } from '../game/store';
import { attackFocus } from './AttackFocus';
import { enableRucksackDrag, enableSlotDrag } from './bagDrag';
import { openArtifactTrigger } from './ArtifactTrigger';
import { focusAtFront, giftCell } from '../game/onboardingPreparation';
import type { OpponentTutorial } from './OpponentTutorial';
import { emptyFighterHand, fighterCard, type FighterInfoAction } from './FighterCard';
import { fillItemInfo, type ItemInfoRow } from './itemInfo';
import type { Button } from './Button';
import { Card, dottedLine } from './Panel';
import { potionBelt, potionBeltHeight, potionBeltWidth } from './PotionBelt';
import type { PreparationArea } from './PreparationOverview';
import { confirmDiscard } from './RucksackModal';
import { rucksackEquipmentRow, rucksackWidget } from './RucksackPanel';
import { WOOD_COLOR, surfacePalette } from './theme';
import { Tooltip } from './Tooltip';
import { versusMark } from './VersusMark';

type FighterCard = ReturnType<typeof fighterCard>;

interface OpponentBoardOpts {
  enemyName: string;
  showPotions: boolean;
  onRucksackChange: (open: boolean, used: number, capacity: number) => void;
  tutorial?: OpponentTutorial;
  guidedLoadout?: () => boolean;
}

const POTION_SIZE = 34;
const POTION_MODEL_GAP = 8;

function gemRows(item: Item): ItemInfoRow[] {
  if (item.kind !== 'weapon') return [];
  return (item.gems ?? []).flatMap(id => {
    const gem = hasItem(id) ? getItem(id) : null;
    return gem?.kind === 'gem' ? [{ label: gem.name, value: gem.effects.map(effect => EFFECTS[effect].name).join(', ') }] : [];
  });
}

function showFighterInfo(
  scene: Phaser.Scene, panel: FighterCard, fighter: Fighter, pick: number | null,
  back: () => void, actions: FighterInfoAction[] = [],
) {
  const slot = pick === null ? undefined : fighter.slots[pick];
  const showDetails = !!slot && (!!slot.item || slot.type === 'Hand');
  panel.gear.forEach(({ cell }, i) => cell.setSelected(showDetails && i === pick));
  if (!showDetails) return panel.showSummary();
  const info = panel.showInfo(back, actions);
  if (!slot.item) return emptyFighterHand(scene, info);
  const damage = slot.ability?.type === 'ApplyEffect' ? 0 : slotDamageValue(fighter, slot);
  fillItemInfo(scene, info, slot.item, {
    surface: 'arena',
    iconSize: 84,
    artifactSettings: slot.artifact?.settings,
    extraRows: [...gemRows(slot.item), ...(damage > 0 ? [{ label: 'Урон бойца', value: String(Math.round(damage * 10) / 10) }] : [])],
  });
}

/** Общая раскладка бойцов, зелий, рюкзака и фокуса атаки. */
export function opponentBoard(
  scene: Phaser.Scene, x: number, y: number, width: number, height: number,
  setup: FightSetup, store: Store, opts: OpponentBoardOpts,
) {
  const lesson = opts.tutorial;
  const card = new Card(scene, x, y, width, height, { transparent: true });
  const { content, innerW, innerH } = card;
  const middleGap = 20;
  const sideWidth = Math.floor((innerW - middleGap) / 2);
  const enemyX = innerW - sideWidth;
  const focusY = innerH - 90;
  const sideHeight = focusY - 16;
  const modelTopInset = opts.showPotions ? potionBeltHeight(POTION_SIZE) + POTION_MODEL_GAP : 0;
  const enemy = createFighter('enemy', setup.opp);
  let enemyPick: number | null = null;
  const showEnemy = (pick: number | null) => {
    enemyPick = enemyPick === pick ? null : pick;
    showFighterInfo(scene, enemyPanel, enemy, enemyPick, () => showEnemy(null));
  };
  const enemyPanel = fighterCard(scene, content, enemyX, sideWidth, sideHeight, enemy, opts.enemyName, index => {
    if (lesson && (!lesson.allows('enemyArtifact') || enemy.slots[index]?.item?.id !== lesson.scenario.finalTrophy)) return;
    showEnemy(index);
    lesson?.show('fight');
  }, { modelTopInset });
  if (lesson) {
    lesson.bindArea('enemyInfo', enemyPanel.root, enemyPanel.infoArea);
    lesson.bindArea('enemyModel', enemyPanel.root, enemyPanel.stage);
    const rune = enemyPanel.gear.find(({ slot }) => slot.item?.id === lesson.scenario.finalTrophy);
    if (rune) lesson.bind('enemyArtifact', rune.cell.hit);
  }
  showEnemy(null);
  const versus = versusMark(scene, innerW / 2, 94);
  const modelTop = enemyPanel.stage.y + modelTopInset;
  versus.setY(Math.max(versus.y, modelTop + versus.displayHeight / 2));
  content.add(versus);

  let character = setup.char;
  let player = createFighter('player', setup.me);
  let playerPanel: FighterCard | undefined;
  let playerPick: number | null = lesson?.session.attempt === 4 && lesson.session.step === 'ready'
    ? player.slots.findIndex(slot => slot.item?.kind === 'weapon' && slot.item.gems?.length) : null;
  let bagOpen = false;
  let bagPick: number | null = null;
  let rucksack: ReturnType<typeof rucksackWidget> | undefined;
  let highlight: Stat | null = null;
  const setHighlight = (stat: Stat | null) => {
    if (lesson?.session.attempt === 2) stat = lesson.scenario.focusStat;
    if (stat === highlight) return;
    highlight = stat;
    enemyPanel.view.setLookOf((i) => !enemy.blocks[i].alive || (stat && enemy.blocks[i].stat !== stat) ? 'broken' : 'solid');
    enemyPanel.view.setOutlineOf((i) => stat && enemy.blocks[i].alive && enemy.blocks[i].stat === stat ? WOOD_COLOR.highlight : undefined);
  };

  const expectedGiftCell = () => lesson ? giftCell(bagSlots(character), lesson.gift) : -1;
  function equip(index: number, slot: number) {
    if (lesson) {
      if ((!lesson.allows('gift') && !lesson.allows('equip')) || slot !== lesson.slot || index !== expectedGiftCell()) return;
      void lesson.submit('onboardingEquip', index, slot);
    } else {
      bagPick = null;
      if (!store.act('equipFromBag', character.uid, index, slot)) bagPick = index;
    }
  }

  function showPlayer() {
    const panel = playerPanel!;
    const uid = character.uid;
    const cells = bagSlots(character);
    rucksack?.cells.forEach(({ button }, i) => button.setSelected(bagPick === i));
    const picked = bagPick === null ? undefined : rucksack?.cells[bagPick];
    if (bagPick === null || !picked?.item) {
      const selected = playerPick === null ? undefined : panel.gear[playerPick];
      const free = cells.some((cell) => !cell);
      const actions: FighterInfoAction[] = !lesson && bagOpen && selected?.slot.item ? [{
        label: free ? 'Убрать в рюкзак' : 'Рюкзак полон',
        enabled: free,
        onClick: () => {
          const previous = playerPick;
          playerPick = null;
          if (!store.act('stowToBag', uid, selected.ref)) playerPick = previous;
        },
      }] : [];
      const artifact = selected?.slot.item;
      if (selected && artifact?.kind === 'artifact' && artifact.artifact) {
        const slot = selected.ref;
        actions.unshift({
          label: 'Настроить триггер',
          onButton: button => lesson?.bind('configure', button.hit),
          onClick: () => {
            if (lesson && !lesson.allows('configure')) return;
            openArtifactTrigger(scene, character, slot, artifact.name, settings => {
              if (lesson) {
                if (lesson.allows('save')) void lesson.submit('onboardingSetTrigger', slot, settings);
              } else store.act('setArtifactSettings', uid, slot, settings);
            }, { mana: player.mana, guided: lesson && {
              required: lesson.scenario.artifactSettings,
              onStep: (task, button, dialog) => {
                lesson.bind(task, button.hit);
                lesson.bind('dialog', dialog);
                lesson.show(task);
              },
            } });
          },
        });
      }
      showFighterInfo(scene, panel, player, playerPick, () => {
        playerPick = null;
        showPlayer();
      }, actions);
      return;
    }

    for (const { cell } of panel.gear) cell.setSelected(false);
    const index = bagPick;
    const { item, count } = picked;
    const clear = () => {
      bagPick = null;
      showPlayer();
    };
    const bp = getBlueprint(character.blueprintId) as CharacterBlueprint;
    const gap = requirementGap(item, characterStats(bp, character.blockStats));
    const actions = panel.gear.flatMap(({ slot, ref }, i) => {
      const hand = item.kind === 'weapon' && slot.type === 'Hand';
      const artifact = item.kind === 'artifact' && slot.type === 'Artifact';
      if ((!hand && !artifact) || (lesson && ref !== lesson.slot)) return [];
      return [{
        label: hand ? (slot.isLeftHand ? 'В левую руку' : 'В правую руку') : `Слот А${i - 1}`,
        enabled: gap <= 0,
        onButton: (button: Button) => lesson?.bind('equip', button.hit),
        onClick: () => equip(index, ref),
      }];
    });
    const info = panel.showInfo(clear, actions);
    const extraRows: ItemInfoRow[] = gap > 0 && item.kind === 'weapon'
      ? [{ label: 'Не хватает', value: `${gap} ${STAT_LABEL_GEN[item.scalingStat]}`, color: surfacePalette(scene, card.surface).lose }]
      : [];
    extraRows.push(...gemRows(item));
    fillItemInfo(scene, info, item, { iconSize: 84, count, extraRows, surface: card.surface });
  }

  function renderPlayer() {
    const yaw = playerPanel?.view.currentYaw;
    rucksack?.root.destroy();
    rucksack = undefined;
    playerPanel?.root.destroy();
    const panel = fighterCard(scene, content, 0, sideWidth, sideHeight, player, player.name, (index) => {
      if (lesson) {
        const ref = panel.gear[index].ref;
        if (lesson.allows('equip') && bagPick !== null) return equip(bagPick, ref);
        if (!lesson.allows('worn') || ref !== lesson.scenario.artifactSlot) return;
      }
      playerPick = bagPick === null && playerPick === index ? null : index;
      bagPick = null;
      showPlayer();
      lesson?.show('configure');
    }, { inRucksack: bagOpen, modelTopInset });
    playerPanel = panel;
    if (lesson) {
      lesson.bindArea('playerInfo', panel.root, panel.infoArea);
      lesson.bindArea('playerModel', panel.root, panel.stage);
      const equipped = panel.gear.find(({ ref }) => ref === lesson.slot);
      if (equipped) {
        lesson.bind('equippedSlot', equipped.cell.hit);
        lesson.bind('worn', equipped.cell.hit);
      }
    }
    if (yaw !== undefined) panel.view.setYaw(yaw);
    panel.view.setVisible(!bagOpen);
    enemyPanel.setStageVisible(!bagOpen);
    versus.setVisible(!bagOpen);
    if (opts.showPotions && !bagOpen) {
      const { stage } = panel;
      const belt = potionBelt(scene, character, stage.x + (stage.w - potionBeltWidth(POTION_SIZE)) / 2, stage.y,
        undefined, { size: POTION_SIZE, playerStore: store,
          onButton: (stat, hit) => { if (lesson?.potion === stat) lesson.bind('bottle', hit); },
          onDrink: lesson && (stat => {
            if (!lesson.allows('drink')) return;
            if (stat === lesson.potion) void lesson.submit('onboardingDrinkPotion', stat);
            else lesson.wrongPotion();
          }),
        });
      panel.root.add(belt);
      lesson?.bind('belt', belt);
    }
    const cells = bagSlots(character);
    if (bagOpen) {
      const { stage } = panel;
      const width = enemyX + enemyPanel.stage.w - stage.x;
      const height = sideHeight - stage.y;
      const uid = character.uid;
      rucksack = rucksackWidget(scene, stage.x, stage.y, width, height, cells, {
        compact: true,
        selectEmpty: false,
        onSelect: (index) => {
          if (lesson && (!lesson.allows('gift') || index !== expectedGiftCell())) return;
          bagPick = bagPick === index ? null : index;
          showPlayer();
          lesson?.show('equip');
        },
        onClose: toggleRucksack,
        onDiscard: lesson || opts.guidedLoadout?.() ? undefined : (entry, index) => {
          const name = getItem(entry.itemId).name;
          confirmDiscard(scene, entry.count > 1 ? `${name} ×${entry.count}` : name, () => {
            // Состояние могло обновиться с сервера, пока подтверждение открыто.
            if (bagSlots(character)[index]?.uid !== entry.uid) return;
            const previous = bagPick;
            bagPick = null;
            if (!store.act('discardFromBag', uid, index)) bagPick = previous;
          });
        },
      });
      if (bagPick !== null && !rucksack.cells[bagPick]?.item) bagPick = null;
      content.add(rucksack.root);
      const bp = getBlueprint(character.blueprintId) as CharacterBlueprint;
      const equipment = panel.gear.map(({ cell, ref, slot }) => ({
        button: cell, label: slotLabel(bp, ref), artifact: slot.type === 'Artifact',
      }));
      rucksack.root.add(rucksackEquipmentRow(scene, 0, height - 96, width, equipment, 41));
      const hands = panel.gear.filter(({ slot }) => slot.type === 'Hand')
        .map(({ cell, ref, slot }) => ({ cell, ref, item: slot.item }));
      const bag = rucksack.cells.map(({ button, item }) => ({ cell: button, item }));
      if (lesson) {
        const index = expectedGiftCell();
        const gift = bag[index];
        const target = panel.gear.find(({ ref }) => ref === lesson.slot);
        if (gift && target) {
          lesson.bind('gift', gift.cell.hit);
          enableSlotDrag(scene, [gift.cell], [gift.item], rucksack.iconSize, () => equip(index, target.ref), [target.cell]);
        }
      } else enableRucksackDrag(scene, store, uid, hands, bag, rucksack.iconSize, () => { bagPick = null; });
    }
    showPlayer();
    opts.onRucksackChange(bagOpen, cells.filter(Boolean).length, cells.length);
  }

  function toggleRucksack() {
    if (lesson && !lesson.allows('bag')) return;
    Tooltip.for(scene).hide();
    bagOpen = !bagOpen;
    bagPick = null;
    setHighlight(null);
    renderPlayer();
    lesson?.show('gift');
  }

  content.add(dottedLine(scene, 0, focusY - 3, innerW, surfacePalette(scene, card.surface).divider));
  const focus = attackFocus(scene, 0, focusY, innerW, normalizeTarget(character.target), enemy.cubeTotals, {
    guidedStat: lesson && (lesson.task === 'focus' ? lesson.scenario.focusStat : null),
    onHighlight: setHighlight,
    onCommit: order => {
      if (!lesson) store.act('setTarget', character.uid, order);
      else if (lesson.allows('focus') && focusAtFront(order, setup.opp.blockStats, lesson.scenario.focusStat)) {
        void lesson.submit('onboardingSetFocus', order);
      }
    },
  });
  content.add(focus);
  lesson?.bind('focus', focus);
  if (lesson?.session.attempt === 2) setHighlight(lesson.scenario.focusStat);
  renderPlayer();
  const unsubscribe = store.subscribe((state) => {
    const next = state.characters.find(({ uid }) => uid === character.uid);
    if (!next || next === character) return;
    const prev = character;
    character = next;
    // Сортировка фокуса атаки не пересоздаёт карточки и не сбрасывает прокрутку.
    if (prev.equipment === next.equipment && prev.brokenBlocks === next.brokenBlocks &&
        prev.bag === next.bag && prev.consumables === next.consumables && prev.artifactSettings === next.artifactSettings &&
        prev.rucksack === next.rucksack && prev.name === next.name && prev.skinId === next.skinId &&
        prev.blueprintId === next.blueprintId && prev.blockStats === next.blockStats) return;
    player = createFighter('player', fighterInputOf(next));
    renderPlayer();
  });
  card.once(Phaser.GameObjects.Events.DESTROY, unsubscribe);
  const preparationBounds = (area: PreparationArea) => {
    if (area === 'focus') return [focus.getBounds()];
    return [playerPanel!, enemyPanel].map(panel => {
      const rect = area === 'panels' ? panel.infoArea : { ...panel.stage, h: sideHeight - panel.stage.y };
      const world = panel.root.getWorldTransformMatrix();
      const topLeft = world.transformPoint(rect.x, rect.y);
      const bottomRight = world.transformPoint(rect.x + rect.w, rect.y + rect.h);
      return { x: topLeft.x, y: topLeft.y, width: bottomRight.x - topLeft.x, height: bottomRight.y - topLeft.y };
    });
  };
  return { toggleRucksack, focus, preparationBounds, enemyCard: enemyPanel.root, rucksackBounds: () => rucksack && playerPanel
    ? [rucksack.root.getBounds(), playerPanel.root.getBounds()] : [] };
}
