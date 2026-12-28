// Tells when a file of the active project changes, whichever program saved it.
import { realpathSync, watch as fsWatch } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { ignored } from './projects.js';

/** The folder's full name: older Node.js ends the whole program when it watches a short one (RUNNER~1). */
function fullName(root) {
	try {
		return realpathSync.native(root);
	} catch {
		return root;
	}
}

/**
 * Watches one project folder at a time and calls `changed(root)` once its files have been quiet for
 * `delay` ms, or after `longest` ms when they never are. Every `check` ms it looks whether the folder
 * is still the same one: a deleted, renamed or disconnected folder is reported too, and watched
 * again when it is back.
 */
export function createWatcher(changed, { delay = 1000, longest = 15_000, check = 5000, watch = fsWatch } = {}) {
	let current;

	const report = me => {
		clearTimeout(me.timer);
		me.timer = me.since = undefined;
		if (me === current) {
			changed(me.root);
		}
	};
	const touch = me => {
		if (me !== current) {
			return;
		}
		me.since ??= Date.now();
		clearTimeout(me.timer);
		me.timer = setTimeout(report, Math.max(0, Math.min(delay, me.since + longest - Date.now())), me);
	};
	const drop = me => {
		me.handle?.close();
		me.handle = undefined;
	};
	const open = me => {
		try {
			const handle = watch(fullName(me.root), { recursive: true, persistent: false }, (_, file) => {
				// The folder itself is gone: Windows would say so without end. The next look finds it again.
				if (file && path.isAbsolute(String(file))) {
					if (me.handle === handle) {
						drop(me);
						touch(me);
					}
					return;
				}
				// Without a name Windows only says that something changed.
				if (!file || !String(file).split(path.sep).some(ignored)) {
					touch(me);
				}
			});
			me.handle = handle;
			handle.on('error', () => {
				if (me.handle === handle) {
					drop(me);
					touch(me);
				}
			});
		} catch {
			// Not there or not readable now: the next look tries again.
		}
	};
	const look = async (me, first) => {
		const id = await stat(me.root).then(s => s.isDirectory() ? `${s.dev}:${s.ino}` : undefined, () => undefined);
		if (me !== current) {
			return;
		}
		const same = id === me.id;
		if (me.handle && !same && !first) {
			drop(me);
		}
		if (id && !me.handle) {
			open(me);
		}
		me.id = id;
		if (!first && !same) {
			touch(me);
		}
	};
	const close = () => {
		const me = current;
		current = undefined;
		if (me) {
			clearTimeout(me.timer);
			clearInterval(me.looking);
			drop(me);
		}
	};

	return {
		/** Watches `root` instead of the folder before it; undefined watches nothing. */
		watch(root) {
			if (root === current?.root) {
				return;
			}
			close();
			if (root) {
				const me = current = { root };
				open(me);
				void look(me, true);
				me.looking = setInterval(look, check, me);
				me.looking.unref();
			}
		},
		close,
	};
}
