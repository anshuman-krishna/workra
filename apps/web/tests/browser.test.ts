import { expect, it } from 'vitest';
import { browserOf } from '../lib/browser';

const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit';
const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko)';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';

it.each([
  ['Chrome on macOS', `${MAC}/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36`],
  ['Safari on macOS', `${MAC}/605.1.15 (KHTML, like Gecko) Version/18.6 Safari/605.1.15`],
  ['Edge on Windows', `${WINDOWS} Chrome/141.0.0.0 Safari/537.36 Edg/141.0.0.0`],
  ['Opera on Windows', `${WINDOWS} Chrome/139.0.0.0 Safari/537.36 OPR/123.0.0.0`],
  ['Chrome on Android', 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36'],
  ['Firefox on Linux', 'Mozilla/5.0 (X11; Linux x86_64; rv:143.0) Gecko/20100101 Firefox/143.0'],
  ['Safari on iPhone', `${IPHONE} Version/18.6 Mobile/15E148 Safari/604.1`],
  ['Chrome on iPhone', `${IPHONE} CriOS/141.0.7390.41 Mobile/15E148 Safari/604.1`],
  ['a browser', 'curl/8.7.1'],
  ['unknown browser', null],
])('%s', (name, agent) => {
  expect(browserOf(agent)).toBe(name);
});
