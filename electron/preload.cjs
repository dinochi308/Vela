const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('velaDesktop', {
  getInitialFiles: () => ipcRenderer.invoke('vela:get-initial-files'),
  readFileByPath: (filePath) => {
    // Only pass a plain string across the bridge (no structured payloads).
    if (typeof filePath !== 'string') return Promise.resolve(null);
    return ipcRenderer.invoke('vela:read-file-by-path', filePath);
  },
  saveFile: (filePath, content) =>
    ipcRenderer.invoke('vela:save-file', { filePath, content }),
  saveAsFile: (payload) => {
    const safePayload =
      payload && typeof payload === 'object' && !Array.isArray(payload)
        ? {
            content: payload.content,
            defaultName: payload.defaultName,
            currentFilePath: payload.currentFilePath,
          }
        : null;
    return ipcRenderer.invoke('vela:save-as-file', safePayload);
  },
  onOpenFile: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('vela:open-file', listener);
    return () => ipcRenderer.removeListener('vela:open-file', listener);
  },
});
