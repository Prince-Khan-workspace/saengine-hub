import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { ownArguments, projectArgument } from '../src/args.js';
import { cleanEnv, findEngine, HUB_MODULE, runEngine, start } from '../src/engine.js';

let dir;
before(async () => dir = await mkdtemp(path.join(os.tmpdir(), 'hub-engine-')));
after(() => rm(dir, { recursive: true, force: true }));

async function touch(...parts) {
	const file = path.join(dir, ...parts);
	await mkdir(path.dirname(file), { recursive: true });
	await writeFile(file, '');
	return file;
}

test('the Hub uses its own engine and sample first; only from source those of SAEngine', async () => {
	const saengine = path.join(dir, 'SAEngine');
	const theirs = await touch('SAEngine', 'resources', 'python', 'python.exe');
	await touch('SAEngine', 'resources', 'app', 'resources', 'saengine', 'samples', 'Sample Frame', 'a.saengine');
	const empty = path.join(dir, 'empty');
	assert.deepEqual(findEngine(empty, saengine, true), { python: undefined, module: 'saengine.cli', sample: undefined, from: undefined });
	const borrowed = findEngine(empty, saengine, false);
	assert.deepEqual([borrowed.python, borrowed.module, borrowed.from], [theirs, 'saengine.cli', 'saengine']);
	assert.match(borrowed.sample, /Sample Frame$/);

	const mine = await touch('own', 'engine', 'python', 'python.exe');
	await touch('own', 'sample', 'Sample Frame', 'a.saengine');
	for (const packed of [true, false]) {
		const own = findEngine(path.join(dir, 'own'), saengine, packed);
		assert.deepEqual([own.python, own.module, own.from], [mine, HUB_MODULE, 'hub']);
		assert.equal(own.sample, path.join(dir, 'own', 'sample', 'Sample Frame'));
	}
});

test('another program does not inherit what Electron and the Hub need', () => {
	assert.deepEqual(cleanEnv({
		Path: 'a', LOCALAPPDATA: 'b', ELECTRON_RUN_AS_NODE: '1', Electron_No_Asar: '1', VSCODE_DEV: '1', VSCODE_IPC_HOOK: 'x', NODE_OPTIONS: 'x',
		PYTHONPATH: 'x', PYTHONHOME: 'x', CHROME_CRASHPAD_PIPE_NAME: 'x', SAENGINE_HUB_DATA: 'x',
	}), { Path: 'a', LOCALAPPDATA: 'b' });
});

test('a program that cannot be started is named', async () => {
	await assert.rejects(start(path.join(dir, 'SAEngine Soil.exe'), []), /^Error: SAEngine Soil could not be started\. .*is missing/);
	const broken = path.join(dir, 'SAEngine Codes.exe');
	await writeFile(broken, 'not a program');
	await assert.rejects(start(broken, []), /^Error: SAEngine Codes could not be started\. Windows refused/);
	await assert.rejects(start(process.execPath, ['-e', 'process.exit(3)'], { settle: 20_000 }), /closed again right after it was started \(code 3\)/);
	await start(process.execPath, ['-e', ''], { settle: 20_000 });
});

test('the engine is asked with its module, and its error is passed on', async () => {
	// Node stands in for Python: it takes -I and -m as its own switches would fail, so the message is its last line.
	await assert.rejects(runEngine({ python: process.execPath, module: HUB_MODULE }, ['status', dir]), e => e.message.length > 0);
	await assert.rejects(runEngine({ python: path.join(dir, 'none.exe'), module: HUB_MODULE }, ['status', dir]), /ENOENT/);
});

test('the project is the first argument that is not a switch', () => {
	assert.deepEqual(ownArguments(['SAEngine Hub.exe', '--remote-debugging-port=1', 'C:\\P\\Tower'], false), ['C:\\P\\Tower']);
	assert.deepEqual(ownArguments(['electron.exe', '--inspect', '.', 'C:\\P\\Tower', '--x'], true), ['C:\\P\\Tower']);
	assert.deepEqual(ownArguments(['SAEngine Hub.exe'], false), []);
});

test('a project is given as its folder or its .saengine file, also relative or with a stray quote', async () => {
	const file = await touch('Tower', 'Tower.saengine');
	const root = path.dirname(file);
	assert.equal(await projectArgument([], dir), undefined);
	assert.equal(await projectArgument([root], 'C:\\'), root);
	assert.equal(await projectArgument([file], 'C:\\'), root);
	assert.equal(await projectArgument(['Tower'], dir), root);
	assert.equal(await projectArgument([`${root}"`], 'C:\\'), root);
	assert.equal(await projectArgument([path.join(dir, 'gone')], 'C:\\'), path.join(dir, 'gone'));
});
