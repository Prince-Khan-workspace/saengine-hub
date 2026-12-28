// The programs of the suite, in the order an engineer works through them.
// `parts` are the project parts a program shows the status of; `open` is the part whose file it opens.
// `appIds` marks a program with a setup of its own: the AppIds of that setup (win32x64UserAppId and win32arm64UserAppId
// in programs/<id>/program.json of saengine), under which Windows lists it. They never change.

export const GROUPS = ['Setup', 'Modeling', 'MEP', 'Analysis', 'Deliverables'];

export const APPS = [
	{ id: 'soil', name: 'Soil', group: 'Setup', number: '01', about: 'Boreholes and bearing', parts: ['soil'], appIds: ['55FA7B58-BF00-492E-AD22-919C4A10F903', '254D2412-1A0F-4861-B3EF-CCD677E9008A'] },
	{ id: 'codes', name: 'Codes', group: 'Setup', number: '02', about: 'Design code and loads', parts: ['settings'] },
	{ id: 'libraries', name: 'Libraries', group: 'Setup', number: '03–04', about: 'Materials and objects', parts: ['materials', 'objects'] },
	{ id: 'floorplan', name: 'Floor Plan', group: 'Modeling', number: '05', about: '2D plan and grid', parts: ['floorPlan', 'structure'] },
	{ id: 'bim', name: '3D BIM', group: 'Modeling', number: '06', about: '3D building model', parts: ['bim'] },
	{ id: 'plumbing', name: 'Plumbing', group: 'MEP', number: '07', about: 'Water and drainage', parts: [], open: 'mep' },
	{ id: 'hvac', name: 'HVAC', group: 'MEP', number: '07', about: 'Ducts and cooling loads', parts: [], open: 'mep' },
	{ id: 'electrical', name: 'Electrical', group: 'MEP', number: '07', about: 'Circuits and panels', parts: [], open: 'mep' },
	{ id: 'fire', name: 'Fire', group: 'MEP', number: '07', about: 'Sprinklers and alarms', parts: [], open: 'mep' },
	// The project keeps one status for all of MEP; Coordination is where it is shown.
	{ id: 'coordination', name: 'Coordination', group: 'MEP', number: '07', about: 'Clashes of services', parts: ['mep'] },
	{ id: 'fem', name: 'FEM', group: 'Analysis', number: '08', about: 'Analysis and design', parts: ['fem'] },
	{ id: 'substructure', name: 'Substructure', group: 'Analysis', number: '09', about: 'Footings, mats, piles', parts: ['substructure'] },
	{ id: 'boq', name: 'BOQ', group: 'Deliverables', number: '10', about: 'Quantities and cost', parts: ['boq'] },
	{ id: 'drawings', name: 'Drawings', group: 'Deliverables', number: '11', about: 'Sheets and reports', parts: ['exports'] },
];

/** The AppIds of today's single SAEngine. */
export const SAENGINE_IDS = ['CC6B787D-37A0-49E8-AE24-8559A032BE0C', '3AEBF0C8-F733-4AD4-BADE-FDB816D53D7B'];

/** Folder and main file of each part, as in the project folder. */
export const PARTS = {
	soil: ['01 Soil Report', 'soil-report.json'],
	settings: ['02 Project Settings', 'project-settings.json'],
	materials: ['03 Materials', 'materials.json'],
	objects: ['04 Objects', 'objects.json'],
	floorPlan: ['05 Floor Plan', 'floor-plan.json'],
	structure: ['05 Structural Model', 'structure.json'],
	bim: ['06 BIM', 'bim.json'],
	mep: ['07 MEP', 'mep.json'],
	fem: ['08 FEM', 'model.osmodel'],
	substructure: ['09 Substructure', 'substructure.json'],
	boq: ['10 BOQ', 'boq.json'],
	exports: ['11 Exports'],
};

export const appById = id => APPS.find(a => a.id === id);
export const appOfPart = part => APPS.find(a => a.parts.includes(part));
export const repository = app => `https://github.com/Prince-Khan-workspace/saengine-${app.id}`;
