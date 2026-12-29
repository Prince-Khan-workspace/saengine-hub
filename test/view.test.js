import assert from 'node:assert/strict';
import { test } from 'node:test';
import { APPS, appOfPart, GROUPS, PARTS } from '../src/apps.js';
import { nextStep, tileState, when, whereOpens } from '../ui/view.js';

const app = id => APPS.find(a => a.id === id);
const statuses = {
	next: 'materials',
	parts: [
		{ part: 'materials', state: 'defaults', text: 'defaults', hint: 'review the defaults' },
		{ part: 'objects', state: 'done', text: '10 types', hint: null },
		{ part: 'fem', state: 'failed', text: '3 fail', hint: 'see the failing members' },
	],
};

test('every part belongs to one program, and every program to a group', () => {
	for (const part of Object.keys(PARTS)) {
		assert.equal(APPS.filter(a => a.parts.includes(part)).length, 1, part);
		assert.ok(appOfPart(part));
	}
	assert.ok(APPS.every(a => GROUPS.includes(a.group) && (a.parts.length || PARTS[a.open])));
	assert.equal(APPS.length, 14);
});

test('a tile shows its worst part', () => {
	assert.deepEqual(tileState(app('libraries'), statuses), { kind: 'part', text: 'defaults', hint: 'review the defaults' });
	assert.equal(tileState(app('fem'), statuses).kind, 'bad');
	assert.equal(tileState(app('hvac'), statuses), undefined);
	assert.equal(tileState(app('soil'), undefined), undefined);
});

test('a program opens by itself, inside SAEngine or not at all, and says so', () => {
	const soil = { ...app('soil'), hasSetup: true };
	assert.deepEqual(whereOpens({ ...soil, separate: true }, false), { kind: 'own', tag: 'Installed', text: 'Separate program, installed' });
	assert.equal(whereOpens({ ...soil, separate: true }, true).kind, 'own');
	assert.deepEqual(whereOpens(soil, true), { kind: 'inside', text: 'Not installed; opens in SAEngine' });
	assert.equal(whereOpens(app('fem'), true).text, 'Inside SAEngine');
	assert.deepEqual(whereOpens(soil, false), { kind: 'missing', tag: 'Not installed', text: 'SAEngine Soil is not installed' });
	assert.equal(whereOpens(app('fem'), false).tag, 'Needs SAEngine');
});

test('the next step names the program', () => {
	assert.equal(nextStep(APPS, statuses).app.id, 'libraries');
	assert.equal(nextStep(APPS, { ...statuses, next: null }), undefined);
	assert.equal(nextStep(APPS, undefined), undefined);
});

test('dates', () => {
	const now = new Date(2026, 11, 28, 15).getTime();
	assert.equal(when(new Date(2026, 11, 28, 14, 5).getTime(), now), 'today 14:05');
	assert.equal(when(new Date(2026, 11, 27, 23).getTime(), now), 'yesterday');
	assert.equal(when(new Date(2026, 10, 25).getTime(), now), '25 Nov');
	assert.equal(when(new Date(2025, 10, 25).getTime(), now), '25 Nov 2025');
});
