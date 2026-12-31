// Tarexen — Local AI Command Deck · secure preload bridge
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("tarexen", {
  isElectron: true,
  loadStore: () => ipcRenderer.invoke("store:load"),
  saveStore: (data) => ipcRenderer.invoke("store:save", data),
  storePath: () => ipcRenderer.invoke("store:path"),
  probe: (cfg) => ipcRenderer.invoke("llm:probe", cfg),
  startStream: (req) => ipcRenderer.send("llm:start", req),
  abortStream: (requestId) => ipcRenderer.send("llm:abort", requestId),
  onStreamEvent: (cb) => {
    const listener = (_e, payload) => cb(payload);
    ipcRenderer.on("llm:event", listener);
    return () => ipcRenderer.removeListener("llm:event", listener);
  },
  copy: (text) => ipcRenderer.invoke("clip:write", text),
  saveFile: (opts) => ipcRenderer.invoke("file:save", opts),
  openFile: (opts) => ipcRenderer.invoke("file:open", opts),
  appInfo: () => ipcRenderer.invoke("app:info"),
});
