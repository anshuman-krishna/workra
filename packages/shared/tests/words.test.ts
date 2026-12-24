import { afterAll, beforeAll, expect, it } from 'vitest';
import { z } from 'zod';
import { createEventSchema, inWords, loginSchema, signupSchema } from '../src/index.ts';

beforeAll(() => {
  z.config({ customError: inWords });
});
afterAll(() => {
  z.config({ customError: undefined });
});

const said = (schema: z.ZodType, input: unknown) =>
  schema.safeParse(input).error?.issues.map((i) => `${i.path.join('.')}: ${i.message}`) ?? [];

it('says what is wrong with a form without talking like a library', () => {
  expect(said(loginSchema, { email: '', password: '' })).toEqual([
    "email: this isn't an email address",
    "password: this can't be empty",
  ]);
  expect(said(loginSchema, { email: 'a@b.pt', password: 'x'.repeat(300) })).toEqual([
    'password: at most 256 characters',
  ]);
  expect(said(createEventSchema, { title: 'launch', type: 'meeting', date: '2026-02-30' })).toEqual([
    "date: this isn't a date",
  ]);
  expect(said(z.number().min(1).max(90), 0)).toEqual([': at least 1']);
  expect(said(z.number().min(1).max(90), 91)).toEqual([': at most 90']);
});

it("leaves a schema's own words alone", () => {
  expect(said(signupSchema, { name: '', email: 'a@b.pt', password: 'short' })).toEqual([
    'name: name is required',
    'password: password must be at least 10 characters',
  ]);
});
