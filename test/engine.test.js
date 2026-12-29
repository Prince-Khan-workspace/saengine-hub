import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { ownArguments, projectArgument } from '../src/args.js';
import { APPS, SAENGINE_IDS } from '../src/apps.js';
import { cleanEnv, findEngine, findProgram, HUB_MODULE, runEngine, saengineFolder, start, stopEngines } from '../src/engine.js';
import { installedFolder, textValue } from '../src/installed.js';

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

const soil = APPS.find(a => a.id === 'soil');
/** What reg.exe exports for a program installed in `folder`. */
const entry = folder => `\uFEFFWindows Registry Editor Version 5.00\r\n\r\n[HKEY_CURRENT_USER\\Software]\r\n"DisplayName"="SAEngine \\"Soil\\""\r\n"InstallLocation"="${folder.replaceAll('\\', '\\\\')}\\\\"\r\n"NoModify"=dword:00000001\r\n`;
/** A registry with the given keys, which remembers what it was asked. */
function registry(entries) {
	const asked = [];
	return { asked, read: async key => (asked.push(key), entries[/\{(.*)\}_is1$/.exec(key)?.[1]]) };
}

test('a value is read from an exported key, with its quotes, backslashes and letters', () => {
	const text = entry('D:\\প্রকল্প\\SAEngine Soil');
	assert.equal(textValue(text, 'InstallLocation'), 'D:\\প্রকল্প\\SAEngine Soil\\');
	assert.equal(textValue(text, 'DisplayName'), 'SAEngine "Soil"');
	assert.equal(textValue(text, 'NoModify'), undefined);
	assert.equal(textValue(text, 'Other'), undefined);
});

test('a program is found in its usual folder without asking Windows, else in the folder its setup used', async () => {
	const programs = path.join(dir, 'Programs');
	const custom = path.join(dir, 'My tools', 'Soil here');
	const { asked, read } = registry({ [soil.appIds[0]]: entry(custom) });
	assert.equal(await findProgram(programs, soil, read), undefined, 'an entry whose program is gone');
	const theirs = await touch('My tools', 'Soil here', 'SAEngine Soil.exe');
	assert.equal(await findProgram(programs, soil, read), theirs);
	assert.match(asked[0], /^HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\\{55FA7B58-BF00-492E-AD22-919C4A10F903\}_is1$/);
	asked.length = 0;
	const usual = await touch('Programs', 'SAEngine Soil', 'SAEngine Soil.exe');
	assert.equal(await findProgram(programs, soil, read), usual);
	assert.equal(await findProgram(programs, APPS.find(a => a.id === 'fem'), read), undefined);
	assert.deepEqual(asked, [], 'neither the usual folder nor a program without a setup needs Windows');
});

test('no entry, an empty one or a relative folder finds nothing', async () => {
	for (const text of [undefined, '', '"InstallLocation"=""', '"InstallLocation"="Soil"']) {
		assert.equal(await installedFolder(['A', 'B'], async () => text), undefined);
	}
	assert.equal(await installedFolder(['A'], async () => '"Inno Setup: App Path"="D:\\\\Soil"'), 'D:\\Soil');
	// The real reader, with an id nothing has.
	assert.equal(await installedFolder(['00000000-0000-0000-0000-000000000000']), undefined);
});

test('SAEngine is the one in the settings, else the one Windows lists', async () => {
	await touch('Chosen', 'SAEngine.exe');
	await touch('Listed', 'SAEngine.exe');
	const [chosen, listed, none] = ['Chosen', 'Listed', 'None'].map(n => path.join(dir, n));
	const { asked, read } = registry({ [SAENGINE_IDS[0]]: entry(listed) });
	assert.equal(await saengineFolder(chosen, read), chosen);
	assert.deepEqual(asked, []);
	assert.equal(path.resolve(await saengineFolder(none, read)), listed);
	assert.equal(await saengineFolder(none, async () => entry(none)), none);
});

test('a reading of the engine can be stopped', async () => {
	// Windows' command prompt stands in for Python: it ignores the switches and waits for input that never comes.
	const work = runEngine({ python: process.env.ComSpec, module: HUB_MODULE }, []);
	const outcome = assert.rejects(work, /was stopped/);
	const early = await Promise.race([work.then(() => 'ended', () => 'ended'), new Promise(resolve => setTimeout(resolve, 500, 'running'))]);
	assert.equal(early, 'running');
	stopEngines();
	await outcome;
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
});

test('an engine that is missing, damaged or blocked is told in words, with what to do', async () => {
	await assert.rejects(runEngine({ python: path.join(dir, 'none.exe'), module: HUB_MODULE }, ['status', dir]), /^Error: The engine is missing \(.*none\.exe\)\. Install the Hub again\.$/);
	const python = path.join(dir, 'python.exe');
	await writeFile(python, 'not a program');
	await assert.rejects(runEngine({ python, module: HUB_MODULE }, ['status', dir]), /^Error: Windows refused to run the engine \(.*python\.exe, .+\)\. It may be blocked or damaged\. Install the Hub again\.$/);
	await assert.rejects(runEngine({ python, module: 'saengine.cli' }, ['status', dir]), /Install SAEngine again\.$/);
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
