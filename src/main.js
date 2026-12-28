import { app, BrowserWindow, dialog, ipcMain, nativeTheme, shell } from 'electron';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { appById, APPS, GROUPS, repository } from './apps.js';
import { defaultPrograms, findProgram, findSaengine, runCli, start } from './engine.js';
import { buildingSpec, copySample, listProjects, partTarget, projectStamp, readProject, sameFolder } from './projects.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const page = path.join(here, '..', 'ui', 'index.html');
const BAR = { light: { color: '#E9EDF3', symbolColor: '#0A1F3D' }, dark: { color: '#0A111C', symbolColor: '#F2F5FA' } };

app.setName('SAEngine Hub');
if (process.env.SAENGINE_HUB_DATA) {
	app.setPath('userData', path.resolve(process.env.SAENGINE_HUB_DATA));
}

let window;
let store;

// --- What the Hub remembers ----------------------------------------------------------------

const storeFile = () => path.join(app.getPath('userData'), 'hub.json');

async function loadStore() {
	let saved = {};
	try {
		saved = JSON.parse(await readFile(storeFile(), 'utf8'));
	} catch {
		// First start, or a damaged file: the defaults below.
	}
	store = {
		theme: 'system',
		projectsFolder: path.join(app.getPath('documents'), 'SAEngine Projects'),
		saengineFolder: path.join(defaultPrograms(process.env), 'SAEngine'),
		...saved,
		roots: Array.isArray(saved.roots) ? saved.roots.filter(r => typeof r === 'string') : [],
		statuses: saved.statuses && typeof saved.statuses === 'object' ? saved.statuses : {},
	};
}

let saving = Promise.resolve();
function saveStore() {
	saving = saving.catch(() => { }).then(async () => {
		await mkdir(path.dirname(storeFile()), { recursive: true });
		await writeFile(storeFile() + '.new', JSON.stringify(store, undefined, '\t'));
		await rename(storeFile() + '.new', storeFile());
	});
	return saving;
}

// --- Projects ------------------------------------------------------------------------------

const projects = () => listProjects(store.projectsFolder, store.roots);

/** Only folders the Hub lists itself are opened: the page cannot name any other. */
async function known(root) {
	const project = (await projects()).find(p => typeof root === 'string' && sameFolder(p.root, root));
	if (!project) {
		throw new Error('This project is no longer in its folder. It may have been moved or deleted.');
	}
	return project;
}

async function remember(root) {
	if (typeof root !== 'string') {
		throw new Error('The project folder is not known.');
	}
	if (!store.roots.some(r => sameFolder(r, root))) {
		store.roots.unshift(root);
	}
	store.active = root;
	await saveStore();
	return root;
}

// One status at a time: each starts the engine, which takes seconds and a lot of memory.
let queue = Promise.resolve();
const running = new Map();

async function status(root) {
	const project = await known(root);
	const { python } = findSaengine(store.saengineFolder);
	const stamp = await projectStamp(project.root);
	const kept = store.statuses[project.root];
	if (kept?.stamp === stamp) {
		return kept;
	}
	if (!python) {
		throw new Error('SAEngine was not found, so the status of the parts cannot be read.');
	}
	const id = `${project.root}|${stamp}`;
	if (!running.has(id)) {
		const job = queue.catch(() => { }).then(async () => {
			const { parts, next } = await runCli(python, ['status', project.root]);
			const found = { stamp, parts, next: next ?? null };
			store.statuses[project.root] = found;
			await saveStore();
			return found;
		});
		queue = job;
		running.set(id, job);
		job.catch(() => { }).finally(() => running.delete(id));
	}
	return running.get(id);
}

// --- The page's requests -------------------------------------------------------------------

const handlers = {
	async state() {
		const programs = defaultPrograms(process.env);
		const saengine = findSaengine(store.saengineFolder);
		const list = await projects();
		const active = list.find(p => store.active && sameFolder(p.root, store.active)) ?? list[0];
		return {
			groups: GROUPS,
			apps: APPS.map(a => ({ ...a, separate: !!findProgram(programs, a) })),
			projects: list.map(p => ({ ...p, statuses: store.statuses[p.root] })),
			active: active?.root,
			theme: store.theme,
			projectsFolder: store.projectsFolder,
			saengineFolder: store.saengineFolder,
			hasSaengine: !!saengine.exe,
			hasEngine: !!saengine.python,
			hasSample: !!saengine.sample,
			version: app.getVersion(),
		};
	},
	status,
	async openApp(id, root) {
		const suiteApp = appById(id);
		if (!suiteApp) {
			throw new Error('Unknown program.');
		}
		const project = await known(root);
		const separate = findProgram(defaultPrograms(process.env), suiteApp);
		const { exe } = findSaengine(store.saengineFolder);
		if (!separate && !exe) {
			throw new Error(`SAEngine was not found in ${store.saengineFolder}. Choose its folder in Settings.`);
		}
		await remember(project.root);
		if (separate) {
			return start(separate, [project.root]);
		}
		// Until the program is split off, today's SAEngine opens the project at the program's part.
		const target = await partTarget(project.root, suiteApp.open ? [suiteApp.open] : suiteApp.parts);
		const extra = JSON.parse(process.env.SAENGINE_HUB_APP_ARGS || '[]');
		return start(exe, [...extra, project.root, ...(target ? [target] : [])]);
	},
	async openFolder() {
		const { canceled, filePaths } = await dialog.showOpenDialog(window, { title: 'Open a SAEngine project folder', properties: ['openDirectory'], defaultPath: store.projectsFolder });
		if (canceled) {
			return undefined;
		}
		if (!await readProject(filePaths[0])) {
			throw new Error(`${path.basename(filePaths[0])} is not a SAEngine project: it has no .saengine file.`);
		}
		return remember(filePaths[0]);
	},
	async selectProject(root) {
		return remember((await known(root)).root);
	},
	async reveal(root) {
		const failed = await shell.openPath((await known(root)).root);
		if (failed) {
			throw new Error(failed);
		}
	},
	async newBuilding(form, folder) {
		const { python } = findSaengine(store.saengineFolder);
		if (!python) {
			throw new Error('SAEngine was not found. Choose its folder in Settings.');
		}
		if (typeof folder !== 'string' || !path.isAbsolute(folder)) {
			throw new Error('Choose the folder the project goes in.');
		}
		const file = path.join(os.tmpdir(), `saengine-hub-${randomUUID()}.json`);
		try {
			await writeFile(file, JSON.stringify(buildingSpec(form)));
			const { newBuilding } = await runCli(python, ['new-building', file, folder]);
			await remember(newBuilding.root);
			return { root: newBuilding.root, notes: newBuilding.notes };
		} finally {
			await rm(file, { force: true });
		}
	},
	async newSample() {
		const { sample } = findSaengine(store.saengineFolder);
		if (!sample) {
			throw new Error('The sample project was not found in SAEngine.');
		}
		return remember(await copySample(sample, store.projectsFolder));
	},
	async pickFolder(title, from) {
		const { canceled, filePaths } = await dialog.showOpenDialog(window, { title: String(title), properties: ['openDirectory', 'createDirectory'], defaultPath: typeof from === 'string' ? from : undefined });
		return canceled ? undefined : filePaths[0];
	},
	async setSetting(name, value) {
		if (name === 'theme' && ['system', 'light', 'dark'].includes(value)) {
			store.theme = value;
			nativeTheme.themeSource = value;
		} else if (['projectsFolder', 'saengineFolder'].includes(name) && typeof value === 'string' && path.isAbsolute(value)) {
			if (name === 'saengineFolder' && !findSaengine(value).exe) {
				throw new Error(`There is no SAEngine.exe in ${value}.`);
			}
			store[name] = value;
		} else {
			throw new Error('This setting cannot be saved.');
		}
		await saveStore();
	},
	async repository(id) {
		const suiteApp = appById(id);
		if (suiteApp) {
			await shell.openExternal(repository(suiteApp));
		}
	},
};

for (const [name, handler] of Object.entries(handlers)) {
	ipcMain.handle(name, async (event, ...args) => {
		if (event.senderFrame?.url !== pathToFileURL(page).href) {
			return { error: 'Refused.' };
		}
		try {
			return { value: await handler(...args) };
		} catch (e) {
			return { error: e instanceof Error ? e.message : String(e) };
		}
	});
}

// --- The window ----------------------------------------------------------------------------

const bar = () => ({ ...BAR[nativeTheme.shouldUseDarkColors ? 'dark' : 'light'], height: 38 });

async function open() {
	await loadStore();
	nativeTheme.themeSource = store.theme;
	window = new BrowserWindow({
		width: 1180, height: 800, minWidth: 760, minHeight: 520, show: false,
		title: 'SAEngine Hub',
		icon: path.join(here, '..', 'assets', 'icon.ico'),
		backgroundColor: nativeTheme.shouldUseDarkColors ? '#0E1623' : '#F5F7FA',
		titleBarStyle: 'hidden', titleBarOverlay: bar(),
		webPreferences: { preload: path.join(here, 'preload.cjs'), sandbox: true, contextIsolation: true },
	});
	window.removeMenu();
	window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
	window.webContents.on('will-navigate', e => e.preventDefault());
	window.on('focus', () => window.webContents.send('focus'));
	window.once('ready-to-show', () => window.show());
	nativeTheme.on('updated', () => window?.setTitleBarOverlay(bar()));
	window.on('closed', () => window = undefined);
	await window.loadFile(page);
}

if (app.requestSingleInstanceLock()) {
	app.on('second-instance', () => {
		if (window?.isMinimized()) {
			window.restore();
		}
		window?.focus();
	});
	app.on('window-all-closed', () => app.quit());
	// Not awaited: Electron is only ready once this module has finished loading.
	app.whenReady().then(open);
} else {
	app.quit();
}
