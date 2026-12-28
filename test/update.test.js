import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { checkForUpdate, clearUpdates, compareVersions, downloadUpdate, parseSum, pickUpdate } from '../src/update.js';

const setup = version => `SAEngine-Hub-x64-user-setup-${version}.exe`;
const release = (version, { sum = true, name = setup(version), ...rest } = {}) => ({
	tag_name: `v${version}`, html_url: `https://example.test/${version}`, ...rest,
	assets: [name, ...(sum ? [`${name}.sha256`] : [])].map(n => ({ name: n, browser_download_url: `https://example.test/${n}`, size: 5 })),
});
const pick = (current, ...releases) => pickUpdate(releases, current)?.version;

test('versions are ordered as SemVer', () => {
	const order = ['0.1.0-alpha.2', '0.1.0-alpha.10', '0.1.0-beta', '0.1.0', '0.1.1', '0.10.0'];
	for (let i = 1; i < order.length; i++) {
		assert.ok(compareVersions(order[i - 1], order[i]) < 0, order[i]);
		assert.ok(compareVersions(order[i], order[i - 1]) > 0, order[i]);
	}
	assert.equal(compareVersions('1.0.0', 'v1.0.0'), 0);
	assert.equal(compareVersions('1.0', '1.0.0'), undefined);
});

test('the newest release with a setup and a checksum is offered', () => {
	assert.equal(pick('0.1.0', release('0.2.0'), release('0.3.0-alpha.1', { prerelease: true }), release('0.1.5')), '0.3.0-alpha.1');
	assert.equal(pick('0.1.0', release('0.1.0'), release('0.0.9')), undefined);
	assert.equal(pick('0.1.0', release('0.2.0', { draft: true })), undefined);
	assert.equal(pick('0.1.0', release('0.2.0', { sum: false })), undefined);
	assert.equal(pick('0.1.0', release('nonsense')), undefined);
	assert.equal(pick('0.1.0', { tag_name: 'v9', assets: undefined }), undefined);
});

test('the setup of another program is never offered', () => {
	for (const name of ['SAEngine-x64-user-setup-9.0.0.exe', 'SAEngine-Soil-x64-user-setup-9.0.0.exe']) {
		assert.equal(pick('0.1.0', release('9.0.0', { name })), undefined);
	}
});

test('a checksum file must name the setup', () => {
	const hash = 'AB'.repeat(32);
	assert.equal(parseSum(`${hash} *a.exe\r\n`, 'a.exe'), hash.toLowerCase());
	assert.equal(parseSum(`${hash}  a.exe`, 'a.exe'), hash.toLowerCase());
	assert.equal(parseSum(hash, 'a.exe'), hash.toLowerCase());
	assert.equal(parseSum(`${hash} *b.exe`, 'a.exe'), undefined);
	assert.equal(parseSum('Not found', 'a.exe'), undefined);
});

let dir;
let server;
let base;
const files = {};
before(async () => {
	dir = await mkdtemp(path.join(os.tmpdir(), 'hub-update-'));
	server = http.createServer((q, r) => {
		const body = files[q.url];
		r.writeHead(typeof body === 'number' ? body : body === undefined ? 404 : 200).end(typeof body === 'number' ? '' : body);
	});
	await new Promise(done => server.listen(0, '127.0.0.1', done));
	base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
	server.closeAllConnections();
	server.close();
	await rm(dir, { recursive: true, force: true });
});

test('the release list is read, and every failure is put in words', async () => {
	files['/list'] = JSON.stringify([release('0.2.0')]);
	assert.equal((await checkForUpdate(fetch, `${base}/list`, '0.1.0')).version, '0.2.0');
	assert.equal(await checkForUpdate(fetch, `${base}/list`, '0.2.0'), undefined);
	await assert.rejects(checkForUpdate(fetch, `${base}/none`, '0.1.0'), /not published/);
	files['/busy'] = 403;
	await assert.rejects(checkForUpdate(fetch, `${base}/busy`, '0.1.0'), /Too many/);
	files['/odd'] = '{}';
	await assert.rejects(checkForUpdate(fetch, `${base}/odd`, '0.1.0'), /not available/);
	await assert.rejects(checkForUpdate(fetch, 'http://127.0.0.1:1/', '0.1.0'), /could not be reached/);
});

test('a setup is kept only when its checksum is right', async () => {
	const file = setup('0.2.0');
	const update = { file, url: `${base}/setup`, sumUrl: `${base}/sum` };
	const sum = createHash('sha256').update('setup').digest('hex');
	files['/setup'] = 'setup';
	files['/sum'] = `${sum} *${file}`;
	const got = await downloadUpdate(fetch, update, dir);
	assert.deepEqual(got, { file: path.join(dir, file), sum });
	assert.equal(await readFile(got.file, 'utf8'), 'setup');
	await rm(got.file);

	files['/setup'] = 'other';
	await assert.rejects(downloadUpdate(fetch, update, dir), /does not match/);
	files['/setup'] = 404;
	await assert.rejects(downloadUpdate(fetch, update, dir), /HTTP 404/);
	await assert.rejects(downloadUpdate(fetch, { ...update, sumUrl: `${base}/none` }, dir), /was not downloaded/);
	assert.deepEqual(await readdir(dir), []);
});

test('old setups are deleted, a newer one stays', async () => {
	for (const name of [setup('0.1.0'), setup('0.2.0'), `${setup('0.3.0')}.part`, 'notes.txt']) {
		await writeFile(path.join(dir, name), '');
	}
	await clearUpdates(dir, '0.1.0');
	assert.deepEqual((await readdir(dir)).sort(), [setup('0.2.0'), 'notes.txt'].sort());
});
