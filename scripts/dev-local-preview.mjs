import { spawn } from 'node:child_process';

const host = '127.0.0.1';
const port = '4329';
const env = {
  ...process.env,
  PUBLIC_CONTACT_FORM_PREVIEW: '1',
  SENSHAC_LOCAL_PREVIEW: '1',
};

console.log(`Starting the no-send preview at http://${host}:${port}/`);
console.log('Cloudflare Tunnel is not started by this script; use only the coordinator-approved named tunnel and Access policy.');

const child = spawn('bun', ['run', 'dev', '--host', host, '--port', port], {
  env,
  stdio: 'inherit',
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => child.kill(signal));
}

child.on('error', (error) => {
  console.error(`Could not start Astro dev: ${error.message}`);
  process.exitCode = 1;
});
child.on('exit', (code, signal) => {
  process.exitCode = signal ? 1 : (code ?? 1);
});
