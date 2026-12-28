import { icon, mark } from './icons.js';
import { nextStep, tileState, when, whereOpens } from './view.js';

const hub = window.hub;
const $ = id => document.getElementById(id);
const PAGES = [['home', 'Home'], ['folder', 'Projects'], ['apps', 'All apps'], ['settings', 'Settings']];
const view = { page: 'Home', group: 'All', state: undefined, checking: new Set(), again: new Set(), failed: new Map(), opening: undefined };

/** An element: h('button.btn', { onclick }, 'text', child). Text is always set as text. */
function h(tag, attributes, ...children) {
	const [name, ...classes] = tag.split('.');
	const element = document.createElement(name);
	element.className = classes.join(' ');
	for (const [key, value] of Object.entries(attributes ?? {})) {
		if (key.startsWith('on')) {
			element[key] = value;
		} else if (key === 'value') {
			element.value = value;
		} else if (value !== undefined && value !== false) {
			element.setAttribute(key, value === true ? '' : value);
		}
	}
	element.append(...children.flat().filter(c => c !== undefined && c !== false));
	return element;
}

/**
 * Makes the shown element `old` like `now` and leaves alone what is the same, so that a change of the
 * project in the background takes neither the focus, a selection, an open list nor a half-made click.
 */
function patch(old, now) {
	if (old.nodeName !== now.nodeName || old.dataset?.key !== now.dataset?.key || old.dataset?.app !== now.dataset?.app) {
		old.replaceWith(now);
		return;
	}
	if (old.nodeType === Node.TEXT_NODE) {
		if (old.data !== now.data) {
			old.data = now.data;
		}
		return;
	}
	for (const name of old.getAttributeNames().filter(n => !now.hasAttribute(n))) {
		old.removeAttribute(name);
	}
	for (const name of now.getAttributeNames().filter(n => old.getAttribute(n) !== now.getAttribute(n))) {
		old.setAttribute(name, now.getAttribute(name));
	}
	old.onclick = now.onclick;
	old.onchange = now.onchange;
	const next = [...now.childNodes];
	[...old.childNodes].forEach((child, i) => next[i] ? patch(child, next[i]) : child.remove());
	old.append(...next.slice(old.childNodes.length));
	if (old.nodeName === 'SELECT' && old.value !== now.value) {
		old.value = now.value;
	}
	if (old.type === 'checkbox') {
		old.checked = now.checked;
	}
}

let noticeTimer;
function notice(text, bad = false) {
	const box = $('notice');
	box.textContent = text;
	box.className = bad ? 'show bad' : 'show';
	clearTimeout(noticeTimer);
	noticeTimer = setTimeout(() => box.className = '', bad ? 9000 : 4000);
}

/** Runs what a button does and shows what went wrong. */
const act = work => async () => {
	try {
		await work();
	} catch (e) {
		notice(e.message, true);
	}
};

const project = () => view.state.projects.find(p => p.root === view.state.active);

// --- Data ----------------------------------------------------------------------------------

async function refresh() {
	const before = view.state && project();
	const folder = view.state?.projectsFolder;
	view.state = await hub.state();
	render();
	if (view.state.message) {
		notice(view.state.message, true);
	} else if (before && folder === view.state.projectsFolder && !view.state.projects.some(p => p.root === before.root)) {
		notice(`${before.name} is no longer in its folder. It may have been moved or deleted.`, true);
	}
	void readStatus();
}

async function readStatus() {
	const current = project();
	if (!current || !view.state.hasEngine) {
		return;
	}
	if (view.checking.has(current.root)) {
		// Saved again while the engine is reading: read once more afterwards.
		view.again.add(current.root);
		return;
	}
	view.checking.add(current.root);
	render();
	try {
		const statuses = await hub.status(current.root);
		view.failed.delete(current.root);
		const shown = view.state.projects.find(p => p.root === current.root);
		if (shown) {
			shown.statuses = statuses;
		}
	} catch (e) {
		view.failed.set(current.root, e.message);
	}
	view.checking.delete(current.root);
	render();
	if (view.again.delete(current.root)) {
		void readStatus();
	}
}

const where = app => whereOpens(app, view.state.hasSaengine);

/** What to do about a program that is not on this computer. */
const showMissing = app => showDialog(h('form', { method: 'dialog' },
	h('h2', {}, `${app.name} is not on this computer`),
	app.hasSetup && h('p', {}, `Install SAEngine ${app.name}. The Hub finds it by itself, in whichever folder you put it.`),
	h('p', {}, `${app.name} is ${app.hasSetup ? 'also ' : ''}part of SAEngine, but no SAEngine was found here. If it is in a folder of its own, choose that folder.`),
	h('p.soft', {}, 'The project is not affected: the Hub still shows how far each part has got.'),
	h('div.actions', {},
		h('button.btn', {}, 'Close'),
		app.hasSetup && h('button.btn', { onclick: act(() => hub.repository(app.id)) }, 'Open its page on GitHub'),
		h('button.btn.main', { onclick: chooseSaengine }, 'Choose the SAEngine folder'))));

const openApp = app => act(async () => {
	const current = project();
	if (!current || view.opening) {
		return;
	}
	if (where(app).kind === 'missing') {
		return showMissing(app);
	}
	view.opening = app.id;
	render();
	try {
		await hub.openApp(app.id, current.root);
		notice(app.separate ? `Opening ${app.name}.` : `Opening ${current.name} in SAEngine, at ${app.name}.`);
	} finally {
		// The other window takes a few seconds: keep the tile busy so it is not started twice.
		setTimeout(() => {
			view.opening = undefined;
			render();
		}, 2500);
	}
})();

const select = root => act(async () => {
	await hub.selectProject(root);
	view.page = 'Home';
	await refresh();
	$('main').scrollTop = 0;
})();

const openFolder = act(async () => {
	if (await hub.openFolder()) {
		view.page = 'Home';
		await refresh();
	}
});

const newSample = act(async () => {
	await hub.newSample();
	view.page = 'Home';
	await refresh();
});

// --- Pages ---------------------------------------------------------------------------------

const projectButtons = () => h('div.row', {},
	h('button.btn', { onclick: openFolder }, 'Open folder'),
	h('button.btn.main', { onclick: newProject, disabled: !view.state.hasEngine }, 'New project'));

function missing() {
	return !view.state.hasSaengine && !view.state.apps.some(a => a.separate) && h('div.strip', { role: 'alert' },
		h('span', {}, 'SAEngine was not found on this computer, and none of its separate programs is installed. You can create projects and see their status here; to work on a part, install SAEngine or choose its folder.'),
		h('button.btn', { onclick: chooseSaengine }, 'Choose its folder'));
}

/** One line above the page: what the Hub does by itself, or that there is a newer one. */
function updateStrip() {
	const { update } = view.state;
	if (update.ask) {
		const answer = value => act(async () => {
			await hub.setSetting('checkUpdates', value);
			await refresh();
		});
		return h('div.strip', {},
			h('span', {}, 'May the Hub look for a newer version on GitHub each time it starts? It only reads the list of releases and downloads nothing by itself.'),
			h('div.row', {}, h('button.btn', { onclick: answer(false) }, 'No'), h('button.btn', { onclick: answer(true) }, 'Yes, look')));
	}
	return update.version && !update.skipped && h('div.strip', {},
		h('span', {}, `SAEngine Hub ${update.version} is available. You have ${view.state.version}.`),
		h('div.row', {},
			h('button.link', { onclick: act(async () => {
				await hub.skipUpdate();
				await refresh();
			}) }, 'Skip this version'),
			h('button.btn', { onclick: () => {
				view.page = 'Settings';
				render();
			} }, 'Show it')));
}

function noProject() {
	return h('div.empty', {},
		h('h2', {}, 'No projects yet'),
		h('p.soft', {}, `Projects in ${view.state.projectsFolder} are listed here. Start one, open one from another folder, or look around in the sample frame.`),
		h('div.row', {},
			h('button.btn.main', { onclick: newProject, disabled: !view.state.hasEngine }, 'New project'),
			h('button.btn', { onclick: openFolder }, 'Open folder'),
			h('button.btn', { onclick: newSample, disabled: !view.state.hasSample }, 'Copy the sample frame')));
}

function tile(app, statuses, next) {
	const state = tileState(app, statuses);
	const own = app.parts.length > 0;
	const isNext = next?.app.id === app.id;
	const { kind, tag, text } = where(app);
	return h(`button.tile.${kind}${isNext ? '.next-up' : ''}`, {
		onclick: () => openApp(app),
		'aria-busy': view.opening === app.id ? 'true' : undefined,
		title: [state?.hint && `${app.name}: ${state.hint}`, kind !== 'inside' && text].filter(Boolean).join('\n') || undefined,
		'data-app': app.id,
	},
		icon(app.id), h('b', {}, app.name), kind === 'own' && h('span.tag', {}, tag), h('span.no', { 'aria-hidden': 'true' }, app.number),
		h('span.about', {}, kind === 'missing' ? tag : app.about),
		own && h(`span.state.${state?.kind ?? 'none'}`, {}, state && mark(state.kind), h('span', {}, state?.text ?? '')));
}

function launcher() {
	const { apps, groups } = view.state;
	const statuses = project()?.statuses;
	const next = nextStep(apps, statuses);
	return h('section.section', { 'aria-label': 'Programs' },
		h('div.filters', { role: 'group', 'aria-label': 'Show' }, ['All', ...groups].map(g => h('button', {
			'aria-pressed': String(view.group === g), 'data-key': `filter-${g}`,
			onclick: () => {
				view.group = g;
				render();
			},
		}, g))),
		h('div.launcher', {}, groups.map((g, i) => (view.group === 'All' || view.group === g) && h('div.stage', {},
			h('div.axis', {}, h('span.bubble', { 'aria-hidden': 'true' }, 'ABCDE'[i]), g),
			h('div.tiles', {}, apps.filter(a => a.group === g).map(a => tile(a, statuses, next)))))));
}

function nextLine(current) {
	const failed = view.failed.get(current.root);
	if (failed) {
		return [h('span.bad', {}, `The status could not be read. ${failed}`), h('button.link', { onclick: readStatus }, 'Try again')];
	}
	if (!current.statuses) {
		return [h('span.soft', {}, view.state.hasEngine ? 'Reading how far each part has got…' : `The status cannot be read. ${view.state.noEngine}`)];
	}
	const next = nextStep(view.state.apps, current.statuses);
	return [
		next ? h('span', {}, h('b', {}, `Next, in ${next.app.name}: `), next.hint) : h('span.done', {}, 'Every part is up to date.'),
		view.checking.has(current.root) && h('span.soft', {}, 'Checking for changes…'),
	];
}

function home() {
	const current = project();
	const others = view.state.projects.filter(p => p !== current).slice(0, 4);
	const next = current && nextStep(view.state.apps, current.statuses);
	return [
		updateStrip(),
		missing(),
		current ? h('div.head', {},
			h('div', {}, h('h1', {}, current.name), h('p.soft.path', { title: current.root }, current.root), h('div.next', { 'aria-live': 'polite' }, nextLine(current))),
			h('div.row', {},
				current.notes?.length > 0 && h('button.btn', { onclick: () => showNotes(current.name, current.notes) }, 'First sizes'),
				h('button.btn', { onclick: act(() => hub.reveal(current.root)) }, 'Show in Explorer'),
				next && where(next.app).kind !== 'missing' && h('button.btn.main', { onclick: () => openApp(next.app) }, `Open ${next.app.name}`))) : noProject(),
		current && launcher(),
		current && others.length > 0 && h('section.section', {}, h('h2', {}, 'Other projects'), projectList(others)),
	];
}

function projectList(projects, reveal = false) {
	return h('div.list', {}, projects.map(p => h(`div.item${p.root === view.state.active ? '.active' : ''}`, {},
		h('button', { onclick: () => select(p.root), 'data-key': p.root }, h('b', {}, p.name), h('span.soft.path', {}, p.root)),
		h('time', {}, when(p.modified)),
		reveal ? h('button.link', { onclick: act(() => hub.reveal(p.root)), 'aria-label': `Show ${p.name} in Explorer` }, 'Show in Explorer') : h('span'))));
}

const projectsPage = () => [
	h('div.head', {}, h('div', {}, h('h1', {}, 'Projects'), h('p.soft', {}, 'Choose one to work on. Newest first.')), projectButtons()),
	view.state.projects.length ? projectList(view.state.projects, true) : noProject(),
	view.state.projects.length > 0 && h('div', {}, h('button.link', { onclick: newSample, disabled: !view.state.hasSample }, 'Copy the sample frame into the projects folder')),
];

function appsPage() {
	const { apps } = view.state;
	const split = apps.filter(a => a.separate).length;
	return [
		h('div.head', {}, h('div', {}, h('h1', {}, 'All apps'),
			h('p.soft', {}, `${split ? `Installed as separate programs: ${split} of ${apps.length}.` : 'No separate program is installed.'} ${view.state.hasSaengine ? `${split ? 'The others' : 'All of them'} open inside SAEngine.` : `${split ? 'The others' : 'They'} need SAEngine, which was not found on this computer.`}`))),
		h('div.programs', {}, apps.map(a => h('div.program', {},
			icon(a.id), h('b', {}, a.name), h('span.soft', {}, a.about),
			h(`span.where.${where(a).kind}`, {}, where(a).text),
			h('div.row', {},
				h('button.link', { onclick: act(() => hub.repository(a.id)), 'aria-label': `${a.name}: plan and source on GitHub` }, 'Plan'),
				h('button.btn', { onclick: () => openApp(a), disabled: !project(), 'aria-label': `Open ${a.name}`, 'data-key': `open-${a.id}` }, 'Open'))))),
	];
}

const chooseSaengine = act(async () => {
	const folder = await hub.pickFolder('Folder with SAEngine.exe', view.state.saengineFolder);
	if (folder) {
		await hub.setSetting('saengineFolder', folder);
		await refresh();
	}
});
const chooseProjects = act(async () => {
	const folder = await hub.pickFolder('Folder for your projects', view.state.projectsFolder);
	if (folder) {
		await hub.setSetting('projectsFolder', folder);
		await refresh();
	}
});

const checkUpdates = act(async () => {
	view.looking = true;
	render();
	let found;
	try {
		found = await hub.checkUpdates();
	} finally {
		view.looking = false;
		await refresh();
	}
	if (!found) {
		notice(`SAEngine Hub ${view.state.version} is the newest release.`);
	}
});

const downloadUpdate = act(async () => {
	try {
		const work = hub.downloadUpdate();
		await refresh();
		await work;
	} finally {
		await refresh();
	}
});

/** The setup is never run without this question. */
const runUpdate = () => showDialog(h('form', { method: 'dialog' },
	h('h2', {}, `Install SAEngine Hub ${view.state.update.version}?`),
	h('p', {}, 'The Hub closes and its setup starts. Other programs stay open and your projects are not touched.'),
	h('p.soft', {}, 'The setup is not signed yet, so Windows may warn about an unknown publisher or refuse to run it.'),
	h('div.actions', {}, h('button.btn', {}, 'Not now'), h('button.btn.main', { onclick: act(() => hub.runUpdate()) }, 'Close the Hub and install'))));

function versionSetting() {
	const { update, version } = view.state;
	const notes = update.notes?.trim();
	const size = update.size ? ` (${Math.round(update.size / 1048576)} MB)` : '';
	return h('div.setting', {},
		h('b', {}, 'Hub version'),
		h('div.version', {},
			h('div', {}, update.version ? `You have ${version}. ${update.version} is available.` : version),
			update.version && h('div.soft.release', {}, notes ? notes.slice(0, 900) + (notes.length > 900 ? '…' : '') : 'No release notes.'),
			update.version && h('button.link', { onclick: act(() => hub.releasePage()) }, 'Open on GitHub'),
			update.ready && h('div.soft', {}, 'Downloaded, and its checksum is right.'),
			h('label.check', {}, h('input', {
				type: 'checkbox', checked: !!update.atStart, onchange: e => act(async () => {
					await hub.setSetting('checkUpdates', e.target.checked);
					await refresh();
				})(),
			}), 'Look for a newer version when the Hub starts'),
			h('div.soft', {}, 'Reads the list of releases on GitHub. A new version is downloaded and installed only when you choose to.')),
		update.percent !== undefined ? h('button.btn', { onclick: act(() => hub.cancelDownload()) }, `Cancel download, ${update.percent} %`)
			: update.ready ? h('button.btn.main', { onclick: runUpdate }, 'Install…')
				: update.version ? h('button.btn.main', { onclick: downloadUpdate }, `Download${size}`)
					: h('button.btn', { onclick: checkUpdates, disabled: !!view.looking }, view.looking ? 'Looking…' : 'Check for updates'));
}

function settingsPage() {
	const s = view.state;
	const theme = h('select', {
		'aria-label': 'Appearance', onchange: e => act(async () => {
			await hub.setSetting('theme', e.target.value);
			await refresh();
		})(),
	}, [['system', 'Same as Windows'], ['light', 'Light'], ['dark', 'Dark']].map(([v, t]) => h('option', { value: v }, t)));
	theme.value = s.theme;
	return [
		h('h1', {}, 'Settings'),
		h('div', {},
			h('div.setting', {}, h('b', {}, 'Appearance'), theme, h('span')),
			h('div.setting', {}, h('b', {}, 'Projects folder'), h('div.path.soft', { title: s.projectsFolder }, s.projectsFolder), h('button.btn', { onclick: chooseProjects }, 'Change')),
			h('div.setting', {}, h('b', {}, 'SAEngine folder'), h('div', {}, h('div.path.soft', { title: s.saengineFolder }, s.saengineFolder), !s.hasSaengine && h('div.bad', {}, 'SAEngine.exe is not in this folder.')), h('button.btn', { onclick: chooseSaengine }, 'Change')),
			h('div.setting', {}, h('b', {}, 'Engine'), h('div.soft', {}, { hub: 'The Hub\'s own', saengine: 'The one of the installed SAEngine' }[s.engineFrom] ?? h('span.bad', {}, s.noEngine)), h('span')),
			versionSetting(),
			h('div.setting', {}, h('b', {}, 'Licence'), h('div.soft', {}, 'AGPL-3.0'), h('button.link', { onclick: act(() => hub.source()) }, 'Source code'))),
	];
}

// --- New project ---------------------------------------------------------------------------

const USES = [['residential', 'Residential'], ['office', 'Office'], ['educational', 'Educational'], ['healthcare', 'Health care'], ['assembly', 'Assembly'], ['retail', 'Retail'], ['industrial', 'Industrial'], ['storage', 'Storage'], ['parking', 'Parking'], ['mixed', 'Mixed']];
const SYSTEMS = [['rcFrame', 'RC frame'], ['rcFrameWithWalls', 'RC frame with core walls'], ['flatSlab', 'Flat slab'], ['masonry', 'Load-bearing masonry'], ['steelMomentFrame', 'Steel moment frame'], ['steelBracedFrame', 'Steel braced frame']];
const FOOTINGS = [['isolated', 'Isolated footings'], ['mat', 'One mat'], ['none', 'None for now']];
const TOWNS = 'Bagerhat,Bandarban,Barguna,Barishal,Bhola,Bogura,Brahmanbaria,Chandpur,Chapainawabganj,Chattogram,Chuadanga,Cox\'s Bazar,Cumilla,Dhaka,Dinajpur,Faridpur,Feni,Gaibandha,Gazipur,Gopalganj,Habiganj,Jamalpur,Jashore,Jhalokati,Jhenaidah,Joypurhat,Khagrachhari,Khulna,Kishoreganj,Kurigram,Kushtia,Lakshmipur,Lalmonirhat,Madaripur,Magura,Manikganj,Meherpur,Moulvibazar,Munshiganj,Mymensingh,Naogaon,Narail,Narayanganj,Narsingdi,Natore,Netrokona,Nilphamari,Noakhali,Pabna,Panchagarh,Patuakhali,Pirojpur,Rajbari,Rajshahi,Rangamati,Rangpur,Satkhira,Shariatpur,Sherpur,Sirajganj,Srimangal,Sunamganj,Sylhet,Tangail,Thakurgaon'.split(',');

function showDialog(...content) {
	const dialog = $('dialog');
	dialog.replaceChildren(...content);
	if (!dialog.open) {
		dialog.showModal();
	}
	return dialog;
}

/** What the engine assumed for a new project's first sizes. */
const showNotes = (title, notes) => showDialog(h('form', { method: 'dialog' },
	h('h2', {}, title),
	notes.length > 0 && h('p', {}, 'How the first sizes were chosen. They are preliminary: the analysis and design checks come next.'),
	notes.length > 0 && h('ul.notes', {}, notes.map(n => h('li', {}, String(n)))),
	h('div.actions', {}, h('button.btn.main', {}, 'Close'))));

function newProject() {
	const field = (label, control, help, wide) => h(`label.field${wide ? '.wide' : ''}`, {}, h('span', {}, label), control, help && h('small', {}, help));
	const choice = (name, options) => h('select', { name, required: true }, options.map(([v, t]) => h('option', { value: v }, t)));
	const folder = h('input', { name: 'folder', value: view.state.projectsFolder, required: true, spellcheck: 'false' });
	const error = h('p.error', { role: 'alert' });
	const busy = h('p.soft', { role: 'status' });
	const create = h('button.btn.main', {}, 'Create project');
	const cancel = h('button.btn', { type: 'button', onclick: () => $('dialog').close() }, 'Cancel');
	const form = h('form', {
		onsubmit: async e => {
			e.preventDefault();
			const v = Object.fromEntries(new FormData(form));
			error.textContent = '';
			create.disabled = cancel.disabled = true;
			create.textContent = 'Creating…';
			busy.textContent = 'Choosing the first sizes and writing the project. The first time after a start of Windows this can take a minute.';
			try {
				const { notes } = await hub.newBuilding(v, v.folder);
				view.page = 'Home';
				await refresh();
				showNotes(`${v.name.trim()} is ready`, notes);
			} catch (problem) {
				error.textContent = problem.message;
				busy.textContent = '';
				create.disabled = cancel.disabled = false;
				create.textContent = 'Create project';
			}
		},
	},
		h('h2', {}, 'New project'),
		h('div.fields', {},
			field('Name', h('input', { name: 'name', required: true, maxlength: '80', autofocus: true, spellcheck: 'false' }), undefined, true),
			field('Folder', h('div.with', {}, folder, h('button.btn', {
				type: 'button', onclick: act(async () => {
					folder.value = await hub.pickFolder('Folder for the project', folder.value) ?? folder.value;
				}),
			}, 'Browse')), undefined, true),
			field('Bays along X', h('input', { name: 'gridsX', required: true, value: '3x6000', spellcheck: 'false' }), 'Millimetres, or with a unit: 3x6000, 15 ft'),
			field('Bays along Y', h('input', { name: 'gridsY', required: true, value: '2x5000', spellcheck: 'false' }), 'Bottom to top'),
			field('Storeys', h('input', { name: 'storyCount', type: 'number', min: '1', max: '200', required: true, value: '6' })),
			field('Storey height (mm)', h('input', { name: 'typicalHeight', type: 'number', min: '2000', max: '20000', step: 'any', required: true, value: '3000' }), 'Every storey; change single ones in Floor Plan'),
			field('Town', h('select', { name: 'location', required: true }, h('option', { value: '' }, 'Choose…'), TOWNS.map(t => h('option', { value: t.toLowerCase().replace(/[^a-z]/g, '') }, t))), 'Sets the seismic zone and basic wind speed (BNBC 2020)'),
			field('Use', h('select', { name: 'occupancy', required: true }, h('option', { value: '' }, 'Choose…'), USES.map(([v, t]) => h('option', { value: v }, t))), 'Sets the live load'),
			field('Structure', choice('system', SYSTEMS)),
			field('Foundations', choice('footing', FOOTINGS))),
		error, busy,
		h('div.actions', {}, cancel, create));
	showDialog(form);
}
// While a project is being created the dialog stays, so its result is not lost.
$('dialog').addEventListener('cancel', e => {
	if ($('dialog').querySelector('.btn.main:disabled')) {
		e.preventDefault();
	}
});

// --- Drawing the page ----------------------------------------------------------------------

function render() {
	const active = document.activeElement;
	const focused = active?.dataset?.app ?? active?.dataset?.key;
	patch($('nav'), h('nav', { id: 'nav', 'aria-label': 'Hub' }, PAGES.map(([name, label]) => h('button', {
		'aria-current': view.page === label ? 'page' : undefined, title: label, 'data-key': `nav-${label}`,
		onclick: () => {
			view.page = label;
			render();
			$('main').scrollTop = 0;
		},
	}, icon(name), h('span', {}, label)))));
	const content = { Home: home, Projects: projectsPage, 'All apps': appsPage, Settings: settingsPage }[view.page]();
	patch($('main'), h('main', { id: 'main', tabindex: '-1' }, h('div.page', { 'data-key': `page-${view.page}` }, content)));
	if (focused && !active.isConnected) {
		document.querySelector(`[data-app="${CSS.escape(focused)}"], [data-key="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
	}
}

const refreshQuietly = () => void refresh().catch(e => notice(e.message, true));

hub.on('focus', () => {
	// Coming back from a program: its part may have changed. A form being filled in is left alone.
	if (!$('dialog').open && view.page !== 'Settings') {
		refreshQuietly();
	}
});
// A file of the current project was saved, by any program.
hub.on('changed', root => {
	if (root === view.state?.active) {
		refreshQuietly();
	}
});
// Another program asks for its project. A form being filled in stays open in front of it.
hub.on('show', () => {
	view.page = 'Home';
	refreshQuietly();
});
hub.on('update', () => void hub.updateState().then(update => {
	view.state.update = update;
	render();
}));
await refresh().catch(e => notice(e.message, true));
