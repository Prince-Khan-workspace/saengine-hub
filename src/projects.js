// Finds and describes SAEngine projects on disk. Reads only.
import { createHash } from 'node:crypto';
import { cp, mkdir, readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { PARTS } from './apps.js';

/** The project at `root` ({root, name, modified}), or undefined when the folder is not one. */
export async function readProject(root) {
	try {
		const manifest = (await readdir(root)).find(f => f.toLowerCase().endsWith('.saengine'));
		if (!manifest) {
			return undefined;
		}
		const file = path.join(root, manifest);
		let name;
		try {
			name = JSON.parse((await readFile(file, 'utf8')).replace(/^\uFEFF/, '')).name;
		} catch {
			// An unreadable manifest: the file's name still tells the engineer which project it is.
		}
		if (typeof name !== 'string' || !name.trim()) {
			name = path.basename(manifest, path.extname(manifest));
		}
		const files = [file, ...Object.values(PARTS).filter(p => p[1]).map(p => path.join(root, ...p))];
		const times = await Promise.all(files.map(f => stat(f).then(s => s.mtimeMs, () => 0)));
		return { root, name, modified: Math.max(...times) };
	} catch {
		return undefined;
	}
}

/** The projects directly inside `folder`. */
export async function findProjects(folder) {
	const entries = await readdir(folder, { withFileTypes: true }).catch(() => []);
	const found = await Promise.all(entries.filter(e => e.isDirectory()).map(e => readProject(path.join(folder, e.name))));
	return found.filter(Boolean);
}

const key = root => path.resolve(root).toLowerCase();
export const sameFolder = (a, b) => key(a) === key(b);

/** Projects of `folder` and the remembered `roots`, each once, newest first. */
export async function listProjects(folder, roots) {
	const all = [...await findProjects(folder), ...(await Promise.all(roots.map(readProject))).filter(Boolean)];
	return [...new Map(all.map(p => [key(p.root), p])).values()].sort((a, b) => b.modified - a.modified);
}

/** Hidden files, and the lock and half-written files of a program that is saving: no change of the project. */
export const ignored = name => name.startsWith('.') || name.toLowerCase().endsWith('.saengine-tmp');

/** Changes whenever a file of the project does, so a kept status is known to be out of date. */
export async function projectStamp(root) {
	const hash = createHash('sha1');
	const walk = async (folder, depth) => {
		const entries = await readdir(folder, { withFileTypes: true }).catch(() => []);
		for (const e of entries.sort((a, b) => a.name < b.name ? -1 : 1)) {
			if (ignored(e.name)) {
				continue;
			}
			const full = path.join(folder, e.name);
			if (e.isDirectory()) {
				if (depth < 3) {
					await walk(full, depth + 1);
				}
			} else {
				const s = await stat(full).catch(() => undefined);
				hash.update(`${full}|${s?.mtimeMs}|${s?.size}\n`);
			}
		}
	};
	await walk(root, 0);
	return hash.digest('hex');
}

/** The file (or folder, for the exports) a part is opened at; undefined when it is not there. */
export async function partTarget(root, parts) {
	for (const part of parts) {
		const [folder, file] = PARTS[part];
		if (!file) {
			return undefined;
		}
		const target = path.join(root, folder, file);
		if (await stat(target).then(s => s.isFile(), () => false)) {
			return target;
		}
	}
	return undefined;
}

/** Copies a sample project into `parent`, under a name that is still free. Never overwrites. */
export async function copySample(sample, parent) {
	await mkdir(parent, { recursive: true });
	const base = path.basename(sample);
	for (let n = 1; ; n++) {
		const root = path.join(parent, n === 1 ? base : `${base} ${n}`);
		if (await stat(root).then(() => true, () => false)) {
			continue;
		}
		await cp(sample, root, { recursive: true, errorOnExist: true, force: false });
		return root;
	}
}

/** "3x6000, 4500" or "6 m, 5000" as spacings in mm. Throws with a message for the form. */
export function parseSpacings(text) {
	const units = { mm: 1, cm: 10, m: 1000, ft: 304.8 };
	const out = [];
	for (const item of String(text).split(/[,;]/).map(s => s.trim()).filter(Boolean)) {
		const m = /^(?:(\d+)\s*[x×*]\s*)?(\d+(?:\.\d+)?)\s*(mm|cm|m|ft)?$/i.exec(item);
		const count = Number(m?.[1] ?? 1);
		const size = Number(m?.[2]) * units[(m?.[3] ?? 'mm').toLowerCase()];
		if (!m || count < 1 || count > 200 || !(size > 0)) {
			throw new Error(`"${item}" is not a spacing. Write 3x6000, 4500 or 6 m.`);
		}
		if (size < 500) {
			throw new Error(`"${item}" is ${Math.round(size)} mm, too small for a bay. Add the unit (6 m) or write millimetres.`);
		}
		out.push(...Array(count).fill(Math.round(size * 10) / 10));
	}
	if (!out.length) {
		throw new Error('Enter at least one spacing, for example 3x6000.');
	}
	return out;
}

/** The generator's building spec for the New project form's entries (all text). */
export function buildingSpec(form) {
	const text = name => typeof form?.[name] === 'string' ? form[name].trim() : '';
	const number = (name, label) => {
		const value = Number(text(name));
		if (!(value > 0)) {
			throw new Error(`${label} must be a number above 0.`);
		}
		return value;
	};
	const spacings = (name, label) => {
		try {
			return parseSpacings(text(name));
		} catch (e) {
			throw new Error(`${label}: ${e.message}`);
		}
	};
	const name = text('name');
	if (!name) {
		throw new Error('Give the project a name.');
	}
	for (const [key, label] of [['location', 'town'], ['occupancy', 'use']]) {
		if (!text(key)) {
			throw new Error(`Choose the ${label}.`);
		}
	}
	return {
		name,
		gridsX: spacings('gridsX', 'Bays along X'),
		gridsY: spacings('gridsY', 'Bays along Y'),
		storyCount: number('storyCount', 'Storeys'),
		typicalHeight: number('typicalHeight', 'Storey height'),
		system: text('system'),
		footing: text('footing'),
		location: text('location'),
		occupancy: text('occupancy'),
	};
}
