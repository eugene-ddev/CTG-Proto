import type { PlayerState } from '../core/state';
import { battleForecastInput } from './battleForecast';
import BattleForecastWorker from './battleForecast.worker?worker&inline';
import type { Store } from './store';

export type BattleForecast = number | 'pending' | 'unavailable' | null;

const DEBOUNCE_MS = 150;

export function watchBattleForecast(store: Pick<Store, 'state' | 'subscribe'>, show: (forecast: BattleForecast) => void): () => void {
  let inputKey = '';
  let timer: ReturnType<typeof setTimeout> | undefined;
  let worker: Worker | undefined;

  const cancel = () => {
    clearTimeout(timer);
    worker?.terminate();
    worker = undefined;
  };

  const refresh = (state: PlayerState) => {
    const input = battleForecastInput(state);
    const key = JSON.stringify(input);
    if (key === inputKey) return;
    inputKey = key;
    cancel();
    if (!input) return show(null);

    show('pending');
    timer = setTimeout(() => {
      try {
        const job = new BattleForecastWorker();
        worker = job;
        const complete = (result: BattleForecast) => {
          if (worker !== job) return;
          cancel();
          show(result);
        };
        job.onmessage = ({ data }: MessageEvent<number>) => complete(data);
        job.onerror = () => complete('unavailable');
        job.onmessageerror = () => complete('unavailable');
        job.postMessage(input);
      } catch {
        cancel();
        show('unavailable');
      }
    }, DEBOUNCE_MS);
  };

  const unsubscribe = store.subscribe(refresh);
  refresh(store.state);
  return () => {
    unsubscribe();
    cancel();
  };
}
