export const BATTLE_RESOLUTIONS = [100, 75, 50] as const;
export const CAMERA_AMPLITUDES = [100, 75, 50, 25, 0] as const;
export const ARENA_THEMES = ['dark', 'light'] as const;
export type ArenaTheme = typeof ARENA_THEMES[number];
type CameraAmplitude = typeof CAMERA_AMPLITUDES[number];

export interface BattleGraphics {
  mode: '2d' | '3d';
  arenaTheme: ArenaTheme;
  showTips: boolean;
  resolution: typeof BATTLE_RESOLUTIONS[number];
  shadows: boolean;
  antialias: boolean;
  idleSwayAmplitude: CameraAmplitude;
  hitPanAmplitude: CameraAmplitude;
}

export const DEFAULT_BATTLE_GRAPHICS: Readonly<BattleGraphics> = {
  mode: '3d',
  arenaTheme: 'light',
  showTips: true,
  resolution: 100,
  shadows: true,
  antialias: true,
  idleSwayAmplitude: 25,
  hitPanAmplitude: 25,
};

const KEY = 'ctg.battleGraphics';
let sessionSettings: Readonly<BattleGraphics> | undefined;

export function battleGraphics(): Readonly<BattleGraphics> {
  if (sessionSettings) return sessionSettings;

  const defaults = { ...DEFAULT_BATTLE_GRAPHICS };
  try {
    const storage = window.localStorage;
    if (storage.getItem('ctg.battle3d') === '0') defaults.mode = '2d';
    const saved = JSON.parse(storage.getItem(KEY) ?? 'null') as (Partial<Omit<BattleGraphics, 'hitPanAmplitude'>> & { hitPanAmplitude?: number }) | null;
    const hitPan = saved?.hitPanAmplitude === 150 ? 100 : saved?.hitPanAmplitude;
    return {
      mode: saved?.mode === '2d' || saved?.mode === '3d' ? saved.mode : defaults.mode,
      arenaTheme: ARENA_THEMES.find((theme) => theme === saved?.arenaTheme) ?? defaults.arenaTheme,
      showTips: typeof saved?.showTips === 'boolean' ? saved.showTips : defaults.showTips,
      resolution: BATTLE_RESOLUTIONS.find((resolution) => resolution === saved?.resolution) ?? defaults.resolution,
      shadows: typeof saved?.shadows === 'boolean' ? saved.shadows : defaults.shadows,
      antialias: typeof saved?.antialias === 'boolean' ? saved.antialias : defaults.antialias,
      idleSwayAmplitude: CAMERA_AMPLITUDES.find((amplitude) => amplitude === saved?.idleSwayAmplitude) ?? defaults.idleSwayAmplitude,
      hitPanAmplitude: CAMERA_AMPLITUDES.find((amplitude) => amplitude === hitPan) ?? defaults.hitPanAmplitude,
    };
  } catch {
    return defaults;
  }
}

export function saveBattleGraphics(settings: BattleGraphics) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(settings));
    sessionSettings = undefined;
  } catch {
    // При недоступном хранилище настройки действуют до перезагрузки страницы.
    sessionSettings = settings;
  }
}
