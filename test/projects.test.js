import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, utimes, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { buildingSpec, copySample, listProjects, parseSpacings, partTarget, projectStamp, readProject } from '../src/projects.js';

let dir;
before(async () => dir = await mkdtemp(path.join(os.tmpdir(), 'hub-test-')));
after(() => rm(dir, { recursive: true, force: true }));

async function make(name, manifest = JSON.stringify({ schema: 1, name })) {
	const root = path.join(dir, name);
	await mkdir(path.join(root, '01 Soil Report'), { recursive: true });
	await writeFile(path.join(root, `${name}.saengine`), manifest);
	await writeFile(path.join(root, '01 Soil Report', 'soil-report.json'), '{}');
	return root;
}

test('a project is a folder with a .saengine file; a damaged one keeps its file name', async () => {
	const root = await make('Tower');
	assert.equal((await readProject(root)).name, 'Tower');
	assert.equal((await readProject(await make('Damaged', '{'))).name, 'Damaged');
	assert.equal(await readProject(path.join(root, '01 Soil Report')), undefined);
	assert.equal(await readProject(path.join(dir, 'missing')), undefined);
});

test('the list holds each project once, newest first, and skips folders that are gone', async () => {
	const old = await make('Old');
	for (const f of ['Old.saengine', '01 Soil Report/soil-report.json']) {
		await utimes(path.join(old, f), new Date(2020, 1), new Date(2020, 1));
	}
	const list = await listProjects(dir, [old.toUpperCase(), old, path.join(dir, 'gone')]);
	assert.equal(list.filter(p => p.name === 'Old').length, 1);
	assert.equal(list.at(-1).name, 'Old');
});

test('the stamp changes only when a file does', async () => {
	const root = await make('Stamp');
	const first = await projectStamp(root);
	assert.equal(await projectStamp(root), first);
	await writeFile(path.join(root, '01 Soil Report', 'soil-report.json'), '{"a":1}');
	const second = await projectStamp(root);
	assert.notEqual(second, first);
	// The project store's lock and a half-written file are there while a program has the project open.
	await writeFile(path.join(root, 'project-store.saengine-tmp'), '{}');
	await writeFile(path.join(root, '01 Soil Report', 'soil-report.json.0a1b2c.saengine-tmp'), '{');
	assert.equal(await projectStamp(root), second);
});

test('a program opens the first of its parts that is there', async () => {
	const root = await make('Target');
	assert.equal(await partTarget(root, ['soil']), path.join(root, '01 Soil Report', 'soil-report.json'));
	assert.equal(await partTarget(root, ['floorPlan', 'structure']), undefined);
	assert.equal(await partTarget(root, ['exports']), undefined);
});

test('copying the sample never overwrites', async () => {
	const sample = await make('Sample');
	const into = path.join(dir, 'copies');
	const first = await copySample(sample, into);
	await writeFile(path.join(first, 'Sample.saengine'), 'mine');
	const second = await copySample(sample, into);
	assert.equal(path.basename(second), 'Sample 2');
	assert.equal(await readFile(path.join(first, 'Sample.saengine'), 'utf8'), 'mine');
});

test('spacings', () => {
	assert.deepEqual(parseSpacings('3x6000, 4500'), [6000, 6000, 6000, 4500]);
	assert.deepEqual(parseSpacings('6 m; 2×5m, 20 ft'), [6000, 5000, 5000, 6096]);
	assert.throws(() => parseSpacings('six'), /not a spacing/);
	assert.throws(() => parseSpacings('6'), /too small/);
	assert.throws(() => parseSpacings(' '), /at least one/);
	assert.throws(() => parseSpacings('0x6000'), /not a spacing/);
});

test('the form becomes a building spec, or says which entry is wrong', () => {
	const form = { name: ' A ', gridsX: '2x6000', gridsY: '5000', storyCount: '4', typicalHeight: '3200', system: 'rcFrame', footing: 'mat', location: 'dhaka', occupancy: 'office' };
	assert.deepEqual(buildingSpec(form), { name: 'A', gridsX: [6000, 6000], gridsY: [5000], storyCount: 4, typicalHeight: 3200, system: 'rcFrame', footing: 'mat', location: 'dhaka', occupancy: 'office' });
	assert.throws(() => buildingSpec({ ...form, gridsY: 'x' }), /Bays along Y/);
	assert.throws(() => buildingSpec({ ...form, location: '' }), /town/);
	assert.throws(() => buildingSpec({ ...form, storyCount: '' }), /Storeys/);
});
