// Builds the folder the setup installs: dist/SAEngine Hub.
//   node scripts/pack.mjs [--engine <folder with python\python.exe>] [--sample <project folder>]
// Without --engine the packed Hub opens projects but cannot read their status or create one.
import electron from 'electron';
import { execFileSync } from 'node:child_process';
import { cp, mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, promisify } from 'node:util';
import rcedit from 'rcedit';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'dist', 'SAEngine Hub');
const { values } = parseArgs({ options: { engine: { type: 'string' }, sample: { type: 'string' } } });

async function need(folder, file) {
	if (!await stat(path.join(folder, file)).catch(() => undefined)) {
		throw new Error(`${file} is missing in ${folder}.`);
	}
}
if (values.engine) {
	await need(values.engine, path.join('python', 'python.exe'));
}
if (values.sample && !(await readdir(values.sample)).some(f => f.endsWith('.saengine'))) {
	throw new Error(`${values.sample} is not a SAEngine project.`);
}

await rm(out, { recursive: true, force: true });
await cp(path.dirname(electron), out, { recursive: true });
await rm(path.join(out, 'resources', 'default_app.asar'));
// The pages are in English; Chromium falls back to this one file for its own few texts.
for (const file of await readdir(path.join(out, 'locales'))) {
	if (file !== 'en-US.pak') {
		await rm(path.join(out, 'locales', file));
	}
}

// Licences: the Hub's own, Electron's and Chromium's. The font's is beside the font, the engine's in its folder.
await rename(path.join(out, 'LICENSE'), path.join(out, 'LICENSE.electron.txt'));
await need(out, 'LICENSES.chromium.html');
await cp(path.join(root, 'LICENSE'), path.join(out, 'LICENSE.txt'));

const { name, productName, version, description, license, type, main, saengineUpdate } = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
const commit = git('rev-parse', 'HEAD') + (git('status', '--porcelain') ? ' with local changes' : '');
const app = path.join(out, 'resources', 'app');
await mkdir(app);
for (const folder of ['src', 'ui', 'assets']) {
	await cp(path.join(root, folder), path.join(app, folder), { recursive: true });
}
await writeFile(path.join(app, 'package.json'), JSON.stringify({ name, productName, version, description, license, type, main, commit, saengineUpdate }, undefined, '\t'));

if (values.engine) {
	await cp(values.engine, path.join(out, 'resources', 'engine'), { recursive: true });
}
if (values.sample) {
	await cp(values.sample, path.join(out, 'resources', 'sample', 'Sample Frame'), { recursive: true });
}

const exe = path.join(out, 'SAEngine Hub.exe');
await rename(path.join(out, 'electron.exe'), exe);
await promisify(rcedit)(exe, {
	icon: path.join(root, 'assets', 'icon.ico'),
	'file-version': version.split('-')[0],
	'product-version': version,
	'version-string': {
		ProductName: productName, FileDescription: productName, CompanyName: 'SAEngine contributors',
		LegalCopyright: 'Copyright (c) SAEngine contributors. AGPL-3.0.', InternalName: productName, OriginalFilename: 'SAEngine Hub.exe',
	},
});
console.log(`${out}\nversion ${version}, commit ${commit}, engine: ${values.engine ? 'yes' : 'no'}, sample: ${values.sample ? 'yes' : 'no'}`);
