import type Phaser from 'phaser';
import { artifactSettingsOf } from '../core/character';
import type { CharacterState } from '../core/state';
import { ARTIFACT_MANA_COST } from '../data/artifacts';
import { ARTIFACT_TRIGGER_LABEL, STAT_LABEL } from '../data/labels';
import { ARTIFACT_TRIGGERS, STATS, type ArtifactSettings } from '../data/types';
import { Button } from './Button';
import { Modal } from './Modal';
import { text } from './text';
import { WOOD_COLOR } from './theme';

type Field = 'stat' | 'threshold' | 'save';
interface TriggerOptions {
  mana?: number;
  guided?: { required: ArtifactSettings; onStep: (field: Field, target: Button, panel: Modal['card']) => void };
}

/** Одна настройка триггера в ростере и на экране подготовки к бою. */
export function openArtifactTrigger(scene: Phaser.Scene, c: CharacterState, slot: number, name: string,
  onSave: (settings: ArtifactSettings) => void, { mana, guided }: TriggerOptions = {}) {
  const settings = artifactSettingsOf(c, slot);
  const available = STATS.filter(stat => c.blockStats.includes(stat));
  const modal = new Modal(scene, { title: name, width: 520, height: mana === undefined ? 308 : 370,
    closeStyle: 'parchment', closable: !guided });
  const { content, innerW: w, innerH: h } = modal.card;
  let field: Field = 'stat';
  const targets = new Map<Field, Button>();
  const manaNote = mana === undefined ? undefined : text(scene, 0, 183, '', { size: 15, wrap: w });
  if (manaNote) content.add(manaNote);
  const refresh = () => {
    const total = c.blockStats.filter(stat => stat === settings.stat).length;
    const broken = c.brokenBlocks.filter(i => c.blockStats[i] === settings.stat).length;
    const threshold = settings.trigger === 'first' ? 1 : settings.trigger === 'all' ? total : Math.ceil(total / 2);
    manaNote?.setText(`Разбито ${broken} из ${total}. Порог — ${threshold}.  Мана: ${mana} · расход: ${ARTIFACT_MANA_COST[settings.trigger]}.`);
    const target = targets.get(field);
    if (guided && target) guided.onStep(field, target, modal.card);
  };
  const options = <T extends string>(kind: 'stat' | 'threshold', y: number, title: string, values: readonly T[],
    label: (value: T) => string, selected: () => T, required: T | undefined, pick: (value: T) => void) => {
    content.add(text(scene, 0, y, title, { size: 15, color: WOOD_COLOR.inkQuiet }));
    const width = (w - 16) / 3;
    const buttons = values.map((value, i) => {
      const button = new Button(scene, width / 2 + (i % 3) * (width + 8), y + 39 + Math.floor(i / 3) * 34, label(value), {
        width, height: 32, size: 14, variant: value === selected() ? 'wood' : 'beige',
        onClick: () => {
          if (guided && (field !== kind || value !== required)) return;
          pick(value);
          buttons.forEach((b, k) => b.setVariant(values[k] === selected() ? 'wood' : 'beige'));
          if (guided) field = kind === 'stat' ? 'threshold' : 'save';
          refresh();
        },
      });
      if (value === required) targets.set(kind, button);
      return button;
    });
    content.add(buttons);
  };
  options('threshold', 0, 'Когда уничтожены свои кубы', ARTIFACT_TRIGGERS,
    value => `${ARTIFACT_TRIGGER_LABEL[value]} · ${ARTIFACT_MANA_COST[value]} МН`, () => settings.trigger,
    guided?.required.trigger, value => { settings.trigger = value; });
  options('stat', 66, 'Тип кубов для триггера', available, stat => STAT_LABEL[stat], () => settings.stat,
    guided?.required.stat, value => { settings.stat = value; });
  const save = new Button(scene, w / 2, h - 22, 'Сохранить', {
    width: 210, height: 42, onClick: () => {
      if (guided && field !== 'save') return;
      if (!guided) modal.close();
      onSave(settings);
    },
  });
  content.add(save);
  targets.set('save', save);
  refresh();
  return modal;
}
