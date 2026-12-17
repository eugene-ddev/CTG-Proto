import { CUBES, cubeEntries, type CubeAmounts } from '../data/cubes';
import type { TooltipContent } from './Tooltip';

export function recipeRows(recipe: CubeAmounts): NonNullable<TooltipContent['rows']> {
  return cubeEntries(recipe).map(([type, count]) => [CUBES[type].name, String(count), undefined, CUBES[type]]);
}
