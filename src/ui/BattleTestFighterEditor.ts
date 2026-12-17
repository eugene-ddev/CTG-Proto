import type Phaser from 'phaser';
import { artifactSettingsOf, slotLabel } from '../core/character';
import { totalCount } from '../core/stats';
import { MAX_WEAPON_LEVEL } from '../core/upgrade';
import { ARTIFACT_MANA_COST, MAX_ARTIFACT_LEVEL } from '../data/artifacts';
import { getBlueprint, ITEMS } from '../data/catalog';
import { ARTIFACT_TRIGGER_LABEL, STAT_LABEL, STAT_SHORT } from '../data/labels';
import { ARTIFACT_TRIGGERS, STATS, type ArtifactSettings, type CharacterBlueprint, type Stat } from '../data/types';
import type { BattleTestFighter } from '../game/battleTestSetup';
import { Button } from './Button';
import { Modal } from './Modal';
import { StatAllocator } from './StatAllocator';
import { text } from './text';
import { WOOD_COLOR } from './theme';

const waran = getBlueprint('bp-waran') as CharacterBlueprint;

export function editBattleTestFighter(scene: Phaser.Scene, setup: BattleTestFighter, apply: (value: BattleTestFighter) => void) {
  const draft: BattleTestFighter = structuredClone(setup);
  const modal = new Modal(scene, { title: `Настройки · ${draft.name}`, width: 914, height: 560 });
  const { content, innerW, innerH } = modal.card;
  const equipWidth = 454;
  const statsX = 500;
  const gearPanel = scene.add.container(0, 0);
  const focusPanel = scene.add.container(statsX, 236);
  content.add([gearPanel, focusPanel]);
  let slot = 0;

  function heading(parent: Phaser.GameObjects.Container, y: number, label: string) {
    parent.add(text(scene, 0, y, label, { size: 14, color: WOOD_COLOR.inkQuiet }));
  }

  function choices<T>(parent: Phaser.GameObjects.Container, y: number, width: number, columns: number,
    values: readonly T[], label: (value: T) => string, selected: (value: T) => boolean, pick: (value: T) => void) {
    const gap = 6;
    const cell = (width + gap) / columns;
    parent.add(values.map((value, i) => new Button(scene, cell * (i % columns) + (cell - gap) / 2, y + 33 * Math.floor(i / columns), label(value), {
      width: cell - gap, height: 31, size: 13, variant: selected(value) ? 'wood' : 'beige', onClick: () => pick(value),
    })));
  }

  function drawGear() {
    gearPanel.removeAll(true);
    const ref = waran.slots[slot];
    const gear = draft.gear[slot];
    const kind = ref.type === 'Hand' ? 'weapon' : 'artifact';
    const items = ITEMS.filter((item) => item.kind === kind);
    heading(gearPanel, 0, 'Снаряжение');
    choices(gearPanel, 39, equipWidth, waran.slots.length, waran.slots.map((_, i) => i),
      (i) => slotLabel(waran, i).replace('Артефакт', 'Арт.').replace('Левая', 'Лев.').replace('Правая', 'Прав.'),
      (i) => i === slot, (i) => { slot = i; drawGear(); });
    choices(gearPanel, 84, equipWidth, 3, [null, ...items], (item) => item?.name ?? (kind === 'weapon' ? 'Кулак' : 'Пусто'),
      (item) => (item?.id ?? null) === (gear?.itemId ?? null), (item) => {
        if (item?.id === gear?.itemId) return;
        draft.gear[slot] = item ? { itemId: item.id } : null;
        delete draft.artifactSettings[slot];
        drawGear();
      });
    if (!gear) return;
    heading(gearPanel, 172, 'Уровень');
    const levelCount = kind === 'weapon' ? MAX_WEAPON_LEVEL : MAX_ARTIFACT_LEVEL;
    choices(gearPanel, 208, equipWidth, levelCount, Array.from({ length: levelCount }, (_, i) => i + 1),
      (level) => String(level), (level) => level === (gear.level ?? 1), (level) => { gear.level = level; drawGear(); });

    if (kind === 'weapon') {
      const gems = ITEMS.filter((item) => item.kind === 'gem');
      heading(gearPanel, 236, 'Камни');
      choices(gearPanel, 272, equipWidth, gems.length, gems, (gem) => gem.name,
        (gem) => gear.gems?.includes(gem.id) ?? false, (gem) => {
          const current = gear.gems ?? [];
          gear.gems = current.includes(gem.id) ? current.filter((id) => id !== gem.id) : [...current, gem.id];
          drawGear();
        });
      return;
    }

    const blockStats = STATS.flatMap((stat) => Array<Stat>(draft.counts[stat]).fill(stat));
    const settings = artifactSettingsOf({ ...draft, blockStats }, slot);
    const available = STATS.filter((stat) => draft.counts[stat] > 0);
    const set = (change: Partial<ArtifactSettings>) => {
      draft.artifactSettings[slot] = { ...settings, ...change };
      drawGear();
    };
    heading(gearPanel, 236, 'Триггер · сколько своих кубов разбито');
    choices(gearPanel, 272, equipWidth, 3, ARTIFACT_TRIGGERS,
      (trigger) => `${ARTIFACT_TRIGGER_LABEL[trigger]} · ${ARTIFACT_MANA_COST[trigger]} МН`, (trigger) => settings.trigger === trigger,
      (trigger) => set({ trigger }));
    heading(gearPanel, 295, 'Тип кубов для триггера');
    choices(gearPanel, 330, equipWidth, STATS.length, available, (stat) => STAT_SHORT[stat], (stat) => settings.stat === stat, (stat) => set({ stat }));
  }

  function drawFocus() {
    focusPanel.removeAll(true);
    heading(focusPanel, 0, 'Фокус атаки');
    heading(focusPanel, 21, 'Нажми на характеристику, чтобы поставить её первой.');
    choices(focusPanel, 57, innerW - statsX, 3, draft.target, (stat) => `${draft.target.indexOf(stat) + 1}. ${STAT_LABEL[stat]}`,
      (stat) => stat === draft.target[0], (stat) => {
        draft.target = [stat, ...draft.target.filter((s) => s !== stat)];
        drawFocus();
        drawGear();
      });
  }

  const save = new Button(scene, innerW / 2, innerH - 8, 'Применить и сбросить бой', {
    width: 278, height: 43, size: 16, onClick: () => {
      modal.close();
      apply(draft);
    },
  });
  content.add([new StatAllocator(scene, statsX, 0, innerW - statsX - 8, {
    total: waran.blocks.length, initial: draft.counts, onChange: (counts) => {
      draft.counts = counts;
      save.setEnabled(totalCount(counts) === waran.blocks.length);
      drawGear();
    },
  }), save]);
  drawGear();
  drawFocus();
}
