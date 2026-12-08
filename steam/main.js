/* 科目二物理实验室 · Steam Edition — Electron 主进程
   职责：启动无浏览器外壳的游戏窗口、提供 Steam 桥接、本地云存档目录、退出入口。
   Steamworks SDK 为可选依赖：未安装时全部功能降级为本地文件，游戏仍可运行。
*/
const { app, BrowserWindow, ipcMain, Menu } = require('electron');
const path = require('path');
const fs = require('fs');

const ROOT = __dirname;
let steamClient = null;
let steamAppId = 480;

function readAppId() {
  const fromEnv = Number(process.env.STEAM_APPID);
  if (Number.isInteger(fromEnv) && fromEnv > 0) return fromEnv;
  // 优先读取 exe 同目录（extraResources），其次读取打包内的副本
  for (const base of [path.dirname(process.execPath), ROOT]) {
    try {
      const n = Number(fs.readFileSync(path.join(base, 'steam_appid.txt'), 'utf8').trim());
      if (Number.isInteger(n) && n > 0) return n;
    } catch (_) { /* 继续尝试下一个位置 */ }
  }
  return 480;
}

function initSteam() {
  steamAppId = readAppId();
  try {
    const sw = require('steamworks.js');
    if (sw && typeof sw.init === 'function') {
      steamClient = sw.init(steamAppId);
      console.log('[Steam] SDK initialized, AppID =', steamAppId);
    } else {
      console.warn('[Steam] steamworks.js 无 init，使用本地桥接');
    }
  } catch (e) {
    console.warn('[Steam] SDK 不可用，使用本地桥接：', e.message);
  }
}

function steamStatus() {
  return { sdk: !!steamClient, appId: steamAppId, available: !!steamClient };
}

function unlockAchievement(id) {
  try {
    if (!steamClient) return;
    if (steamClient.achievement && typeof steamClient.achievement.activate === 'function') {
      steamClient.achievement.activate(id);
    } else if (typeof steamClient.achievementActivate === 'function') {
      steamClient.achievementActivate(id);
    }
  } catch (e) {
    console.warn('[Steam] 成就解锁失败：', id, e.message);
  }
}

function cloudDir() {
  const dir = path.join(app.getPath('userData'), 'steam-cloud');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}
function safeName(name) { return String(name).replace(/[^a-zA-Z0-9_.-]/g, '_'); }

function saveFile(name, data) {
  try {
    fs.writeFileSync(path.join(cloudDir(), safeName(name)), String(data), 'utf8');
    return true;
  } catch (e) {
    console.warn('[save] 写入失败：', e.message);
    return false;
  }
}
function loadFile(name) {
  try { return fs.readFileSync(path.join(cloudDir(), safeName(name)), 'utf8'); }
  catch (_) { return null; }
}

ipcMain.on('steam:status', e => { e.returnValue = steamStatus(); });
ipcMain.on('steam:unlock', (e, id) => unlockAchievement(id));
ipcMain.on('steam:quit', () => app.quit());
ipcMain.on('steam:saveFile', (e, name, data) => { e.returnValue = saveFile(name, data); });
ipcMain.on('steam:loadFile', (e, name) => { e.returnValue = loadFile(name); });

let win = null;
function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1024,
    minHeight: 640,
    backgroundColor: '#0a101c',
    icon: path.join(ROOT, 'assets', 'icon.ico'),
    webPreferences: {
      preload: path.join(ROOT, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false
    }
  });
  win.loadFile(path.join(ROOT, 'web', 'index.html'));
}

app.whenReady().then(() => {
  initSteam();
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    {
      label: '文件',
      submenu: [
        { label: '退出', accelerator: 'CmdOrCtrl+Q', click: () => app.quit() }
      ]
    },
    {
      label: '视图',
      submenu: [
        { label: '全屏', accelerator: 'F11', click: () => { if (win) win.setFullScreen(!win.isFullScreen()); } },
        { role: 'reload' },
        { role: 'toggleDevTools' }
      ]
    }
  ]));
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => {
  try { if (steamClient && typeof steamClient.shutdown === 'function') steamClient.shutdown(); }
  catch (_) { /* 退出时不阻塞 */ }
});
