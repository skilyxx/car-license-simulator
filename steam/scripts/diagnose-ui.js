// 诊断大厅真实行为：3D 是否渲染、键盘是否生效、底部关卡按钮是否有反馈。
// 运行：env -u ELECTRON_RUN_AS_NODE npx electron scripts/diagnose-ui.js
// 只读 DOM，不依赖页面内部 JS 变量；任何异常都会写日志并退出。
const fs = require('fs');
const path = require('path');
const { app, BrowserWindow } = require('electron');

const ROOT = path.resolve(__dirname, '..', '..');
const SHOTS = path.join(ROOT, 'steam', 'store-assets', 'screenshots');
fs.mkdirSync(SHOTS, { recursive: true });
const URL = 'file:///' + path.join(ROOT, 'index.html').replace(/\\/g, '/') + '?skip=1';
const wait = ms => new Promise(r => setTimeout(r, ms));

const PROBE = `({
  view3d: document.getElementById('stage').classList.contains('view3d'),
  hud3d: document.getElementById('hud3d').classList.contains('on'),
  canvas3d: document.getElementById('game3d').style.visibility,
  canvas2d: document.getElementById('game').style.visibility,
  lobby: document.getElementById('lobby').classList.contains('on'),
  arena: document.getElementById('arena').classList.contains('on'),
  modal: !document.getElementById('overlay').classList.contains('hidden'),
  speed: document.getElementById('hud-speed').textContent, time: document.getElementById('hud3d-time').textContent
})`;

async function main() {
  const win = new BrowserWindow({
    width: 1600, height: 900, show: true,
    webPreferences: { nodeIntegration: false, contextIsolation: true, backgroundThrottling: false }
  });
  win.webContents.on('console-message', (_, level, msg) => {
    if (level >= 2) console.log('  [renderer]', msg.slice(0, 200));
  });
  await win.loadURL(URL);
  await wait(1000);
  console.log('INIT', JSON.stringify(await win.webContents.executeJavaScript(PROBE)));

  await win.webContents.executeJavaScript(`document.querySelector('.l-nav button[data-lobby="levels"]').click()`);
  await wait(500);
  console.log('NAV_LEVELS', JSON.stringify(await win.webContents.executeJavaScript(`({
    active: document.querySelector('.l-nav button[data-lobby="levels"]').classList.contains('active'),
    scroll: document.querySelector('.l-content').scrollTop
  })`)));

  await win.webContents.executeJavaScript(`document.querySelector('.level-card').click()`);
  await wait(1000);
  console.log('AFTER_CARD', JSON.stringify(await win.webContents.executeJavaScript(PROBE)));
  const img = await win.capturePage();
  fs.writeFileSync(path.join(SHOTS, 'diag-arena.png'), img.toPNG());
  console.log('  screenshot diag-arena.png');

  await win.webContents.executeJavaScript(`window.dispatchEvent(new KeyboardEvent('keydown',{key:'w',bubbles:true}))`);
  await wait(900);
  await win.webContents.executeJavaScript(`window.dispatchEvent(new KeyboardEvent('keyup',{key:'w',bubbles:true}))`);
  console.log('AFTER_KEY_W', JSON.stringify(await win.webContents.executeJavaScript(PROBE)));

  await win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'V' });
  await win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'V' });
  await wait(400);
  console.log('AFTER_KEY_V', JSON.stringify(await win.webContents.executeJavaScript(PROBE)));
  win.close();
}

app.whenReady().then(() => main()
  .catch(e => { console.log('DIAG_ERROR', e && e.message); })
  .finally(() => app.quit()));
