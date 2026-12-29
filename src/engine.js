// The programs and the engine on this computer: where they are, how they are started.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { SAENGINE_IDS } from './apps.js';
import { installedFolder } from './installed.js';

/** The Hub's own engine: an entry point with two commands, `status` and `new-building`. */
export const HUB_MODULE = 'saengine.pipeline.hub';
/** The command line of an installed SAEngine. It has the same two commands with the same answers. */
const SAENGINE_MODULE = 'saengine.cli';

export const defaultPrograms = env => path.join(env.LOCALAPPDATA ?? '', 'Programs');

const present = file => existsSync(file) ? file : undefined;

/** Today's single SAEngine in `folder`: its window, its Python and its sample project. */
export function findSaengine(folder) {
	return {
		exe: present(path.join(folder, 'SAEngine.exe')),
		python: present(path.join(folder, 'resources', 'python', 'python.exe')),
		sample: present(path.join(folder, 'resources', 'app', 'resources', 'saengine', 'samples', 'Sample Frame')),
	};
}

/**
 * The engine and the sample project the Hub uses: its own in `resources`. Only a Hub run from source
 * (`packed` false) takes a missing one from the SAEngine in `saengineFolder`.
 */
export function findEngine(resources, saengineFolder, packed) {
	const python = present(path.join(resources, 'engine', 'python', 'python.exe'));
	const sample = present(path.join(resources, 'sample', 'Sample Frame'));
	const other = packed ? {} : findSaengine(saengineFolder);
	return {
		python: python ?? other.python,
		module: python ? HUB_MODULE : SAENGINE_MODULE,
		sample: sample ?? other.sample,
		from: python ? 'hub' : other.python ? 'saengine' : undefined,
	};
}

/**
 * A separate program of the suite, once it is installed: Programs\SAEngine Soil\SAEngine Soil.exe, or
 * the same file in the folder the engineer chose in its setup.
 */
export async function findProgram(programs, app, read) {
	const title = `SAEngine ${app.name}`;
	const usual = present(path.join(programs, title, `${title}.exe`));
	if (usual || !app.appIds) {
		return usual;
	}
	const folder = await installedFolder(app.appIds, read);
	return folder && present(path.join(folder, `${title}.exe`));
}

/** The folder of today's SAEngine: `folder` (the usual or the chosen one), or where its setup put it. */
export async function saengineFolder(folder, read) {
	if (findSaengine(folder).exe) {
		return folder;
	}
	const installed = await installedFolder(SAENGINE_IDS, read);
	return installed && findSaengine(installed).exe ? installed : folder;
}

/** The environment for another program: ours without what Electron, Code - OSS and the Hub put there. */
export function cleanEnv(env) {
	return Object.fromEntries(Object.entries(env).filter(([k]) => !/^(ELECTRON_|VSCODE_|CHROME_CRASHPAD|SAENGINE_HUB_|NODE_OPTIONS$|PYTHON)/i.test(k)));
}

/**
 * Starts a program that outlives the Hub: its own process group, no pipes to the Hub.
 * Rejects when Windows cannot start it, or when it ends with an error within `settle` ms.
 */
export function start(exe, args, { settle = 1500 } = {}) {
	const name = path.basename(exe, '.exe');
	return new Promise((resolve, reject) => {
		const failed = e => reject(new Error(`${name} could not be started. ${e.code === 'ENOENT' ? `${exe} is missing.` : `Windows refused to run ${exe} (${e.code ?? e.message}).`}`));
		let child;
		try {
			child = spawn(exe, args, { detached: true, stdio: 'ignore', env: cleanEnv(process.env), cwd: path.dirname(exe) });
		} catch (e) {
			// A damaged or blocked file is not an event but an exception.
			return failed(e);
		}
		child.unref();
		child.once('error', failed);
		child.once('spawn', () => {
			const timer = setTimeout(resolve, settle);
			child.once('exit', code => {
				clearTimeout(timer);
				if (code) {
					reject(new Error(`${name} closed again right after it was started (code ${code}).`));
				} else {
					// Already open: the running one has taken over the project.
					resolve();
				}
			});
		});
	});
}

const engines = new Set();

/** Ends what the engine is doing: a process left behind would keep the Hub's own files in use. */
export function stopEngines() {
	for (const child of engines) {
		child.kill();
	}
}

/** Runs one command of the engine and returns its document. */
export function runEngine({ python, module }, args, { timeout = 180_000 } = {}) {
	return new Promise((resolve, reject) => {
		const failed = e => reject(new Error(`${e.code === 'ENOENT' ? `The engine is missing (${python}).` : `Windows refused to run the engine (${python}, ${e.code ?? e.message}). It may be blocked or damaged.`} Install ${module === HUB_MODULE ? 'the Hub' : 'SAEngine'} again.`));
		let child;
		try {
			child = spawn(python, ['-I', '-m', module, ...args, '--json'], { windowsHide: true, env: cleanEnv(process.env), cwd: path.dirname(python) });
		} catch (e) {
			// A damaged or blocked file is not an event but an exception.
			return failed(e);
		}
		engines.add(child);
		const done = () => {
			clearTimeout(timer);
			engines.delete(child);
		};
		let out = '';
		let err = '';
		const timer = setTimeout(() => child.kill(), timeout);
		child.stdout.setEncoding('utf8').on('data', d => out += d);
		child.stderr.setEncoding('utf8').on('data', d => err = (err + d).slice(-4000));
		child.once('error', e => {
			done();
			failed(e);
		});
		child.once('close', (code, signal) => {
			done();
			let document;
			try {
				document = JSON.parse(out);
			} catch {
				const last = err.trim().split('\n').at(-1);
				return reject(new Error(signal ? 'The engine took too long and was stopped.' : last || `The engine ended with code ${code}.`));
			}
			// A status with failing parts still is a status: only a document with an error is one.
			return document.error ? reject(new Error(document.error)) : resolve(document);
		});
	});
}
