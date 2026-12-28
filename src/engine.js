// The programs and the engine on this computer: where they are, how they are started.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';

export const defaultPrograms = env => path.join(env.LOCALAPPDATA ?? '', 'Programs');

/** Today's single SAEngine in `folder`: its window, its Python and its sample project. */
export function findSaengine(folder) {
	const exe = path.join(folder, 'SAEngine.exe');
	const python = path.join(folder, 'resources', 'python', 'python.exe');
	const sample = path.join(folder, 'resources', 'app', 'resources', 'saengine', 'samples', 'Sample Frame');
	return {
		folder,
		exe: existsSync(exe) ? exe : undefined,
		python: existsSync(python) ? python : undefined,
		sample: existsSync(sample) ? sample : undefined,
	};
}

/** A separate program of the suite, once it is installed: Programs\SAEngine Soil\SAEngine Soil.exe. */
export function findProgram(programs, app) {
	const title = `SAEngine ${app.name}`;
	const exe = path.join(programs, title, `${title}.exe`);
	return existsSync(exe) ? exe : undefined;
}

/** The environment for another program: ours without what Electron and Code - OSS put there. */
export function cleanEnv(env) {
	return Object.fromEntries(Object.entries(env).filter(([k]) => !/^(ELECTRON_|VSCODE_|NODE_OPTIONS$|PYTHON)/i.test(k)));
}

/** Starts a program that outlives the Hub. Rejects when Windows cannot start it. */
export function start(exe, args) {
	return new Promise((resolve, reject) => {
		const child = spawn(exe, args, { detached: true, stdio: 'ignore', env: cleanEnv(process.env), cwd: path.dirname(exe) });
		child.once('error', reject);
		child.once('spawn', () => {
			child.unref();
			resolve();
		});
	});
}

/** Runs `saengine <args> --json` and returns its document. */
export function runCli(python, args, { timeout = 180_000 } = {}) {
	return new Promise((resolve, reject) => {
		const child = spawn(python, ['-I', '-m', 'saengine.cli', ...args, '--json'], { windowsHide: true, env: cleanEnv(process.env) });
		let out = '';
		let err = '';
		const timer = setTimeout(() => child.kill(), timeout);
		child.stdout.setEncoding('utf8').on('data', d => out += d);
		child.stderr.setEncoding('utf8').on('data', d => err = (err + d).slice(-4000));
		child.once('error', e => {
			clearTimeout(timer);
			reject(e);
		});
		child.once('close', (code, signal) => {
			clearTimeout(timer);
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
