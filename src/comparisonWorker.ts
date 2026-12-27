import type { ComparisonRun } from './comparisonCsv';
import { compareRuns } from './modelComparison';

// Keep the repeated paired bootstrap calculations off the browser's UI thread.
self.onmessage = (event: MessageEvent<ComparisonRun[]>) => {
  self.postMessage(compareRuns(event.data));
};
