// Where a program of the suite was installed, from its entry in Windows' list of installed apps.
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const LIST = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall';

/**
 * The registry key as the text of a .reg file; undefined when there is no such key.
 * Exported to a file because that is UTF-16: what reg.exe prints loses letters outside the console's code page.
 */
async function exportKey(key) {
	const file = path.join(os.tmpdir(), `saengine-hub-${randomUUID()}.reg`);
	const reg = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'reg.exe');
	try {
		await new Promise((resolve, reject) => execFile(reg, ['export', key, file, '/y'], { windowsHide: true, timeout: 5000 }, e => e ? reject(e) : resolve()));
		return await readFile(file, 'utf16le');
	} catch {
		return undefined;
	} finally {
		await rm(file, { force: true }).catch(() => { });
	}
}

/** One text value of an exported key. */
export function textValue(exported, name) {
	for (const line of exported.split(/\r?\n/)) {
		const m = /^"((?:[^"\\]|\\.)*)"="((?:[^"\\]|\\.)*)"$/.exec(line);
		if (m?.[1] === name) {
			return m[2].replace(/\\(.)/g, '$1');
		}
	}
	return undefined;
}

/** The folder the setup with one of these AppIds wrote to. Undefined when none is installed for this user. */
export async function installedFolder(appIds, read = exportKey) {
	for (const id of appIds) {
		const entry = await read(`${LIST}\\{${id}}_is1`);
		const folder = entry && (textValue(entry, 'InstallLocation') || textValue(entry, 'Inno Setup: App Path'));
		if (folder && path.isAbsolute(folder)) {
			return path.normalize(folder);
		}
	}
	return undefined;
}
