const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('velaDesktop', {
  getInitialFiles: () => ipcRenderer.invoke('vela:get-initial-files'),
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
