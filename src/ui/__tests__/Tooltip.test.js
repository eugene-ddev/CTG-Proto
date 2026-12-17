import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import { attachTooltip } from '../Tooltip';

vi.mock('phaser', () => ({
  default: {
    GameObjects: { Events: { DESTROY: 'destroy' } },
    Scenes: { Events: { POST_UPDATE: 'postupdate', SHUTDOWN: 'shutdown' } },
  },
}));
vi.mock('../Panel', () => ({ panel: () => ({}), dottedLine: () => ({}) }));
vi.mock('../SpreadView', () => ({ createSpreadView: vi.fn() }));
vi.mock('../ItemIcon', () => ({ createItemIcon: vi.fn() }));

function setup() {
  const root = {
    visible: false,
    active: true,
    setDepth() { return this; },
    setPosition(x, y) { this.x = x; this.y = y; return this; },
    setVisible(visible) { this.visible = visible; return this; },
    add() {},
    removeAll() {},
  };
  const events = new EventEmitter();
  const scene = {
    add: { container: () => root },
    cameras: { main: { getWorldPoint: (x, y) => ({ x: x - 140, y }) } },
    scale: { width: 1560 },
    events,
    input: new EventEmitter(),
    sys: { settings: { key: 'test' } },
  };
  const pointer = { x: 100, y: 100, wasTouch: false };
  const createTarget = () => {
    const target = Object.assign(new EventEmitter(), {
      scene,
      visible: true,
      input: { enabled: true },
      parentContainer: { visible: true },
    });
    attachTooltip(target, () => ({}));
    return target;
  };
  return { root, events, pointer, createTarget };
}

describe('tooltip lifecycle', () => {
  it('hides the tooltip when the hovered item is destroyed', () => {
    const { root, pointer, createTarget } = setup();
    const item = createTarget();
    item.emit('pointerover', pointer);
    expect(root.visible).toBe(true);
    expect(root.x).toBe(-22);

    item.emit('destroy');
    expect(root.visible).toBe(false);
  });

  it('keeps another item’s tooltip when the old item is destroyed', () => {
    const { root, pointer, createTarget } = setup();
    const oldItem = createTarget();
    oldItem.emit('pointerover', pointer);
    createTarget().emit('pointerover', pointer);

    oldItem.emit('destroy');
    expect(root.visible).toBe(true);
  });

  it('hides the tooltip when the item container becomes invisible', () => {
    const { root, events, pointer, createTarget } = setup();
    const item = createTarget();
    item.emit('pointerover', pointer);
    expect(root.visible).toBe(true);

    item.parentContainer.visible = false;
    events.emit('postupdate');
    expect(root.visible).toBe(false);
  });

  it('hides the tooltip when dragging starts over the item', () => {
    const { root, pointer, createTarget } = setup();
    const item = createTarget();
    item.emit('pointerover', pointer);
    expect(root.visible).toBe(true);

    item.emit('dragstart', pointer);
    expect(root.visible).toBe(false);
  });
});
