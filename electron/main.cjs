const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const { isMarkdownPath, filterMarkdownArgv, createFileOps } = require('./fileOps.cjs');
const { createRecentFileService } = require('./recentFiles.cjs');
const { createPendingFileQueue } = require('./pendingFiles.cjs');
const { applyLegacyUserDataPath } = require('./userDataPath.cjs');

// Keep Vela as the runtime app name while pinning userData to the legacy
// directory before single-instance lock acquisition and app.whenReady().
app.setName('Vela');
applyLegacyUserDataPath(app);

let mainWindow = null;
// Tracks whether the renderer finished mounting (first get-initial-files
// handshake). Until then, files arriving from the OS must be queued, never
// sent — webContents.send would silently drop them.
let rendererReady = false;

const {
  readMarkdownPayload,
  handleSaveFile,
  handleSaveAsFile,
} = createFileOps({ fsModule: fs });

// Authoritative recent-files list: main-process owned, persisted in userData.
// vela:read-file-by-path only serves paths present in this list, so a
// compromised renderer cannot read (and then write via the whitelist) files
// the user never opened. The renderer's localStorage copy is display-only.
const recentFilesService = createRecentFileService({
  fsModule: fs,
  storagePath: path.join(app.getPath('userData'), 'recent-files.json'),
  fileOps: { readMarkdownPayload },
});

// Files that arrived before the renderer was ready; drained by the
// get-initial-files handshake. Deduplicated so argv + macOS open-file for
// the same path never open two tabs.
const pendingFileQueue = createPendingFileQueue();

function sendFilesToWindow(paths) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  for (const p of paths) {
    const payload = readMarkdownPayload(p);
    if (payload) {
      // Successful read = the user is actually opening this file; record it
      // in the authoritative recent list (renderer mirrors it for display).
      recentFilesService.addPath(p);
      mainWindow.webContents.send('vela:open-file', payload);
    }
  }
}

// Files coming from the OS (argv, second-instance, open-file). Ready = window
// exists and renderer mounted; otherwise queue for the handshake. Queued
// files are opened once get-initial-files drains the queue.
function routeIncomingFiles(paths) {
  if (paths.length === 0) return;
  if (mainWindow && !mainWindow.isDestroyed() && rendererReady) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
    sendFilesToWindow(paths);
  } else {
    pendingFileQueue.pushMany(paths);
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 760,
    minHeight: 520,
    title: 'Vela',
    icon: path.join(__dirname, '..', 'build', 'icon.ico'),
    backgroundColor: '#121316',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.setMenuBarVisibility(false);

  // Block in-window navigation away from the local app bundle (defense in depth)
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('file://')) {
      event.preventDefault();
    }
  });

  // Open external links in default system browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  const distIndex = path.join(__dirname, '..', 'dist', 'index.html');
  void mainWindow.loadFile(distIndex);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// Single-instance lock so double-clicking .md files opens in existing window
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  pendingFileQueue.pushMany(filterMarkdownArgv(process.argv.slice(1), fs));

  app.on('second-instance', (_event, commandLine) => {
    const files = filterMarkdownArgv(commandLine.slice(1), fs);
    routeIncomingFiles(files);
  });

  // macOS: files opened via Finder double-click or "Open with" arrive here.
  // Deduplicated against the queue so argv + open-file for the same path
  // never produce two tabs.
  app.on('open-file', (event, filePath) => {
    event.preventDefault();
    if (!isMarkdownPath(filePath)) return;
    try {
      if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) return;
    } catch {
      return;
    }
    if (pendingFileQueue.has(filePath)) return;
    routeIncomingFiles([filePath]);
  });

  ipcMain.handle('vela:get-initial-files', () => {
    const queued = pendingFileQueue.drain();
    const payloads = [];
    for (const p of queued) {
      const payload = readMarkdownPayload(p);
      if (payload) {
        recentFilesService.addPath(p);
        payloads.push(payload);
      }
    }
    rendererReady = true;
    return payloads;
  });

  // Re-open a file from the recent list. Access is granted ONLY against the
  // main-process authoritative list (paths the user actually opened before);
  // anything else is rejected before any I/O. A successful read goes through
  // readMarkdownPayload — same size cap, and it registers the path into the
  // session write whitelist because this call is the open-as-tab action.
  ipcMain.handle('vela:read-file-by-path', (_event, filePath) => {
    return recentFilesService.openByPath(filePath);
  });

  ipcMain.handle('vela:save-file', (_event, payload) => {
    return handleSaveFile(payload);
  });

  ipcMain.handle('vela:save-as-file', (_event, payload) => {
    const parentWindow = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
    return handleSaveAsFile(payload, {
      showSaveDialog: dialog.showSaveDialog.bind(dialog),
      parentWindow,
    });
  });

  app.whenReady().then(() => {
    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
      }
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
