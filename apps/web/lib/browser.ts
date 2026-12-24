// in this order, since most browsers claim to be several others as well.
const BROWSERS = [
  ['Edg', 'Edge'],
  ['OPR/', 'Opera'],
  ['Firefox/', 'Firefox'],
  ['FxiOS/', 'Firefox'],
  ['CriOS/', 'Chrome'],
  ['Chrome/', 'Chrome'],
  ['Safari/', 'Safari'],
];
const SYSTEMS = [
  ['iPhone', 'iPhone'],
  ['iPad', 'iPad'],
  ['Android', 'Android'],
  ['Windows', 'Windows'],
  ['Mac OS X', 'macOS'],
  ['Linux', 'Linux'],
];

const nameIn = (agent: string, names: string[][]) => names.find(([mark]) => agent.includes(mark))?.[1];

// good enough to tell a phone from a laptop in a list of two or three.
export function browserOf(agent: string | null): string {
  if (!agent) return 'unknown browser';
  const system = nameIn(agent, SYSTEMS);
  return (nameIn(agent, BROWSERS) ?? 'a browser') + (system ? ` on ${system}` : '');
}
