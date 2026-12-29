import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { watch } from 'node:fs';
import { mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, afterEach, before, test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { createWatcher } from '../src/watch.js';

let dir;
let watcher;
let seen;
before(async () => dir = await mkdtemp(path.join(os.tmpdir(), 'hub-watch-')));
after(() => rm(dir, { recursive: true, force: true }));
afterEach(() => watcher.close());

async function project(name) {
	const root = path.join(dir, name);
	await mkdir(path.join(root, '01 Soil Report'), { recursive: true });
	return root;
}
function begin(root, options) {
	seen = [];
	watcher = createWatcher(r => seen.push(r), { delay: 150, check: 100, ...options });
	watcher.watch(root);
	return wait(150);
}
async function until(done) {
	for (let i = 0; i < 100 && !done(); i++) {
		await wait(50);
	}
	assert.ok(done(), `seen: ${seen}`);
}

test('a folder given by its short name is watched too', { skip: process.platform !== 'win32' }, async () => {
	const root = await project('A long project name');
	const short = execFileSync('cmd.exe', ['/d', '/c', `for %I in ("${root}") do @echo %~sI`], { encoding: 'utf8', windowsVerbatimArguments: true }).trim();
	await begin(short);
	await writeFile(path.join(root, '01 Soil Report', 'soil-report.json'), '{}');
	await until(() => seen.length);
	assert.deepEqual(seen, [short]);
});

test('several saves in a row are told once', async () => {
	const root = await project('Tower');
	await begin(root);
	for (let i = 0; i < 5; i++) {
		await writeFile(path.join(root, '01 Soil Report', 'soil-report.json'), `{"i":${i}}`);
		await wait(30);
	}
	await until(() => seen.length);
	await wait(400);
	assert.deepEqual(seen, [root]);
});

test('files that never rest are told all the same', async () => {
	const root = await project('Busy');
	await begin(root, { longest: 400 });
	for (let i = 0; i < 20; i++) {
		await writeFile(path.join(root, 'model.json'), String(i));
		await wait(50);
	}
	assert.ok(seen.length >= 1 && seen.length <= 4, `${seen.length}`);
});

test('lock files, half-written files and hidden folders are not changes', async () => {
	const root = await project('Quiet');
	await mkdir(path.join(root, '.git'));
	await begin(root);
	await writeFile(path.join(root, 'project-store.saengine-tmp'), '{}');
	await writeFile(path.join(root, '.git', 'index'), 'x');
	await rm(path.join(root, 'project-store.saengine-tmp'));
	await wait(500);
	assert.deepEqual(seen, []);
});

test('only the last project is watched', async () => {
	const [a, b] = [await project('A'), await project('B')];
	await begin(a);
	watcher.watch(b);
	await wait(100);
	await writeFile(path.join(a, 'x.json'), '1');
	await writeFile(path.join(b, 'x.json'), '1');
	await until(() => seen.length);
	await wait(300);
	assert.deepEqual(seen, [b]);
	watcher.watch(undefined);
	await writeFile(path.join(b, 'x.json'), '2');
	await wait(400);
	assert.deepEqual(seen, [b]);
});

test('a folder that is moved away is told, and watched again when it is back', async () => {
	const root = await project('Moved');
	await begin(root);
	// Watching must not keep the engineer from renaming the folder.
	await rename(root, `${root} away`);
	await until(() => seen.length);
	await wait(300);
	seen.length = 0;
	await rename(`${root} away`, root);
	await until(() => seen.length);
	await wait(300);
	seen.length = 0;
	await writeFile(path.join(root, 'x.json'), '1');
	await until(() => seen.length);
	await rm(root, { recursive: true });
	seen.length = 0;
	await until(() => seen.length);
});

test('a deleted folder does not flood the Hub with events', async () => {
	const root = await project('Deleted');
	let events = 0;
	await begin(root, { check: 60_000, watch: (folder, options, told) => watch(folder, options, (...args) => { events++; told(...args); }) });
	await rm(root, { recursive: true });
	await until(() => seen.length);
	await wait(500);
	assert.ok(events < 100, `${events} events`);
});

test('a watcher that breaks is replaced, and closed only once', async () => {
	const root = await project('Broken');
	const made = [];
	const watch = () => {
		const handle = Object.assign(new EventEmitter(), { closed: 0, close: () => handle.closed++ });
		made.push(handle);
		return handle;
	};
	await begin(root, { watch });
	made[0].emit('error', new Error('EPERM'));
	await until(() => made.length === 2 && seen.length === 1);
	watcher.close();
	assert.deepEqual(made.map(h => h.closed), [1, 1]);
	watcher.watch(path.join(dir, 'not there'));
	await wait(300);
	assert.deepEqual(seen, [root]);
});
