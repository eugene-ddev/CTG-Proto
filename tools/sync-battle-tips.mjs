import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const source = new URL('../../docs/battle-tips.md', import.meta.url);
const target = new URL('../src/ui/battleTips.json', import.meta.url);

// В отдельном checkout и Docker используется JSON, собранный из общей документации.
if (existsSync(source)) {
  const sections = {
    '## На главном экране': ['lobby'],
    '## В бою': ['battle'],
    '## При поражении': ['defeat'],
    '## При поражении или на главном экране': ['defeat', 'lobby'],
  };
  const tips = { lobby: [], battle: [], defeat: [] };
  let section;
  for (const raw of readFileSync(source, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith('#')) {
      section = sections[line];
    } else if (section && line.startsWith('- ')) {
      for (const group of section) tips[group].push(line.slice(2).trim());
    }
  }
  const json = JSON.stringify(tips, null, 2) + '\n';
  if (!existsSync(target) || readFileSync(target, 'utf8') !== json) writeFileSync(target, json);
}
