import { app, BrowserWindow, dialog, ipcMain, nativeTheme, net, shell } from 'electron';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { appById, APPS, GROUPS, repository } from './apps.js';
import { ownArguments, projectArgument } from './args.js';
import { defaultPrograms, findEngine, findProgram, findSaengine, runEngine, saengineFolder, start, stopEngines } from './engine.js';
import { buildingSpec, copySample, listProjects, partTarget, projectStamp, readProject, sameFolder } from './projects.js';
import { checkForUpdate, clearUpdates, downloadUpdate, sha256 } from './update.js';
import { createWatcher } from './watch.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const page = path.join(here, '..', 'ui', 'index.html');
// The Hub's own engine and sample: beside the packed app, or in the source folder when put there.
const resources = app.isPackaged ? process.resourcesPath : path.join(here, '..', 'resources');
const BAR = { light: { color: '#E9EDF3', symbolColor: '#0A1F3D' }, dark: { color: '#0A111C', symbolColor: '#F2F5FA' } };

const HUB_SOURCE = 'https://github.com/Prince-Khan-workspace/saengine-hub';

app.setName('SAEngine Hub');
// The same id as on the Start menu shortcut, so that Windows keeps one taskbar button for both.
app.setAppUserModelId('SAEngine.Hub');
if (process.env.SAENGINE_HUB_DATA) {
	app.setPath('userData', path.resolve(process.env.SAENGINE_HUB_DATA));
}

let window;
let store;
/** Something the page tells once, the next time it asks for the state. */
let message;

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
		notes: saved.notes && typeof saved.notes === 'object' ? saved.notes : {},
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

/** The SAEngine folder in use: the one in the settings, or where Windows says it was installed. */
const usedSaengine = () => saengineFolder(store.saengineFolder);
const engine = async () => findEngine(resources, await usedSaengine(), app.isPackaged);
const NO_ENGINE = app.isPackaged ? 'This copy of the Hub has no engine. Install the Hub again.' : 'No engine was found: neither the Hub\'s own nor that of an installed SAEngine.';

// One status at a time: each starts the engine, which takes seconds and a lot of memory.
let queue = Promise.resolve();
/** Pending while a new project is being written. */
let creating;
const running = new Map();

async function status(root) {
	const project = await known(root);
	const stamp = await projectStamp(project.root);
	const kept = store.statuses[project.root];
	if (kept?.stamp === stamp) {
		return kept;
	}
	const found = await engine();
	if (!found.python) {
		throw new Error(NO_ENGINE);
	}
	const id = `${project.root}|${stamp}`;
	if (!running.has(id)) {
		const job = queue.catch(() => { }).then(async () => {
			const { parts, next } = await runEngine(found, ['status', project.root]);
			store.statuses[project.root] = { stamp, parts, next: next ?? null };
			await saveStore();
			return store.statuses[project.root];
		});
		queue = job;
		running.set(id, job);
		job.catch(() => { }).finally(() => running.delete(id));
	}
	return running.get(id);
}

// Another program saves while the Hub is open: the page asks for the status again.
const watcher = createWatcher(root => tell('changed', root));

/** Sends the page an event, when there is a page. */
function tell(event, value) {
	window?.webContents.send(event, value);
}

/** Makes the project named on the command line the current one. */
async function showProject(args, cwd) {
	const root = await projectArgument(args, cwd);
	if (root && await readProject(root)) {
		await remember(root);
	} else if (root) {
		message = `${root} is not a SAEngine project: it has no .saengine file.`;
	}
	return root;
}

// --- Updates -------------------------------------------------------------------------------

const updates = { found: undefined, setup: undefined, percent: undefined, cancel: undefined };
const updatesFolder = () => path.join(app.getPath('userData'), 'updates');

async function checkUpdates() {
	const { saengineUpdate } = JSON.parse(await readFile(path.join(here, '..', 'package.json'), 'utf8'));
	const found = await checkForUpdate(net.fetch, saengineUpdate.releasesUrl, app.getVersion());
	if (found?.version !== updates.found?.version) {
		updates.setup = undefined;
	}
	updates.found = found;
	return !!found;
}

/** The check at start: as in SAEngine only in an installed Hub, half a minute after the start, and silent when it fails. */
function checkAtStart(delay) {
	if (app.isPackaged && store.checkUpdates) {
		setTimeout(() => checkUpdates().then(() => tell('update'), () => { }), delay);
	}
}

const updateState = () => ({
	...(updates.found && { version: updates.found.version, title: updates.found.title, notes: updates.found.notes, size: updates.found.size }),
	percent: updates.percent,
	ready: !!updates.setup,
	skipped: !!updates.found && store.skippedVersion === updates.found.version,
	atStart: store.checkUpdates,
	// Nothing is checked by itself before the engineer has been told about it once.
	ask: app.isPackaged && store.checkUpdates === undefined,
});

// --- The page's requests -------------------------------------------------------------------

const handlers = {
	async state() {
		const programs = defaultPrograms(process.env);
		const folder = await usedSaengine();
		const own = findEngine(resources, folder, app.isPackaged);
		const separate = await Promise.all(APPS.map(a => findProgram(programs, a)));
		const list = await projects();
		const active = list.find(p => store.active && sameFolder(p.root, store.active)) ?? list[0];
		watcher.watch(active?.root);
		const once = message;
		message = undefined;
		return {
			groups: GROUPS,
			apps: APPS.map(({ appIds, ...a }, i) => ({ ...a, hasSetup: !!appIds, separate: !!separate[i] })),
			projects: list.map(p => ({ ...p, statuses: store.statuses[p.root], notes: store.notes[p.root] })),
			active: active?.root,
			theme: store.theme,
			projectsFolder: store.projectsFolder,
			saengineFolder: folder,
			hasSaengine: !!findSaengine(folder).exe,
			hasEngine: !!own.python,
			engineFrom: own.from,
			noEngine: NO_ENGINE,
			hasSample: !!own.sample,
			version: app.getVersion(),
			update: updateState(),
			message: once,
		};
	},
	status,
	async openApp(id, root) {
		const suiteApp = appById(id);
		if (!suiteApp) {
			throw new Error('Unknown program.');
		}
		const project = await known(root);
		const separate = await findProgram(defaultPrograms(process.env), suiteApp);
		const { exe } = findSaengine(await usedSaengine());
		if (!separate && !exe) {
			throw new Error(`${suiteApp.name} cannot be opened: ${suiteApp.appIds ? `SAEngine ${suiteApp.name} is not installed, and neither is SAEngine, which has it too.` : 'it is part of SAEngine, which was not found on this computer.'}`);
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
		const found = await engine();
		if (!found.python) {
			throw new Error(NO_ENGINE);
		}
		if (typeof folder !== 'string' || !path.isAbsolute(folder)) {
			throw new Error('Choose the folder the project goes in.');
		}
		const file = path.join(os.tmpdir(), `saengine-hub-${randomUUID()}.json`);
		let created;
		creating = new Promise(resolve => created = resolve);
		try {
			await writeFile(file, JSON.stringify(buildingSpec(form)));
			const { newBuilding } = await runEngine(found, ['new-building', file, folder]);
			// The project itself does not keep them.
			store.notes[newBuilding.root] = newBuilding.notes;
			await remember(newBuilding.root);
			return { root: newBuilding.root, notes: newBuilding.notes };
		} finally {
			await rm(file, { force: true });
			creating = undefined;
			created();
		}
	},
	async newSample() {
		const { sample } = await engine();
		if (!sample) {
			throw new Error('The sample project was not found.');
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
		} else if (name === 'checkUpdates' && typeof value === 'boolean') {
			store.checkUpdates = value;
			checkAtStart(0);
		} else {
			throw new Error('This setting cannot be saved.');
		}
		await saveStore();
	},
	updateState,
	checkUpdates,
	async skipUpdate() {
		store.skippedVersion = updates.found?.version;
		await saveStore();
	},
	async downloadUpdate() {
		const { found } = updates;
		if (!found || updates.cancel) {
			return;
		}
		const cancel = updates.cancel = new AbortController();
		try {
			updates.percent = 0;
			updates.setup = await downloadUpdate(net.fetch, found, updatesFolder(), {
				signal: cancel.signal,
				progress(read) {
					const percent = found.size ? Math.min(100, Math.floor(read / found.size * 100)) : 0;
					if (percent !== updates.percent) {
						updates.percent = percent;
						tell('update');
					}
				},
			});
		} catch (e) {
			if (!cancel.signal.aborted) {
				throw e;
			}
		} finally {
			updates.percent = updates.cancel = undefined;
		}
	},
	async cancelDownload() {
		updates.cancel?.abort();
	},
	/** The page has asked first. The setup replaces the Hub's files, so the Hub closes. */
	async runUpdate() {
		const { setup } = updates;
		if (!setup || await sha256(setup.file).catch(() => undefined) !== setup.sum) {
			updates.setup = undefined;
			throw new Error('The downloaded setup is no longer there or was changed. Download it again.');
		}
		await start(setup.file, []);
		app.quit();
	},
	async releasePage() {
		if (updates.found?.page?.startsWith('https://')) {
			await shell.openExternal(updates.found.page);
		}
	},
	async source() {
		await shell.openExternal(HUB_SOURCE);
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
	await showProject(launch.args, launch.cwd);
	void clearUpdates(updatesFolder(), app.getVersion());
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
	window.on('closed', () => {
		window = undefined;
		watcher.close();
	});
	checkAtStart(30_000);
	await window.loadFile(page);
}

// Sent along when the Hub is open already: Chromium changes the plain argument list on its way.
const launch = { args: ownArguments(process.argv, !!process.defaultApp), cwd: process.cwd() };

if (app.requestSingleInstanceLock(launch)) {
	let opened;
	app.on('second-instance', async (_event, _argv, _cwd, { args, cwd }) => {
		await opened;
		if (!window) {
			// Closed while it was still writing a new project.
			opened = open();
			await opened;
		}
		if (window?.isMinimized()) {
			window.restore();
		}
		window?.focus();
		if (await showProject(args, cwd)) {
			tell('show');
		}
	});
	app.on('window-all-closed', async () => {
		// Half a project is worse than a Hub that ends a few seconds later.
		await creating;
		if (!window) {
			// Only status readings are left: they change nothing.
			stopEngines();
			await saving.catch(() => { });
			app.quit();
		}
	});
	app.on('will-quit', stopEngines);
	// Not awaited: Electron is only ready once this module has finished loading.
	opened = app.whenReady().then(open);
} else {
	app.quit();
}
