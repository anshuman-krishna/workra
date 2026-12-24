import type { z } from 'zod';

const FORMATS: Record<string, string> = {
  email: "this isn't an email address",
  date: "this isn't a date",
  datetime: "this isn't a date and time",
};

// for a schema with no words of its own. zod's are for whoever wrote it ("Too small: expected
// string to have >=1 characters"), these are for whoever filled in the form.
export const inWords: z.core.$ZodErrorMap = (issue) => {
  if (issue.code === 'invalid_format') return FORMATS[issue.format];
  if (issue.code !== 'too_small' && issue.code !== 'too_big') return undefined;
  const what = issue.origin === 'string' ? ' characters' : '';
  if (issue.code === 'too_big') return `at most ${issue.maximum}${what}`;
  return what && issue.minimum === 1 ? "this can't be empty" : `at least ${issue.minimum}${what}`;
};
