const { contextBridge, ipcRenderer } = require('electron');

const call = channel => async (...args) => {
	const { value, error } = await ipcRenderer.invoke(channel, ...args);
	if (error !== undefined) {
		throw new Error(error);
	}
	return value;
};

contextBridge.exposeInMainWorld('hub', {
	...Object.fromEntries(['state', 'status', 'openApp', 'openFolder', 'selectProject', 'reveal', 'newBuilding', 'newSample', 'pickFolder', 'setSetting', 'repository']
		.map(name => [name, call(name)])),
	onFocus: listener => ipcRenderer.on('focus', () => listener()),
});
