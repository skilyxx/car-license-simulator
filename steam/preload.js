/* 只暴露白名单接口给渲染进程，游戏页面无法访问 Node / Electron 内部对象 */
const { contextBridge, ipcRenderer } = require('electron');

const status = ipcRenderer.sendSync('steam:status') || {};

contextBridge.exposeInMainWorld('steamBridge', {
  available: !!status.sdk,
  appId: status.appId || 480,
  unlockAchievement(id) { ipcRenderer.send('steam:unlock', id); },
  saveFile(name, data) { return ipcRenderer.sendSync('steam:saveFile', name, data); },
  loadFile(name) { return ipcRenderer.sendSync('steam:loadFile', name); },
  quitGame() { ipcRenderer.send('steam:quit'); }
});
