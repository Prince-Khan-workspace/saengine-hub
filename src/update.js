// Looks for a newer Hub among the releases of its repository, and downloads its setup when asked.
// Same rules as SAEngine's own check (saengineUpdate/common/updateCheck.ts): drafts are never offered,
// pre-releases are, and a setup counts only with a .sha256 file beside it. Nothing installs by itself.
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readdir, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

/** A setup of the Hub. Those of the other programs have another name and are never offered here. */
export const SETUP = /^SAEngine-Hub-x64-user-setup-([0-9A-Za-z.-]+)\.exe$/;

function parseVersion(version) {
	const m = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(version.trim());
	const pre = m?.[4]?.split('.') ?? [];
	return m && !pre.includes('') ? { core: m.slice(1, 4).map(Number), pre } : undefined;
}

/** SemVer order: negative when `a` is older than `b`; undefined when either is not a version. */
export function compareVersions(a, b) {
	const [x, y] = [parseVersion(a), parseVersion(b)];
	if (!x || !y) {
		return undefined;
	}
	for (let i = 0; i < 3; i++) {
		if (x.core[i] !== y.core[i]) {
			return x.core[i] - y.core[i];
		}
	}
	if (!x.pre.length || !y.pre.length) {
		return y.pre.length - x.pre.length;
	}
	for (let i = 0; i < Math.min(x.pre.length, y.pre.length); i++) {
		const [p, q] = [x.pre[i], y.pre[i]];
		const [pn, qn] = [p, q].map(v => /^\d+$/.test(v));
		if (pn && qn ? Number(p) !== Number(q) : p !== q) {
			return pn && qn ? Number(p) - Number(q) : pn ? -1 : qn ? 1 : p < q ? -1 : 1;
		}
	}
	return x.pre.length - y.pre.length;
}

/** The newest release with a setup and its .sha256 that is newer than `current`; undefined without one. */
export function pickUpdate(releases, current) {
	let best;
	for (const release of releases) {
		for (const asset of release.draft ? [] : release.assets ?? []) {
			const version = SETUP.exec(asset.name)?.[1];
			const sum = version && release.assets.find(a => a.name === `${asset.name}.sha256`);
			if (sum && compareVersions(version, best?.version ?? current) > 0) {
				best = {
					version, title: release.name || release.tag_name, notes: release.body ?? '', page: release.html_url,
					file: asset.name, url: asset.browser_download_url, size: asset.size, sumUrl: sum.browser_download_url,
				};
			}
		}
	}
	return best;
}

/** The hash in a .sha256 file (`<hash> *<file>`). Undefined when it has none or names another file. */
export function parseSum(text, file) {
	for (const line of text.split(/\r?\n/)) {
		const m = /^\s*([0-9a-f]{64})(?:\s+\*?(.+?))?\s*$/i.exec(line);
		if (m) {
			return m[2] === undefined || m[2] === file ? m[1].toLowerCase() : undefined;
		}
	}
	return undefined;
}

export async function sha256(file) {
	const hash = createHash('sha256');
	await pipeline(createReadStream(file), hash);
	return hash.digest('hex');
}

/** Asks the release list at `url`. Throws with a message for the engineer. */
export async function checkForUpdate(fetch, url, current) {
	let answer;
	try {
		answer = await fetch(url, { headers: { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' }, signal: AbortSignal.timeout(20_000) });
	} catch {
		throw new Error('The release list could not be reached. Check the internet connection and try again.');
	}
	if (answer.status === 404) {
		throw new Error('Releases of the Hub are not published online yet.');
	}
	if (answer.status === 403 || answer.status === 429) {
		throw new Error('Too many update checks from this network just now. Try again in an hour.');
	}
	const releases = answer.ok ? await answer.json().catch(() => undefined) : undefined;
	if (!Array.isArray(releases)) {
		throw new Error('The release list is not available just now. Try again later.');
	}
	return pickUpdate(releases, current);
}

/** Downloads the setup of `update` into `folder` and checks it. Returns {file, sum}; keeps nothing that does not match. */
export async function downloadUpdate(fetch, update, folder, { signal, progress } = {}) {
	const answer = await fetch(update.sumUrl, { signal: AbortSignal.timeout(20_000) });
	const sum = answer.ok ? parseSum(await answer.text(), update.file) : undefined;
	if (!sum) {
		throw new Error('The checksum of this release could not be read, so its setup was not downloaded.');
	}
	const file = path.join(folder, update.file);
	const part = `${file}.part`;
	await mkdir(folder, { recursive: true });
	try {
		const setup = await fetch(update.url, { signal });
		if (!setup.ok || !setup.body) {
			throw new Error(`The setup could not be downloaded (HTTP ${setup.status}).`);
		}
		let read = 0;
		await pipeline(Readable.fromWeb(setup.body), async function* (chunks) {
			for await (const chunk of chunks) {
				progress?.(read += chunk.length);
				yield chunk;
			}
		}, createWriteStream(part), { signal });
		if (await sha256(part) !== sum) {
			throw new Error('The downloaded setup does not match the checksum of its release. It was deleted.');
		}
		await rename(part, file);
	} catch (e) {
		await rm(part, { force: true });
		throw e;
	}
	return { file, sum };
}

/** Deletes downloaded setups that are not newer than the running Hub, and broken downloads. */
export async function clearUpdates(folder, current) {
	for (const name of await readdir(folder).catch(() => [])) {
		const version = SETUP.exec(name)?.[1];
		if (name.endsWith('.part') || version && !(compareVersions(version, current) > 0)) {
			await rm(path.join(folder, name), { force: true }).catch(() => { });
		}
	}
}
