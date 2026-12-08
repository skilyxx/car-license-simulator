/* 用 Electron 把现有游戏图标缩放成飞牛应用所需的 64/256 PNG。
   运行：env -u ELECTRON_RUN_AS_NODE npx electron scripts/make-icons.js
   输出：subject2lab/ICON.PNG、ICON_256.PNG、app/ui/images/icon_64.png、icon_256.png
*/
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

const FNOS = path.join(__dirname, '..');
const SRC = path.join(FNOS, '..', 'steam', 'assets', 'icon.png');
const APP = path.join(FNOS, 'subject2lab');

app.whenReady().then(async () => {
  try {
    if (!fs.existsSync(SRC)) throw new Error('缺少源图标：' + SRC);
    const b64 = fs.readFileSync(SRC).toString('base64');
    const win = new BrowserWindow({
      width: 400, height: 400, show: false,
      webPreferences: { nodeIntegration: false, contextIsolation: true }
    });
    await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(
      `<!doctype html><img id="src" src="data:image/png;base64,${b64}">`
    ));
    const out = await win.webContents.executeJavaScript(`(async () => {
      const img = document.getElementById('src');
      await img.decode();
      const result = {};
      for (const s of [64, 256]) {
        const c = document.createElement('canvas');
        c.width = s; c.height = s;
        const ctx = c.getContext('2d');
        ctx.clearRect(0, 0, s, s);
        ctx.drawImage(img, 0, 0, s, s);
        result[s] = c.toDataURL('image/png').split(',')[1];
      }
      return result;
    })()`);
    win.close();

    for (const s of [64, 256]) {
      const buf = Buffer.from(out[s], 'base64');
      const main = path.join(APP, s === 64 ? 'ICON.PNG' : 'ICON_256.PNG');
      const ui = path.join(APP, 'app', 'ui', 'images', `icon_${s}.png`);
      fs.mkdirSync(path.dirname(ui), { recursive: true });
      fs.writeFileSync(main, buf);
      fs.writeFileSync(ui, buf);
      console.log('写出', main, buf.length, 'bytes');
      console.log('写出', ui);
    }
  } catch (e) {
    console.error('图标生成失败：', e);
    process.exitCode = 1;
  } finally {
    app.quit();
  }
});
