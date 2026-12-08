/* 用 Electron 生成真实游戏截图与商店胶囊图。
   运行方式：npx electron scripts/capture-assets.js
   输出：store-assets/screenshots/*.png、store-assets/capsules/*.png、assets/icon.png|ico
*/
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

const ROOT = path.join(__dirname, '..');
const WEB = path.join(ROOT, 'web');
const SHOTS = path.join(ROOT, 'store-assets', 'screenshots');
const CAPS = path.join(ROOT, 'store-assets', 'capsules');
const ASSETS = path.join(ROOT, 'assets');
for (const d of [SHOTS, CAPS, ASSETS]) fs.mkdirSync(d, { recursive: true });

const wait = ms => new Promise(r => setTimeout(r, ms));

async function grab(win, outPath) {
  const img = await win.capturePage();
  fs.writeFileSync(outPath, img.toPNG());
  console.log('  写出', outPath);
}

function capsuleHtml(w, h, title, sub) {
  const fs1 = Math.max(22, Math.round(h * 0.19));
  const fs2 = Math.max(16, Math.round(h * 0.085));
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  *{box-sizing:border-box}
  html,body{margin:0;width:${w}px;height:${h}px;overflow:hidden;background:linear-gradient(135deg,#0a101c,#172438);font-family:"Microsoft YaHei","PingFang SC",system-ui,sans-serif;color:#e8eef7}
  .glow{position:absolute;width:${Math.round(h * 1.3)}px;height:${Math.round(h * 1.3)}px;border-radius:50%;right:${-Math.round(h * 0.15)}px;top:${-Math.round(h * 0.15)}px;background:radial-gradient(circle,rgba(56,214,198,.38),transparent 68%)}
  .stripe{position:absolute;left:0;top:0;width:10px;height:100%;background:linear-gradient(180deg,#38d6c6,#ffb454)}
  .car{position:absolute;left:8%;bottom:16%;width:${Math.round(Math.min(w * 0.26, h * 0.95))}px;height:${Math.round(Math.min(w * 0.13, h * 0.42))}px;background:linear-gradient(180deg,#4fd7c7,#1c8f88);border-radius:12px;transform:rotate(-7deg);box-shadow:0 18px 36px rgba(0,0,0,.45)}
  .trail{position:absolute;left:8%;bottom:12%;width:${Math.round(w * 0.5)}px;height:3px;background:linear-gradient(90deg,rgba(255,180,84,0),#ffb454);transform:rotate(-7deg)}
  h1{position:absolute;left:8%;top:20%;margin:0;font-size:${fs1}px;letter-spacing:2px;font-weight:900;white-space:nowrap}
  p{position:absolute;left:8%;top:${Math.round(h * 0.58)}px;margin:0;font-size:${fs2}px;color:#9db1ca;white-space:nowrap}
  </style></head><body><div class="glow"></div><div class="stripe"></div><div class="trail"></div><div class="car"></div><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ''}</body></html>`;
}

async function makeCapsule(name, w, h, title, sub) {
  const win = new BrowserWindow({
    width: w, height: h, show: false,
    webPreferences: { nodeIntegration: false, contextIsolation: true, backgroundThrottling: false }
  });
  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(capsuleHtml(w, h, title, sub)));
  await wait(300);
  await grab(win, path.join(CAPS, `${name}.png`));
  win.close();
}

async function makeShot(name, level, extra, arena) {
  const base = pathToFileURL(path.join(WEB, 'index.html')).href;
  const query = `?level=${level}&skip=1${extra || ''}`;
  const win = new BrowserWindow({
    width: 1920, height: 1080, show: false,
    webPreferences: { nodeIntegration: false, contextIsolation: true, backgroundThrottling: false }
  });
  await win.loadURL(base + query);
  await wait(1400);
  if (arena) {
    // 截图时禁用真实全屏：否则 Windows 会切到独立全屏窗口，capturePage 抓不到
    await win.webContents.executeJavaScript(
      "Element.prototype.requestFullscreen=function(){return Promise.resolve()};" +
      "document.getElementById('btn-arena').click(); true"
    );
    await wait(900);
    // 隐藏窗口不会重绘 DOM 层，必须显示一下才能抓到竞赛模式
    win.show();
    await wait(250);
  }
  await grab(win, path.join(SHOTS, `${name}.png`));
  win.close();
}

function makeIco(pngPath, icoPath) {
  const png = fs.readFileSync(pngPath);
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2); // type: icon
  header.writeUInt16LE(1, 4); // count
  const entry = Buffer.alloc(16);
  entry[0] = 0; entry[1] = 0; entry[2] = 0; entry[3] = 0; // 256x256
  entry.writeUInt16LE(1, 4);  // planes
  entry.writeUInt16LE(32, 6); // bpp
  entry.writeUInt32LE(png.length, 8);
  entry.writeUInt32LE(22, 12);
  fs.writeFileSync(icoPath, Buffer.concat([header, entry, png]));
  console.log('  写出', icoPath);
}

app.whenReady().then(async () => {
  try {
    console.log('生成应用图标…');
    const iconWin = new BrowserWindow({
      width: 512, height: 512, show: false,
      webPreferences: { nodeIntegration: false, contextIsolation: true, backgroundThrottling: false }
    });
    await iconWin.loadURL(pathToFileURL(path.join(ASSETS, 'icon.svg')).href);
    await wait(300);
    await grab(iconWin, path.join(ASSETS, 'icon.png'));
    iconWin.close();
    makeIco(path.join(ASSETS, 'icon.png'), path.join(ASSETS, 'icon.ico'));

    console.log('生成真实游戏截图…');
    await makeShot('01-turn-lab', 0, '&demo=1', false);
    await makeShot('02-reverse', 1, '', false);
    await makeShot('03-parallel', 2, '', false);
    await makeShot('04-ghost-fail', 2, '&ghost=1', false);
    await makeShot('05-corner', 3, '', false);
    await makeShot('06-arena', 0, '', true);

    console.log('生成商店胶囊图…');
    await makeCapsule('header-920x430', 920, 430, '科目二物理实验室', '不背点位，看懂车为什么会那样走');
    await makeCapsule('small-462x174', 462, 174, '科目二物理实验室', '');
    await makeCapsule('main-1232x706', 1232, 706, '科目二物理实验室', '');
    await makeCapsule('vertical-748x896', 748, 896, '科目二物理实验室', '物理轨迹 · 驾驶模拟');
    await makeCapsule('library-600x900', 600, 900, '科目二物理实验室', '四关物理训练');

    console.log('素材生成完成。');
  } catch (e) {
    console.error('素材生成失败：', e);
    process.exitCode = 1;
  } finally {
    app.quit();
  }
});
