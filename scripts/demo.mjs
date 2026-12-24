import { spawn } from 'node:child_process';

// npm run demo: the api on an in-memory mongo with a seeded workspace, plus the web app.
const web = process.env.WEB_PORT ?? '3000';
const api = process.env.API_PORT ?? '4000';
const env = {
  ...process.env,
  WEB_ORIGIN: `http://localhost:${web}`,
  NEXT_PUBLIC_API_URL: `http://localhost:${api}`,
};

const children = [
  spawn('npx', ['tsx', 'scripts/demo.ts', 'tsx', 'src/server.ts'], {
    cwd: 'apps/api',
    env: { ...env, PORT: api },
    stdio: 'inherit',
  }),
  spawn('npx', ['next', 'dev', '--port', web], { cwd: 'apps/web', env, stdio: 'inherit' }),
];

const stop = () => children.forEach((child) => child.kill('SIGTERM'));
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
for (const child of children) child.on('exit', stop);
