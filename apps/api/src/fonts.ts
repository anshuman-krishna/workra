import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// this file sits one level below the package root, and so does the bundled server, so the
// same relative path works in both.
const font = (name: string) =>
  readFileSync(fileURLToPath(new URL(`../assets/fonts/${name}.ttf`, import.meta.url)));

export const fonts = {
  heading: font('Besley-SemiBold'),
  body: font('LibreFranklin-Regular'),
  strong: font('LibreFranklin-SemiBold'),
  // greek and devanagari, which the two above don't have.
  fallback: font('NotoSans-Regular'),
};
