import Phaser from 'phaser';
import { ITEMS, itemModel, outOfRotation } from '../data/catalog';
import type { ItemModel, Vec3 } from '../data/types';
import { SLOT_SCALE } from '../render/anim';
import { Button } from './Button';
import { modelInputNumber, type ModelSlot } from './modelDraft';
import { Stepper } from './Stepper';
import { TextField } from './TextField';
import { text } from './text';
import type { ContentSurface } from './theme';

const SAMPLE_ITEMS = {
  Hand: ITEMS.filter((item) => item.kind === 'weapon' && !outOfRotation(item.id)),
  Artifact: ITEMS.filter((item) => item.kind === 'artifact' && !outOfRotation(item.id)),
};
const INPUT_HINT = 'Enter или клик вне поля применяет значение.';

interface ModelSlotEditorOpts {
  width: number;
  surface: ContentSurface;
  onChange: (slots: ModelSlot[]) => boolean;
  onPreview: () => void;
  onExport: () => void;
}

/** Локальные точки модели и образец снаряжения в выбранной точке. */
export class ModelSlotEditor extends Phaser.GameObjects.Container {
  private slots: ModelSlot[] = [];
  private index = 0;
  private sample = 0;
  private readonly point: Stepper;
  private readonly item: Stepper;
  private readonly fields: Phaser.GameObjects.Container;
  private readonly coords: TextField[];
  private readonly scaleField: TextField;
  private readonly hint: Phaser.GameObjects.Text;
  private readonly removeButton: Button;
  private readonly download: Button;

  constructor(scene: Phaser.Scene, private readonly opts: ModelSlotEditorOpts) {
    super(scene, 0, 0);
    const { width: w, surface } = opts;
    const half = (w - 8) / 2;
    const label = (x: number, y: number, content: string) => text(scene, x, y, content, { surface, size: 14, weight: 700 });
    const button = (x: number, y: number, width: number, caption: string, onClick: () => void) =>
      new Button(scene, x, y, caption, { width, height: 36, variant: 'beige', onClick });
    const stepperStyle = { surface: 'parchment' as const, size: 14, weight: 700 };

    this.point = new Stepper(scene, w / 2, 45, w, 38, (step) => {
      this.index += step;
      this.sample = 0;
      this.refresh();
      opts.onPreview();
    }, stepperStyle);
    this.fields = scene.add.container(0, 0);
    const col = (w - 16) / 3;
    this.coords = ([0, 1, 2] as const).map((axis) => {
      const x = axis * (col + 8);
      const field = new TextField(scene, x, 94, {
        width: col, height: 38, placeholder: 'XYZ'[axis], maxLength: 14,
        onBlur: (value) => this.changeNumber(field, value, axis),
      });
      this.fields.add([label(x + 4, 74, 'XYZ'[axis]), field]);
      return field;
    });
    this.scaleField = new TextField(scene, w - 112, 142, {
      width: 112, height: 38, placeholder: 'Масштаб', maxLength: 14,
      onBlur: (value) => this.changeNumber(this.scaleField, value),
    });
    this.item = new Stepper(scene, w / 2, 225, w, 38, (step) => {
      this.sample += step;
      this.refreshSample();
      opts.onPreview();
    }, stepperStyle);
    this.fields.add([label(4, 151, 'Масштаб'), this.scaleField, label(4, 186, 'Предпросмотр'), this.item]);

    this.hint = text(scene, 0, 252, '', { surface, size: 13, wrap: w });
    this.removeButton = button(w - half / 2, 350, half, 'Удалить точку', () => this.removeSlot());
    this.download = button(w / 2, 394, w, 'Скачать JSON', opts.onExport);
    this.add([
      label(0, 0, 'Точки снаряжения'), this.point, this.fields, this.hint,
      button(half / 2, 308, half, '+ Левая рука', () => this.addSlot('Hand', true)),
      button(w - half / 2, 308, half, '+ Правая рука', () => this.addSlot('Hand', false)),
      button(half / 2, 350, half, '+ Артефакт', () => this.addSlot('Artifact', false)),
      this.removeButton, this.download,
    ]);
    scene.add.existing(this);
    this.refresh();
  }

  setSlots(slots: ModelSlot[], exportable: boolean) {
    this.slots = slots;
    this.index = 0;
    this.sample = 0;
    this.download.setEnabled(exportable);
    this.refresh();
  }

  get preview(): { slots: ModelSlot[]; equipped: Array<ItemModel | null>; selectedSlot: number } {
    const sample = this.sampleItem();
    return {
      slots: this.slots,
      equipped: this.slots.map((_, index) => index === this.index ? itemModel(sample?.id) : null),
      selectedSlot: this.index,
    };
  }

  private sampleItem() {
    const slot = this.slots[this.index];
    return slot && SAMPLE_ITEMS[slot.type][this.sample];
  }

  private refreshSample() {
    const slot = this.slots[this.index];
    if (!slot) return;
    this.item.setCaption(this.sampleItem()?.name ?? 'Без предмета')
      .setArrowsEnabled(this.sample >= 0, this.sample < SAMPLE_ITEMS[slot.type].length - 1);
  }

  private refresh() {
    const slot = this.slots[this.index];
    this.fields.setVisible(!!slot);
    this.removeButton.setEnabled(!!slot);
    this.point.setArrowsEnabled(this.index > 0, this.index + 1 < this.slots.length);
    if (slot) {
      const name = slot.type === 'Artifact' ? 'Артефакт' : slot.isLeftHand ? 'Левая рука' : 'Правая рука';
      this.point.setCaption(`${name} · ${this.index + 1}/${this.slots.length}`);
      this.coords.forEach((field, axis) => field.setValue(String(slot.pos[axis])));
      this.scaleField.setValue(String(slot.scale ?? SLOT_SCALE));
      this.refreshSample();
      this.hint.setText(INPUT_HINT);
    } else {
      this.point.setCaption('Нет точек');
      this.hint.setText('Добавь точку для оружия или артефакта.');
    }
  }

  private changeNumber(field: TextField, value: string, axis?: 0 | 1 | 2) {
    const slot = this.slots[this.index];
    if (!slot) return;
    const number = modelInputNumber(value);
    if (number === undefined || (axis === undefined && number <= 0)) {
      this.hint.setText(axis === undefined ? 'Введи масштаб больше нуля.' : 'Введи число для координаты.');
      return;
    }
    const previous = axis === undefined ? slot.scale ?? SLOT_SCALE : slot.pos[axis];
    field.setValue(String(number));
    if (number === previous) {
      this.hint.setText(INPUT_HINT);
      return;
    }
    const pos: Vec3 = [...slot.pos];
    if (axis !== undefined) pos[axis] = number;
    const changed = axis === undefined ? { ...slot, scale: number } : { ...slot, pos };
    this.commit(this.slots.map((entry, index) => index === this.index ? changed : entry));
  }

  private addSlot(type: ModelSlot['type'], isLeftHand: boolean) {
    this.index = this.slots.length;
    this.sample = 0;
    this.commit([...this.slots, { type, isLeftHand, pos: [0, 0, 0], scale: SLOT_SCALE }], true);
  }

  private removeSlot() {
    const slots = this.slots.filter((_, index) => index !== this.index);
    this.index = Math.min(this.index, Math.max(0, slots.length - 1));
    this.sample = 0;
    this.commit(slots, true);
  }

  private commit(slots: ModelSlot[], refresh = false) {
    this.slots = slots;
    if (refresh) this.refresh();
    this.hint.setText(this.opts.onChange(slots) ? 'Точки обновлены.' : 'Браузер не сохранил черновик. Скачай JSON.');
    this.opts.onPreview();
  }
}
