// Полноэкранный режим и пересчёт размеров при повороте телефона.
// Раскладка игры — фиксированные 1280×720, вписываются в экран (Scale.FIT); в портрете index.html просит повернуть телефон.
import type Phaser from 'phaser';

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

/** Поворот и появление/скрытие панелей браузера: размер окна меняется не сразу — пересчитать с запасом. */
export function setupViewport(game: Phaser.Game) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const refresh = () => {
    clearTimeout(timer);
    game.scale.refresh();
    timer = setTimeout(() => game.scale.refresh(), 300);
  };
  if (isTouchDevice) {
    window.addEventListener('orientationchange', refresh);
    window.visualViewport?.addEventListener('resize', refresh);
  }
  document.addEventListener('fullscreenchange', refresh);
  document.addEventListener('webkitfullscreenchange', refresh);
}
