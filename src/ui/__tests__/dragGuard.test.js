import { EventEmitter } from 'node:events';
import { expect, it } from 'vitest';
import { isDragRelease, setDragging } from '../dragGuard';

it('разрешает клики после рестарта сцены до следующего кадра dragend', () => {
  const scene = { data: new Map(), events: new EventEmitter() };
  for (let run = 0; run < 2; run++) {
    setDragging(scene, true);
    expect(isDragRelease(scene)).toBe(true);
    scene.events.emit('shutdown');
    expect(isDragRelease(scene)).toBe(false);
  }
});
