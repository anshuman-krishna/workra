import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';

// npm run demo: the api on an in-memory mongo with a seeded workspace, plus the web app.
const { WEB_PORT = '3000', API_PORT = '4000', LOG_LEVEL = 'warn' } = process.env;
const web = `http://localhost:${WEB_PORT}`;
const api = `http://localhost:${API_PORT}`;

const start = (cwd, args, env) =>
  spawn('npx', args, { cwd, env: { ...process.env, ...env }, stdio: 'inherit' });
const children = [
  start('apps/api', ['tsx', 'scripts/demo.ts', 'tsx', 'src/server.ts'], {
    PORT: API_PORT,
    WEB_ORIGIN: web,
    LOG_LEVEL,
  }),
  start('apps/web', ['next', 'dev', '--port', WEB_PORT], { NEXT_PUBLIC_API_URL: api }),
];

let running = true;
function stop() {
  running = false;
  for (const child of children) child.kill('SIGTERM');
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
// one without the other is no use.
for (const child of children) {
  child.on('exit', (code) => {
    if (running) process.exitCode = code || 1;
    stop();
  });
}

async function answers(url) {
  while (running && !(await fetch(url).then((r) => r.ok, () => false))) await sleep(300);
}
await Promise.all([answers(`${api}/api/v1/health`), answers(`${web}/login`)]);

if (running) {
  console.log(`
open ${web} and sign in as

  ines@example.com     keeps the hours
  marta@example.com    helps her with one client
  teresa@example.com   is that client

the password is demo-workspace. ctrl c stops it, and nothing is kept.
`);
}
