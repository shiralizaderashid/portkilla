const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('portkilla', {
  listPorts: () => ipcRenderer.invoke('ports:list'),
  getProcessPath: (pid) => ipcRenderer.invoke('process:path', pid),
  killProcess: (pid) => ipcRenderer.invoke('process:kill', pid),
  openAtLoginGet: () => ipcRenderer.invoke('settings:openAtLoginGet'),
  openAtLoginSet: (enabled) => ipcRenderer.invoke('settings:openAtLoginSet', enabled),
  showInFolder: (filePath) => ipcRenderer.invoke('shell:openPath', filePath),
  windowMinimize: () => ipcRenderer.invoke('window:minimize'),
  windowToggleMaximize: () => ipcRenderer.invoke('window:toggleMaximize'),
  windowClose: () => ipcRenderer.invoke('window:close'),
  windowIsMaximized: () => ipcRenderer.invoke('window:isMaximized'),
  onMaximizedChange: (fn) => {
    const listener = (_e, v) => fn(Boolean(v));
    ipcRenderer.on('window:maximized-changed', listener);
    return () => ipcRenderer.removeListener('window:maximized-changed', listener);
  },
});
