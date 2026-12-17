import type Phaser from 'phaser';
import type { ActionArgs, ActionName } from '../core/actions';
import { SCENE } from '../scenes/keys';
import type { Modal } from '../ui/Modal';
import { onboardingChoice, onboardingErrorDialog, onboardingFreePlay, onboardingSkipDialog } from '../ui/OnboardingDialogs';
import { store } from './store';
import { hasWonTutorial, practiceDestination, shouldOfferTutorial, tutorialDestination } from './onboardingRoute';
export { onboardingView } from './onboardingRoute';

type TutorialAction = Extract<ActionName, `onboarding${string}`>;
interface SceneFlow { pending: boolean; confirming: boolean; refreshOnCancel?: boolean; charUid?: string; dialog?: Modal; keyboardEnabled?: boolean }
const flows = new WeakMap<Phaser.Scene, SceneFlow>();

function flow(scene: Phaser.Scene) {
  let context = flows.get(scene);
  if (!context) {
    context = { pending: false, confirming: false };
    flows.set(scene, context);
    const current = context;
    scene.events.once('shutdown', () => {
      if (scene.input.keyboard && current.keyboardEnabled !== undefined) scene.input.keyboard.enabled = current.keyboardEnabled;
      flows.delete(scene);
    });
  }
  return context;
}

function dialog(scene: Phaser.Scene, next?: Modal) {
  const context = flow(scene);
  context.dialog?.destroy();
  context.dialog = next;
  const keyboard = scene.input.keyboard;
  if (keyboard && next && context.keyboardEnabled === undefined) {
    context.keyboardEnabled = keyboard.enabled;
    keyboard.enabled = false;
  } else if (keyboard && !next && context.keyboardEnabled !== undefined) {
    keyboard.enabled = context.keyboardEnabled;
    context.keyboardEnabled = undefined;
  }
  scene.events.emit('onboarding-dialog', !!next);
}

export function routeOnboarding(scene: Phaser.Scene) {
  if (flow(scene).confirming || !scene.scene.isActive()) return;
  if (shouldOfferTutorial(store.state) && scene.scene.key === SCENE.login) return offerOnboarding(scene);
  const { key, data } = tutorialDestination(store.state, flow(scene).charUid);
  if (key === scene.scene.key) scene.scene.restart(data);
  else scene.scene.start(key, data);
}

/** Успех разрешает вызывающему экрану продолжить. Ошибку или новую ревизию обрабатываем здесь. */
export async function requestOnboarding<K extends TutorialAction>(scene: Phaser.Scene, name: K, ...args: ActionArgs<K>): Promise<boolean> {
  const context = flow(scene);
  if (context.pending || (context.confirming && name !== 'onboardingSkip')) return false;
  context.pending = true;
  context.charUid = store.state.onboarding?.session?.charUid ?? context.charUid;
  let ok: boolean;
  try {
    ok = await store.request(name, ...args);
  } finally {
    context.pending = false;
  }
  if (flows.get(scene) !== context || !scene.scene.isActive()) return false;
  if (context.confirming && name !== 'onboardingSkip') {
    context.refreshOnCancel = true;
    skipOnboarding(scene);
    return false;
  }
  if (ok) return true;
  context.confirming = false;
  if (store.syncStatus !== 'error') {
    // При конфликте store уже принял ревизию из другой вкладки.
    routeOnboarding(scene);
    return false;
  }
  const retry = async () => {
    if (name === 'onboardingSkip') return skipOnboarding(scene);
    if (await requestOnboarding(scene, name, ...args)) routeOnboarding(scene);
  };
  dialog(scene, onboardingErrorDialog(scene, () => void retry(), () => scene.scene.start(SCENE.login), () => {
    context.refreshOnCancel = true;
    skipOnboarding(scene);
  }));
  return false;
}

export function offerOnboarding(scene: Phaser.Scene) {
  dialog(scene, onboardingChoice(scene, () => {
    void requestOnboarding(scene, 'onboardingBegin').then(ok => { if (ok) routeOnboarding(scene); });
  }, () => skipOnboarding(scene)));
}

export function skipOnboarding(scene: Phaser.Scene) {
  const context = flow(scene);
  context.confirming = true;
  const won = hasWonTutorial(store.state);
  const cancel = () => {
    if (context.pending) return;
    context.confirming = false;
    dialog(scene);
    if (scene.scene.key === SCENE.login || context.refreshOnCancel) {
      context.refreshOnCancel = false;
      routeOnboarding(scene);
    }
  };
  const confirm = async () => {
    if (context.pending) return;
    if (!await requestOnboarding(scene, 'onboardingSkip')) return;
    context.confirming = false;
    if (won) {
      if (session || practiceDestination(store.state)?.key === SCENE.battle) return routeOnboarding(scene);
      dialog(scene);
      return;
    }
    dialog(scene, onboardingFreePlay(scene,
      () => scene.scene.start(SCENE.craft, { blueprintId: 'bp-waran' }),
      () => scene.scene.start(SCENE.menu)));
  };
  const session = store.state.onboarding?.session;
  dialog(scene, onboardingSkipDialog(scene, won, () => void confirm(), cancel, !!session, !!session?.loot?.entries.length));
}

/** Обычный игровой action в практическом уроке. При временной потере сети вызывающий
 * экран сохраняет выбор и получает ответ только после повтора или явного выхода. */
export async function practiceRequest<K extends ActionName>(scene: Phaser.Scene, name: K, ...args: ActionArgs<K>): Promise<boolean> {
  const context = flow(scene);
  if (context.pending || context.confirming) return false;
  context.pending = true;
  try {
    for (;;) {
      const ok = await store.request(name, ...args);
      if (flows.get(scene) !== context || !scene.scene.isActive()) return false;
      if (context.confirming) {
        context.refreshOnCancel = true;
        return false;
      }
      if (ok) return true;
      if (store.syncStatus !== 'error') {
        routeOnboarding(scene);
        return false;
      }
      const choice = await new Promise<'retry' | 'exit' | 'skip' | 'shutdown'>(resolve => {
        const stopped = () => resolve('shutdown');
        scene.events.once('shutdown', stopped);
        const pick = (value: 'retry' | 'exit' | 'skip') => {
          scene.events.off('shutdown', stopped);
          dialog(scene);
          resolve(value);
        };
        dialog(scene, onboardingErrorDialog(scene, () => pick('retry'), () => pick('exit'), () => pick('skip')));
      });
      if (choice === 'retry') continue;
      if (choice === 'exit') scene.scene.start(SCENE.login);
      if (choice === 'skip') skipOnboarding(scene);
      return false;
    }
  } finally {
    context.pending = false;
  }
}
