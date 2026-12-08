import type { SeriesLength } from '../data/types';

export const SCENE = {
  boot: 'Boot',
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
  /** Изменить готового персонажа: тот же вид сборки, модель уже собрана его кубами. */
  editCharUid?: string;
}

/** Параметры окна «Персонажи»: открыть сразу этого персонажа (после крафта). */
export interface CharactersSceneData {
  charUid?: string;
  /** Предпросмотр в UI-ките. Куда ведёт выход из самого UI-кита. */
  previewBack?: typeof SCENE.login | typeof SCENE.menu;
}

/** «Новый противник»: боец игрока; противник берётся из серии (arenaRun.opp). */
export interface OpponentSceneData {
  charUid?: string;
  /** Предпросмотр в UI-ките с отдельным локальным состоянием. */
  previewBack?: typeof SCENE.login | typeof SCENE.menu;
  previewSeriesLength?: SeriesLength;
  previewRucksack?: boolean;
}

/** Бой: боец, противник (по seed) и seed боя. */
export interface BattleSceneData {
  /** Боец серии. Противник и зерно боя — в состоянии (arenaRun), их выдаёт сервер. */
  charUid: string;
}
