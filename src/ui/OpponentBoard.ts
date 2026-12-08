import Phaser from 'phaser';
import { createFighter, digPreview, normalizeTarget, patternOf, slotDamageValue, type Fighter } from '../core/battle';
import { bagSlots, characterStats, requirementGap, slotLabel } from '../core/character';
import { fighterInputOf, type FightSetup } from '../core/fight';
import { getBlueprint, getItem } from '../data/catalog';
import { STAT_LABEL_GEN } from '../data/labels';
import type { CharacterBlueprint, Stat } from '../data/types';
import type { Store } from '../game/store';
import { attackFocus } from './AttackFocus';
import { AttackPath } from './AttackPath';
import { enableRucksackDrag } from './bagDrag';
import { emptyFighterSlot, fighterCard, type FighterInfoAction } from './FighterCard';
import { fillItemInfo } from './itemInfo';
import { Card, dottedLine } from './Panel';
import { potionBelt, potionBeltHeight, potionBeltWidth } from './PotionBelt';
import { confirmDiscard } from './RucksackModal';
import { rucksackEquipmentRow, rucksackWidget } from './RucksackPanel';
import { WOOD_COLOR } from './theme';
import { Tooltip } from './Tooltip';
import { versusMark } from './VersusMark';

type FighterCard = ReturnType<typeof fighterCard>;

interface OpponentBoardOpts {
  enemyName: string;
  showPotions: boolean;
  onRucksackChange: (open: boolean, used: number, capacity: number) => void;
}

const POTION_SIZE = 34;
const POTION_MODEL_GAP = 8;

function showFighterInfo(
  scene: Phaser.Scene, panel: FighterCard, fighter: Fighter, pick: number | null,
  back: () => void, actions: FighterInfoAction[] = [],
) {
  panel.gear.forEach(({ cell }, i) => cell.setSelected(i === pick));
  const slot = pick === null ? undefined : fighter.slots[pick];
  if (!slot) return panel.showSummary();
  const info = panel.showInfo(back, actions);
  if (!slot.item) return emptyFighterSlot(scene, info, slot);
  const damage = slot.ability?.type === 'ApplyEffect' ? 0 : slotDamageValue(fighter, slot);
  fillItemInfo(scene, info, slot.item, {
    iconSize: 84,
    artifactSettings: slot.artifact?.settings,
    extraRows: damage > 0 ? [{ label: 'Урон бойца', value: String(Math.round(damage * 10) / 10) }] : [],
  });
}

/** Оба бойца, зелья, рюкзак и фокус атаки в одной пергаментной панели. */
export function opponentBoard(
  scene: Phaser.Scene, x: number, y: number, width: number, height: number,
  setup: FightSetup, store: Store, opts: OpponentBoardOpts,
) {
  const card = new Card(scene, x, y, width, height, { padding: 26 });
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
  const enemyPanel = fighterCard(scene, content, enemyX, sideWidth, sideHeight, enemy, opts.enemyName, showEnemy, { modelTopInset });
  showEnemy(null);
  const versus = versusMark(scene, innerW / 2, 94);
  const modelTop = enemyPanel.stage.y + modelTopInset;
  versus.setY(Math.max(versus.y, modelTop + versus.displayHeight / 2));
  content.add(versus);

  let character = setup.char;
  let player = createFighter('player', setup.me);
  let playerPanel: FighterCard | undefined;
  let playerPick: number | null = null;
  let bagOpen = false;
  let bagPick: number | null = null;
  let rucksack: ReturnType<typeof rucksackWidget> | undefined;
  let previewOrder: readonly Stat[] = normalizeTarget(character.target);
  let preview: number[] = [];
  let highlight: Stat | null = null;
  const path = new AttackPath(scene);
  const updatePath = () => {
    const firstHand = player.slots.find((slot) => slot.type === 'Hand' && slot.ability);
    preview = digPreview(previewOrder, enemy, enemy.blocks.length, firstHand ? patternOf(firstHand) : 'carry');
  };
  const drawPath = () => {
    path.draw(!bagOpen && highlight ? preview.map((i) => enemyPanel.view.blockWorldPos(i)) : []);
  };
  const setHighlight = (stat: Stat | null) => {
    if (stat === highlight) return;
    highlight = stat;
    enemyPanel.view.setLookOf((i) => !enemy.blocks[i].alive || (stat && enemy.blocks[i].stat !== stat) ? 'broken' : 'solid');
    enemyPanel.view.setOutlineOf((i) => stat && enemy.blocks[i].alive && enemy.blocks[i].stat === stat ? WOOD_COLOR.highlight : undefined);
  };

  function showPlayer() {
    const panel = playerPanel!;
    const uid = character.uid;
    const cells = bagSlots(character);
    rucksack?.cells.forEach(({ button }, i) => button.setSelected(bagPick === i));
    const picked = bagPick === null ? undefined : rucksack?.cells[bagPick];
    if (bagPick === null || !picked?.item) {
      const selected = playerPick === null ? undefined : panel.gear[playerPick];
      const free = cells.some((cell) => !cell);
      const actions = bagOpen && selected?.slot.item ? [{
        label: free ? 'Убрать в рюкзак' : 'Рюкзак полон',
        enabled: free,
        onClick: () => {
          const previous = playerPick;
          playerPick = null;
          if (!store.act('stowToBag', uid, selected.ref)) playerPick = previous;
        },
      }] : [];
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
      if (!hand && !artifact) return [];
      return [{
        label: hand ? (slot.isLeftHand ? 'В левую руку' : 'В правую руку') : `Слот А${i - 1}`,
        enabled: gap <= 0,
        onClick: () => {
          bagPick = null;
          if (!store.act('equipFromBag', uid, index, ref)) bagPick = index;
        },
      }];
    });
    const info = panel.showInfo(clear, actions);
    const extraRows = gap > 0 && item.kind === 'weapon'
      ? [{ label: 'Не хватает', value: `${gap} ${STAT_LABEL_GEN[item.scalingStat]}`, color: WOOD_COLOR.lose }]
      : [];
    fillItemInfo(scene, info, item, { iconSize: 84, count, extraRows });
  }

  function renderPlayer() {
    const yaw = playerPanel?.view.currentYaw;
    rucksack?.root.destroy();
    rucksack = undefined;
    playerPanel?.root.destroy();
    const panel = fighterCard(scene, content, 0, sideWidth, sideHeight, player, player.name, (index) => {
      playerPick = bagPick === null && playerPick === index ? null : index;
      bagPick = null;
      showPlayer();
    }, { inRucksack: bagOpen, modelTopInset });
    playerPanel = panel;
    if (yaw !== undefined) panel.view.setYaw(yaw);
    panel.view.setVisible(!bagOpen);
    enemyPanel.setStageVisible(!bagOpen);
    versus.setVisible(!bagOpen);
    if (opts.showPotions && !bagOpen) {
      const { stage } = panel;
      panel.root.add(potionBelt(scene, character, stage.x + (stage.w - potionBeltWidth(POTION_SIZE)) / 2, stage.y,
        undefined, { size: POTION_SIZE, round: true, playerStore: store }));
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
          bagPick = bagPick === index ? null : index;
          showPlayer();
        },
        onClose: toggleRucksack,
        onDiscard: (entry, index) => {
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
      enableRucksackDrag(scene, store, uid, hands, bag, rucksack.iconSize, () => { bagPick = null; });
    }
    showPlayer();
    opts.onRucksackChange(bagOpen, cells.filter(Boolean).length, cells.length);
  }

  function toggleRucksack() {
    Tooltip.for(scene).hide();
    bagOpen = !bagOpen;
    bagPick = null;
    setHighlight(null);
    drawPath();
    renderPlayer();
  }

  content.add(dottedLine(scene, 0, focusY - 3, innerW));
  content.add(attackFocus(scene, 0, focusY, innerW, previewOrder, enemy.cubeTotals, {
    embedded: true,
    onHighlight: setHighlight,
    onPreview: (order) => {
      previewOrder = order;
      updatePath();
    },
    onCommit: (order) => store.act('setTarget', character.uid, order),
  }));
  renderPlayer();
  const unsubscribe = store.subscribe((state) => {
    const next = state.characters.find(({ uid }) => uid === character.uid);
    if (!next || next === character) return;
    const prev = character;
    character = next;
    // Сортировка фокуса атаки не пересоздаёт карточки и не сбрасывает прокрутку.
    if (prev.equipment === next.equipment && prev.brokenBlocks === next.brokenBlocks &&
        prev.bag === next.bag && prev.potions === next.potions && prev.artifactSettings === next.artifactSettings &&
        prev.rucksackLevel === next.rucksackLevel && prev.name === next.name && prev.skinId === next.skinId &&
        prev.blueprintId === next.blueprintId && prev.blockStats === next.blockStats) return;
    player = createFighter('player', fighterInputOf(next));
    updatePath();
    renderPlayer();
  });
  scene.events.on(Phaser.Scenes.Events.UPDATE, drawPath);
  card.once(Phaser.GameObjects.Events.DESTROY, () => {
    scene.events.off(Phaser.Scenes.Events.UPDATE, drawPath);
    unsubscribe();
    path.destroy();
  });
  return { toggleRucksack };
}
