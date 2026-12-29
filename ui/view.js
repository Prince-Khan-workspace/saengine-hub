// What the pages show, worked out from the project's part statuses. No DOM here, so it is tested alone.

const KIND = { done: 'done', inProgress: 'part', defaults: 'part', notStarted: 'none', stale: 'warn', failed: 'bad', error: 'bad' };
const RANK = ['error', 'failed', 'stale', 'inProgress', 'defaults', 'notStarted', 'done'];
const WORDS = { done: 'done', inProgress: 'in progress', defaults: 'defaults', notStarted: 'not started', stale: 'out of date', failed: 'checks fail', error: 'cannot be read' };

/** The state shown on a program's tile: its worst part. Undefined when the program has no part of its own. */
export function tileState(app, statuses) {
	const own = (statuses?.parts ?? []).filter(p => app.parts.includes(p.part));
	const worst = own.sort((a, b) => RANK.indexOf(a.state) - RANK.indexOf(b.state))[0];
	return worst && {
		kind: KIND[worst.state] ?? 'none',
		text: worst.text || WORDS[worst.state] || worst.state,
		hint: worst.hint ?? undefined,
	};
}

/**
 * Where a program opens: as its own installed program, inside SAEngine, or nowhere on this computer.
 * `tag` is the word on its tile, `text` the sentence for the list of programs.
 */
export function whereOpens(app, hasSaengine) {
	if (app.separate) {
		return { kind: 'own', tag: 'Installed', text: 'Separate program, installed' };
	}
	if (hasSaengine) {
		return { kind: 'inside', text: app.hasSetup ? 'Not installed; opens in SAEngine' : 'Inside SAEngine' };
	}
	return app.hasSetup ? { kind: 'missing', tag: 'Not installed', text: `SAEngine ${app.name} is not installed` }
		: { kind: 'missing', tag: 'Needs SAEngine', text: 'Needs SAEngine, which is not installed' };
}

/** The step the engine names next: the program to open and what to do there. */
export function nextStep(apps, statuses) {
	const part = statuses?.parts?.find(p => p.part === statuses.next);
	const app = part && apps.find(a => a.parts.includes(part.part));
	return app && { app, hint: part.hint || tileState(app, statuses).text };
}

/** "today 14:05", "yesterday", "12 Dec", "12 Dec 2025". */
export function when(time, now = Date.now()) {
	const date = new Date(time);
	const day = d => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
	const days = Math.round((day(new Date(now)) - day(date)) / 86_400_000);
	if (days <= 0) {
		return `today ${date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
	}
	if (days === 1) {
		return 'yesterday';
	}
	const year = date.getFullYear() === new Date(now).getFullYear() ? undefined : 'numeric';
	return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year });
}
