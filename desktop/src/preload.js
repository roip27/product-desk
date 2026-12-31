'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('desk', { call: msg => ipcRenderer.invoke('portal', msg) });
