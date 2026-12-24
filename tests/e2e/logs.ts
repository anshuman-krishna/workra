import { readFileSync } from 'node:fs';

// runs last. an error in a server's log is a failure, even when every page looked fine.
export default () => {
  const { E2E_LOGS } = process.env;
  if (!E2E_LOGS) return;
  const lines = ['api', 'web'].flatMap((name) => readFileSync(`${E2E_LOGS}-${name}.log`, 'utf8').split('\n'));
  // pino writes 50 for an error and 60 for a fatal one. everything else is a crash or next.
  const errors = lines.filter((l) => (l.startsWith('{') ? /"level":[56]0/.test(l) : /error|⨯|unhandled/i.test(l)));
  if (errors.length) throw new Error(`the servers logged ${errors.length} errors:\n${errors.slice(0, 20).join('\n')}`);
};
