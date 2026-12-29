const { contextBridge, ipcRenderer } = require('electron');

const call = channel => async (...args) => {
	const { value, error } = await ipcRenderer.invoke(channel, ...args);
	if (error !== undefined) {
		throw new Error(error);
	}
	return value;
};

contextBridge.exposeInMainWorld('hub', {
	...Object.fromEntries(['state', 'status', 'openApp', 'openFolder', 'selectProject', 'reveal', 'newBuilding', 'newSample', 'pickFolder', 'setSetting', 'repository', 'source',
		'updateState', 'checkUpdates', 'skipUpdate', 'downloadUpdate', 'cancelDownload', 'runUpdate', 'releasePage']
		.map(name => [name, call(name)])),
	/** Events: focus, changed (root), show (another program chose a project), update. */
	on: (event, listener) => {
		if (['focus', 'changed', 'show', 'update'].includes(event)) {
			ipcRenderer.on(event, (_, value) => listener(value));
		}
	},
});
