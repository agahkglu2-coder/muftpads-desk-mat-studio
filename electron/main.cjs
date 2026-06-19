const path = require('node:path');
const { pathToFileURL } = require('node:url');

const { app, BrowserWindow, dialog, ipcMain } = require('electron');

const { BatchRunner } = require('./batch-runner.cjs');
const { SettingsStore } = require('./settings-store.cjs');
const { AppDatabase } = require('./database.cjs');
const { SecretStore } = require('./secret-store.cjs');
const { AnthropicClient } = require('./anthropic-client.cjs');
const { EtsyClient } = require('./etsy-client.cjs');
const { EtsyOAuth } = require('./etsy-oauth.cjs');
const { EtsyDraftPublisher } = require('./etsy-publisher.cjs');
const { StudioService } = require('./studio-service.cjs');

const DEV_SERVER_URL = 'http://127.0.0.1:5173';

let mainWindow = null;
let settingsStore = null;
let batchRunner = null;
let database = null;
let secretStore = null;
let studioService = null;
let etsyOAuth = null;


function sendToRenderer(channel, payload) {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return;
  }

  mainWindow.webContents.send(channel, payload);
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1420,
    height: 980,
    minWidth: 1180,
    minHeight: 820,
    backgroundColor: '#f6eee4',
    titleBarStyle: 'hiddenInset',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (app.isPackaged || process.env.DESK_MAT_LOAD_DIST === '1') {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  } else {
    mainWindow.loadURL(DEV_SERVER_URL);
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  }
}

function registerIpc() {
  ipcMain.handle('app:get-initial-state', async () => ({
    settings: settingsStore.get(),
    platform: process.platform,
  }));

  ipcMain.handle('dialog:choose-directory', async (_, currentPath) => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Select folder',
      defaultPath: currentPath || undefined,
      properties: ['openDirectory', 'createDirectory'],
    });

    if (result.canceled || !result.filePaths[0]) {
      return '';
    }

    return result.filePaths[0];
  });

  ipcMain.handle('dialog:choose-file', async (_, options = {}) => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: options.title || 'Select file',
      defaultPath: options.defaultPath || undefined,
      properties: options.multiple ? ['openFile', 'multiSelections'] : ['openFile'],
      filters: options.filters || [],
    });
    return result.canceled ? [] : result.filePaths;
  });

  ipcMain.handle('settings:save', async (_, settingsPatch) => settingsStore.patch(settingsPatch));

  ipcMain.handle('settings:save-layer-override', async (_, payload) =>
    settingsStore.saveLayerOverride(payload.mockupPath, payload.candidateId),
  );

  ipcMain.handle('batch:analyze', async (_, payload) => batchRunner.analyzeMockups(payload));

  ipcMain.handle('batch:run', async (_, payload) => {
    settingsStore.patch(payload);
    return batchRunner.start(payload);
  });

  ipcMain.handle('batch:cancel', async () => ({
    cancelled: batchRunner.cancel(),
  }));

  ipcMain.handle('path:to-file-url', async (_, filePath) =>
    filePath ? pathToFileURL(filePath).href : '',
  );

  ipcMain.handle('studio:get-state', async () => studioService.getState());
  ipcMain.handle('studio:create-batch', async (_, name) => studioService.createBatch(name));
  ipcMain.handle('studio:collect-competitors', async (_, payload) => studioService.collectCompetitors(payload));
  ipcMain.handle('studio:analyze-research', async (_, payload) => studioService.analyzeResearch(payload));
  ipcMain.handle('studio:import-design', async (_, payload) => studioService.importDesign(payload));
  ipcMain.handle('studio:render-mockups', async (_, payload) => studioService.renderMockups(payload));
  ipcMain.handle('studio:generate-listing', async (_, payload) => studioService.generateListing(payload));
  ipcMain.handle('studio:save-listing', async (_, payload) => studioService.saveListingEdits(payload.productId, payload.patch));
  ipcMain.handle('studio:approve', async (_, productId) => studioService.approve(productId));
  ipcMain.handle('studio:publish', async (_, productId) => studioService.publish(productId));
  ipcMain.handle('secrets:save', async (_, payload) => {
    for (const [key, value] of Object.entries(payload || {})) secretStore.set(key, value);
    return secretStore.status();
  });
  ipcMain.handle('etsy:connect', async () => etsyOAuth.connect());
  ipcMain.handle('etsy:complete', async (_, callbackUrl) => etsyOAuth.complete(callbackUrl));
}

app.whenReady().then(async () => {
  settingsStore = new SettingsStore(app);
  database = await AppDatabase.create(app);
  secretStore = new SecretStore(app);
  batchRunner = new BatchRunner({
    settingsStore,
    onProgress: (event) => sendToRenderer('batch:progress', event),
    onState: (event) => sendToRenderer('batch:state', event),
  });
  const etsyClient = new EtsyClient({ secretStore });
  const anthropicClient = new AnthropicClient({ secretStore });
  const publisher = new EtsyDraftPublisher({ database, etsyClient });
  etsyOAuth = new EtsyOAuth({ secretStore, settingsStore });
  studioService = new StudioService({
    database, settingsStore, secretStore, batchRunner, etsyClient, anthropicClient, publisher,
  });

  registerIpc();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
}).catch((error) => {
  console.error('Desk Mat Studio failed to start:', error);
  dialog.showErrorBox('Desk Mat Studio startup error', error.stack || error.message);
  app.quit();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
