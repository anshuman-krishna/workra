import { expect, it } from 'vitest';
import { z } from 'zod';
import '../src/index.ts';

it('no schema tries to write code, the web app forbids it', () => {
  expect(z.config().jitless).toBe(true);
});
