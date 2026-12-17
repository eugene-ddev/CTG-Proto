import { expect, it } from 'vitest';
import { balancedWordWrap } from '../balancedWordWrap';

it('балансирует короткую последнюю строку без увеличения числа строк', () => {
  const label = {
    context: { measureText: (word) => ({ width: word.length }) },
    style: { wordWrapWidth: 10 },
    advancedWordWrap: (value, _context, width) => {
      const lines = [''];
      for (const word of value.split(' ')) {
        const index = lines.length - 1;
        const next = lines[index] ? lines[index] + ' ' + word : word;
        if (next.length <= width) lines[index] = next;
        else lines.push(word);
      }
      return lines.join('\n');
    },
  };
  expect(balancedWordWrap('aaaa aa aa aa', label)).toBe('aaaa aa\naa aa');
  expect(balancedWordWrap('aaaa aa', label)).toBe('aaaa aa');
});
