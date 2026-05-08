const {
  app,
  BrowserWindow,
  Tray,
  Menu,
  nativeImage,
  ipcMain,
  shell,
} = require('electron');
const path = require('path');
const fs = require('fs');
const { execFile, exec } = require('child_process');
const { promisify } = require('util');
const execFileAsync = promisify(execFile);
const execAsync = promisify(exec);

let tray = null;
let mainWindow = null;

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

function loadIconPng() {
  const iconPath = path.join(__dirname, 'icon.png');
  try {
    if (fs.existsSync(iconPath)) {
      const img = nativeImage.createFromPath(iconPath);
      if (!img.isEmpty()) {
        return img;
      }
    }
  } catch (_) {
    /* ignore */
  }
  return null;
}

/** Main window / taskbar icon (dev + packaged app branding). */
function getWindowIcon() {
  return loadIconPng() || undefined;
}

function createTrayIcon() {
  const full = loadIconPng();
  try {
    if (full) {
      const size = process.platform === 'win32' ? 32 : 22;
      return full.resize({ width: size, height: size });
    }
  } catch (_) {
    /* fallback below */
  }
  const size = 24;
  const canvas = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">
    <rect rx="5" width="${size}" height="${size}" fill="#050508"/>
    <rect x="7" y="8" width="10" height="8" rx="1" fill="#1a2332" stroke="#00e676" stroke-width="1"/>
    <rect x="9" y="10" width="6" height="3" fill="#00e676" opacity="0.9"/>
  </svg>`;
  const dataUrl = `data:image/svg+xml;base64,${Buffer.from(canvas).toString('base64')}`;
  return nativeImage.createFromDataURL(dataUrl);
}

function createWindow() {
  const winIcon = getWindowIcon();
  mainWindow = new BrowserWindow({
    width: 920,
    height: 640,
    minWidth: 640,
    minHeight: 480,
    show: false,
    frame: false,
    backgroundColor: '#030308',
    title: 'Portkilla',
    ...(winIcon ? { icon: winIcon } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.loadFile(path.join(__dirname, 'index.html'));

  const sendMax = () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('window:maximized-changed', mainWindow.isMaximized());
    }
  };
  mainWindow.on('maximize', sendMax);
  mainWindow.on('unmaximize', sendMax);

  mainWindow.on('close', (e) => {
    if (!app.isQuiting) {
      e.preventDefault();
      mainWindow.hide();
    }
  });
}

function createTray() {
  const icon = createTrayIcon();
  tray = new Tray(icon);
  tray.setToolTip('Portkilla — listening ports');

  const menu = Menu.buildFromTemplate([
    {
      label: 'Open Portkilla',
      click: () => {
        mainWindow?.show();
        mainWindow?.focus();
      },
    },
    { type: 'separator' },
    {
      label: 'Quit',
      click: () => {
        app.isQuiting = true;
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(menu);

  tray.on('click', () => {
    if (mainWindow) {
      if (mainWindow.isVisible()) {
        mainWindow.hide();
      } else {
        mainWindow.show();
        mainWindow.focus();
      }
    }
  });
}

async function runNetstat() {
  const { stdout } = await execFileAsync(
    'netstat',
    ['-ano', '-p', 'tcp'],
    { encoding: 'utf8', windowsHide: true }
  );
  const { stdout: udpOut } = await execFileAsync(
    'netstat',
    ['-ano', '-p', 'udp'],
    { encoding: 'utf8', windowsHide: true }
  );
  return { tcp: stdout, udp: udpOut };
}

function parseNetstatCombined(tcpBlock, udpBlock) {
  const rows = [];
  const seen = new Set();

  function addRow(proto, localAddr, state, pid) {
    const m = /^(.+):(\d+)$/.exec(localAddr.trim());
    if (!m) return;
    const address = m[1];
    const port = parseInt(m[2], 10);
    if (Number.isNaN(port)) return;
    const pidNum = parseInt(String(pid).trim(), 10);
    if (Number.isNaN(pidNum)) return;

    const key = `${proto}:${address}:${port}:${pidNum}`;
    if (seen.has(key)) return;
    seen.add(key);

    rows.push({
      proto,
      address,
      port,
      state: state || '—',
      pid: pidNum,
    });
  }

  function parseBlock(text, proto) {
    const lines = text.split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('Active') || trimmed.startsWith('Proto')) {
        continue;
      }
      const parts = trimmed.split(/\s+/);
      if (parts[0] !== 'TCP' && parts[0] !== 'UDP') continue;

      if (parts[0] === 'TCP') {
        if (parts.length >= 5) {
          const state = parts[3];
          const pid = parts[4];
          if (state === 'LISTENING') {
            addRow('TCP', parts[1], state, pid);
          }
        }
      } else {
        if (parts.length >= 4) {
          const pid = parts[parts.length - 1];
          addRow('UDP', parts[1], 'UDP', pid);
        }
      }
    }
  }

  parseBlock(tcpBlock, 'TCP');
  parseBlock(udpBlock, 'UDP');
  rows.sort((a, b) => a.port - b.port || a.proto.localeCompare(b.proto));
  return rows;
}

async function getProcessName(pid) {
  try {
    const { stdout } = await execAsync(
      `chcp 65001 >nul & wmic process where ProcessId=${pid} get Name /value`,
      { encoding: 'utf8', windowsHide: true }
    );
    const line = stdout.split(/\r?\n/).find((l) => l.startsWith('Name='));
    if (line) return line.replace(/^Name=/, '').trim();
  } catch (_) {
    /* ignore */
  }
  return '';
}

async function getProcessPathWin(pid) {
  try {
    const { stdout } = await execAsync(
      `chcp 65001 >nul & wmic process where ProcessId=${pid} get ExecutablePath /value`,
      { encoding: 'utf8', windowsHide: true }
    );
    const line = stdout.split(/\r?\n/).find((l) => l.startsWith('ExecutablePath='));
    if (line) {
      const p = line.replace(/^ExecutablePath=/, '').trim();
      return p || null;
    }
  } catch (_) {
    /* ignore */
  }
  return null;
}

ipcMain.handle('ports:list', async () => {
  const { tcp, udp } = await runNetstat();
  const raw = parseNetstatCombined(tcp, udp);
  const nameCache = new Map();
  const out = [];
  for (const row of raw) {
    let name = nameCache.get(row.pid);
    if (name === undefined) {
      name = await getProcessName(row.pid);
      nameCache.set(row.pid, name);
    }
    out.push({ ...row, processName: name || '—' });
  }
  return out;
});

ipcMain.handle('process:path', async (_e, pid) => {
  if (typeof pid !== 'number' || pid < 1) return null;
  return getProcessPathWin(pid);
});

ipcMain.handle('window:minimize', () => {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.minimize();
});

ipcMain.handle('window:toggleMaximize', () => {
  if (!mainWindow || mainWindow.isDestroyed()) return false;
  if (mainWindow.isMaximized()) {
    mainWindow.unmaximize();
  } else {
    mainWindow.maximize();
  }
  return mainWindow.isMaximized();
});

ipcMain.handle('window:close', () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.hide();
  }
});

ipcMain.handle('window:isMaximized', () => {
  return Boolean(mainWindow && !mainWindow.isDestroyed() && mainWindow.isMaximized());
});

ipcMain.handle('process:kill', async (_e, pid) => {
  if (typeof pid !== 'number' || pid < 1) {
    return { ok: false, error: 'Invalid PID' };
  }
  try {
    await execFileAsync('taskkill', ['/PID', String(pid), '/F'], {
      windowsHide: true,
    });
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err.message || String(err),
    };
  }
});

ipcMain.handle('settings:openAtLoginGet', () => {
  return app.getLoginItemSettings().openAtLogin;
});

ipcMain.handle('settings:openAtLoginSet', (_e, enabled) => {
  app.setLoginItemSettings({
    openAtLogin: Boolean(enabled),
    path: process.execPath,
    args: [],
  });
  return app.getLoginItemSettings().openAtLogin;
});

ipcMain.handle('shell:openPath', (_e, target) => {
  if (typeof target === 'string' && target.length > 0) {
    shell.showItemInFolder(target);
    return true;
  }
  return false;
});

app.whenReady().then(() => {
  createWindow();
  createTray();

  const firstRunFlag = path.join(app.getPath('userData'), '.first-run');
  try {
    if (!fs.existsSync(firstRunFlag)) {
      app.setLoginItemSettings({
        openAtLogin: true,
        path: process.execPath,
      });
      fs.writeFileSync(firstRunFlag, '1', 'utf8');
    }
  } catch (_) {
    /* ignore */
  }

  if (process.platform === 'darwin') {
    app.dock?.hide();
  }
});

app.on('window-all-closed', () => {
  /* tray keeps app alive on Windows */
});

app.on('before-quit', () => {
  app.isQuiting = true;
});
