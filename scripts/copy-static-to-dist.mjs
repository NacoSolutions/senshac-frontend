import { cp, mkdir, readdir } from 'node:fs/promises';
import path from 'node:path';

const source = process.cwd();
const destination = path.join(source, 'dist');
const excluded = new Set(['.git', '.devenv', '.direnv', 'dist', 'node_modules']);

await mkdir(destination, { recursive: true });

for (const entry of await readdir(source, { withFileTypes: true })) {
  if (excluded.has(entry.name) || entry.name.startsWith('.')) continue;
  if (entry.isDirectory() && ['src', 'tests', 'scripts', 'functions'].includes(entry.name)) continue;
  if (entry.isFile() && ['package.json', 'package-lock.json', 'bun.lock'].includes(entry.name)) continue;
  await cp(path.join(source, entry.name), path.join(destination, entry.name), { recursive: true, force: true });
}
