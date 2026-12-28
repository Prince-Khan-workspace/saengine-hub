// Line icons on a 24 grid, one stroke width. Drawn after the owner's wireframe.
const P = {
	home: 'M3 10l9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z',
	folder: 'M3 6a1 1 0 0 1 1-1h5l2 3h9a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z',
	apps: 'M4 4h6v6H4zM14 4h6v6h-6zM14 14h6v6h-6zM4 14h6v6H4z',
	settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM9 15a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
	soil: 'M3 5h18M3 11c3-2 6 2 9 0s6 2 9 0M3 17c3-2 6 2 9 0s6 2 9 0M12 2v20',
	codes: 'M5 3h11l3 3v15H5zM8 9h8M8 13h8M8 17h4',
	libraries: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9',
	floorplan: 'M3 4h18v16H3zM3 12h7M14 12h7M12 4v5M12 15v5',
	bim: 'M4 21V9l8-6 8 6v12M4 9l8 5 8-5M12 14v7M4 15l8 5 8-5',
	plumbing: 'M3 6h8a4 4 0 0 1 4 4v3M3 10h7a1 1 0 0 1 1 1v2M9 13h8M13 16.5l-1.6 2.3a2 2 0 1 0 3.2 0z',
	hvac: 'M3 8h11a3 3 0 1 0-3-3M3 12h15a3 3 0 1 1-3 3M3 16h7a2.5 2.5 0 1 1-2.5 2.5',
	electrical: 'M13 2L5 13h6l-1 9 9-12h-6z',
	fire: 'M12 2v5M7 7h10M9 7l1 4h4l1-4M6 15l-2 5M10 15l-1 6M14 15l1 6M18 15l2 5',
	coordination: 'M3 8h12v8H3zM9 4h12v8H9z',
	fem: 'M4 20L12 4l8 16M4 20h16M8 12h8M8 12l4 8 4-8',
	substructure: 'M3 9h18M9 3v6M15 3v6M6 9v4h12V9M8 13v8M16 13v8M12 13v8',
	boq: 'M3 4h18v16H3zM3 9h18M3 14.5h18M10 4v16',
	drawings: 'M3 4h18v16H3zM13 16h8M13 16v4M7 8h7M7 8v5h7V8',
};
const NS = 'http://www.w3.org/2000/svg';

export function icon(name) {
	const svg = document.createElementNS(NS, 'svg');
	svg.setAttribute('viewBox', '0 0 24 24');
	svg.setAttribute('class', 'icon');
	svg.setAttribute('aria-hidden', 'true');
	svg.appendChild(document.createElementNS(NS, 'path')).setAttribute('d', P[name]);
	return svg;
}

// Part states differ in shape as well as colour.
const MARKS = {
	none: 'M8 2.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11z',
	part: 'M8 2.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11zM8 5v3.2l2.2 1.4',
	done: 'M3 8.5l3.2 3.2L13 4.8',
	warn: 'M8 2.5L14 13H2zM8 6.5v3',
	bad: 'M4 4l8 8M12 4l-8 8',
};

export function mark(kind) {
	const svg = document.createElementNS(NS, 'svg');
	svg.setAttribute('viewBox', '0 0 16 16');
	svg.setAttribute('class', 'mark');
	svg.setAttribute('aria-hidden', 'true');
	svg.appendChild(document.createElementNS(NS, 'path')).setAttribute('d', MARKS[kind]);
	return svg;
}
