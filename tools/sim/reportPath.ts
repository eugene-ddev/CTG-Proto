import { existsSync } from 'node:fs';

const workspace = new URL('../../../docs/simulation/', import.meta.url);

export function simulationReportPath(filename: string): URL {
  return new URL(filename, existsSync(workspace) ? workspace : import.meta.url);
}
