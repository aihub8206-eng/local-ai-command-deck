// Tarexen — Local AI Command Deck · Electron main process
const { app, BrowserWindow, ipcMain, dialog, shell, Menu, clipboard } = require("electron");
const path = require("path");
const fs = require("fs");
const fsp = fs.promises;

const isDev = process.argv.includes("--dev");
let win = null;

// ---------- Local JSON persistence (userData) ----------
function storePath() {
  return path.join(app.getPath("userData"), "tarexen-deck-data.json");
}
async function readStore() {
  try {
    const raw = await fsp.readFile(storePath(), "utf8");
    return JSON.parse(raw);
  } catch {
    return null;
  }
}
async function writeStore(data) {
  const p = storePath();
  const tmp = p + ".tmp";
  await fsp.mkdir(path.dirname(p), { recursive: true });
  await fsp.writeFile(tmp, JSON.stringify(data, null, 2), "utf8");
  await fsp.rename(tmp, p);
  return true;
}

// ---------- URL guard: only http(s) local/LAN model servers ----------
function safeUrl(u) {
  const url = new URL(String(u));
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("Only http/https endpoints are allowed");
  return url.toString().replace(/\/$/, "");
}

const activeStreams = new Map();

async function fetchWithTimeout(url, opts = {}, ms = 4000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    return await fetch(url, { ...opts, signal: ctl.signal });
  } finally {
    clearTimeout(t);
  }
}

async function probeBackends({ ollamaUrl, openaiUrl }) {
  const out = { ollama: { ok: false, models: [], error: null }, openai: { ok: false, models: [], error: null } };
  try {
    const base = safeUrl(ollamaUrl);
    const r = await fetchWithTimeout(base + "/api/tags");
    if (!r.ok) throw new Error("HTTP " + r.status);
    const j = await r.json();
    out.ollama.ok = true;
    out.ollama.models = (j.models || []).map((m) => ({
      id: "ollama::" + m.name,
      name: m.name,
      backend: "ollama",
      size: m.size || 0,
      params: m.details?.parameter_size || "",
      quant: m.details?.quantization_level || "",
      family: m.details?.family || "",
    }));
    try {
      const v = await fetchWithTimeout(base + "/api/version", {}, 2000);
      if (v.ok) out.ollama.version = (await v.json()).version;
    } catch {}
  } catch (e) {
    out.ollama.error = e.name === "AbortError" ? "Timed out" : (e.cause?.code || e.message);
  }
  try {
    const base = safeUrl(openaiUrl);
    const r = await fetchWithTimeout(base + "/models");
    if (!r.ok) throw new Error("HTTP " + r.status);
    const j = await r.json();
    out.openai.ok = true;
    out.openai.models = (j.data || []).map((m) => ({
      id: "openai::" + m.id,
      name: m.id,
      backend: "openai",
      owned_by: m.owned_by || "",
    }));
  } catch (e) {
    out.openai.error = e.name === "AbortError" ? "Timed out" : (e.cause?.code || e.message);
  }
  return out;
}

function send(sender, channel, payload) {
  if (!sender.isDestroyed()) sender.send(channel, payload);
}

// Stream a chat completion from Ollama or an OpenAI-compatible server.
async function runStream(sender, req) {
  const { requestId, backend, model, messages, temperature, maxTokens } = req;
  const ctl = new AbortController();
  activeStreams.set(requestId, ctl);
  const t0 = Date.now();
  let firstAt = null;
  let text = "";
  let chunks = 0;
  // Reasoning channels (Ollama message.thinking, OpenAI-compatible delta.reasoning_content /
  // delta.reasoning) are forwarded wrapped in <think>…</think>, which the renderer shows as a
  // distinct reasoning block. Tags are emitted as separate deltas so model text is never altered.
  let inThinking = false;
  let thinkingText = "";
  let contentText = "";
  const emit = (delta) => {
    if (firstAt === null) firstAt = Date.now();
    text += delta;
    chunks += 1;
    send(sender, "llm:event", { requestId, type: "delta", delta, elapsed: Date.now() - t0 });
  };
  const onDelta = (delta) => {
    if (!delta) return;
    if (inThinking) { emit("</think>\n\n"); inThinking = false; }
    contentText += delta;
    emit(delta);
  };
  const onThinking = (delta) => {
    if (!delta) return;
    if (!inThinking) {
      emit(contentText ? "\n\n<think>\n" : "<think>\n");
      inThinking = true;
    }
    thinkingText += delta;
    emit(delta);
  };
  const closeThinking = () => {
    if (inThinking) { emit("\n</think>"); inThinking = false; }
  };
  try {
    let final = {};
    if (backend === "ollama") {
      const base = safeUrl(req.ollamaUrl);
      const res = await fetch(base + "/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          messages,
          stream: true,
          options: { temperature: Number(temperature), num_predict: Number(maxTokens) > 0 ? Number(maxTokens) : -1 },
        }),
        signal: ctl.signal,
      });
      if (!res.ok) throw new Error("Ollama HTTP " + res.status + ": " + (await res.text()).slice(0, 300));
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      const handle = (line) => {
        if (!line.trim()) return;
        const j = JSON.parse(line);
        if (j.error) throw new Error(j.error);
        const thinking = j.message?.thinking ?? j.message?.reasoning;
        if (typeof thinking === "string" && thinking) onThinking(thinking);
        if (j.message?.content) onDelta(j.message.content);
        if (j.done) final = j;
      };
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let idx;
        while ((idx = buf.indexOf("\n")) >= 0) {
          handle(buf.slice(0, idx));
          buf = buf.slice(idx + 1);
        }
      }
      if (buf.trim()) handle(buf);
    } else {
      const base = safeUrl(req.openaiUrl);
      const res = await fetch(base + "/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          messages,
          stream: true,
          temperature: Number(temperature),
          ...(Number(maxTokens) > 0 ? { max_tokens: Number(maxTokens) } : {}),
          stream_options: { include_usage: true },
        }),
        signal: ctl.signal,
      });
      if (!res.ok) throw new Error("Server HTTP " + res.status + ": " + (await res.text()).slice(0, 300));
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      const handle = (line) => {
        const l = line.trim();
        if (!l.startsWith("data:")) return;
        const data = l.slice(5).trim();
        if (data === "[DONE]") return;
        const j = JSON.parse(data);
        if (j.error) throw new Error(j.error.message || String(j.error));
        const d = j.choices?.[0]?.delta || {};
        const reasoning = d.reasoning_content ?? d.reasoning ?? j.choices?.[0]?.reasoning_content;
        if (typeof reasoning === "string" && reasoning) onThinking(reasoning);
        const delta = d.content ?? j.choices?.[0]?.text;
        if (typeof delta === "string" && delta) onDelta(delta);
        else if (Array.isArray(delta)) onDelta(delta.map((part) => (typeof part === "string" ? part : part?.text || "")).join(""));
        if (j.usage) final.usage = j.usage;
        if (j.choices?.[0]?.finish_reason) final.finish_reason = j.choices[0].finish_reason;
      };
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let idx;
        while ((idx = buf.indexOf("\n")) >= 0) {
          handle(buf.slice(0, idx));
          buf = buf.slice(idx + 1);
        }
      }
      if (buf.trim()) handle(buf);
    }
    closeThinking();
    const tEnd = Date.now();
    const totalMs = tEnd - t0;
    const ttftMs = firstAt ? firstAt - t0 : totalMs;
    let completionTokens, promptTokens = null, tps, tokenSource;
    if (backend === "ollama" && final.eval_count) {
      completionTokens = final.eval_count;
      promptTokens = final.prompt_eval_count ?? null;
      tps = final.eval_duration ? completionTokens / (final.eval_duration / 1e9) : null;
      tokenSource = "reported";
    } else if (final.usage?.completion_tokens) {
      completionTokens = final.usage.completion_tokens;
      promptTokens = final.usage.prompt_tokens ?? null;
      tokenSource = "reported";
    }
    if (completionTokens == null) {
      // Estimate: ~4 chars per token, fallback to chunk count. Exclude the <think> wrapper tags.
      const plain = thinkingText || contentText ? thinkingText + contentText : text;
      completionTokens = Math.max(chunks, Math.round(plain.length / 4));
      tokenSource = "estimated";
    }
    if (!tps) {
      const genMs = Math.max(1, tEnd - (firstAt || t0));
      tps = completionTokens > 1 ? (completionTokens - 1) / (genMs / 1000) : completionTokens / (genMs / 1000);
    }
    send(sender, "llm:event", {
      requestId, type: "done", text, totalMs, ttftMs,
      tokens: completionTokens, promptTokens, tps: Math.round(tps * 10) / 10, tokenSource,
    });
  } catch (e) {
    closeThinking();
    if (ctl.signal.aborted) {
      send(sender, "llm:event", { requestId, type: "aborted", text, totalMs: Date.now() - t0 });
    } else {
      const msg = e.cause?.code ? e.cause.code + " (" + (e.cause.address || "") + ")" : e.message;
      send(sender, "llm:event", { requestId, type: "error", error: msg, text });
    }
  } finally {
    activeStreams.delete(requestId);
  }
}

function createWindow() {
  win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1080,
    minHeight: 700,
    backgroundColor: "#05070d",
    title: "Tarexen — Local AI Command Deck",
    icon: path.join(__dirname, "build", "icon.png"),
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });
  win.loadFile(path.join(__dirname, "renderer", "index.html"));
  win.once("ready-to-show", () => win.show());
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e) => e.preventDefault());
  if (isDev) win.webContents.openDevTools({ mode: "detach" });
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(process.platform === "darwin" ? Menu.buildFromTemplate([
    { role: "appMenu" }, { role: "editMenu" }, { role: "viewMenu" }, { role: "windowMenu" },
  ]) : null);

  ipcMain.handle("store:load", () => readStore());
  ipcMain.handle("store:save", (_e, data) => writeStore(data));
  ipcMain.handle("store:path", () => storePath());
  ipcMain.handle("llm:probe", (_e, cfg) => probeBackends(cfg));
  ipcMain.on("llm:start", (e, req) => runStream(e.sender, req));
  ipcMain.on("llm:abort", (_e, requestId) => {
    const c = activeStreams.get(requestId);
    if (c) c.abort();
  });
  ipcMain.handle("clip:write", (_e, text) => { clipboard.writeText(String(text ?? "")); return true; });
  ipcMain.handle("file:save", async (_e, { defaultName, content, filters }) => {
    const r = await dialog.showSaveDialog(win, { defaultPath: defaultName, filters });
    if (r.canceled || !r.filePath) return { canceled: true };
    await fsp.writeFile(r.filePath, content, "utf8");
    return { canceled: false, filePath: r.filePath };
  });
  ipcMain.handle("file:open", async (_e, { filters }) => {
    const r = await dialog.showOpenDialog(win, { properties: ["openFile"], filters });
    if (r.canceled || !r.filePaths[0]) return { canceled: true };
    const content = await fsp.readFile(r.filePaths[0], "utf8");
    return { canceled: false, filePath: r.filePaths[0], content };
  });
  ipcMain.handle("app:info", () => ({ version: app.getVersion(), platform: process.platform, electron: process.versions.electron }));

  createWindow();
  app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
