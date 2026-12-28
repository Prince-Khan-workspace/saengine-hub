import { icon, mark } from './icons.js';
import { nextStep, tileState, when } from './view.js';

const hub = window.hub;
const $ = id => document.getElementById(id);
const PAGES = [['home', 'Home'], ['folder', 'Projects'], ['apps', 'All apps'], ['settings', 'Settings']];
const view = { page: 'Home', group: 'All', state: undefined, checking: new Set(), failed: new Map(), opening: undefined };

/** An element: h('button.btn', { onclick }, 'text', child). Text is always set as text. */
function h(tag, attributes, ...children) {
	const [name, ...classes] = tag.split('.');
	const element = document.createElement(name);
	element.className = classes.join(' ');
	for (const [key, value] of Object.entries(attributes ?? {})) {
		if (key.startsWith('on')) {
			element.addEventListener(key.slice(2), value);
		} else if (key === 'value') {
			element.value = value;
		} else if (value !== undefined && value !== false) {
			element.setAttribute(key, value === true ? '' : value);
		}
	}
	element.append(...children.flat().filter(c => c !== undefined && c !== false));
	return element;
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
	view.state = await hub.state();
	render();
	void readStatus();
}

async function readStatus() {
	const current = project();
	if (!current || !view.state.hasEngine || view.checking.has(current.root)) {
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
}

const openApp = app => act(async () => {
	const current = project();
	if (!current || view.opening) {
		return;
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
	return !view.state.hasSaengine && h('div.empty', { role: 'alert' },
		h('p', {}, `SAEngine was not found in ${view.state.saengineFolder}. The programs cannot be opened until the Hub knows where it is.`),
		h('button.btn.main', { onclick: chooseSaengine }, 'Choose its folder'));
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
	return h(`button.tile${isNext ? '.next-up' : ''}`, {
		onclick: () => openApp(app),
		'aria-busy': view.opening === app.id ? 'true' : undefined,
		title: state?.hint && `${app.name}: ${state.hint}`,
		'data-app': app.id,
	},
		icon(app.id), h('b', {}, app.name), h('span.no', { 'aria-hidden': 'true' }, app.number),
		h('span.about', {}, app.about),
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
		return [h('span.soft', {}, view.state.hasEngine ? 'Reading how far each part has got…' : 'Open a program to continue.')];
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
		missing(),
		current ? h('div.head', {},
			h('div', {}, h('h1', {}, current.name), h('p.soft.path', { title: current.root }, current.root), h('div.next', { 'aria-live': 'polite' }, nextLine(current))),
			h('div.row', {},
				h('button.btn', { onclick: act(() => hub.reveal(current.root)) }, 'Show in Explorer'),
				next && view.state.hasSaengine && h('button.btn.main', { onclick: () => openApp(next.app) }, `Open ${next.app.name}`))) : noProject(),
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
			h('p.soft', {}, split ? `${split} of ${apps.length} are separate programs on this computer. The others still open inside SAEngine.`
				: `None of the ${apps.length} is a separate program yet. Each opens SAEngine at its part of the project.`))),
		h('div.programs', {}, apps.map(a => h('div.program', {},
			icon(a.id), h('b', {}, a.name), h('span.soft', {}, a.about),
			h('span.soft.where', {}, a.separate ? 'Separate program' : 'Inside SAEngine'),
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

function settingsPage() {
	const s = view.state;
	const theme = h('select', {
		'aria-label': 'Appearance', onchange: act(async () => {
			await hub.setSetting('theme', theme.value);
			await refresh();
		}),
	}, [['system', 'Same as Windows'], ['light', 'Light'], ['dark', 'Dark']].map(([v, t]) => h('option', { value: v }, t)));
	theme.value = s.theme;
	return [
		h('h1', {}, 'Settings'),
		h('div', {},
			h('div.setting', {}, h('b', {}, 'Appearance'), theme, h('span')),
			h('div.setting', {}, h('b', {}, 'Projects folder'), h('div.path.soft', { title: s.projectsFolder }, s.projectsFolder), h('button.btn', { onclick: chooseProjects }, 'Change')),
			h('div.setting', {}, h('b', {}, 'SAEngine folder'), h('div', {}, h('div.path.soft', { title: s.saengineFolder }, s.saengineFolder), !s.hasSaengine && h('div.bad', {}, 'SAEngine.exe is not in this folder.')), h('button.btn', { onclick: chooseSaengine }, 'Change')),
			h('div.setting', {}, h('b', {}, 'Hub version'), h('div.soft', {}, s.version), h('span'))),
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

function newProject() {
	const field = (label, control, help, wide) => h(`label.field${wide ? '.wide' : ''}`, {}, h('span', {}, label), control, help && h('small', {}, help));
	const choice = (name, options) => h('select', { name, required: true }, options.map(([v, t]) => h('option', { value: v }, t)));
	const folder = h('input', { name: 'folder', value: view.state.projectsFolder, required: true, spellcheck: 'false' });
	const error = h('p.error', { role: 'alert' });
	const create = h('button.btn.main', {}, 'Create project');
	const cancel = h('button.btn', { type: 'button', onclick: () => $('dialog').close() }, 'Cancel');
	const form = h('form', {
		onsubmit: async e => {
			e.preventDefault();
			const v = Object.fromEntries(new FormData(form));
			error.textContent = '';
			create.disabled = cancel.disabled = true;
			create.textContent = 'Creating…';
			try {
				const { notes } = await hub.newBuilding(v, v.folder);
				view.page = 'Home';
				await refresh();
				showDialog(h('form', { method: 'dialog' },
					h('h2', {}, `${v.name.trim()} is ready`),
					notes.length > 0 && h('p', {}, 'How the first sizes were chosen. They are preliminary: the analysis and design checks come next.'),
					notes.length > 0 && h('ul.notes', {}, notes.map(n => h('li', {}, String(n)))),
					h('div.actions', {}, h('button.btn.main', {}, 'Close'))));
			} catch (problem) {
				error.textContent = problem.message;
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
		error,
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
	const focused = document.activeElement?.dataset?.app ?? document.activeElement?.dataset?.key;
	$('nav').replaceChildren(...PAGES.map(([name, label]) => h('button', {
		'aria-current': view.page === label ? 'page' : undefined, title: label, 'data-key': `nav-${label}`,
		onclick: () => {
			view.page = label;
			render();
			$('main').scrollTop = 0;
		},
	}, icon(name), h('span', {}, label))));
	const content = { Home: home, Projects: projectsPage, 'All apps': appsPage, Settings: settingsPage }[view.page]();
	$('main').replaceChildren(h('div.page', {}, content));
	if (focused) {
		document.querySelector(`[data-app="${CSS.escape(focused)}"], [data-key="${CSS.escape(focused)}"]`)?.focus();
	}
}

hub.onFocus(() => {
	// Coming back from a program: its part may have changed. A form being filled in is left alone.
	if (!$('dialog').open && view.page !== 'Settings') {
		void refresh().catch(e => notice(e.message, true));
	}
});
await refresh().catch(e => notice(e.message, true));
