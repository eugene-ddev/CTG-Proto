export const BATTLE_RESOLUTIONS = [100, 75, 50] as const;

export interface BattleGraphics {
  mode: '2d' | '3d';
  resolution: typeof BATTLE_RESOLUTIONS[number];
  shadows: boolean;
  antialias: boolean;
}

export const DEFAULT_BATTLE_GRAPHICS: Readonly<BattleGraphics> = {
  mode: '3d',
  resolution: 100,
  shadows: true,
  antialias: true,
};

const KEY = 'ctg.battleGraphics';
let sessionSettings: Readonly<BattleGraphics> | undefined;

export function battleGraphics(): Readonly<BattleGraphics> {
  if (sessionSettings) return sessionSettings;

  const defaults = { ...DEFAULT_BATTLE_GRAPHICS };
  try {
    const storage = window.localStorage;
    if (storage.getItem('ctg.battle3d') === '0') defaults.mode = '2d';
    const saved = JSON.parse(storage.getItem(KEY) ?? 'null') as Partial<BattleGraphics> | null;
    return {
      mode: saved?.mode === '2d' || saved?.mode === '3d' ? saved.mode : defaults.mode,
      resolution: BATTLE_RESOLUTIONS.find((resolution) => resolution === saved?.resolution) ?? defaults.resolution,
      shadows: typeof saved?.shadows === 'boolean' ? saved.shadows : defaults.shadows,
      antialias: typeof saved?.antialias === 'boolean' ? saved.antialias : defaults.antialias,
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
