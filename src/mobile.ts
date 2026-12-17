// Полноэкранный режим и адаптация кадра к размеру окна.
import type Phaser from 'phaser';
import { GAME_H, GAME_W } from './ui/theme';

/** Основной ввод — палец (телефон, планшет). */
const isTouchDevice = typeof window !== 'undefined' && (
  window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0
);

type OrientationLock = ScreenOrientation & { lock?: (o: 'landscape') => Promise<void> };
type WebKitDocument = Document & {
  webkitFullscreenEnabled?: boolean;
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => void | Promise<void>;
};
type WebKitElement = HTMLElement & { webkitRequestFullscreen?: () => void | Promise<void> };

function fullscreenApi() {
  const doc = document as WebKitDocument;
  const root = doc.documentElement as WebKitElement;
  if (doc.fullscreenEnabled && typeof root.requestFullscreen === 'function') return 'standard';
  if (doc.webkitFullscreenEnabled && typeof root.webkitRequestFullscreen === 'function') return 'webkit';
  return null;
}

export function isFullscreen() {
  return !!(document.fullscreenElement || (document as WebKitDocument).webkitFullscreenElement);
}

/** На тачскрине кнопка также подсказывает, как открыть игру без панелей браузера. */
export function showFullscreenControl() {
  if (isFullscreen()) return true;
  const installed = window.matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return !installed && (isTouchDevice || fullscreenApi() !== null);
}

/** Войти / выйти по кнопке «На весь экран». На телефоне по возможности фиксируем горизонтальную ориентацию. */
export async function toggleFullscreen(): Promise<boolean> {
  const doc = document as WebKitDocument;
  const root = doc.documentElement as WebKitElement;
  try {
    if (doc.fullscreenElement) {
      await doc.exitFullscreen();
      return true;
    }
    if (doc.webkitFullscreenElement && doc.webkitExitFullscreen) {
      await doc.webkitExitFullscreen();
      return true;
    }
    const api = fullscreenApi();
    if (api === 'standard') await root.requestFullscreen({ navigationUI: 'hide' });
    else if (api === 'webkit') await root.webkitRequestFullscreen!();
    else return false;
  } catch {
    return false;
  }
  if (isTouchDevice) {
    try {
      await (screen.orientation as OrientationLock | undefined)?.lock?.('landscape');
    } catch {
      // Полноэкранный режим уже включён, фиксировать ориентацию браузер может запретить.
    }
  }
  return true;
}

export function fullscreenHelp() {
  const appleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent)
    || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1);
  if (appleMobile) return 'Открой игру в Safari. Выбери «Поделиться» → «На экран “Домой”» и запусти игру с иконки.';
  return 'Открой игру в отдельной вкладке браузера и снова нажми кнопку «На весь экран».';
}

/** Подстраивает кадр при изменении размеров окна и переходе в полноэкранный режим. */
export function setupViewport(game: Phaser.Game) {
  const app = document.getElementById('app')!;
  const fit = () => {
    const bounds = app.getBoundingClientRect();
    if (bounds.width === 0 || bounds.height === 0) return;
    // Scale.FIT масштабирует обе оси одинаково. Дополнительная ширина открывает больше сцены.
    const width = Math.max(GAME_W, Math.ceil(GAME_H * bounds.width / bounds.height));
    game.scale.getParentBounds();
    if (width !== game.scale.width) game.scale.setGameSize(width, GAME_H);
    else game.scale.refresh();
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const refresh = () => {
    clearTimeout(timer);
    fit();
    timer = setTimeout(fit, 300);
  };
  const observer = new ResizeObserver(fit);
  game.events.once('ready', () => {
    observer.observe(app);
    document.addEventListener('fullscreenchange', refresh);
    document.addEventListener('webkitfullscreenchange', refresh);
    fit();
  });
  game.events.once('destroy', () => {
    clearTimeout(timer);
    observer.disconnect();
    document.removeEventListener('fullscreenchange', refresh);
    document.removeEventListener('webkitfullscreenchange', refresh);
  });
}
