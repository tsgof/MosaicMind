import { scanRegex, type RegexSearchRequest } from './markdownRegex';

self.addEventListener('message', (event: MessageEvent<RegexSearchRequest>) => self.postMessage(scanRegex(event.data)));
