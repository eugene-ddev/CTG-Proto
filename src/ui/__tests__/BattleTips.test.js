import { EventEmitter } from 'node:events';
import { expect, it, vi } from 'vitest';
import { arenaTipPanel } from '../BattleTips';
import { outlinedInfoIcon } from '../IconControls';
import { text } from '../text';
import { WOOD_COLOR } from '../theme';

vi.mock('../IconControls', () => ({ outlinedInfoIcon: vi.fn(() => ({ root: {}, setTone: vi.fn() })) }));
vi.mock('../UiIcon', () => ({ uiIcon: (scene) => scene.add.image(), uiIconTexture: () => 'close' }));
vi.mock('../text', () => ({ text: vi.fn((scene) => scene.add.text()) }));

function panelFixture(options, y = 0) {
  const shade = {
    clear: vi.fn().mockReturnThis(), fillStyle: vi.fn().mockReturnThis(), fillRoundedRect: vi.fn(),
  };
  const label = {
    text: '', height: 0, setOrigin: vi.fn().mockReturnThis(), setColor: vi.fn(),
    setWordWrapCallback: vi.fn().mockReturnThis(), getTextMetrics: () => ({ fontSize: 22 }),
    setText(value) {
      this.text = value;
      this.height = value.split('\n').length * 22;
    },
  };
  const icon = {
    setPosition: vi.fn().mockReturnThis(), setAlpha: vi.fn().mockReturnThis(), setTexture: vi.fn(),
  };
  const close = Object.assign(new EventEmitter(), { setInteractive: vi.fn(), disableInteractive: vi.fn() });
  const root = {
    height: 0, addAt: vi.fn(),
    setSize(width, height) { this.width = width; this.height = height; },
    setY(value) { this.y = value; },
    setVisible(value) { this.visible = value; return this; },
  };
  const scene = { add: {
    graphics: () => shade, text: () => label, image: () => icon, zone: () => close,
    container: (_x, top) => Object.assign(root, { y: top }),
  } };
  return { tip: arenaTipPanel(scene, 0, y, 'light', options), scene, shade, label, root, close };
}

it('подстраивает высоту под текст при смене подсказки и сохраняет её при смене темы', () => {
  const { tip, shade, root } = panelFixture();
  tip.show('Короткая подсказка.');
  expect(root.height).toBe(40);
  expect(shade.fillRoundedRect).toHaveBeenLastCalledWith(-195, 0, 390, 40, 8);
  tip.show('Подсказка про восстановление кубов,\nоружие и фокус атаки перед боем.');
  expect(root.height).toBe(62);
  expect(shade.fillRoundedRect).toHaveBeenLastCalledWith(-195, 0, 390, 62, 8);
  tip.setTheme('dark');
  expect(shade.fillRoundedRect).toHaveBeenLastCalledWith(-195, 0, 390, 62, 8);
  tip.show('Короткая подсказка.');
  expect(root.height).toBe(40);
  expect(shade.fillRoundedRect).toHaveBeenLastCalledWith(-195, 0, 390, 40, 8);
});

it('сохраняет нижний край при разной высоте текста', () => {
  const { tip, root } = panelFixture({ anchor: 'bottom' }, 100);
  tip.show('Короткая подсказка.');
  expect(root.y).toBe(60);
  expect(root.y + root.height).toBe(100);
  tip.show('Подсказка про восстановление кубов,\nоружие и фокус атаки перед боем.');
  expect(root.y).toBe(38);
  expect(root.y + root.height).toBe(100);
});

it('на пергаменте показывает значок слева и текст без подложки', () => {
  const { tip, scene, shade, label, root } = panelFixture({ backdrop: false });
  tip.show('Подсказка на пергаменте.');
  expect(outlinedInfoIcon).toHaveBeenLastCalledWith(scene, -177, 20, 'dark');
  expect(text).toHaveBeenLastCalledWith(scene, -159, 9, '', { size: 14, wrap: 318, align: 'left' });
  expect(label.setOrigin).toHaveBeenCalledWith(0, 0);
  expect(label.setColor).toHaveBeenLastCalledWith(WOOD_COLOR.ink);
  expect(root.visible).toBe(true);
  expect(shade.fillRoundedRect).not.toHaveBeenCalled();
});

it('после крестика смена текста на том же экране не возвращает подсказку', () => {
  const { tip, root, close } = panelFixture();
  tip.show('Первый текст.');
  expect(root.visible).toBe(true);
  const pointer = { id: 1, leftButtonDown: () => true };
  close.emit('pointerdown', pointer);
  close.emit('pointerup', pointer);
  tip.show('Следующий текст.');
  expect(root.visible).toBe(false);
  expect(close.disableInteractive).toHaveBeenCalledOnce();
});
