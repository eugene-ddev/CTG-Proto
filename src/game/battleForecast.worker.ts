import { estimateWinPercent, type BattleForecastInput } from './battleForecast';

self.addEventListener('message', ({ data }: MessageEvent<BattleForecastInput>) => {
  self.postMessage(estimateWinPercent(data));
});
