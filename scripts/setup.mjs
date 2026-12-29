// Compiles the setup of what scripts/pack.mjs built, with a .sha256 file beside it. The setup is not signed.
import { spawnSync } from 'node:child_process';
import { readFile, stat, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sha256 } from '../src/update.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(here, '..', 'dist');
const source = path.join(dist, 'SAEngine Hub');
const { version } = JSON.parse(await readFile(path.join(source, 'resources', 'app', 'package.json'), 'utf8'));
const name = `SAEngine-Hub-x64-user-setup-${version}`;
const compiler = path.join(path.dirname(createRequire(import.meta.url).resolve('innosetup/package.json')), 'bin', 'ISCC.exe');

const { status, error } = spawnSync(compiler, ['/Qp', `/DVersion=${version}`, `/DNumbers=${version.split('-')[0]}`, `/DSource=${source}`, `/O${dist}`, `/F${name}`, path.join(here, 'hub.iss')], { stdio: 'inherit' });
if (error || status) {
	throw error ?? new Error(`The setup compiler ended with code ${status}.`);
}
const file = path.join(dist, `${name}.exe`);
const hash = await sha256(file);
await writeFile(`${file}.sha256`, `${hash} *${name}.exe\r\n`);
console.log(`${file}\n${((await stat(file)).size / 1e6).toFixed(1)} MB, sha256 ${hash}`);
