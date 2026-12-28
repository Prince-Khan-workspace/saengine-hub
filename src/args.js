// The project another program, a shortcut or the command line asks the Hub to show.
import { stat } from 'node:fs/promises';
import path from 'node:path';

/** What was passed to the Hub itself: no program name, no switches, and from source no app folder. */
export function ownArguments(argv, fromSource) {
	const rest = argv.slice(1).filter(a => !a.startsWith('-'));
	return fromSource ? rest.slice(1) : rest;
}

/** The folder meant by the first argument: a project folder or its .saengine file. Undefined without one. */
export async function projectArgument(args, cwd) {
	// "C:\Projects\Tower\" arrives with the closing quote in it: Windows reads \" as a quote.
	const given = args[0]?.replace(/"$/, '').trim();
	if (!given) {
		return undefined;
	}
	const full = path.resolve(cwd, given);
	const isFile = await stat(full).then(s => s.isFile(), () => false);
	return isFile && full.toLowerCase().endsWith('.saengine') ? path.dirname(full) : full;
}
