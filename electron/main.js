/* Desktop shell: starts the built-in game/multiplayer server and opens the game window. */
'use strict';
const { app, BrowserWindow, Menu, shell } = require('electron');
const path = require('path');
const { startServer } = require('../server/server.js');

let win = null;
let srv = null;

if (!app.requestSingleInstanceLock()) app.quit();

async function createWindow() {
  try {
    srv = await startServer({ port: 7777, log: () => {} });
  } catch (e) {
    srv = null; // fall back to file mode (single-player / hot-seat still work)
  }
  win = new BrowserWindow({
    width: 1440, height: 860, minWidth: 960, minHeight: 600,
    backgroundColor: '#0c0805', title: '德州酒馆 · Hold\'em Saloon',
    icon: path.join(__dirname, 'icon.png'), autoHideMenuBar: true, show: false,
    webPreferences: { contextIsolation: true, nodeIntegration: false },
  });
  Menu.setApplicationMenu(null);
  win.once('ready-to-show', () => win.show());
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
    if (input.key === 'F12' && input.control && input.shift) win.webContents.toggleDevTools();
  });
  if (srv) await win.loadURL(`http://localhost:${srv.port}/`);
  else await win.loadFile(path.join(__dirname, '..', 'public', 'index.html'));
}

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.whenReady().then(createWindow);
app.on('window-all-closed', () => {
  if (srv) srv.close();
  app.quit();
});
