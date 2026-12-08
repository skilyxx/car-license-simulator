/* 生成游戏大厅的桌面/手机预览截图，用于验证全屏版式。
   运行：env -u ELECTRON_RUN_AS_NODE npx electron scripts/capture-lobby.js
   输出：store-assets/screenshots/lobby-desktop.png、lobby-mobile.png
*/
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

const WEB = path.join(__dirname, '..', '..');
const SHOTS = path.join(__dirname, '..', 'store-assets', 'screenshots');
fs.mkdirSync(SHOTS, { recursive: true });
const url = pathToFileURL(path.join(WEB, 'index.html')).href + '?skip=1';
const wait = ms => new Promise(r => setTimeout(r, ms));

async function shot(name, width, height) {
  const win = new BrowserWindow({
    width, height, show: false,
    webPreferences: { nodeIntegration: false, contextIsolation: true, backgroundThrottling: false }
  });
  const errors = [];
  win.webContents.on('console-message', (_, level, message) => {
    if (level >= 2) errors.push(message);
  });
  await win.loadURL(url);
  await wait(1200);
  const out = path.join(SHOTS, name);
  const img = await win.capturePage();
  fs.writeFileSync(out, img.toPNG());
  console.log('写出', out);
  if (errors.length) console.log('控制台错误：', errors.slice(0, 5));
  win.close();
}

async function verifyFlow() {
  const win = new BrowserWindow({
    width: 1280, height: 720, show: false,
    webPreferences: { nodeIntegration: false, contextIsolation: true, backgroundThrottling: false }
  });
  await win.loadURL(url);
  await wait(600);
  const read = () => win.webContents.executeJavaScript(
    "({lobby:document.getElementById('lobby').classList.contains('on'),arena:document.getElementById('arena').classList.contains('on')})");
  console.log('初始状态：', await read());
  await win.webContents.executeJavaScript("document.querySelector('.level-card').click()");
  await wait(700);
  console.log('点击关卡后：', await read());
  await win.webContents.executeJavaScript("document.getElementById('arena-exit').click()");
  await wait(400);
  console.log('退出竞赛后：', await read());
  win.close();
}

app.whenReady().then(async () => {
  await shot('lobby-desktop.png', 1600, 900);
  await shot('lobby-mobile.png', 390, 844);
  await verifyFlow();
  app.quit();
});
