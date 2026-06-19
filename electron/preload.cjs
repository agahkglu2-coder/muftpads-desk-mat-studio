const { contextBridge, ipcRenderer } = require('electron');

function subscribe(channel, callback) {
  const listener = (_, payload) => callback(payload);
  ipcRenderer.on(channel, listener);

  return () => {
    ipcRenderer.removeListener(channel, listener);
  };
}

contextBridge.exposeInMainWorld('mockupApi', {
  chooseDirectory: (currentPath) => ipcRenderer.invoke('dialog:choose-directory', currentPath),
  chooseFile: (options) => ipcRenderer.invoke('dialog:choose-file', options),
  getInitialState: () => ipcRenderer.invoke('app:get-initial-state'),
  saveSettings: (settingsPatch) => ipcRenderer.invoke('settings:save', settingsPatch),
  analyzeMockups: (payload) => ipcRenderer.invoke('batch:analyze', payload),
  saveLayerOverride: (payload) => ipcRenderer.invoke('settings:save-layer-override', payload),
  runBatch: (payload) => ipcRenderer.invoke('batch:run', payload),
  cancelBatch: () => ipcRenderer.invoke('batch:cancel'),
  toFileUrl: (filePath) => ipcRenderer.invoke('path:to-file-url', filePath),
  onBatchProgress: (callback) => subscribe('batch:progress', callback),
  onBatchState: (callback) => subscribe('batch:state', callback),
  getStudioState: () => ipcRenderer.invoke('studio:get-state'),
  createBatch: (name) => ipcRenderer.invoke('studio:create-batch', name),
  collectCompetitors: (payload) => ipcRenderer.invoke('studio:collect-competitors', payload),
  analyzeResearch: (payload) => ipcRenderer.invoke('studio:analyze-research', payload),
  importDesign: (payload) => ipcRenderer.invoke('studio:import-design', payload),
  renderMockups: (payload) => ipcRenderer.invoke('studio:render-mockups', payload),
  generateListing: (payload) => ipcRenderer.invoke('studio:generate-listing', payload),
  saveListing: (payload) => ipcRenderer.invoke('studio:save-listing', payload),
  approveProduct: (productId) => ipcRenderer.invoke('studio:approve', productId),
  publishProduct: (productId) => ipcRenderer.invoke('studio:publish', productId),
  saveSecrets: (payload) => ipcRenderer.invoke('secrets:save', payload),
  connectEtsy: () => ipcRenderer.invoke('etsy:connect'),
  completeEtsy: (callbackUrl) => ipcRenderer.invoke('etsy:complete', callbackUrl),
});
