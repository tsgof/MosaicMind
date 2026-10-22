import { computeLayout, type LayoutInput } from './layout';
self.onmessage = (event: MessageEvent<LayoutInput>) => {
  try {
    self.postMessage({ result: computeLayout(event.data) });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : '布局失败', requestId: event.data.requestId });
  }
};
