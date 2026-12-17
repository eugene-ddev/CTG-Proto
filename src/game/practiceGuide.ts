import type Phaser from 'phaser';
import { tutorialGuide, type TutorialTarget } from '../ui/TutorialGuide';
import { practiceRequest, skipOnboarding } from './onboardingFlow';
import { store } from './store';

export { practiceRequest };
type Module = 'inventory' | 'blueprints' | 'craft' | 'assembly';
interface GuideStep {
  message: string;
  targets: () => readonly TutorialTarget[];
}
interface Options extends GuideStep {
  panels?: (GuideStep & { id: string })[];
  onNext?: () => void;
  nextLabel?: string;
  passive?: boolean;
}

export function practiceGuide(scene: Phaser.Scene, module: Module, options: Options) {
  let visible: ReturnType<typeof tutorialGuide> | undefined;
  let step: string | undefined;
  const refresh = () => {
    const profile = store.state.onboarding;
    const active = profile?.hintsEnabled && !profile.session && profile.modules.battle === 'completed'
      && (profile.modules[module] === 'pending' || profile.modules[module] === 'inProgress');
    const panel = active && options.panels?.find(p => !profile.seenPanels.includes(p.id) && p.targets().length);
    const next = active ? (panel ? panel.id : '') : undefined;
    if (next === step) return;
    step = next;
    visible?.destroy();
    visible = undefined;
    if (!active) return;
    visible = tutorialGuide(scene, {
      message: panel ? panel.message : options.message,
      targets: panel ? () => panel.targets().map(r => ({ ...r, interactive: false })) : options.targets,
      onNext: panel ? () => { void practiceRequest(scene, 'onboardingSeenPanel', panel.id); } : options.onNext,
      nextLabel: panel ? 'Далее' : options.nextLabel,
      passive: !panel && options.passive,
      onMute: () => { void practiceRequest(scene, 'onboardingHints', false); },
      onSkip: () => skipOnboarding(scene),
    });
  };
  const unsubscribe = store.subscribe(refresh);
  const destroy = () => {
    unsubscribe();
    visible?.destroy();
    visible = undefined;
    scene.events.off('shutdown', destroy);
  };
  scene.events.once('shutdown', destroy);
  refresh();
  return { destroy };
}
