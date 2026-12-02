const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const { isMarkdownPath, filterMarkdownArgv, createFileOps } = require('./fileOps.cjs');
const { applyLegacyUserDataPath } = require('./userDataPath.cjs');

// Keep Vela as the runtime app name while pinning userData to the legacy
// directory before single-instance lock acquisition and app.whenReady().
app.setName('Vela');
applyLegacyUserDataPath(app);

let mainWindow = null;
let pendingFilePaths = [];

const {
  readMarkdownPayload,
  handleSaveFile,
  handleSaveAsFile,
} = createFileOps({ fsModule: fs });

function sendFilesToWindow(paths) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  for (const p of paths) {
    const payload = readMarkdownPayload(p);
    if (payload) {
      mainWindow.webContents.send('vela:open-file', payload);
    }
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
  pendingFilePaths = filterMarkdownArgv(process.argv.slice(1), fs);

  app.on('second-instance', (_event, commandLine) => {
    const files = filterMarkdownArgv(commandLine.slice(1), fs);
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
      if (files.length > 0) {
        sendFilesToWindow(files);
      }
    }
  });

  // macOS: files opened via Finder double-click or "Open with" arrive here.
  // Before the window exists (or while loading), queue them for the initial
  // handshake; afterwards push them straight into the existing window.
  app.on('open-file', (event, filePath) => {
    event.preventDefault();
    if (!isMarkdownPath(filePath)) return;
    try {
      if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) return;
    } catch {
      return;
    }
    if (app.isReady() && mainWindow && !mainWindow.isDestroyed()) {
      sendFilesToWindow([filePath]);
    } else {
      pendingFilePaths.push(filePath);
    }
  });

  ipcMain.handle('vela:get-initial-files', () => {
    const payloads = pendingFilePaths
      .map(readMarkdownPayload)
      .filter(Boolean);
    pendingFilePaths = [];
    return payloads;
  });

  // Re-open a file from the renderer's "recent files" list. The path was
  // originally opened by an explicit user action (double-click, picker, or
  // CLI), so it is treated as user-authorized for reading. Reads are still
  // restricted to markdown/text extensions and go through the same
  // readMarkdownPayload path, which registers the file into the session
  // whitelist (enabling save-back for this session, same as any open).
  ipcMain.handle('vela:read-file-by-path', (_event, filePath) => {
    if (typeof filePath !== 'string' || filePath.trim().length === 0) return null;
    if (!isMarkdownPath(filePath)) return null;
    try {
      if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) return null;
    } catch {
      return null;
    }
    return readMarkdownPayload(filePath);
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
