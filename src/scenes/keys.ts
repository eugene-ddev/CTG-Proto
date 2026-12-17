import type { SeriesLength } from '../data/types';
import type { ArenaTheme } from '../game/battleGraphics';

export const SCENE = {
  boot: 'Boot',
  environment: 'ArenaEnvironment',
  login: 'Login',
  menu: 'MainMenu',
  inventory: 'Inventory',
  blueprints: 'Blueprints',
  craft: 'Craft',
  characters: 'Characters',
  opponent: 'Opponent',
  rivals: 'Rivals',
  leaderboard: 'Leaderboard',
  battle: 'Battle',
  battleTest: 'BattleTest',
  uiKit: 'UiKit',
  models: 'Models',
  debug: 'Debug',
} as const;

export type SceneKey = (typeof SCENE)[keyof typeof SCENE];

/** Параметры, с которыми открывается сцена крафта. */
export interface CraftSceneData {
  blueprintId?: string;
  /** Боец, к которому ведёт кнопка «Назад» при сборке из окна выбора предмета. */
  pickerCharUid?: string;
  /** Изменить готового персонажа: тот же вид сборки, модель уже собрана его кубами. */
  editCharUid?: string;
}

/** Параметры окна «Персонажи»: открыть сразу этого персонажа (после крафта). */
export interface CharactersSceneData {
  charUid?: string;
  /** Явный переход из результата сборки к сравнению оружия. */
  practiceModule?: 'assembly';
  /** Предпросмотр в UI-ките. Куда ведёт выход из самого UI-кита. */
  previewBack?: typeof SCENE.login | typeof SCENE.menu;
  previewWithPanels?: boolean;
  previewTheme?: ArenaTheme;
}

/** «Новый противник»: боец игрока; противник берётся из серии (arenaRun.opp). */
export interface OpponentSceneData {
  charUid?: string;
  /** Предпросмотр в UI-ките с отдельным локальным состоянием. */
  previewBack?: typeof SCENE.login | typeof SCENE.menu;
  previewSeriesLength?: SeriesLength;
  previewRucksack?: boolean;
  previewOverview?: boolean;
  previewTheme?: ArenaTheme;
}

/** Бой: боец, противник (по seed) и seed боя. */
export interface BattleSceneData {
  /** Боец серии. Противник и зерно боя — в состоянии (arenaRun), их выдаёт сервер. */
  charUid: string;
}
