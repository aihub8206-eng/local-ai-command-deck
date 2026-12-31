/* Tarexen — Local AI Command Deck · renderer logic */
(() => {
  "use strict";

  const bridge = window.tarexen || null;
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const clamp = (n, a, b) => Math.min(b, Math.max(a, n));

  const THEMES = { cyan: "NEON CYAN", amber: "CRT AMBER", green: "ACID GREEN", magenta: "HOT MAGENTA" };
  const CARD_ACCENTS = ["var(--accent)", "var(--accent-2)", "#ffd23f", "#7aa2ff"];
  const DEFAULTS = {
    settings: {
      ollamaUrl: "http://localhost:11434",
      openaiUrl: "http://localhost:1234/v1",
      simulation: false,
      theme: "cyan",
      scanlines: true,
      defaultModel: "",
    },
  };

  // ---------------------------------------------------------------- Simulation catalogue
  const SIM_MODELS = [
    { id: "sim::llama3.2:3b", name: "llama3.2:3b", backend: "sim", params: "3.2B", quant: "Q4_K_M", tps: 68, ttft: 180, style: "concise" },
    { id: "sim::qwen2.5:7b", name: "qwen2.5:7b", backend: "sim", params: "7.6B", quant: "Q4_K_M", tps: 41, ttft: 320, style: "structured" },
    { id: "sim::mistral:7b", name: "mistral:7b", backend: "sim", params: "7.2B", quant: "Q4_0", tps: 37, ttft: 360, style: "balanced" },
    { id: "sim::gemma2:9b", name: "gemma2:9b", backend: "sim", params: "9.2B", quant: "Q4_K_M", tps: 29, ttft: 480, style: "thorough" },
    { id: "sim::phi3:mini", name: "phi3:mini", backend: "sim", params: "3.8B", quant: "Q4_K_M", tps: 74, ttft: 150, style: "concise" },
    { id: "sim::deepseek-r1:8b", name: "deepseek-r1:8b", backend: "sim", params: "8.0B", quant: "Q4_K_M", tps: 33, ttft: 520, style: "reasoning" },
  ];

  // ---------------------------------------------------------------- Starter content
  const STARTER_CHAINS = [
    {
      id: "starter-code-review", name: "Code Review & Refactor", starter: true,
      description: "Review a snippet, plan a refactor, then produce the cleaned-up code.",
      steps: [
        { id: "s1", name: "Review", model: "", prompt: "You are a senior code reviewer. Review the following code. List concrete bugs, edge cases, performance issues and readability problems as a numbered list. Be specific and reference line-level details.\n\nCODE:\n{{input}}" },
        { id: "s2", name: "Refactor Plan", model: "", prompt: "Based on this code review:\n{{prev}}\n\nWrite a short, prioritized refactor plan (max 6 items). For each item say what to change and why." },
        { id: "s3", name: "Refactored Code", model: "", prompt: "Original code:\n{{input}}\n\nRefactor plan:\n{{prev}}\n\nRewrite the original code applying the plan. Keep behaviour identical unless fixing a bug. Return the full refactored code in a code block, followed by a brief changelog." },
      ],
    },
    {
      id: "starter-bug-rca", name: "Bug Root-Cause Analyzer", starter: true,
      description: "Turn an error log or bug report into hypotheses, a root cause and a fix with a regression test.",
      steps: [
        { id: "s1", name: "Extract Symptoms", model: "", prompt: "Analyze this bug report / error output. Extract: the observed symptoms, the exact error messages, the stack frames that belong to our code, and the environment details.\n\nREPORT:\n{{input}}" },
        { id: "s2", name: "Hypotheses", model: "", prompt: "Symptoms and evidence:\n{{prev}}\n\nOriginal report:\n{{input}}\n\nList the 3 most likely root causes ranked by probability. For each, give the evidence for and against it and one quick check to confirm or rule it out." },
        { id: "s3", name: "Fix & Regression Test", model: "", prompt: "Root-cause hypotheses:\n{{prev}}\n\nFor the most likely root cause, propose a minimal fix (with code if possible) and write a regression test that would have caught this bug. Finish with a one-paragraph incident summary." },
      ],
    },
    {
      id: "starter-spec-tasks", name: "Spec-to-Tasks Planner", starter: true,
      description: "Convert a feature spec into requirements, an ordered task breakdown and risks.",
      steps: [
        { id: "s1", name: "Extract Requirements", model: "", prompt: "Read this feature spec and extract functional requirements, non-functional requirements, and open questions. Use bullet lists.\n\nSPEC:\n{{input}}" },
        { id: "s2", name: "Task Breakdown", model: "", prompt: "Requirements:\n{{prev}}\n\nBreak the work into small engineering tasks (each under a day). Group them into milestones and give each task an estimate (S/M/L) and dependencies." },
        { id: "s3", name: "Sequencing & Risks", model: "", prompt: "Task breakdown:\n{{prev}}\n\nPropose an execution order for a single developer, identify the riskiest tasks with mitigations, and define a clear 'done' checklist for the feature." },
      ],
    },
    {
      id: "starter-research", name: "Local Research Summarizer", starter: true,
      description: "Summarize pasted notes or articles into key claims, a critique and an executive briefing.",
      steps: [
        { id: "s1", name: "Key Points", model: "", prompt: "Summarize the following text into 5–8 key points. Keep facts, numbers and names accurate; do not add outside information.\n\nTEXT:\n{{input}}" },
        { id: "s2", name: "Critique & Gaps", model: "", prompt: "Key points:\n{{prev}}\n\nOriginal text:\n{{input}}\n\nIdentify assumptions, missing evidence, contradictions and open questions. Note anything a careful reader should verify." },
        { id: "s3", name: "Executive Briefing", model: "", prompt: "Key points and critique:\n{{prev}}\n\nWrite a concise executive briefing: a 2-sentence overview, the key takeaways as bullets, caveats, and recommended next steps." },
      ],
    },
  ];

  const STARTER_PROMPTS = [
    { id: "vp-1", title: "Explain like a systems engineer", prompt: "Explain how a write-ahead log keeps a database crash-safe. Use a short analogy, then the precise mechanism.", system: "You are a precise systems engineer. Prefer concrete details over hype.", tags: "explain" },
    { id: "vp-2", title: "Refactor for readability", prompt: "Refactor this function for readability without changing behaviour, then list what you changed:\n\n", system: "You are a senior software engineer.", tags: "code" },
    { id: "vp-3", title: "Compare trade-offs", prompt: "Compare SQLite and DuckDB for a local desktop analytics feature. Give a recommendation.", system: "", tags: "analysis" },
    { id: "vp-4", title: "Terse JSON extraction", prompt: "Extract the people, organizations and dates from the text below as JSON with keys people, orgs, dates.\n\n", system: "Reply with valid JSON only.", tags: "extract" },
  ];

  // ---------------------------------------------------------------- State
  let state = {
    settings: { ...DEFAULTS.settings },
    chains: [],
    prompts: [],
    history: [],
  };
  const runtime = {
    view: "arena",
    models: [],          // available models (real or sim)
    realModels: [],
    conn: { ollama: { state: "checking" }, openai: { state: "checking" } },
    arenaSelected: [],
    arenaRun: null,
    arenaRunning: false,
    activeChainId: null,
    chainRun: null,
    chainRunning: false,
    historyFilter: "all",
    chainEditSteps: false,
    historySelected: null,
    vaultSelected: null,
    streams: new Map(),  // requestId -> handlers
  };

  // ---------------------------------------------------------------- Persistence
  const LS_KEY = "tarexen-command-deck";
  async function loadState() {
    let data = null;
    if (bridge) { try { data = await bridge.loadStore(); } catch {} }
    if (!data) { try { data = JSON.parse(localStorage.getItem(LS_KEY) || "null"); } catch {} }
    const saved = data && typeof data === "object" && !Array.isArray(data) ? data : null;
    if (saved) {
      state.settings = sanitizeSettings(saved.settings);
      // Only seed starters when the saved data has no list at all (first run / missing key).
      // An intentionally emptied [] is kept as-is so deletions survive relaunches.
      state.chains = Array.isArray(saved.chains) ? sanitizeChains(saved.chains) : structuredClone(STARTER_CHAINS);
      state.prompts = Array.isArray(saved.prompts) ? sanitizePrompts(saved.prompts) : structuredClone(STARTER_PROMPTS);
      state.history = Array.isArray(saved.history) ? sanitizeHistory(saved.history) : [];
      state.arenaSelected = Array.isArray(saved.arenaSelected) ? saved.arenaSelected.filter((x) => typeof x === "string") : [];
    } else {
      state.chains = structuredClone(STARTER_CHAINS);
      state.prompts = structuredClone(STARTER_PROMPTS);
    }
  }

  // ---------------------------------------------------------------- Data validation
  const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  const str = (v, fallback = "") => (typeof v === "string" ? v : v == null ? fallback : typeof v === "number" || typeof v === "boolean" ? String(v) : fallback);
  const numOrNull = (v) => (typeof v === "number" && isFinite(v) ? v : null);

  function sanitizeSettings(raw) {
    const out = { ...DEFAULTS.settings };
    if (!isObj(raw)) return out;
    if (typeof raw.ollamaUrl === "string" && raw.ollamaUrl.trim()) out.ollamaUrl = raw.ollamaUrl;
    if (typeof raw.openaiUrl === "string" && raw.openaiUrl.trim()) out.openaiUrl = raw.openaiUrl;
    if (typeof raw.simulation === "boolean") out.simulation = raw.simulation;
    if (typeof raw.theme === "string" && THEMES[raw.theme]) out.theme = raw.theme;
    if (typeof raw.scanlines === "boolean") out.scanlines = raw.scanlines;
    if (typeof raw.defaultModel === "string") out.defaultModel = raw.defaultModel;
    return out;
  }
  function sanitizeStep(st, i) {
    if (!isObj(st)) return null;
    return { id: typeof st.id === "string" && st.id ? st.id : uid(), name: str(st.name, "Step " + (i + 1)), model: typeof st.model === "string" ? st.model : "", prompt: str(st.prompt) };
  }
  function sanitizeChain(c) {
    if (!isObj(c) || !Array.isArray(c.steps)) return null;
    const steps = c.steps.map(sanitizeStep).filter(Boolean);
    if (!steps.length) return null;
    const out = { id: typeof c.id === "string" && c.id ? c.id : uid(), name: str(c.name, "Untitled chain"), description: str(c.description), starter: c.starter === true, steps };
    if (typeof c.lastInput === "string") out.lastInput = c.lastInput;
    return out;
  }
  const sanitizeChains = (arr) => arr.map(sanitizeChain).filter(Boolean);
  function sanitizePrompt(q) {
    if (!isObj(q)) return null;
    if (typeof q.prompt !== "string" && typeof q.title !== "string") return null;
    return { id: typeof q.id === "string" && q.id ? q.id : uid(), title: str(q.title, "Untitled prompt"), prompt: str(q.prompt), system: str(q.system), tags: str(q.tags) };
  }
  const sanitizePrompts = (arr) => arr.map(sanitizePrompt).filter(Boolean);
  function sanitizeHistory(arr) {
    const out = [];
    for (const h of arr) {
      if (!isObj(h)) continue;
      const base = { ...h, id: typeof h.id === "string" && h.id ? h.id : uid(), ts: typeof h.ts === "number" && isFinite(h.ts) ? h.ts : Date.now() };
      if (h.type === "arena" && Array.isArray(h.results)) {
        base.prompt = str(h.prompt);
        base.system = str(h.system);
        base.results = h.results.filter(isObj).map((r) => ({ ...r, modelId: str(r.modelId), name: str(r.name, str(r.modelId, "model")), status: str(r.status, "done"), text: str(r.text), tps: numOrNull(r.tps), ttftMs: numOrNull(r.ttftMs), totalMs: numOrNull(r.totalMs), tokens: numOrNull(r.tokens) }));
        out.push(base);
      } else if (h.type === "chain" && Array.isArray(h.steps)) {
        base.chainName = str(h.chainName, "Chain");
        base.input = str(h.input);
        base.steps = h.steps.filter(isObj).map((st) => ({ ...st, name: str(st.name), status: str(st.status, "done"), text: str(st.text) }));
        out.push(base);
      }
    }
    return out;
  }
  // Strict validation for Settings > IMPORT DATA. Returns { ok, error, data }.
  function validateImport(j) {
    if (!isObj(j)) return { ok: false, error: "expected a JSON object" };
    const hasAny = ["settings", "chains", "prompts", "history"].some((k) => k in j);
    if (!hasAny) return { ok: false, error: "no settings, chains, prompts or history found" };
    const data = {};
    if ("settings" in j && j.settings != null) {
      if (!isObj(j.settings)) return { ok: false, error: "settings must be an object" };
      data.settings = j.settings;
    }
    if ("chains" in j && j.chains != null) {
      if (!Array.isArray(j.chains)) return { ok: false, error: "chains must be an array" };
      for (let i = 0; i < j.chains.length; i++) {
        const c = j.chains[i];
        if (!isObj(c)) return { ok: false, error: "chain " + (i + 1) + " is not an object" };
        if (typeof c.name !== "string") return { ok: false, error: "chain " + (i + 1) + " has no name" };
        if (!Array.isArray(c.steps)) return { ok: false, error: "chain " + (i + 1) + " has no steps list" };
        if (!c.steps.every(isObj)) return { ok: false, error: "chain " + (i + 1) + " has an invalid step" };
      }
      data.chains = sanitizeChains(j.chains);
    }
    if ("prompts" in j && j.prompts != null) {
      if (!Array.isArray(j.prompts)) return { ok: false, error: "prompts must be an array" };
      for (let i = 0; i < j.prompts.length; i++) {
        const q = j.prompts[i];
        if (!isObj(q) || typeof q.prompt !== "string" || (q.title != null && typeof q.title !== "string")) return { ok: false, error: "prompt " + (i + 1) + " is invalid" };
      }
      data.prompts = sanitizePrompts(j.prompts);
    }
    if ("history" in j && j.history != null) {
      if (!Array.isArray(j.history)) return { ok: false, error: "history must be an array" };
      for (let i = 0; i < j.history.length; i++) {
        const h = j.history[i];
        if (!isObj(h)) return { ok: false, error: "history entry " + (i + 1) + " is not an object" };
        if (h.type === "arena" ? !Array.isArray(h.results) : h.type === "chain" ? !Array.isArray(h.steps) : true) return { ok: false, error: "history entry " + (i + 1) + " is invalid" };
      }
      data.history = sanitizeHistory(j.history);
    }
    return { ok: true, data };
  }
  let saveTimer = null;
  function saveState() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      const data = { version: 1, ...state };
      try { localStorage.setItem(LS_KEY, JSON.stringify(data)); } catch {}
      if (bridge) { try { await bridge.saveStore(data); } catch {} }
    }, 150);
  }


  // Minimal, safe Markdown-ish rendering for model output (bold, inline code, fenced code, headings).
  function renderOutput(text) {
    let h = esc(text);
    h = h.replace(/```[\w+-]*\n?([\s\S]*?)```/g, (_, code) => '<code class="md-block">' + code.replace(/\n$/, "") + '</code>');
    h = h.replace(/`([^`\n]+)`/g, '<code class="md-code">$1</code>');
    h = h.replace(/\*\*([^*\n]+)\*\*/g, "<b>$1</b>");
    h = h.replace(/(^|\n)#{1,4}\s+([^\n]+)/g, '$1<span class="md-h">$2</span>');
    h = h.replace(/&lt;think&gt;([\s\S]*?)&lt;\/think&gt;/g, '<span class="md-think">$1</span>');
    // Reasoning still streaming (closing tag not received yet).
    h = h.replace(/&lt;think&gt;([\s\S]*)$/, '<span class="md-think">$1</span>');
    return h;
  }

  // ---------------------------------------------------------------- UI helpers
  function toast(msg, bad = false) {
    const el = document.createElement("div");
    el.className = "toast" + (bad ? " bad" : "");
    el.textContent = msg;
    $("#toast-stack").appendChild(el);
    setTimeout(() => el.remove(), 3200);
  }
  async function copyText(text) {
    try {
      if (bridge) await bridge.copy(text); else await navigator.clipboard.writeText(text);
      toast("Copied to clipboard");
    } catch { toast("Copy failed", true); }
  }
  function downloadFallback(name, content, type = "application/json") {
    const blob = new Blob([content], { type });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  async function saveFile(defaultName, content, filters) {
    if (bridge) {
      const r = await bridge.saveFile({ defaultName, content, filters });
      if (!r.canceled) toast("Saved " + r.filePath.split(/[\\/]/).pop());
      return r;
    }
    downloadFallback(defaultName, content);
    toast("Downloaded " + defaultName);
    return { canceled: false };
  }
  async function openFile(filters, accept) {
    if (bridge) {
      const r = await bridge.openFile({ filters });
      return r.canceled ? null : r;
    }
    return new Promise((resolve) => {
      const inp = document.createElement("input");
      inp.type = "file"; inp.accept = accept || ".json";
      inp.onchange = async () => {
        const f = inp.files[0];
        if (!f) return resolve(null);
        resolve({ filePath: f.name, content: await f.text() });
      };
      inp.click();
    });
  }
  function fmtMs(ms) {
    if (ms == null || !isFinite(ms)) return "—";
    if (ms < 1000) return Math.round(ms) + "<small>ms</small>";
    return (ms / 1000).toFixed(2) + "<small>s</small>";
  }
  function fmtMsText(ms) {
    if (ms == null || !isFinite(ms)) return "—";
    return ms < 1000 ? Math.round(ms) + "ms" : (ms / 1000).toFixed(2) + "s";
  }
  function fmtTime(ts) {
    const d = new Date(ts);
    return d.toLocaleString(undefined, { month: "short", day: "2-digit", hour: "2-digit", minute: "2-digit" });
  }
  function backendLabel(b) {
    return b === "ollama" ? "OLLAMA" : b === "openai" ? "OAI-COMPAT" : "SIM";
  }
  function modelById(id) { return runtime.models.find((m) => m.id === id); }
  function modelLabel(id) { const m = modelById(id); return m ? m.name : (id || "").split("::").slice(1).join("::") || id; }

  // ---------------------------------------------------------------- Backends
  async function probe() {
    setConn("ollama", "checking"); setConn("openai", "checking");
    let res;
    if (bridge) {
      res = await bridge.probe({ ollamaUrl: state.settings.ollamaUrl, openaiUrl: state.settings.openaiUrl });
    } else {
      // Browser preview (no Electron bridge): real backends are reached through the desktop app only.
      res = { ollama: { ok: false, models: [], error: "desktop app only" }, openai: { ok: false, models: [], error: "desktop app only" } };
    }
    runtime.conn.ollama = { state: res.ollama.ok ? "online" : "offline", ...res.ollama };
    runtime.conn.openai = { state: res.openai.ok ? "online" : "offline", ...res.openai };
    runtime.realModels = [...(res.ollama.models || []), ...(res.openai.models || [])];
    setConn("ollama", runtime.conn.ollama.state, res.ollama);
    setConn("openai", runtime.conn.openai.state, res.openai);
    refreshModels();
    renderProbeReport();
    return res;
  }
  function setConn(which, st, info) {
    const el = which === "ollama" ? $("#conn-ollama") : $("#conn-openai");
    el.classList.remove("online", "offline", "checking");
    el.classList.add(st);
    const label = st === "checking" ? "PING…" : st === "online" ? "ONLINE · " + ((info?.models || []).length) : "OFFLINE";
    $(".conn-state", el).textContent = label;
  }
  function refreshModels() {
    runtime.models = state.settings.simulation ? SIM_MODELS.map((m) => ({ ...m })) : runtime.realModels.slice();
    // keep selection valid
    const ids = new Set(runtime.models.map((m) => m.id));
    runtime.arenaSelected = runtime.arenaSelected.filter((id) => ids.has(id));
    if (runtime.arenaSelected.length < 2) {
      const prefer = state.settings.simulation
        ? ["sim::llama3.2:3b", "sim::qwen2.5:7b", "sim::mistral:7b"]
        : runtime.models.slice(0, 3).map((m) => m.id);
      runtime.arenaSelected = prefer.filter((id) => ids.has(id));
      if (runtime.arenaSelected.length < 2) runtime.arenaSelected = runtime.models.slice(0, 2).map((m) => m.id);
    }
    $("#hud-model-count").textContent = runtime.models.length;
    renderModelChips();
    renderChains();
    renderDefaultModelSelect();
    updateStatusBackend();
  }
  function updateStatusBackend() {
    const parts = [];
    if (state.settings.simulation) parts.push("SIMULATION");
    parts.push("OLLAMA " + (runtime.conn.ollama.state || "?").toUpperCase());
    parts.push("OAI " + (runtime.conn.openai.state || "?").toUpperCase());
    $("#sb-backend").textContent = parts.join(" · ");
  }

  // ---------------------------------------------------------------- Streaming engines
  if (bridge) {
    bridge.onStreamEvent((ev) => {
      const h = runtime.streams.get(ev.requestId);
      if (!h) return;
      if (ev.type === "delta") h.onDelta(ev.delta);
      else { runtime.streams.delete(ev.requestId); h.resolve(ev); }
    });
  }

  function estimateTokens(text) {
    if (!text) return 0;
    return Math.max(1, Math.round(text.length / 4));
  }

  // Real backend call. Resolves with telemetry.
  function streamReal({ backend, model, messages, temperature, maxTokens, onDelta, signal }) {
    const requestId = uid();
    return new Promise((resolve) => {
      const t0 = performance.now();
      let first = null, text = "", chunks = 0;
      const wrappedDelta = (d) => { if (first === null) first = performance.now(); text += d; chunks++; onDelta(d, { text, tokens: estimateTokens(text), elapsed: performance.now() - t0, ttft: first - t0 }); };
      if (signal) signal.addEventListener("abort", () => { if (bridge) bridge.abortStream(requestId); });
      if (bridge) {
        runtime.streams.set(requestId, {
          onDelta: wrappedDelta,
          resolve: (ev) => {
            if (ev.type === "done") resolve({ status: "done", ...ev });
            else if (ev.type === "aborted") resolve({ status: "stopped", text, totalMs: ev.totalMs, ttftMs: first ? first - t0 : null, tokens: estimateTokens(text), tps: null });
            else resolve({ status: "error", error: ev.error, text });
          },
        });
        bridge.startStream({ requestId, backend, model, messages, temperature, maxTokens, ollamaUrl: state.settings.ollamaUrl, openaiUrl: state.settings.openaiUrl });
      } else {
        resolve({ status: "error", error: "Real backends are available in the desktop app.", text: "" });
      }
    });
  }

  // ---- Simulation content generation ----
  function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function topicOf(prompt) {
    const p = prompt.replace(/\s+/g, " ").trim();
    // Use the last meaningful line of the user request as topic hint
    const lines = prompt.split("\n").map((l) => l.trim()).filter(Boolean);
    const last = lines[lines.length - 1] || p;
    return (last.length > 90 ? last.slice(0, 90) + "…" : last) || "the request";
  }

  function simArenaText(model, prompt) {
    const topic = topicOf(prompt);
    const code = /code|function|refactor|bug|python|javascript|script|sql/i.test(prompt);
    const variants = {
      concise: code
        ? `Short answer for "${topic}":\n\n1. Identify the inputs and the expected output first.\n2. Handle edge cases (empty input, nulls, large values) explicitly.\n3. Keep the function pure where possible so it is easy to test.\n\n\`\`\`python\ndef process(items):\n    if not items:\n        return []\n    return [normalize(x) for x in items if x is not None]\n\`\`\`\n\nTrade-off: this is compact and fast to read, but skips deeper explanation of alternatives.`
        : `"${topic}" — quick take:\n\n• Core idea: break the problem into the smallest pieces that can be verified independently.\n• Why it matters: smaller pieces fail in predictable ways and are easier to measure.\n• Practical step: write down the expected result before you start, then check against it.\n\nIn short: define, split, verify, repeat.`,
      structured: code
        ? `Here is a structured walkthrough for "${topic}".\n\n**1. Understand the contract**\nList parameters, return type and side effects. Anything implicit (global state, I/O) should be made explicit.\n\n**2. Improve the implementation**\n\`\`\`python\ndef process(items: list | None) -> list:\n    \"\"\"Normalize items, skipping missing values.\"\"\"\n    if not items:\n        return []\n    result = []\n    for item in items:\n        if item is None:\n            continue\n        result.append(normalize(item))\n    return result\n\`\`\`\n\n**3. Verify**\n- Empty list → []\n- List with None → None skipped\n- Large list → linear time, no copies beyond the result\n\n**Summary:** clearer naming, explicit types and guard clauses make the code easier to maintain.`
        : `**Overview**\n"${topic}" can be approached in three layers.\n\n**1. Concept**\nStart from the definition and state what problem it solves and what it deliberately does not solve.\n\n**2. Mechanism**\nDescribe the steps in order: input → processing → output, noting where state is stored and how errors propagate.\n\n**3. Practice**\n| Step | Action | Check |\n|---|---|---|\n| 1 | Define expected outcome | Written acceptance criteria |\n| 2 | Build smallest version | Works on a sample |\n| 3 | Measure | Compare against baseline |\n\n**Conclusion:** a layered explanation keeps the big picture and the details visible at the same time.`,
      balanced:
        `"${topic}"\n\nThe most useful way to think about this is to separate *what* needs to happen from *how* it happens. Start with the goal and constraints, then choose the simplest approach that satisfies them.\n\nA reasonable plan:\n1. Clarify the goal and constraints in one or two sentences.\n2. Sketch two candidate approaches and compare them on complexity, speed and maintainability.\n3. Implement the simpler one, measure, and only optimize if the numbers justify it.\n\nCommon pitfall: optimizing before measuring. Keep the first version boring and correct.`,
      thorough:
        `"${topic}" — a thorough answer.\n\nBackground\nBefore answering directly, it helps to frame the context. Most questions of this kind involve a trade-off between simplicity, performance and correctness, and the right balance depends on who maintains the result and how often it changes.\n\nDetailed discussion\n• Simplicity: prefer the design that a newcomer can understand in one reading. Every abstraction should pay for itself.\n• Performance: measure on realistic input sizes. Asymptotic improvements matter only when the constant factors and data sizes make them visible.\n• Correctness: enumerate edge cases up front — empty input, boundary values, unexpected types, and concurrent access if relevant.\n\nRecommendation\nAdopt the simplest correct approach, add tests for the edge cases listed above, and document the trade-offs you accepted so future readers understand why the design looks the way it does.\n\nCaveat: without more specifics about constraints, this guidance stays general.`,
      reasoning:
        `<think>\nThe request is about "${topic}". I should identify what is actually being asked, consider the main options, and weigh them before answering.\n</think>\n\nLet me reason through "${topic}" step by step.\n\nStep 1 — Clarify the question. The key requirement is to produce an answer that is correct and directly usable.\nStep 2 — Consider options. Option A is the direct approach: simple, quick, fewer moving parts. Option B is the more general approach: flexible, but adds complexity.\nStep 3 — Weigh trade-offs. If the scope is small and unlikely to grow, Option A wins. If requirements are expected to expand, Option B pays off later.\n\nAnswer: start with the direct approach (Option A), keep it well tested, and generalize only when a second real use case appears.`,
    };
    return variants[model.style] || variants.balanced;
  }

  function simChainText(model, step, stepIndex, input, prev) {
    const topic = topicOf(input || prev || "the input");
    const name = (step.name || "").toLowerCase();
    const snip = (s, n = 160) => { s = (s || "").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n) + "…" : s; };
    if (stepIndex === 0) {
      if (/review/.test(name)) return `Review of the submitted code:\n\n1. Missing guard for empty or null input — calling into the function with no data can raise an error.\n2. Variable names are generic ("x", "tmp"), which hides intent.\n3. A loop builds a result with repeated concatenation; collecting into a list and joining once is cheaper.\n4. No docstring or type hints, so callers must read the body to know the contract.\n5. Edge case: duplicate values are processed twice although the output appears to assume uniqueness.\n\nOverall: functional for the happy path, but fragile on edge cases and harder to read than it needs to be.`;
      if (/symptom/.test(name)) return `Extracted symptoms:\n\n• Observed: the operation fails partway through and the process exits with a non-zero code.\n• Error: the report mentions an exception raised while accessing a value that was expected to exist.\n• Relevant frames: the failure surfaces in application code, not in a third-party library.\n• Environment: local run, default configuration.\n\nInput excerpt: "${snip(input)}"`;
      if (/requirement/.test(name)) return `Functional requirements:\n• Accept the user's input and validate it before processing.\n• Produce the primary output described in the spec.\n• Persist results locally so they survive a restart.\n\nNon-functional requirements:\n• Works fully offline.\n• Responds quickly for typical input sizes.\n• Clear error messages.\n\nOpen questions:\n• What is the maximum expected input size?\n• Should results be exportable?\n\nSpec excerpt: "${snip(input)}"`;
      return `Key points:\n\n1. The text centers on "${snip(topic, 70)}".\n2. It presents a main claim supported by several supporting details.\n3. Specific figures and names are preserved as stated in the source.\n4. The author contrasts at least two alternatives.\n5. The conclusion recommends a practical next step.\n6. Some claims rely on assumptions that are not fully justified.`;
    }
    if (/plan/.test(name) && /refactor/.test(name)) return `Prioritized refactor plan:\n\n1. Add guard clauses for empty/null input — prevents crashes on edge cases. (High)\n2. Rename generic variables to descriptive names — improves readability. (High)\n3. Replace repeated concatenation with list accumulation — better performance on large inputs. (Medium)\n4. De-duplicate inputs explicitly if uniqueness is required. (Medium)\n5. Add a docstring and type hints documenting the contract. (Low)\n6. Add unit tests for empty input, duplicates and the happy path. (High)\n\nReview summary used: "${snip(prev, 120)}"`;
    if (/hypoth/.test(name)) return `Ranked root-cause hypotheses:\n\n1. Missing value / unexpected null (≈60%)\n   For: the error occurs when accessing a value that should exist. Against: could also be a type mismatch.\n   Check: log the value immediately before the failing line.\n\n2. Input format changed (≈25%)\n   For: failures that start after a data or config change. Against: no change mentioned in the report.\n   Check: compare a failing input with a known-good one.\n\n3. Ordering / initialization issue (≈15%)\n   For: intermittent failures. Against: report describes a consistent failure.\n   Check: run twice from a clean start and compare.\n\nEvidence reviewed: "${snip(prev, 120)}"`;
    if (/task/.test(name)) return `Milestone 1 — Foundation\n• Define data model and storage format — S — no deps\n• Input validation module — S — depends on data model\n\nMilestone 2 — Core feature\n• Implement main processing logic — M — depends on validation\n• Local persistence of results — S — depends on data model\n• Error handling and messages — S — depends on processing logic\n\nMilestone 3 — Polish\n• Export results — S — depends on persistence\n• Tests for edge cases — M — depends on core feature\n• Documentation — S — depends on all\n\nBased on requirements: "${snip(prev, 120)}"`;
    if (/critique/.test(name)) return `Critique and gaps:\n\n• Assumptions: the text assumes the reader accepts its framing without defining key terms.\n• Missing evidence: at least one comparison is stated without data or a source.\n• Contradictions: none explicit, but the conclusion is stronger than the supporting points.\n• Open questions: how general are the results, and under what conditions would they not hold?\n• Verify: any specific numbers, dates or named sources before relying on them.\n\nKey points reviewed: "${snip(prev, 120)}"`;
    // final steps
    if (/refactor/.test(name)) return `\`\`\`python\ndef normalize_items(items: list | None) -> list:\n    \"\"\"Return normalized, de-duplicated items, skipping missing values.\"\"\"\n    if not items:\n        return []\n    seen = set()\n    result = []\n    for item in items:\n        if item is None or item in seen:\n            continue\n        seen.add(item)\n        result.append(normalize(item))\n    return result\n\`\`\`\n\nChangelog:\n• Added guard clause for empty/null input.\n• Renamed function and variables to describe intent.\n• Added explicit de-duplication.\n• Added type hints and a docstring.\n\nPlan applied: "${snip(prev, 100)}"`;
    if (/fix/.test(name)) return `Proposed fix (most likely cause: missing value):\n\n\`\`\`python\nvalue = record.get("value")\nif value is None:\n    raise ValueError("record is missing 'value'")\nresult = transform(value)\n\`\`\`\n\nRegression test:\n\`\`\`python\ndef test_missing_value_raises_clear_error():\n    with pytest.raises(ValueError, match="missing 'value'"):\n        handle({"id": 1})\n\`\`\`\n\nIncident summary: the failure was caused by accessing a value that was absent from the input. Validating inputs at the boundary and raising a descriptive error prevents the crash and makes future occurrences easy to diagnose.`;
    if (/risk/.test(name)) return `Execution order: data model → validation → processing logic → persistence → error handling → tests → export → docs.\n\nRiskiest tasks:\n• Main processing logic — risk: unclear edge cases. Mitigation: write example inputs/outputs before coding.\n• Persistence format — risk: later changes break saved data. Mitigation: add a version field from day one.\n• Tests for edge cases — risk: underestimating time. Mitigation: timebox and prioritize boundary cases.\n\nDone checklist:\n☐ All functional requirements covered\n☐ Works offline\n☐ Edge cases tested\n☐ Errors are understandable\n☐ Docs explain usage\n\nTasks reviewed: "${snip(prev, 100)}"`;
    return `Executive briefing\n\nOverview: The source discusses "${snip(topic, 70)}" and weighs alternatives before recommending a practical next step. Its conclusions are useful but rest partly on assumptions that should be verified.\n\nKey takeaways:\n• The main claim is clearly stated and supported by several details.\n• Alternatives are compared, though not always with data.\n• A concrete next step is recommended.\n\nCaveats: verify specific figures and named sources; watch for conclusions that go beyond the evidence.\n\nNext steps: confirm key facts, fill the identified gaps, and decide whether the recommendation fits your constraints.\n\nBased on: "${snip(prev, 100)}"`;
  }

  // Simulation token estimate: ~3.8 chars per token (same ratio used for live counters).
  const simTokens = (t) => Math.max(1, Math.round(String(t || "").length / 3.8));
  // Cut text so its estimated token count does not exceed maxTokens, preferring a word boundary.
  function capToTokens(text, maxTokens) {
    const limit = Number(maxTokens);
    if (!(limit > 0) || simTokens(text) <= limit) return { text, capped: false };
    let cut = String(text).slice(0, Math.max(1, Math.floor(limit * 3.8)));
    while (cut.length > 1 && simTokens(cut) > limit) cut = cut.slice(0, -1);
    const sp = cut.search(/\s+\S*$/);
    if (sp > cut.length * 0.6) cut = cut.slice(0, sp);
    return { text: cut.replace(/\s+$/, ""), capped: true };
  }

  function streamSim({ model, text, onDelta, signal, speedScale = 1, maxTokens, temperature }) {
    const m = SIM_MODELS.find((x) => x.id === model.id) || model;
    const cappedInfo = capToTokens(String(text || ""), maxTokens);
    text = cappedInfo.text;
    return new Promise((resolve) => {
      const t0 = performance.now();
      const jitter = 0.9 + Math.random() * 0.2;
      // Higher temperature streams a little less evenly (more timing variance), like real sampling.
      const temp = Number.isFinite(Number(temperature)) ? Number(temperature) : 0.7;
      const spread = 0.15 + Math.min(2, Math.max(0, temp)) * 0.25;
      const ttft = (m.ttft || 300) * (0.85 + Math.random() * 0.3);
      const tps = (m.tps || 40) * jitter * speedScale;
      // Tokenize into word-ish pieces
      const pieces = text.match(/\s*\S+|\s+/g) || [];
      const totalTokens = Math.min(Number(maxTokens) > 0 ? Number(maxTokens) : Infinity, simTokens(text));
      let i = 0, out = "", first = null;
      let timer = null;
      const abort = () => { clearTimeout(timer); resolve({ status: "stopped", text: out, totalMs: performance.now() - t0, ttftMs: first ? first - t0 : null, tokens: Math.round(out.length / 3.8), tps: Math.round(tps * 10) / 10 }); };
      if (signal) {
        if (signal.aborted) return abort();
        signal.addEventListener("abort", abort, { once: true });
      }
      const tick = () => {
        if (signal?.aborted) return;
        if (i >= pieces.length) {
          const totalMs = performance.now() - t0;
          const genSec = Math.max(0.001, (totalMs - (first - t0)) / 1000);
          const measured = totalTokens > 1 ? (totalTokens - 1) / genSec : totalTokens / genSec;
          return resolve({ status: "done", text: out, totalMs, ttftMs: first - t0, tokens: totalTokens, tps: Math.round(measured * 10) / 10, tokenSource: "simulated", capped: cappedInfo.capped });
        }
        const p = pieces[i++];
        if (first === null) first = performance.now();
        out += p;
        onDelta(p, { text: out, tokens: Math.round(out.length / 3.8), elapsed: performance.now() - t0, ttft: first - t0 });
        const tokInPiece = Math.max(0.5, p.length / 3.8);
        const delay = (tokInPiece / tps) * 1000 * ((1 - spread / 2) + Math.random() * spread);
        timer = setTimeout(tick, delay);
      };
      timer = setTimeout(tick, ttft);
    });
  }

  async function runModel({ modelId, messages, temperature, maxTokens, onDelta, signal, simText }) {
    const model = modelById(modelId) || { id: modelId, name: modelLabel(modelId), backend: modelId.split("::")[0] };
    if (state.settings.simulation || model.backend === "sim") {
      return streamSim({ model: SIM_MODELS.find((m) => m.name === model.name) || model, text: simText(), onDelta, signal, maxTokens, temperature });
    }
    const [backend, ...rest] = modelId.split("::");
    return streamReal({ backend, model: rest.join("::"), messages, temperature, maxTokens, onDelta, signal });
  }

  // ---------------------------------------------------------------- Views / theme
  function setView(v) {
    runtime.view = v;
    $$(".rail-btn").forEach((b) => b.classList.toggle("active", b.dataset.view === v));
    $$(".view").forEach((s) => { s.hidden = s.id !== "view-" + v; });
    $("#sb-view").textContent = v.toUpperCase();
    if (v === "vault") renderVault();
    if (v === "chains") renderChains();
  }
  function setTheme(t) {
    if (!THEMES[t]) t = "cyan";
    state.settings.theme = t;
    document.documentElement.dataset.theme = t;
    $$(".theme-switch .swatch").forEach((s) => s.classList.toggle("active", s.dataset.theme === t));
    $$(".theme-card").forEach((s) => s.classList.toggle("active", s.dataset.theme === t));
    $("#sb-theme").textContent = THEMES[t];
    saveState();
  }
  function setSimulation(on) {
    state.settings.simulation = !!on;
    $("#sim-toggle").checked = !!on;
    $("#set-sim").checked = !!on;
    $("#sim-banner").hidden = !on;
    runtime.arenaSelected = [];
    refreshModels();
    saveState();
  }
  function applyScanlines(on) {
    state.settings.scanlines = !!on;
    document.body.classList.toggle("scanlines", !!on);
    $("#set-scanlines").checked = !!on;
    saveState();
  }

  // ---------------------------------------------------------------- ARENA
  function renderModelChips() {
    const wrap = $("#arena-model-chips");
    if (!runtime.models.length) {
      wrap.innerHTML = `<div class="chip-empty"><b>No local models found.</b> Start Ollama (<code>ollama serve</code>) or LM Studio's local server, then click RECONNECT — or enable <b>Simulation Mode</b> to preview.</div>`;
      return;
    }
    wrap.innerHTML = runtime.models.map((m) => {
      const sel = runtime.arenaSelected.includes(m.id);
      const meta = [m.params, m.quant].filter(Boolean).join(" · ");
      return `<button class="chip ${sel ? "selected" : ""}" data-id="${esc(m.id)}" title="${esc(m.name)}"><span class="chip-box"></span><span>${esc(m.name)}</span>${meta ? `<span class="chip-meta">${esc(meta)}</span>` : ""}<span class="chip-src">${backendLabel(m.backend)}</span></button>`;
    }).join("");
    $("#arena-model-hint").textContent = `${runtime.arenaSelected.length} selected · pick 2–4`;
  }

  function arenaCardHtml(r, idx) {
    const m = modelById(r.modelId) || {};
    const meta = [backendLabel(r.backend), m.params, m.quant].filter(Boolean).join(" · ");
    return `<article class="model-card" data-idx="${idx}" style="--card-accent:${CARD_ACCENTS[idx % CARD_ACCENTS.length]}">
      <div class="card-head">
        <span class="card-slot">${String.fromCharCode(65 + idx)}</span>
        <div class="card-title"><div class="card-name" title="${esc(r.name)}">${esc(r.name)}</div><div class="card-sub">${esc(meta)}</div></div>
        <span class="status-pill ${r.status}">${r.status.toUpperCase()}</span>
      </div>
      <div class="metrics">
        <div class="metric hot"><div class="metric-label">TOKENS/SEC</div><div class="metric-value" data-m="tps">—</div></div>
        <div class="metric"><div class="metric-label">TTFT</div><div class="metric-value" data-m="ttft">—</div></div>
        <div class="metric"><div class="metric-label">TOKENS</div><div class="metric-value" data-m="tokens">—</div></div>
        <div class="metric"><div class="metric-label">TOTAL</div><div class="metric-value" data-m="total">—</div></div>
      </div>
      <div class="card-body placeholder">Waiting…</div>
      <div class="card-foot">
        <span class="chars" data-m="chars">0 chars</span>
        <span class="spacer"></span>
        <button class="btn tiny ghost" data-act="copy">COPY</button>
        <button class="star-btn" data-act="winner" title="Mark as winner"><span class="star">★</span> WINNER</button>
      </div>
    </article>`;
  }

  function updateArenaCard(idx) {
    const run = runtime.arenaRun;
    const r = run.results[idx];
    const card = $(`.model-card[data-idx="${idx}"]`);
    if (!card) return;
    const pill = $(".status-pill", card);
    pill.className = "status-pill " + r.status;
    pill.textContent = r.status.toUpperCase();
    const live = r.status === "streaming";
    const elapsed = r.startedAt ? (r.endedAt || performance.now()) - r.startedAt : 0;
    let tps = r.tps;
    if (live && r.firstAt) {
      const gen = (performance.now() - r.firstAt) / 1000;
      tps = gen > 0.05 && r.liveTokens > 1 ? (r.liveTokens - 1) / gen : null;
    }
    $('[data-m="tps"]', card).innerHTML = tps ? tps.toFixed(1) + "<small>t/s</small>" : "—";
    $('[data-m="ttft"]', card).innerHTML = r.ttftMs != null ? fmtMs(r.ttftMs) : (live && r.startedAt ? fmtMs(elapsed) : "—");
    $('[data-m="tokens"]', card).textContent = r.tokens != null ? r.tokens : (r.liveTokens ? "~" + r.liveTokens : "—");
    $('[data-m="total"]', card).innerHTML = r.totalMs != null ? fmtMs(r.totalMs) : (live && r.startedAt ? fmtMs(elapsed) : "—");
    const body = $(".card-body", card);
    if (r.status === "error") {
      body.className = "card-body error-text";
      body.textContent = "⚠ " + (r.error || "Request failed");
    } else if (!r.text && r.status === "queued") {
      body.className = "card-body placeholder";
      body.textContent = "Queued…";
    } else if (!r.text && live) {
      body.className = "card-body placeholder";
      body.innerHTML = 'Loading model / waiting for first token<span class="cursor"></span>';
    } else {
      body.className = "card-body";
      const stick = body.scrollTop + body.clientHeight >= body.scrollHeight - 20;
      body.innerHTML = renderOutput(r.text);
      if (live) { const c = document.createElement("span"); c.className = "cursor"; body.appendChild(c); }
      if (live && stick) body.scrollTop = body.scrollHeight;
      else if (!live && !r._userScrolled) body.scrollTop = 0;
    }
    $('[data-m="chars"]', card).textContent = (r.text || "").length + " chars";
    card.classList.toggle("winner", run.winner === r.modelId);
    const sb = $(".star-btn", card);
    sb.classList.toggle("on", run.winner === r.modelId);
  }

  function markBestMetrics() {
    const run = runtime.arenaRun;
    if (!run || runtime.arenaRunning) return;
    const done = run.results.filter((r) => r.status === "done");
    $$(".metric.best").forEach((e) => e.classList.remove("best"));
    if (done.length < 2) return;
    const bestTps = done.reduce((a, b) => ((b.tps || 0) > (a.tps || 0) ? b : a));
    const bestTtft = done.filter((r) => r.ttftMs != null).reduce((a, b) => (b.ttftMs < a.ttftMs ? b : a), done[0]);
    run.results.forEach((r, i) => {
      const card = $(`.model-card[data-idx="${i}"]`);
      if (!card) return;
      if (r === bestTps) $('.metric[class*="hot"]', card)?.classList.add("best");
      if (r === bestTtft) $$(".metric", card)[1]?.classList.add("best");
    });
  }

  function renderArenaRun() {
    const grid = $("#arena-grid");
    const run = runtime.arenaRun;
    if (!run) {
      grid.dataset.count = "0";
      grid.innerHTML = `<div class="empty-state"><div class="empty-glyph">▚▞</div><div class="empty-title">ARENA STANDING BY</div><div class="empty-text">Pick 2–4 models, write a prompt and press <b>RUN ARENA</b>. Each card streams live with tokens/sec, time-to-first-token and total latency.</div></div>`;
      $("#arena-results-head").hidden = true;
      return;
    }
    grid.dataset.count = String(run.results.length);
    grid.innerHTML = run.results.map(arenaCardHtml).join("");
    run.results.forEach((_, i) => updateArenaCard(i));
    $("#arena-results-head").hidden = false;
    const promptShort = run.prompt.replace(/\s+/g, " ");
    $("#arena-results-meta").textContent = `${fmtTime(run.ts)} · temp ${run.temperature} · max ${run.maxTokens} tok · "${promptShort.length > 80 ? promptShort.slice(0, 80) + "…" : promptShort}"${run.simulation ? " · SIMULATION" : ""}`;
    markBestMetrics();
  }

  async function runArena() {
    if (runtime.arenaRunning) return;
    const prompt = $("#arena-prompt").value.trim();
    if (!prompt) { toast("Write a prompt first", true); $("#arena-prompt").focus(); return; }
    const sel = runtime.arenaSelected.slice(0, 4);
    if (sel.length < 2) { toast("Select at least 2 models", true); return; }
    const system = $("#arena-system").value.trim();
    const temperature = Number($("#arena-temp").value);
    const maxTokens = clamp(Number($("#arena-max").value) || 512, 16, 32768);
    const ctl = new AbortController();
    const run = {
      id: uid(), type: "arena", ts: Date.now(), prompt, system, temperature, maxTokens,
      simulation: state.settings.simulation, winner: null, controller: ctl,
      results: sel.map((id) => {
        const m = modelById(id) || {};
        return { modelId: id, name: m.name || modelLabel(id), backend: m.backend || id.split("::")[0], status: "queued", text: "", tps: null, ttftMs: null, totalMs: null, tokens: null, liveTokens: 0 };
      }),
    };
    runtime.arenaRun = run;
    runtime.arenaRunning = true;
    $("#arena-run").disabled = true;
    $("#arena-stop").hidden = false;
    renderArenaRun();

    let framePending = false;
    const scheduleUpdate = (i) => {
      run.results[i]._dirty = true;
      if (framePending) return;
      framePending = true;
      requestAnimationFrame(() => {
        framePending = false;
        run.results.forEach((r, j) => { if (r._dirty) { r._dirty = false; updateArenaCard(j); } });
      });
    };

    await Promise.all(run.results.map(async (r, i) => {
      r.status = "streaming";
      r.startedAt = performance.now();
      updateArenaCard(i);
      const messages = [];
      if (system) messages.push({ role: "system", content: system });
      messages.push({ role: "user", content: prompt });
      const res = await runModel({
        modelId: r.modelId, messages, temperature, maxTokens, signal: ctl.signal,
        simText: () => simArenaText(SIM_MODELS.find((m) => m.id === r.modelId) || { style: ["concise", "structured", "balanced", "thorough"][i % 4] }, prompt),
        onDelta: (d, info) => {
          if (r.firstAt == null) { r.firstAt = performance.now(); r.ttftMs = info.ttft; }
          r.text = info.text;
          r.liveTokens = info.tokens;
          scheduleUpdate(i);
        },
      });
      r.endedAt = performance.now();
      r.status = res.status;
      if (res.status === "error") { r.error = res.error; r.text = res.text || r.text; }
      else {
        r.text = res.text ?? r.text;
        r.tps = res.tps ?? (r.liveTokens && r.firstAt ? Math.round(((r.liveTokens - 1) / Math.max(0.001, (r.endedAt - r.firstAt) / 1000)) * 10) / 10 : null);
        r.ttftMs = res.ttftMs ?? r.ttftMs;
        r.totalMs = res.totalMs ?? (r.endedAt - r.startedAt);
        r.tokens = res.tokens ?? r.liveTokens;
        r.tokenSource = res.tokenSource;
        r.promptTokens = res.promptTokens ?? null;
      }
      updateArenaCard(i);
    }));

    runtime.arenaRunning = false;
    $("#arena-run").disabled = false;
    $("#arena-stop").hidden = true;
    markBestMetrics();
    const ok = run.results.filter((r) => r.status === "done");
    if (ok.length) {
      const fastest = ok.reduce((a, b) => ((b.tps || 0) > (a.tps || 0) ? b : a));
      $("#sb-last").textContent = `ARENA · ${ok.length}/${run.results.length} done · fastest ${fastest.name} ${(fastest.tps || 0).toFixed(1)} t/s`;
    }
    pushHistory(serializeArenaRun(run));
    if (run.results.some((r) => r.status === "error")) toast("Some models failed — check the cards", true);
  }

  function stopArena() {
    if (runtime.arenaRun?.controller) runtime.arenaRun.controller.abort();
  }

  function serializeArenaRun(run) {
    return {
      id: run.id, type: "arena", ts: run.ts, prompt: run.prompt, system: run.system, temperature: run.temperature, maxTokens: run.maxTokens,
      simulation: run.simulation, winner: run.winner,
      results: run.results.map((r) => ({ modelId: r.modelId, name: r.name, backend: r.backend, status: r.status, text: r.text, error: r.error || null, tps: r.tps, ttftMs: r.ttftMs != null ? Math.round(r.ttftMs) : null, totalMs: r.totalMs != null ? Math.round(r.totalMs) : null, tokens: r.tokens, tokenSource: r.tokenSource || null })),
    };
  }

  function arenaMarkdown(run) {
    const L = [];
    L.push("# Tarexen — Model Arena Comparison", "");
    L.push(`- Date: ${new Date(run.ts).toLocaleString()}`);
    L.push(`- Temperature: ${run.temperature} · Max tokens: ${run.maxTokens}${run.simulation ? " · SIMULATION MODE" : ""}`);
    if (run.winner) L.push(`- Winner: **${modelLabel(run.winner)}**`);
    L.push("", "## Prompt", "", "~~~", run.prompt, "~~~");
    if (run.system) L.push("", "## System prompt", "", "~~~", run.system, "~~~");
    L.push("", "## Telemetry", "", "| Model | Backend | Status | Tokens/sec | TTFT | Tokens | Total | Winner |", "|---|---|---|---|---|---|---|---|");
    run.results.forEach((r) => {
      L.push(`| ${r.name} | ${backendLabel(r.backend)} | ${r.status} | ${r.tps ?? "—"} | ${fmtMsText(r.ttftMs)} | ${r.tokens ?? "—"} | ${fmtMsText(r.totalMs)} | ${run.winner === r.modelId ? "★" : ""} |`);
    });
    run.results.forEach((r) => {
      L.push("", `## ${r.name}${run.winner === r.modelId ? " ★" : ""}`, "", r.status === "error" ? "Error: " + r.error : (r.text || "(no output)"));
    });
    L.push("", "---", "Generated by Tarexen — Local AI Command Deck");
    return L.join("\n");
  }

  async function exportArena(fmt) {
    const run = runtime.arenaRun;
    if (!run) { toast("Run the Arena first", true); return; }
    const stamp = new Date(run.ts).toISOString().replace(/[:.]/g, "-").slice(0, 19);
    if (fmt === "md") await saveFile(`tarexen-arena-${stamp}.md`, arenaMarkdown(run), [{ name: "Markdown", extensions: ["md"] }]);
    else await saveFile(`tarexen-arena-${stamp}.json`, JSON.stringify({ app: "tarexen-command-deck", kind: "arena-run", version: 1, run: serializeArenaRun(run) }, null, 2), [{ name: "JSON", extensions: ["json"] }]);
  }

  // ---------------------------------------------------------------- CHAINS
  function activeChain() { return state.chains.find((c) => c.id === runtime.activeChainId) || state.chains[0]; }

  function modelOptions(selected) {
    const opts = [`<option value="">${state.settings.defaultModel ? "Auto · " + esc(modelLabel(state.settings.defaultModel)) : "Auto model"}</option>`];
    runtime.models.forEach((m) => opts.push(`<option value="${esc(m.id)}" ${m.id === selected ? "selected" : ""}>${esc(m.name)} · ${backendLabel(m.backend)}</option>`));
    if (selected && !runtime.models.some((m) => m.id === selected)) opts.push(`<option value="${esc(selected)}" selected>${esc(modelLabel(selected))} (unavailable)</option>`);
    return opts.join("");
  }
  function resolveStepModel(step) {
    const ids = runtime.models.map((m) => m.id);
    if (step.model && ids.includes(step.model)) return step.model;
    if (state.settings.defaultModel && ids.includes(state.settings.defaultModel)) return state.settings.defaultModel;
    return ids[0] || step.model || "";
  }

  function renderChainList() {
    const list = $("#chain-list");
    list.innerHTML = state.chains.map((c) => `<button class="chain-item ${c.id === runtime.activeChainId ? "active" : ""}" data-id="${esc(c.id)}">
      <span class="chain-item-name">${esc(c.name || "Untitled chain")}</span>
      <span class="chain-item-meta"><span>${c.steps.length} STEP${c.steps.length === 1 ? "" : "S"}</span>${c.starter ? '<span class="starter">STARTER</span>' : ""}</span>
    </button>`).join("") || '<div class="muted">No chains yet. Click + NEW.</div>';
  }

  function renderChains() {
    if (!runtime.activeChainId || !state.chains.some((c) => c.id === runtime.activeChainId)) runtime.activeChainId = state.chains[0]?.id || null;
    renderChainList();
    const main = $("#chain-main");
    const c = activeChain();
    if (!c) { main.innerHTML = '<div class="empty-state"><div class="empty-title">NO CHAIN SELECTED</div></div>'; return; }
    const runState = runtime.chainRun && runtime.chainRun.chainId === c.id ? runtime.chainRun : null;
    main.innerHTML = `
      <div class="panel chain-toolbar">
        <div class="chain-title-fields">
          <input type="text" class="chain-name-input" id="chain-name" value="${esc(c.name)}" spellcheck="false" aria-label="Chain name" />
          <input type="text" class="chain-desc-input" id="chain-desc" value="${esc(c.description || "")}" placeholder="Short description" spellcheck="false" aria-label="Chain description" />
        </div>
        <div class="chain-toolbar-actions">
          ${runState && !runState.running ? '<button class="btn tiny ghost" id="chain-toggle-edit">' + (runtime.chainEditSteps ? "RESULTS VIEW" : "EDIT STEPS") + '</button>' : ""}
          <button class="btn tiny ghost" id="chain-dup">DUPLICATE</button>
          <button class="btn tiny danger-ghost" id="chain-del">DELETE</button>
        </div>
      </div>
      <div class="panel chain-run-panel">
        <div class="field">
          <div class="field-label-row"><span class="field-label">CHAIN INPUT <span class="hint">available as {{input}} in every step</span></span><span class="chain-summary" id="chain-summary">${chainSummaryText(runState)}</span></div>
          <textarea id="chain-input" rows="3" spellcheck="false" placeholder="Paste code, a bug report, a spec or notes…">${esc(c.lastInput || "")}</textarea>
        </div>
        <div class="chain-run-actions">
          <button class="btn primary big" id="chain-run" ${runtime.chainRunning ? "disabled" : ""}><span class="btn-glyph">▶</span> RUN CHAIN <kbd>^⏎</kbd></button>
          <button class="btn danger" id="chain-stop" ${runtime.chainRunning ? "" : "hidden"}>■ STOP</button>
          <button class="btn ghost" id="chain-export-run">EXPORT RESULT .MD</button>
        </div>
      </div>
      <div class="chain-steps ${runState && !runState.running && !runtime.chainEditSteps && c.steps.length >= 2 && c.steps.length <= 4 ? "cols cols-" + c.steps.length : ""}" id="chain-steps">
        ${c.steps.map((s, i) => stepHtml(s, i, c, runState)).join("")}
      </div>
      <div class="add-step-row"><button class="btn ghost" id="chain-add-step">+ ADD STEP</button></div>`;
    if (runState) c.steps.forEach((_, i) => updateStepOutput(i));
  }

  function chainSummaryText(rs) {
    if (!rs) return "";
    const done = rs.steps.filter((s) => s.status === "done").length;
    if (rs.running) return `RUNNING · STEP <b>${Math.min(rs.current + 1, rs.steps.length)}</b>/${rs.steps.length}`;
    const toks = rs.steps.reduce((a, s) => a + (s.tokens || 0), 0);
    const failed = rs.failed || rs.steps.some((st) => st.status === "error");
    const label = failed ? "ERROR" : rs.stopped ? "STOPPED" : "COMPLETE";
    return `${label} · <b>${done}</b>/${rs.steps.length} steps · <b>${toks}</b> tok · <b>${fmtMsText(rs.totalMs)}</b>`;
  }

  function stepHtml(s, i, c, rs) {
    const st = rs?.steps[i];
    const cls = st ? st.status : "";
    return `<div class="step ${cls === "streaming" ? "running" : cls}" data-idx="${i}">
      <div class="step-rail"><div class="step-num">${i + 1}</div><div class="step-line"></div></div>
      <div class="panel step-card">
        <div class="step-head">
          <input type="text" class="step-name" data-k="name" value="${esc(s.name)}" spellcheck="false" aria-label="Step name" />
          <select class="step-model" data-k="model" aria-label="Step model">${modelOptions(s.model)}</select>
          <div class="step-tools">
            <button class="icon-btn" data-act="up" title="Move up" ${i === 0 ? "disabled" : ""}>▲</button>
            <button class="icon-btn" data-act="down" title="Move down" ${i === c.steps.length - 1 ? "disabled" : ""}>▼</button>
            <button class="icon-btn del" data-act="del" title="Delete step" ${c.steps.length <= 1 ? "disabled" : ""}>✕</button>
          </div>
        </div>
        <textarea class="step-prompt" data-k="prompt" rows="3" spellcheck="false" aria-label="Step prompt">${esc(s.prompt)}</textarea>
        <div class="step-template" title="${esc(s.prompt)}"><span class="var-hint">TEMPLATE</span> ${esc(s.prompt.replace(/\s+/g, " "))}</div>
        <div class="var-row">
          <span class="var-hint">INSERT</span>
          <button class="var-chip" data-var="{{input}}">{{input}}</button>
          <button class="var-chip" data-var="{{prev}}">{{prev}}</button>
          ${i > 0 ? `<span class="var-hint">{{prev}} = output of step ${i}</span>` : '<span class="var-hint">{{prev}} is empty on step 1</span>'}
        </div>
        <div class="step-output" data-out hidden></div>
      </div>
    </div>`;
  }

  function updateStepOutput(i) {
    const rs = runtime.chainRun;
    const stepEl = $(`.step[data-idx="${i}"]`);
    if (!rs || !stepEl) return;
    const s = rs.steps[i];
    stepEl.classList.remove("running", "done", "error", "stopped");
    if (s.status === "streaming") stepEl.classList.add("running");
    else if (["done", "error", "stopped"].includes(s.status)) stepEl.classList.add(s.status);
    const out = $(".step-output", stepEl);
    if (s.status === "idle") { out.hidden = true; return; }
    out.hidden = false;
    const liveTps = s.status === "streaming" && s.firstAt && s.liveTokens > 1 ? ((s.liveTokens - 1) / Math.max(0.05, (performance.now() - s.firstAt) / 1000)).toFixed(1) : null;
    out.innerHTML = `<div class="step-output-head">
        <span class="status-pill ${s.status}">${s.status.toUpperCase()}</span>
        <span class="m">${esc(s.modelName || "")}</span>
        <span class="m" title="Tokens per second"><b>${s.tps ?? liveTps ?? "—"}</b> t/s</span>
        <span class="m" title="Time to first token">TTFT <b>${fmtMsText(s.ttftMs)}</b></span>
        <span class="m" title="Output tokens"><b>${s.tokens ?? (s.liveTokens ? "~" + s.liveTokens : "—")}</b> tok</span>
        <span class="m" title="Total time"><b>${fmtMsText(s.totalMs)}</b></span>
        <span style="flex:1"></span>
        <button class="btn tiny ghost" data-act="copy-step">COPY</button>
      </div>
      <div class="step-output-body ${s.status === "error" ? "error-text" : ""}"></div>`;
    const body = $(".step-output-body", out);
    if (s.status === "error") body.textContent = "⚠ " + s.error;
    else {
      if (s.text) body.innerHTML = renderOutput(s.text);
      else body.textContent = s.status === "streaming" ? "Waiting for first token…" : "";
      if (s.status === "streaming") { const cur = document.createElement("span"); cur.className = "cursor"; body.appendChild(cur); }
      body.scrollTop = body.scrollHeight;
    }
    const sum = $("#chain-summary");
    if (sum) sum.innerHTML = chainSummaryText(rs);
  }

  function fillTemplate(tpl, input, prev, outputs) {
    return String(tpl || "")
      .replace(/\{\{\s*input\s*\}\}/gi, () => String(input ?? ""))
      .replace(/\{\{\s*prev\s*\}\}/gi, () => String(prev ?? ""))
      .replace(/\{\{\s*step(\d+)\s*\}\}/gi, (_, n) => String(outputs[Number(n) - 1] ?? ""));
  }

  async function runChain() {
    if (runtime.chainRunning) return;
    const c = activeChain();
    if (!c) return;
    const input = $("#chain-input").value;
    if (!input.trim()) { toast("Add chain input first", true); $("#chain-input").focus(); return; }
    if (!runtime.models.length) { toast("No models available — connect a backend or enable Simulation", true); return; }
    c.lastInput = input;
    const ctl = new AbortController();
    const rs = {
      chainId: c.id, controller: ctl, running: true, stopped: false, failed: false, current: 0, startedAt: performance.now(), totalMs: null,
      input,
      steps: c.steps.map((s) => ({ stepId: s.id, name: s.name, status: "idle", text: "", liveTokens: 0 })),
    };
    runtime.chainRun = rs;
    runtime.chainRunning = true;
    runtime.chainEditSteps = false;
    renderChains();
    const outputs = [];
    let prev = "";
    for (let i = 0; i < c.steps.length; i++) {
      if (ctl.signal.aborted) break;
      const step = c.steps[i];
      const s = rs.steps[i];
      rs.current = i;
      const modelId = resolveStepModel(step);
      s.modelId = modelId;
      s.modelName = modelLabel(modelId);
      const prompt = fillTemplate(step.prompt, input, prev, outputs);
      s.promptResolved = prompt;
      s.status = "streaming";
      updateStepOutput(i);
      let pending = false;
      const res = await runModel({
        modelId, messages: [{ role: "user", content: prompt }], temperature: 0.7, maxTokens: 1024, signal: ctl.signal,
        simText: () => simChainText(modelById(modelId) || {}, step, i, input, prev),
        onDelta: (d, info) => {
          if (s.firstAt == null) { s.firstAt = performance.now(); s.ttftMs = Math.round(info.ttft); }
          s.text = info.text; s.liveTokens = info.tokens;
          if (!pending) { pending = true; requestAnimationFrame(() => { pending = false; updateStepOutput(i); }); }
        },
      });
      s.status = res.status;
      if (res.status === "error") { s.error = res.error; rs.failed = true; updateStepOutput(i); break; }
      s.text = res.text ?? s.text;
      s.tps = res.tps; s.ttftMs = res.ttftMs != null ? Math.round(res.ttftMs) : s.ttftMs; s.totalMs = res.totalMs != null ? Math.round(res.totalMs) : null; s.tokens = res.tokens;
      updateStepOutput(i);
      if (res.status === "stopped") { rs.stopped = true; break; }
      outputs[i] = s.text;
      prev = s.text;
    }
    rs.running = false;
    rs.totalMs = Math.round(performance.now() - rs.startedAt);
    runtime.chainRunning = false;
    renderChains(); // re-render so a finished run lays its steps out side by side
    const sum = $("#chain-summary");
    if (sum) sum.innerHTML = chainSummaryText(rs);
    $("#chain-run").disabled = false;
    $("#chain-stop").hidden = true;
    const done = rs.steps.filter((s) => s.status === "done").length;
    $("#sb-last").textContent = `CHAIN · ${c.name} · ${done}/${rs.steps.length} steps · ${fmtMsText(rs.totalMs)}`;
    pushHistory({
      id: uid(), type: "chain", ts: Date.now(), chainId: c.id, chainName: c.name, input, simulation: state.settings.simulation,
      totalMs: rs.totalMs, stopped: rs.stopped,
      steps: rs.steps.map((s) => ({ name: s.name, modelId: s.modelId, modelName: s.modelName, status: s.status, text: s.text, error: s.error || null, tps: s.tps ?? null, ttftMs: s.ttftMs ?? null, totalMs: s.totalMs ?? null, tokens: s.tokens ?? null })),
    });
    saveState();
    if (rs.steps.some((s) => s.status === "error")) toast("Chain stopped on an error", true);
  }

  function chainResultMarkdown(rs, c) {
    const L = [`# Tarexen — Chain Run: ${c.name}`, "", `- Date: ${new Date().toLocaleString()}${state.settings.simulation ? " · SIMULATION MODE" : ""}`, "", "## Input", "", "~~~", rs.input, "~~~"];
    rs.steps.forEach((s, i) => {
      L.push("", `## Step ${i + 1}: ${s.name} (${s.modelName || "—"})`, "", `Tokens/sec: ${s.tps ?? "—"} · TTFT: ${fmtMsText(s.ttftMs)} · Tokens: ${s.tokens ?? "—"} · Time: ${fmtMsText(s.totalMs)}`, "", s.status === "error" ? "Error: " + s.error : (s.text || "(not run)"));
    });
    L.push("", "---", "Generated by Tarexen — Local AI Command Deck");
    return L.join("\n");
  }

  function normalizeChain(raw) {
    if (!raw || typeof raw !== "object") return null;
    const steps = Array.isArray(raw.steps) ? raw.steps : [];
    if (!steps.length) return null;
    return {
      id: uid(), name: String(raw.name || "Imported chain"), description: String(raw.description || ""), starter: false,
      steps: steps.map((s, i) => ({ id: uid(), name: String(s.name || "Step " + (i + 1)), model: typeof s.model === "string" ? s.model : "", prompt: String(s.prompt || "") })),
    };
  }

  // ---------------------------------------------------------------- VAULT & HISTORY
  function pushHistory(entry) {
    state.history.unshift(entry);
    if (state.history.length > 200) state.history.length = 200;
    saveState();
  }

  function renderVault() {
    const q = ($("#vault-search").value || "").toLowerCase();
    const items = state.prompts.filter((p) => !q || (p.title + " " + p.prompt + " " + (p.tags || "")).toLowerCase().includes(q));
    $("#vault-list").innerHTML = items.map((p) => `<div class="vault-item ${p.id === runtime.vaultSelected ? "active" : ""}" data-id="${esc(p.id)}">
      <div class="vault-item-title"><span>${esc(p.title)}</span>${p.tags ? `<span class="tag">${esc(p.tags.toUpperCase())}</span>` : ""}</div>
      <div class="vault-item-text">${esc(p.prompt)}</div>
    </div>`).join("") || '<div class="muted">No saved prompts.</div>';
    renderVaultEditor();
    renderHistory();
  }

  function renderVaultEditor() {
    const ed = $("#vault-editor");
    const p = state.prompts.find((x) => x.id === runtime.vaultSelected);
    if (!p) { ed.hidden = true; return; }
    ed.hidden = false;
    ed.innerHTML = `
      <div class="field"><div class="field-label">TITLE</div><input type="text" id="vp-title" value="${esc(p.title)}" /></div>
      <div class="field"><div class="field-label">PROMPT</div><textarea id="vp-prompt" rows="4">${esc(p.prompt)}</textarea></div>
      <div class="field"><div class="field-label">SYSTEM PRESET</div><textarea id="vp-system" rows="2">${esc(p.system || "")}</textarea></div>
      <div class="field"><div class="field-label">TAG</div><input type="text" id="vp-tags" value="${esc(p.tags || "")}" /></div>
      <div class="vault-item-actions">
        <button class="btn tiny primary" data-act="vp-save">SAVE</button>
        <button class="btn tiny ghost" data-act="vp-arena">USE IN ARENA</button>
        <button class="btn tiny ghost" data-act="vp-copy">COPY</button>
        <button class="btn tiny danger-ghost" data-act="vp-del">DELETE</button>
      </div>`;
  }

  function renderHistory() {
    const list = $("#history-list");
    const items = state.history.filter((h) => runtime.historyFilter === "all" || h.type === runtime.historyFilter);
    if (!items.some((h) => h.id === runtime.historySelected)) runtime.historySelected = items[0]?.id || null;
    list.innerHTML = items.map((h) => {
      const title = h.type === "arena" ? h.prompt.replace(/\s+/g, " ") : h.chainName;
      let meta = "";
      if (h.type === "arena") {
        const best = h.results.filter((r) => r.tps).sort((a, b) => b.tps - a.tps)[0];
        meta = `${h.results.length} models${best ? " · best " + best.tps + " t/s" : ""}${h.winner ? " · ★ " + modelLabel(h.winner) : ""}`;
      } else {
        meta = `${h.steps.filter((s) => s.status === "done").length}/${h.steps.length} steps · ${fmtMsText(h.totalMs)}`;
      }
      return `<button class="history-item ${h.id === runtime.historySelected ? "active" : ""}" data-id="${esc(h.id)}">
        <span class="history-item-top"><span class="kind ${h.type}">${h.type.toUpperCase()}${h.simulation ? " · SIM" : ""}</span><span class="history-time">${esc(fmtTime(h.ts))}</span></span>
        <span class="history-title">${esc(title)}</span>
        <span class="history-meta">${esc(meta)}</span>
      </button>`;
    }).join("") || '<div class="muted">No runs yet. Arena and Chain runs appear here automatically.</div>';
    renderHistoryDetail();
  }

  function renderHistoryDetail() {
    const d = $("#history-detail");
    const h = state.history.find((x) => x.id === runtime.historySelected);
    if (!h) { d.innerHTML = '<div class="muted">Select a run to inspect its prompts, outputs and telemetry.</div>'; return; }
    if (h.type === "arena") {
      d.innerHTML = `<div class="detail-title">Model Arena · ${esc(new Date(h.ts).toLocaleString())}${h.simulation ? ' · <span class="tag">SIMULATION</span>' : ""}</div>
        <div class="history-meta">temp ${h.temperature} · max ${h.maxTokens} tokens${h.winner ? " · winner ★ " + esc(modelLabel(h.winner)) : ""}</div>
        <div class="detail-block"><h4>PROMPT</h4><pre class="detail-pre">${esc(h.prompt)}</pre></div>
        ${h.system ? `<div class="detail-block"><h4>SYSTEM</h4><pre class="detail-pre">${esc(h.system)}</pre></div>` : ""}
        ${h.results.map((r) => `<div class="detail-block"><h4>${esc(r.name)} ${h.winner === r.modelId ? "★" : ""}<span class="m">${esc(r.status)} · ${r.tps ?? "—"} t/s · TTFT ${fmtMsText(r.ttftMs)} · ${r.tokens ?? "—"} tok · ${fmtMsText(r.totalMs)}</span></h4><div class="detail-pre">${r.status === "error" ? esc("Error: " + r.error) : renderOutput(r.text)}</div></div>`).join("")}
        <div class="vault-item-actions" style="margin-top:10px"><button class="btn tiny ghost" data-act="h-load-arena">LOAD PROMPT IN ARENA</button><button class="btn tiny ghost" data-act="h-export">EXPORT .MD</button><button class="btn tiny danger-ghost" data-act="h-del">DELETE</button></div>`;
    } else {
      d.innerHTML = `<div class="detail-title">Chain · ${esc(h.chainName)} · ${esc(new Date(h.ts).toLocaleString())}${h.simulation ? ' · <span class="tag">SIMULATION</span>' : ""}</div>
        <div class="history-meta">${h.steps.filter((s) => s.status === "done").length}/${h.steps.length} steps · ${fmtMsText(h.totalMs)}${h.stopped ? " · stopped" : ""}</div>
        <div class="detail-block"><h4>INPUT</h4><pre class="detail-pre">${esc(h.input)}</pre></div>
        ${h.steps.map((s, i) => `<div class="detail-block"><h4>STEP ${i + 1}: ${esc(s.name)}<span class="m">${esc(s.modelName || "")} · ${esc(s.status)} · ${s.tps ?? "—"} t/s · TTFT ${fmtMsText(s.ttftMs)} · ${s.tokens ?? "—"} tok</span></h4><div class="detail-pre">${s.status === "error" ? esc("Error: " + s.error) : renderOutput(s.text)}</div></div>`).join("")}
        <div class="vault-item-actions" style="margin-top:10px"><button class="btn tiny danger-ghost" data-act="h-del">DELETE</button></div>`;
    }
  }

  function openVaultPicker() {
    const back = $("#modal-backdrop");
    $("#modal-title").textContent = "INSERT FROM VAULT";
    $("#modal-body").innerHTML = `<div class="modal-list">${state.prompts.map((p) => `<div class="vault-item" data-pick="${esc(p.id)}"><div class="vault-item-title"><span>${esc(p.title)}</span></div><div class="vault-item-text">${esc(p.prompt)}</div></div>`).join("") || '<div class="muted">Vault is empty.</div>'}</div>`;
    back.hidden = false;
  }

  // ---------------------------------------------------------------- SETTINGS
  function renderDefaultModelSelect() {
    const sel = $("#set-default-model");
    sel.innerHTML = '<option value="">First available model</option>' + runtime.models.map((m) => `<option value="${esc(m.id)}">${esc(m.name)} · ${backendLabel(m.backend)}</option>`).join("");
    sel.value = state.settings.defaultModel || "";
  }
  function renderProbeReport() {
    const o = runtime.conn.ollama, a = runtime.conn.openai;
    const line = (name, c, url) => `<span class="${c.state === "online" ? "ok" : "bad"}">${c.state === "online" ? "●" : "○"} ${name}</span> ${esc(url)} — ${c.state === "online" ? (c.models || []).length + " model(s)" + (c.version ? " · v" + esc(c.version) : "") : "unreachable" + (c.error ? " (" + esc(c.error) + ")" : "")}`;
    $("#probe-report").innerHTML = line("Ollama", o, state.settings.ollamaUrl) + "\n" + line("OpenAI-compatible", a, state.settings.openaiUrl);
  }
  function renderSettings() {
    $("#set-ollama").value = state.settings.ollamaUrl;
    $("#set-openai").value = state.settings.openaiUrl;
    $("#set-sim").checked = state.settings.simulation;
    $("#set-scanlines").checked = state.settings.scanlines;
    renderDefaultModelSelect();
    renderProbeReport();
    if (bridge) bridge.storePath().then((p) => { $("#store-path-note").textContent = " at " + p; }).catch(() => {});
    if (bridge) bridge.appInfo().then((i) => { $("#about-version").textContent = "v" + i.version + " · Electron " + i.electron; }).catch(() => {});
  }

  // ---------------------------------------------------------------- Events
  function bindEvents() {
    $$(".rail-btn").forEach((b) => b.addEventListener("click", () => setView(b.dataset.view)));
    $$(".theme-switch .swatch, .theme-card").forEach((b) => b.addEventListener("click", () => setTheme(b.dataset.theme)));
    $("#sim-toggle").addEventListener("change", (e) => setSimulation(e.target.checked));
    $("#set-sim").addEventListener("change", (e) => setSimulation(e.target.checked));
    $("#set-scanlines").addEventListener("change", (e) => applyScanlines(e.target.checked));
    $("#btn-reconnect").addEventListener("click", reconnect);
    $("#conn-ollama").addEventListener("click", reconnect);
    $("#conn-openai").addEventListener("click", reconnect);

    // Arena
    $("#arena-model-chips").addEventListener("click", (e) => {
      const chip = e.target.closest(".chip");
      if (!chip) return;
      const id = chip.dataset.id;
      const i = runtime.arenaSelected.indexOf(id);
      if (i >= 0) runtime.arenaSelected.splice(i, 1);
      else {
        if (runtime.arenaSelected.length >= 4) { toast("Maximum 4 models in the Arena", true); return; }
        runtime.arenaSelected.push(id);
      }
      state.arenaSelected = runtime.arenaSelected;
      saveState();
      renderModelChips();
    });
    $("#arena-temp").addEventListener("input", (e) => { $("#arena-temp-val").textContent = Number(e.target.value).toFixed(2).replace(/0$/, ""); });
    $("#arena-toggle-system").addEventListener("click", () => {
      const s = $("#arena-system");
      s.hidden = !s.hidden;
      $("#arena-toggle-system").textContent = s.hidden ? "+ SYSTEM PROMPT" : "− SYSTEM PROMPT";
      if (!s.hidden) s.focus();
    });
    $("#arena-run").addEventListener("click", runArena);
    $("#arena-stop").addEventListener("click", stopArena);
    $("#arena-export-md").addEventListener("click", () => exportArena("md"));
    $("#arena-export-json").addEventListener("click", () => exportArena("json"));
    $("#arena-grid").addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-act]");
      if (!btn || !runtime.arenaRun) return;
      const idx = Number(btn.closest(".model-card").dataset.idx);
      const r = runtime.arenaRun.results[idx];
      if (btn.dataset.act === "copy") copyText(r.text || "");
      if (btn.dataset.act === "winner") {
        runtime.arenaRun.winner = runtime.arenaRun.winner === r.modelId ? null : r.modelId;
        runtime.arenaRun.results.forEach((_, i) => updateArenaCard(i));
        const h = state.history.find((x) => x.id === runtime.arenaRun.id);
        if (h) { h.winner = runtime.arenaRun.winner; saveState(); }
      }
    });
    $("#arena-save-vault").addEventListener("click", () => {
      const prompt = $("#arena-prompt").value.trim();
      if (!prompt) { toast("Nothing to save", true); return; }
      const p = { id: uid(), title: prompt.replace(/\s+/g, " ").slice(0, 42), prompt, system: $("#arena-system").value.trim(), tags: "arena" };
      state.prompts.unshift(p);
      saveState();
      toast("Saved to Prompt Vault");
    });
    $("#arena-load-vault").addEventListener("click", openVaultPicker);
    $("#modal-close").addEventListener("click", () => { $("#modal-backdrop").hidden = true; });
    $("#modal-backdrop").addEventListener("click", (e) => {
      if (e.target.id === "modal-backdrop") $("#modal-backdrop").hidden = true;
      const pick = e.target.closest("[data-pick]");
      if (pick) {
        const p = state.prompts.find((x) => x.id === pick.dataset.pick);
        if (p) {
          $("#arena-prompt").value = p.prompt;
          if (p.system) { $("#arena-system").value = p.system; $("#arena-system").hidden = false; $("#arena-toggle-system").textContent = "− SYSTEM PROMPT"; }
        }
        $("#modal-backdrop").hidden = true;
      }
    });

    // Chains
    $("#chain-list").addEventListener("click", (e) => {
      const it = e.target.closest(".chain-item");
      if (!it) return;
      runtime.activeChainId = it.dataset.id;
      renderChains();
    });
    $("#chain-new").addEventListener("click", () => {
      const c = { id: uid(), name: "New Chain", description: "", starter: false, steps: [
        { id: uid(), name: "Draft", model: "", prompt: "{{input}}" },
        { id: uid(), name: "Polish", model: "", prompt: "Improve the draft below for clarity and correctness. Return only the improved version.\n\n{{prev}}" },
      ] };
      state.chains.push(c);
      runtime.activeChainId = c.id;
      saveState();
      renderChains();
      $("#chain-name").select();
    });
    $("#chain-main").addEventListener("input", (e) => {
      const c = activeChain(); if (!c) return;
      const t = e.target;
      if (t.id === "chain-name") { c.name = t.value; renderChainList(); saveState(); }
      else if (t.id === "chain-desc") { c.description = t.value; saveState(); }
      else if (t.id === "chain-input") { c.lastInput = t.value; saveState(); }
      else if (t.dataset.k) {
        const idx = Number(t.closest(".step").dataset.idx);
        c.steps[idx][t.dataset.k] = t.value;
        saveState();
      }
    });
    $("#chain-main").addEventListener("change", (e) => {
      const t = e.target;
      if (t.dataset.k === "model") {
        const c = activeChain();
        c.steps[Number(t.closest(".step").dataset.idx)].model = t.value;
        saveState();
      }
    });
    $("#chain-main").addEventListener("click", async (e) => {
      const c = activeChain(); if (!c) return;
      const t = e.target.closest("button");
      if (!t) return;
      if (t.id === "chain-run") return runChain();
      if (t.id === "chain-stop") return runtime.chainRun?.controller.abort();
      if (t.id === "chain-toggle-edit") { runtime.chainEditSteps = !runtime.chainEditSteps; renderChains(); return; }
      if (t.id === "chain-dup") {
        const copy = structuredClone(c); copy.id = uid(); copy.name = c.name + " (copy)"; copy.starter = false;
        state.chains.splice(state.chains.indexOf(c) + 1, 0, copy);
        runtime.activeChainId = copy.id; saveState(); renderChains(); return;
      }
      if (t.id === "chain-del") {
        if (runtime.chainRunning) { toast("Stop the chain first", true); return; }
        state.chains = state.chains.filter((x) => x.id !== c.id);
        runtime.activeChainId = state.chains[0]?.id || null; saveState(); renderChains(); toast("Chain deleted"); return;
      }
      if (t.id === "chain-add-step") {
        c.steps.push({ id: uid(), name: "Step " + (c.steps.length + 1), model: "", prompt: "{{prev}}" });
        saveState(); renderChains(); return;
      }
      if (t.id === "chain-export-run") {
        const rs = runtime.chainRun;
        if (!rs || rs.chainId !== c.id) { toast("Run the chain first", true); return; }
        return saveFile(`tarexen-chain-${c.name.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.md`, chainResultMarkdown(rs, c), [{ name: "Markdown", extensions: ["md"] }]);
      }
      if (t.dataset.var) {
        const ta = $(".step-prompt", t.closest(".step-card"));
        const start = ta.selectionStart ?? ta.value.length, end = ta.selectionEnd ?? ta.value.length;
        ta.value = ta.value.slice(0, start) + t.dataset.var + ta.value.slice(end);
        const idx = Number(t.closest(".step").dataset.idx);
        c.steps[idx].prompt = ta.value; saveState();
        ta.focus(); ta.selectionStart = ta.selectionEnd = start + t.dataset.var.length;
        return;
      }
      if (t.dataset.act === "copy-step") {
        const idx = Number(t.closest(".step").dataset.idx);
        return copyText(runtime.chainRun?.steps[idx]?.text || "");
      }
      const stepEl = t.closest(".step");
      if (stepEl && t.dataset.act) {
        if (runtime.chainRunning) { toast("Stop the chain before editing steps", true); return; }
        const idx = Number(stepEl.dataset.idx);
        if (t.dataset.act === "up" && idx > 0) [c.steps[idx - 1], c.steps[idx]] = [c.steps[idx], c.steps[idx - 1]];
        if (t.dataset.act === "down" && idx < c.steps.length - 1) [c.steps[idx + 1], c.steps[idx]] = [c.steps[idx], c.steps[idx + 1]];
        if (t.dataset.act === "del" && c.steps.length > 1) c.steps.splice(idx, 1);
        if (runtime.chainRun?.chainId === c.id) runtime.chainRun = null;
        saveState(); renderChains();
      }
    });
    $("#chain-export").addEventListener("click", () => {
      const c = activeChain(); if (!c) return;
      const payload = { app: "tarexen-command-deck", kind: "chain", version: 1, chain: { name: c.name, description: c.description, steps: c.steps.map((s) => ({ name: s.name, model: s.model, prompt: s.prompt })) } };
      saveFile(`tarexen-chain-${(c.name || "chain").replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.json`, JSON.stringify(payload, null, 2), [{ name: "JSON", extensions: ["json"] }]);
    });
    $("#chain-export-all").addEventListener("click", () => {
      const payload = { app: "tarexen-command-deck", kind: "chains", version: 1, chains: state.chains.map((c) => ({ name: c.name, description: c.description, steps: c.steps.map((s) => ({ name: s.name, model: s.model, prompt: s.prompt })) })) };
      saveFile("tarexen-chains-all.json", JSON.stringify(payload, null, 2), [{ name: "JSON", extensions: ["json"] }]);
    });
    $("#chain-import").addEventListener("click", async () => {
      const f = await openFile([{ name: "JSON", extensions: ["json"] }]);
      if (!f) return;
      try {
        const j = JSON.parse(f.content);
        const raws = Array.isArray(j) ? j : Array.isArray(j.chains) ? j.chains : j.chain ? [j.chain] : j.steps ? [j] : [];
        const added = raws.map(normalizeChain).filter(Boolean);
        if (!added.length) throw new Error("No chains found in file");
        state.chains.push(...added);
        runtime.activeChainId = added[0].id;
        saveState(); renderChains();
        toast(`Imported ${added.length} chain${added.length > 1 ? "s" : ""}`);
      } catch (err) { toast("Import failed: " + err.message, true); }
    });

    // Vault
    $("#vault-search").addEventListener("input", renderVault);
    $("#vault-new").addEventListener("click", () => {
      const p = { id: uid(), title: "Untitled prompt", prompt: "", system: "", tags: "" };
      state.prompts.unshift(p); runtime.vaultSelected = p.id; saveState(); renderVault();
    });
    $("#vault-list").addEventListener("click", (e) => {
      const it = e.target.closest(".vault-item"); if (!it) return;
      runtime.vaultSelected = it.dataset.id; renderVault();
    });
    $("#vault-editor").addEventListener("click", (e) => {
      const b = e.target.closest("button[data-act]"); if (!b) return;
      const p = state.prompts.find((x) => x.id === runtime.vaultSelected); if (!p) return;
      const read = () => { p.title = $("#vp-title").value; p.prompt = $("#vp-prompt").value; p.system = $("#vp-system").value; p.tags = $("#vp-tags").value; };
      if (b.dataset.act === "vp-save") { read(); saveState(); renderVault(); toast("Prompt saved"); }
      if (b.dataset.act === "vp-arena") {
        read(); saveState();
        $("#arena-prompt").value = p.prompt;
        if (p.system) { $("#arena-system").value = p.system; $("#arena-system").hidden = false; }
        setView("arena");
      }
      if (b.dataset.act === "vp-copy") { read(); copyText(p.prompt); }
      if (b.dataset.act === "vp-del") { state.prompts = state.prompts.filter((x) => x.id !== p.id); runtime.vaultSelected = null; saveState(); renderVault(); }
    });
    $("#history-filter").addEventListener("click", (e) => {
      const b = e.target.closest(".seg-btn"); if (!b) return;
      runtime.historyFilter = b.dataset.filter;
      $$("#history-filter .seg-btn").forEach((x) => x.classList.toggle("active", x === b));
      renderHistory();
    });
    $("#history-list").addEventListener("click", (e) => {
      const it = e.target.closest(".history-item"); if (!it) return;
      runtime.historySelected = it.dataset.id; renderHistory();
    });
    $("#history-clear").addEventListener("click", () => { state.history = []; runtime.historySelected = null; saveState(); renderHistory(); toast("History cleared"); });
    $("#history-detail").addEventListener("click", (e) => {
      const b = e.target.closest("button[data-act]"); if (!b) return;
      const h = state.history.find((x) => x.id === runtime.historySelected); if (!h) return;
      if (b.dataset.act === "h-del") { state.history = state.history.filter((x) => x.id !== h.id); runtime.historySelected = null; saveState(); renderHistory(); }
      if (b.dataset.act === "h-load-arena") { $("#arena-prompt").value = h.prompt; if (h.system) { $("#arena-system").value = h.system; $("#arena-system").hidden = false; } setView("arena"); }
      if (b.dataset.act === "h-export") saveFile("tarexen-arena-history.md", arenaMarkdown(h), [{ name: "Markdown", extensions: ["md"] }]);
    });
    $("#vault-export").addEventListener("click", () => saveFile("tarexen-prompt-vault.json", JSON.stringify({ app: "tarexen-command-deck", kind: "prompts", version: 1, prompts: state.prompts }, null, 2), [{ name: "JSON", extensions: ["json"] }]));
    $("#history-export").addEventListener("click", () => saveFile("tarexen-run-history.json", JSON.stringify({ app: "tarexen-command-deck", kind: "history", version: 1, history: state.history }, null, 2), [{ name: "JSON", extensions: ["json"] }]));

    // Settings
    $("#set-test").addEventListener("click", async () => {
      state.settings.ollamaUrl = $("#set-ollama").value.trim() || DEFAULTS.settings.ollamaUrl;
      state.settings.openaiUrl = $("#set-openai").value.trim() || DEFAULTS.settings.openaiUrl;
      saveState();
      await reconnect();
    });
    $("#set-reset-urls").addEventListener("click", () => {
      state.settings.ollamaUrl = DEFAULTS.settings.ollamaUrl;
      state.settings.openaiUrl = DEFAULTS.settings.openaiUrl;
      renderSettings(); saveState(); reconnect();
    });
    $("#set-default-model").addEventListener("change", (e) => { state.settings.defaultModel = e.target.value; saveState(); });
    $("#data-export").addEventListener("click", () => saveFile("tarexen-deck-backup.json", JSON.stringify({ app: "tarexen-command-deck", kind: "backup", version: 1, ...state }, null, 2), [{ name: "JSON", extensions: ["json"] }]));
    $("#data-import").addEventListener("click", async () => {
      const f = await openFile([{ name: "JSON", extensions: ["json"] }]); if (!f) return;
      try {
        const j = JSON.parse(f.content);
        const v = validateImport(j);
        if (!v.ok) { toast("Import failed: " + v.error + ". Your data was not changed.", true); return; }
        if (v.data.settings) state.settings = sanitizeSettings({ ...state.settings, ...v.data.settings });
        if (v.data.chains) state.chains = v.data.chains;
        if (v.data.prompts) state.prompts = v.data.prompts;
        if (v.data.history) state.history = v.data.history;
        saveState(); applyAllSettings(); refreshModels(); renderChains(); renderVault(); toast("Data imported");
      } catch (err) { toast("Import failed: " + err.message, true); }
    });
    $("#data-reset").addEventListener("click", () => {
      const ids = new Set(STARTER_CHAINS.map((c) => c.id));
      state.chains = [...structuredClone(STARTER_CHAINS), ...state.chains.filter((c) => !ids.has(c.id) && !c.starter)];
      saveState(); renderChains(); toast("Starter chains restored");
    });

    // Keyboard
    document.addEventListener("keydown", (e) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && ["1", "2", "3", "4"].includes(e.key)) { e.preventDefault(); setView(["arena", "chains", "vault", "settings"][Number(e.key) - 1]); }
      else if (mod && e.key === "Enter") { e.preventDefault(); if (runtime.view === "chains") runChain(); else if (runtime.view === "arena") runArena(); }
      else if (e.key === "Escape") {
        if (!$("#modal-backdrop").hidden) { $("#modal-backdrop").hidden = true; return; }
        if (runtime.arenaRunning) stopArena();
        if (runtime.chainRunning) runtime.chainRun?.controller.abort();
      } else if (mod && e.key.toLowerCase() === "r") { e.preventDefault(); reconnect(); }
      else if (mod && e.key.toLowerCase() === "e") { e.preventDefault(); if (runtime.view === "arena") exportArena("md"); }
      else if (mod && e.shiftKey && e.key.toLowerCase() === "s") { e.preventDefault(); setSimulation(!state.settings.simulation); }
    });
  }

  async function reconnect() {
    toast("Reconnecting to local servers…");
    const r = await probe();
    const n = (r.ollama.ok ? 1 : 0) + (r.openai.ok ? 1 : 0);
    toast(n ? `Connected to ${n} local backend${n > 1 ? "s" : ""}` : "No local servers found" + (state.settings.simulation ? " — Simulation Mode is on" : ""), !n && !state.settings.simulation);
  }

  function applyAllSettings() {
    setTheme(state.settings.theme);
    applyScanlines(state.settings.scanlines);
    $("#sim-toggle").checked = state.settings.simulation;
    $("#sim-banner").hidden = !state.settings.simulation;
    renderSettings();
  }

  function tickClock() {
    const d = new Date();
    $("#sb-clock").textContent = d.toLocaleTimeString(undefined, { hour12: false });
  }

  // Demo helpers for screenshots / previews (?demo=arena | ?demo=chains, ?theme=amber)
  async function runDemoFromQuery() {
    const q = new URLSearchParams(location.search);
    if (q.get("theme")) setTheme(q.get("theme"));
    const demo = q.get("demo");
    if (q.get("view")) setView(q.get("view"));
    if (demo === "arena") {
      setView("arena");
      $("#arena-prompt").value = q.get("prompt") || "Explain how a write-ahead log keeps a database crash-safe. Use a short analogy, then the precise mechanism.";
      await runArena();
      if (q.get("winner") !== "0") {
        const done = runtime.arenaRun.results.filter((r) => r.status === "done");
        const pick = done.find((r) => /qwen/.test(r.name)) || done[0];
        if (pick) { runtime.arenaRun.winner = pick.modelId; runtime.arenaRun.results.forEach((_, i) => updateArenaCard(i)); }
      }
    } else if (demo === "chains") {
      setView("chains");
      runtime.activeChainId = q.get("chain") || "starter-code-review";
      const c = activeChain();
      if (c && !c.lastInput) c.lastInput = "def avg(nums):\n    t = 0\n    for x in nums:\n        t = t + x\n    return t / len(nums)\n\nprint(avg([]))";
      renderChains();
      await runChain();
    } else if (demo === "arena-live") {
      setView("arena");
      $("#arena-prompt").value = "Explain how a write-ahead log keeps a database crash-safe.";
      runArena();
    }
  }

  async function init() {
    try {
    await loadState();
    if (!state.settings.simulation && !bridge) { /* browser preview without bridge: keep preference */ }
    bindEvents();
    applyAllSettings();
    runtime.arenaSelected = Array.isArray(state.arenaSelected) ? state.arenaSelected.slice() : [];
    setView("arena");
    tickClock(); setInterval(tickClock, 1000);
    refreshModels();
    await probe();
    // periodic gentle re-probe
    setInterval(() => { if (!runtime.arenaRunning && !runtime.chainRunning) probe(); }, 20000);
    await runDemoFromQuery();
    } catch (err) {
      console.error("Startup error:", err);
    } finally {
      window.__tarexenReady = true;
    }
  }

  init();
})();
