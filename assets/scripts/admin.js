(function () {
  const LOCAL_VAULT_KEY = "fc_local_admin_token_hash_v1";
  const GH_CONFIG_KEY = "fc_gh_publish_config_v1";
  const MODAL_IDS = ["security-gate-modal", "brand-modal", "milestone-modal", "volunteering-modal", "agent-guide-modal"];
  const DEFAULT_AGENT_MILESTONE_IDS = ["ms_bachelor", "ms_3tech", "ms_eventlab", "ms_aislab"];

  let fileSystemHandle = null;
  let initialSnapshot = null;
  let pendingAgentMilestoneIds = [];

  /* -------------------------------------------------------------------------
   * State & DOM Helpers
   * ---------------------------------------------------------------------- */

  function getApp() {
    return window.portfolioApp || null;
  }

  function getState() {
    const app = getApp();
    if (app && app.state) return app.state;
    return window.state || null;
  }

  function byId(id) {
    return document.getElementById(id);
  }

  function getFieldValue(id, fallback = "") {
    const el = byId(id);
    return el ? el.value : fallback;
  }

  function setFieldValue(id, value) {
    const el = byId(id);
    if (el) el.value = value ?? "";
  }

  function setFieldValues(map) {
    Object.entries(map).forEach(([id, value]) => setFieldValue(id, value));
  }

  function setChecked(id, checked) {
    const el = byId(id);
    if (el) el.checked = Boolean(checked);
  }

  function isSafeUrl(url) {
    if (!url) return false;
    const trimmed = String(url).trim();
    if (!trimmed || trimmed === "#") return false;
    return /^(https?:\/\/|data:image\/|\.\/|\/|[a-zA-Z0-9_-]+\.)/i.test(trimmed);
  }

  function clampPos(val) {
    const n = Number(val);
    if (Number.isNaN(n)) return 50;
    return Math.max(0, Math.min(100, Math.round(n)));
  }

  function notify(msg) {
    if (typeof window.showToast === "function") {
      window.showToast(msg);
      return;
    }
    const box = byId("toast-box");
    if (!box) return;
    box.textContent = msg;
    box.classList.remove("hidden");
    clearTimeout(box._timer);
    box._timer = setTimeout(() => box.classList.add("hidden"), 3000);
  }

  function readFileAsDataUrl(file, onLoad) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => onLoad(String(reader.result || ""));
    reader.readAsDataURL(file);
  }

  function upsertById(list, item, id) {
    if (id) {
      const idx = list.findIndex((entry) => entry.id === id);
      if (idx >= 0) {
        list[idx] = item;
        return;
      }
    }
    list.unshift(item);
  }

  function syncImagePreview(boxId, imgId, url, objectPos = null) {
    const box = byId(boxId);
    const img = byId(imgId);
    if (!box || !img) return;
    const trimmed = String(url || "").trim();
    if (isSafeUrl(trimmed)) {
      img.src = trimmed;
      if (objectPos) img.style.objectPosition = objectPos;
      box.classList.remove("hidden");
    } else {
      box.classList.add("hidden");
    }
  }

  async function computeSha256Hex(text) {
    if (typeof window.computeSha256Hex === "function") {
      return window.computeSha256Hex(text);
    }
    if (window.crypto && window.crypto.subtle) {
      const encoded = new TextEncoder().encode(text);
      const buffer = await window.crypto.subtle.digest("SHA-256", encoded);
      return Array.from(new Uint8Array(buffer))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
    }
    throw new Error("Web Crypto API non disponibile: usa HTTPS o localhost.");
  }

  /* -------------------------------------------------------------------------
   * Persistence & Rendering
   * ---------------------------------------------------------------------- */

  function readEmbeddedDomData() {
    const tag = byId("portfolio-state-data");
    if (!tag) return null;
    try {
      const parsed = JSON.parse(tag.textContent);
      if (parsed && parsed.brand && Array.isArray(parsed.milestones)) {
        return parsed;
      }
    } catch (_) {}
    return null;
  }

  function writeEmbeddedDomData(dataObj) {
    const tag = byId("portfolio-state-data");
    if (!tag) return;
    tag.textContent = "\n  " + JSON.stringify(dataObj, null, 2).replace(/\n/g, "\n  ") + "\n  ";
  }

  function refreshAllViews() {
    const app = getApp();
    if (app && typeof app.renderAll === "function") {
      app.renderAll();
      return;
    }
    const renderers = [
      "renderBrandAndContacts",
      "renderWindingPath",
      "renderActiveStageSpotlight",
      "renderCategoryFilters",
      "renderProjectsGrid",
      "renderPathways",
      "renderLanguagesGrid",
      "renderSportsGrid",
      "renderVolunteeringGrid",
      "updateAnalyticsDisclaimerVisibility"
    ];
    renderers.forEach((fnName) => {
      if (typeof window[fnName] === "function") window[fnName]();
    });
  }

  function syncAndPersistState() {
    const st = getState();
    if (!st || !st.data) return;
    writeEmbeddedDomData(st.data);
    const ind = byId("admin-save-indicator");
    if (ind) {
      ind.classList.remove("hidden");
      ind.textContent = "Salvato nel DOM";
    }
  }

  function commitAdminMutation(message) {
    syncAndPersistState();
    refreshAllViews();
    if (message) notify(message);
  }

  function serializeCompleteHtml() {
    const st = getState();
    if (st && st.data) writeEmbeddedDomData(st.data);

    const bar = byId("admin-studio-bar");
    const modalsRoot = byId("fc-admin-modals-root");
    const wasBarVisible = bar && !bar.classList.contains("hidden");
    const wasModalsVisible = modalsRoot && !modalsRoot.classList.contains("hidden");

    bar?.classList.add("hidden");
    modalsRoot?.classList.add("hidden");

    const output = "<!DOCTYPE html>\n" + document.documentElement.outerHTML;

    if (wasBarVisible) bar?.classList.remove("hidden");
    if (wasModalsVisible) modalsRoot?.classList.remove("hidden");

    return output;
  }

  async function saveChangesPermanentlyToFile() {
    const htmlString = serializeCompleteHtml();

    if (typeof window.showSaveFilePicker === "function") {
      try {
        if (!fileSystemHandle) {
          fileSystemHandle = await window.showSaveFilePicker({
            suggestedName: "index.html",
            types: [{ description: "HTML Document", accept: { "text/html": [".html", ".htm"] } }]
          });
        }
        const writable = await fileSystemHandle.createWritable();
        await writable.write(htmlString);
        await writable.close();
        notify("Salvato direttamente su index.html!");
        return;
      } catch (err) {
        if (err && err.name === "AbortError") {
          notify("Salvataggio su disco annullato.");
          return;
        }
        fileSystemHandle = null;
      }
    }

    const blob = new Blob([htmlString], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "index.html";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    notify("File index.html aggiornato scaricato!");
  }

  async function publishToGitHub() {
    let cfg = {};
    try {
      cfg = JSON.parse(localStorage.getItem(GH_CONFIG_KEY) || "{}");
    } catch (_) {}

    const repo = prompt("Repository GitHub (es. utente/nome-repo):", cfg.repo || "");
    if (!repo) return;
    const path = prompt("Percorso file nel repository:", cfg.path || "index.html");
    if (!path) return;
    const branch = prompt("Branch:", cfg.branch || "main");
    if (!branch) return;
    const token = prompt("GitHub Personal Access Token (salvato solo nel browser):", cfg.token || "");
    if (!token) return;

    cfg = { repo: repo.trim(), path: path.trim(), branch: branch.trim(), token: token.trim() };
    try {
      localStorage.setItem(GH_CONFIG_KEY, JSON.stringify(cfg));
    } catch (_) {}

    const apiUrl = `https://api.github.com/repos/${cfg.repo}/contents/${cfg.path}`;
    const headers = {
      Authorization: `Bearer ${cfg.token}`,
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json"
    };

    try {
      const getRes = await fetch(`${apiUrl}?ref=${encodeURIComponent(cfg.branch)}`, { headers });
      if (!getRes.ok) {
        notify("Errore nella lettura del file su GitHub.");
        return;
      }
      const existing = await getRes.json();

      const bytes = new TextEncoder().encode(serializeCompleteHtml());
      let binary = "";
      for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);

      const putRes = await fetch(apiUrl, {
        method: "PUT",
        headers,
        body: JSON.stringify({
          message: "Aggiorna index.html da Studio Admin",
          content: btoa(binary),
          sha: existing.sha,
          branch: cfg.branch
        })
      });

      notify(putRes.ok ? "Pubblicato su GitHub con successo!" : "Errore durante il salvataggio su GitHub.");
    } catch (_) {
      notify("Errore di rete durante la pubblicazione su GitHub.");
    }
  }

  /* -------------------------------------------------------------------------
   * Admin DOM Shell & Modal Controls
   * ---------------------------------------------------------------------- */

  function ensureAdminDomShell() {
    if (!byId("admin-studio-bar")) {
      const bar = document.createElement("div");
      bar.id = "admin-studio-bar";
      bar.className = "sticky top-0 z-50 bg-slate-900 text-white border-b border-amber-400/50 shadow-xl hidden";
      bar.innerHTML = `
        <div class="max-w-7xl mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs">
          <div class="flex items-center gap-2">
            <span class="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse"></span>
            <span class="font-mono uppercase tracking-wider text-amber-300 font-bold">Studio Admin</span>
            <span id="admin-save-indicator" class="text-emerald-300 font-mono text-[11px]">Salvato nel DOM</span>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <button id="btn-quick-logo" type="button" class="px-3 py-1.5 rounded-lg bg-amber-500 text-slate-950 font-mono font-bold hover:bg-amber-400 transition cursor-pointer">
              Cambia Logo
            </button>
            <input id="quick-logo-file-input" type="file" accept="image/*" class="hidden">
            <button id="btn-open-brand-modal" type="button" class="px-3 py-1.5 rounded-lg bg-sky-500/20 border border-sky-400/40 hover:bg-sky-500/30 text-sky-200 font-mono transition cursor-pointer">
              Contatti, Privacy &amp; Sicurezza
            </button>
            <button id="btn-open-new-milestone" type="button" class="px-3 py-1.5 rounded-lg bg-emerald-500/20 border border-emerald-400/40 hover:bg-emerald-500/30 text-emerald-200 font-mono transition cursor-pointer">
              + Tappa / Progetto
            </button>
            <button id="btn-open-volunteering-modal" type="button" class="px-3 py-1.5 rounded-lg bg-indigo-500/20 border border-indigo-400/40 hover:bg-indigo-500/30 text-indigo-200 font-mono transition cursor-pointer">
              + Volontariato
            </button>
            <button id="btn-open-agent-guide" type="button" class="px-3 py-1.5 rounded-lg bg-cyan-500/20 border border-cyan-400/40 hover:bg-cyan-500/30 text-cyan-200 font-mono transition cursor-pointer">
              Ordine Agent
            </button>
            <button id="btn-save-persistent-html" type="button" class="px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-sky-400 to-amber-400 text-slate-950 font-mono font-bold hover:opacity-95 transition cursor-pointer">
              Salva su index.html
            </button>
            <button id="btn-publish-github" type="button" class="px-3 py-1.5 rounded-lg bg-slate-800 border border-amber-400/40 hover:bg-slate-700 text-amber-200 font-mono transition cursor-pointer">
              GitHub
            </button>
            <button id="btn-reset-defaults" type="button" class="px-2.5 py-1.5 rounded-lg bg-rose-500/20 border border-rose-400/30 hover:bg-rose-500/30 text-rose-200 font-mono transition cursor-pointer">
              Reset
            </button>
            <button id="btn-exit-admin" type="button" class="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 font-mono transition cursor-pointer">
              Blocca &amp; Esci
            </button>
          </div>
        </div>
      `;
      document.body.prepend(bar);
    }

    if (!byId("fc-admin-modals-root")) {
      const root = document.createElement("div");
      root.id = "fc-admin-modals-root";
      root.className = "hidden";
      root.innerHTML = `
        <div id="security-gate-modal" class="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 hidden">
          <div class="bg-white border border-slate-200 rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4 text-slate-900">
            <div class="flex items-center justify-between">
              <h3 class="font-bold text-lg text-slate-900">Accesso Studio Admin</h3>
              <button id="sg-close" type="button" class="text-slate-400 hover:text-slate-700 text-lg font-bold cursor-pointer">&#10005;</button>
            </div>
            <div id="sg-error-box" class="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs hidden"></div>
            <form id="security-gate-form" class="space-y-3">
              <div>
                <label class="block font-mono text-xs text-slate-600 mb-1">Chiave / Passphrase</label>
                <input id="sg-passphrase" type="password" required class="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm" placeholder="Inserisci chiave locale">
              </div>
              <div id="sg-pin-wrapper" class="hidden">
                <label class="block font-mono text-xs text-slate-600 mb-1">PIN</label>
                <input id="sg-pin" type="text" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm" placeholder="PIN">
              </div>
              <div class="flex items-center justify-between gap-2 pt-2">
                <button id="sg-use-local-key-btn" type="button" class="text-xs font-mono text-sky-700 hover:underline cursor-pointer">
                  Imposta / Reimposta Chiave Locale
                </button>
                <div class="flex items-center gap-2">
                  <button id="sg-cancel" type="button" class="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer">Annulla</button>
                  <button type="submit" class="px-4 py-2 rounded-xl bg-sky-600 text-white text-xs font-semibold hover:bg-sky-700 cursor-pointer">Sblocca</button>
                </div>
              </div>
            </form>
          </div>
        </div>

        <div id="brand-modal" class="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 hidden">
          <div class="bg-white border border-slate-200 rounded-3xl max-w-xl w-full max-h-[90vh] overflow-y-auto p-6 shadow-2xl space-y-4 text-slate-900">
            <div class="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 class="font-bold text-lg">Contatti, Privacy &amp; Sicurezza</h3>
              <button id="bm-close" type="button" class="text-slate-400 hover:text-slate-700 text-lg font-bold cursor-pointer">&#10005;</button>
            </div>
            <form id="brand-form" class="space-y-3 text-xs">
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label class="block font-mono text-slate-600 mb-1">Nome Brand</label>
                  <input id="bf-name" type="text" class="w-full px-3 py-2 rounded-xl border border-slate-300">
                </div>
                <div>
                  <label class="block font-mono text-slate-600 mb-1">Ruolo / Sottotitolo</label>
                  <input id="bf-role" type="text" class="w-full px-3 py-2 rounded-xl border border-slate-300">
                </div>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label class="block font-mono text-slate-600 mb-1">URL Logo</label>
                  <input id="bf-logo-url" type="text" class="w-full px-3 py-2 rounded-xl border border-slate-300">
                </div>
                <div>
                  <label class="block font-mono text-slate-600 mb-1">Carica File Logo</label>
                  <input id="bf-logo-file" type="file" accept="image/*" class="w-full text-xs">
                </div>
              </div>
              <div>
                <button id="bf-clear-logo" type="button" class="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 font-mono text-slate-700 cursor-pointer">
                  Ripristina Monogramma FC
                </button>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label class="block font-mono text-slate-600 mb-1">Email</label>
                  <input id="bf-email" type="text" class="w-full px-3 py-2 rounded-xl border border-slate-300">
                </div>
                <div>
                  <label class="block font-mono text-slate-600 mb-1">Endpoint Formspree</label>
                  <input id="bf-formspree" type="text" class="w-full px-3 py-2 rounded-xl border border-slate-300">
                </div>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label class="block font-mono text-slate-600 mb-1">URL CV</label>
                  <input id="bf-cv" type="text" class="w-full px-3 py-2 rounded-xl border border-slate-300">
                </div>
                <div>
                  <label class="block font-mono text-slate-600 mb-1">GitHub URL</label>
                  <input id="bf-github" type="text" class="w-full px-3 py-2 rounded-xl border border-slate-300">
                </div>
                <div>
                  <label class="block font-mono text-slate-600 mb-1">LinkedIn URL</label>
                  <input id="bf-linkedin" type="text" class="w-full px-3 py-2 rounded-xl border border-slate-300">
                </div>
              </div>
              <div class="p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                <label class="flex items-center gap-2 font-mono text-slate-700">
                  <input id="bf-show-disclaimer" type="checkbox">
                  <span>Mostra banner disclaimer analytics/privacy</span>
                </label>
                <div>
                  <label class="block font-mono text-slate-600 mb-1">Google Analytics Measurement ID (es. G-XXXX)</label>
                  <input id="bf-analytics" type="text" class="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white">
                </div>
              </div>
              <div class="p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                <label class="block font-mono text-slate-600">Modalit&agrave; Autenticazione Admin</label>
                <select id="bf-auth-mode" class="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white">
                  <option value="local_vault">Local Vault (solo browser locale)</option>
                  <option value="sha256_hash">SHA-256 Hash</option>
                  <option value="external_endpoint">External Endpoint</option>
                </select>
                <div id="bf-auth-external-row" class="hidden">
                  <label class="block font-mono text-slate-600 mb-1">URL Endpoint Esterno</label>
                  <input id="bf-auth-endpoint" type="text" class="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white">
                </div>
                <div id="bf-auth-hash-row" class="hidden grid grid-cols-2 gap-2">
                  <div>
                    <label class="block font-mono text-slate-600 mb-1">Nuova Passphrase</label>
                    <input id="bf-new-pass" type="password" class="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white">
                  </div>
                  <div>
                    <label class="block font-mono text-slate-600 mb-1">Nuovo PIN</label>
                    <input id="bf-new-pin" type="text" class="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white">
                  </div>
                </div>
              </div>
              <div class="flex justify-end gap-2 pt-2">
                <button id="bm-cancel" type="button" class="px-4 py-2 rounded-xl border border-slate-200 font-semibold cursor-pointer">Annulla</button>
                <button type="submit" class="px-4 py-2 rounded-xl bg-sky-600 text-white font-semibold hover:bg-sky-700 cursor-pointer">Salva Impostazioni</button>
              </div>
            </form>
          </div>
        </div>

        <div id="milestone-modal" class="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 hidden">
          <div class="bg-white border border-slate-200 rounded-3xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 shadow-2xl space-y-4 text-slate-900">
            <div class="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 id="ms-modal-title" class="font-bold text-lg">Nuova Tappa / Progetto</h3>
              <button id="ms-close" type="button" class="text-slate-400 hover:text-slate-700 text-lg font-bold cursor-pointer">&#10005;</button>
            </div>
            <form id="milestone-form" class="space-y-3 text-xs">
              <input id="ms-id" type="hidden">
              <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label class="block font-mono text-slate-600 mb-1">Anno / Periodo</label>
                  <input id="ms-year" type="text" class="w-full px-3 py-2 rounded-xl border border-slate-300" placeholder="2026">
                </div>
                <div>
                  <label class="block font-mono text-slate-600 mb-1">Categoria</label>
                  <select id="ms-category" class="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white">
                    <option value="software">Software &amp; AI</option>
                    <option value="xr">VR / XR</option>
                    <option value="education">Formazione</option>
                    <option value="community">Community &amp; Web</option>
                  </select>
                </div>
                <div>
                  <label class="block font-mono text-slate-600 mb-1">Tema Colore</label>
                  <select id="ms-theme" class="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white">
                    <option value="sky">Sky</option>
                    <option value="amber">Amber</option>
                    <option value="teal">Teal</option>
                    <option value="indigo">Indigo</option>
                  </select>
                </div>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label class="block font-mono text-slate-600 mb-1">Titolo (IT)</label>
                  <input id="ms-title-it" type="text" required class="w-full px-3 py-2 rounded-xl border border-slate-300">
                </div>
                <div>
                  <label class="block font-mono text-slate-600 mb-1">Title (EN)</label>
                  <input id="ms-title-en" type="text" class="w-full px-3 py-2 rounded-xl border border-slate-300">
                </div>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label class="block font-mono text-slate-600 mb-1">Organizzazione / Contesto</label>
                  <input id="ms-org" type="text" class="w-full px-3 py-2 rounded-xl border border-slate-300">
                </div>
                <div>
                  <label class="block font-mono text-slate-600 mb-1">Luogo</label>
                  <input id="ms-location" type="text" class="w-full px-3 py-2 rounded-xl border border-slate-300">
                </div>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label class="block font-mono text-slate-600 mb-1">Sintesi (IT)</label>
                  <textarea id="ms-summary-it" rows="2" class="w-full px-3 py-2 rounded-xl border border-slate-300"></textarea>
                </div>
                <div>
                  <label class="block font-mono text-slate-600 mb-1">Summary (EN)</label>
                  <textarea id="ms-summary-en" rows="2" class="w-full px-3 py-2 rounded-xl border border-slate-300"></textarea>
                </div>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label class="block font-mono text-slate-600 mb-1">Soluzione / Cosa ho costruito (IT)</label>
                  <textarea id="ms-solution-it" rows="2" class="w-full px-3 py-2 rounded-xl border border-slate-300"></textarea>
                </div>
                <div>
                  <label class="block font-mono text-slate-600 mb-1">Solution (EN)</label>
                  <textarea id="ms-solution-en" rows="2" class="w-full px-3 py-2 rounded-xl border border-slate-300"></textarea>
                </div>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label class="block font-mono text-slate-600 mb-1">Risultato / Impatto (IT)</label>
                  <textarea id="ms-outcome-it" rows="2" class="w-full px-3 py-2 rounded-xl border border-slate-300"></textarea>
                </div>
                <div>
                  <label class="block font-mono text-slate-600 mb-1">Outcome (EN)</label>
                  <textarea id="ms-outcome-en" rows="2" class="w-full px-3 py-2 rounded-xl border border-slate-300"></textarea>
                </div>
              </div>
              <div class="rounded-2xl border border-cyan-200 bg-cyan-50/60 p-3 space-y-2">
                <div class="font-mono text-[11px] font-bold uppercase text-cyan-900">Racconto breve per Agent (facoltativo)</div>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label class="block font-mono text-slate-600 mb-1">Agent story (IT)</label>
                    <textarea id="ms-agent-story-it" rows="3" maxlength="500" class="w-full px-3 py-2 rounded-xl border border-slate-300" placeholder="Vuoto = usa la sintesi della tappa"></textarea>
                  </div>
                  <div>
                    <label class="block font-mono text-slate-600 mb-1">Agent story (EN)</label>
                    <textarea id="ms-agent-story-en" rows="3" maxlength="500" class="w-full px-3 py-2 rounded-xl border border-slate-300" placeholder="Empty = use the milestone summary"></textarea>
                  </div>
                  <div class="sm:col-span-2">
                    <label class="block font-mono text-slate-600 mb-1">URL animazione Agent (facoltativo)</label>
                    <input id="ms-agent-media-url" type="text" maxlength="2048" class="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white" placeholder="GIF o video breve; il media principale resta il poster">
                  </div>
                </div>
              </div>
              <div class="p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label class="block font-mono text-slate-600 mb-1">URL Immagine</label>
                    <input id="ms-media-url" type="text" class="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white">
                  </div>
                  <div>
                    <label class="block font-mono text-slate-600 mb-1">Carica Immagine Locale</label>
                    <input id="ms-media-file" type="file" accept="image/*" class="w-full text-xs">
                  </div>
                </div>
                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="block font-mono text-slate-600 mb-1">Focus X: <span id="ms-pos-x-label">50%</span></label>
                    <input id="ms-pos-x" type="range" min="0" max="100" value="50" class="w-full">
                  </div>
                  <div>
                    <label class="block font-mono text-slate-600 mb-1">Focus Y: <span id="ms-pos-y-label">50%</span></label>
                    <input id="ms-pos-y" type="range" min="0" max="100" value="50" class="w-full">
                  </div>
                </div>
                <div id="ms-media-preview-box" class="hidden rounded-xl overflow-hidden border border-slate-200 h-36 bg-white">
                  <img id="ms-media-preview-img" src="" alt="Anteprima inquadratura" class="w-full h-full object-cover">
                </div>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label class="block font-mono text-slate-600 mb-1">PDF / Paper URL</label>
                  <input id="ms-pdf-url" type="text" class="w-full px-3 py-2 rounded-xl border border-slate-300">
                </div>
                <div>
                  <label class="block font-mono text-slate-600 mb-1">Live Demo URL</label>
                  <input id="ms-live-url" type="text" class="w-full px-3 py-2 rounded-xl border border-slate-300">
                </div>
                <div>
                  <label class="block font-mono text-slate-600 mb-1">GitHub URL</label>
                  <input id="ms-github-url" type="text" class="w-full px-3 py-2 rounded-xl border border-slate-300">
                </div>
              </div>
              <div>
                <label class="block font-mono text-slate-600 mb-1">Tag (separati da virgola)</label>
                <input id="ms-tags" type="text" class="w-full px-3 py-2 rounded-xl border border-slate-300" placeholder="Unity 6, Python, VR">
              </div>
              <div class="flex justify-end gap-2 pt-2">
                <button id="ms-cancel" type="button" class="px-4 py-2 rounded-xl border border-slate-200 font-semibold cursor-pointer">Annulla</button>
                <button type="submit" class="px-4 py-2 rounded-xl bg-emerald-600 text-white font-semibold hover:bg-emerald-700 cursor-pointer">Salva Tappa / Progetto</button>
              </div>
            </form>
          </div>
        </div>

        <div id="volunteering-modal" class="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 hidden">
          <div class="bg-white border border-slate-200 rounded-3xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 shadow-2xl space-y-4 text-slate-900">
            <div class="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 id="vol-modal-title" class="font-bold text-lg">Nuova Esperienza di Volontariato</h3>
              <button id="vol-close" type="button" class="text-slate-400 hover:text-slate-700 text-lg font-bold cursor-pointer">&#10005;</button>
            </div>
            <form id="volunteering-form" class="space-y-3 text-xs">
              <input id="vol-id" type="hidden">
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label class="block font-mono text-slate-600 mb-1">Titolo (IT)</label>
                  <input id="vol-title-it" type="text" required class="w-full px-3 py-2 rounded-xl border border-slate-300">
                </div>
                <div>
                  <label class="block font-mono text-slate-600 mb-1">Title (EN)</label>
                  <input id="vol-title-en" type="text" class="w-full px-3 py-2 rounded-xl border border-slate-300">
                </div>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label class="block font-mono text-slate-600 mb-1">Organizzazione</label>
                  <input id="vol-org" type="text" class="w-full px-3 py-2 rounded-xl border border-slate-300">
                </div>
                <div>
                  <label class="block font-mono text-slate-600 mb-1">Periodo</label>
                  <input id="vol-period" type="text" class="w-full px-3 py-2 rounded-xl border border-slate-300">
                </div>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label class="block font-mono text-slate-600 mb-1">Descrizione (IT)</label>
                  <textarea id="vol-desc-it" rows="2" class="w-full px-3 py-2 rounded-xl border border-slate-300"></textarea>
                </div>
                <div>
                  <label class="block font-mono text-slate-600 mb-1">Description (EN)</label>
                  <textarea id="vol-desc-en" rows="2" class="w-full px-3 py-2 rounded-xl border border-slate-300"></textarea>
                </div>
              </div>
              <div>
                <label class="block font-mono text-slate-600 mb-1">URL Immagine</label>
                <input id="vol-image-url" type="text" class="w-full px-3 py-2 rounded-xl border border-slate-300">
              </div>
              <div id="vol-image-preview-box" class="hidden rounded-xl overflow-hidden border border-slate-200 h-32 bg-slate-50">
                <img id="vol-image-preview-img" src="" alt="Anteprima volontariato" class="w-full h-full object-cover">
              </div>
              <div class="flex justify-end gap-2 pt-2">
                <button id="vol-cancel" type="button" class="px-4 py-2 rounded-xl border border-slate-200 font-semibold cursor-pointer">Annulla</button>
                <button type="submit" class="px-4 py-2 rounded-xl bg-indigo-600 text-white font-semibold hover:bg-indigo-700 cursor-pointer">Salva Volontariato</button>
              </div>
            </form>
          </div>
        </div>
      `;
      document.body.appendChild(root);
    }
  }

  function showAdminModal(modalId) {
    ensureAdminDomShell();
    byId("fc-admin-modals-root")?.classList.remove("hidden");
    byId(modalId)?.classList.remove("hidden");
  }

  function renderAgentMilestoneOrderList() {
    const state = getState();
    const list = byId("agent-milestone-order-list");
    const select = byId("agent-milestone-add-select");
    if (!state?.data || !list || !select) return;

    const milestones = Array.isArray(state.data.milestones) ? state.data.milestones : [];
    const validIds = new Set(milestones.map(milestone => milestone.id));
    pendingAgentMilestoneIds = pendingAgentMilestoneIds.filter(id => validIds.has(id));
    list.replaceChildren();

    if (pendingAgentMilestoneIds.length === 0) {
      const empty = document.createElement("li");
      empty.className = "rounded-lg border border-dashed border-slate-300 px-3 py-4 text-center text-xs text-slate-500";
      empty.textContent = "Aggiungi almeno una tappa da mostrare nell'Agent.";
      list.append(empty);
    }

    pendingAgentMilestoneIds.forEach((id, index) => {
      const milestone = milestones.find(item => item.id === id);
      if (!milestone) return;
      const row = document.createElement("li");
      row.className = "flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-2.5";

      const order = document.createElement("span");
      order.className = "w-8 shrink-0 text-center font-mono text-[11px] font-bold text-slate-500";
      order.textContent = String(index + 1).padStart(2, "0");

      const text = document.createElement("span");
      text.className = "min-w-0 flex-1";
      const title = document.createElement("span");
      title.className = "block truncate text-xs font-semibold text-slate-800";
      title.textContent = milestone.titleIt || milestone.titleEn || milestone.id;
      const year = document.createElement("span");
      year.className = "block font-mono text-[10px] text-slate-500";
      year.textContent = milestone.year || "";
      text.append(year, title);

      const controls = document.createElement("span");
      controls.className = "flex shrink-0 items-center gap-1";
      const makeControl = (label, action, disabled) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "h-8 min-w-8 rounded-lg border border-slate-200 px-2 text-xs text-slate-700 hover:bg-slate-100 disabled:opacity-40";
        button.setAttribute("aria-label", label);
        button.textContent = label;
        button.disabled = disabled;
        button.addEventListener("click", action);
        return button;
      };
      controls.append(
        makeControl("Su", () => {
          [pendingAgentMilestoneIds[index - 1], pendingAgentMilestoneIds[index]] = [pendingAgentMilestoneIds[index], pendingAgentMilestoneIds[index - 1]];
          renderAgentMilestoneOrderList();
        }, index === 0),
        makeControl("Giù", () => {
          [pendingAgentMilestoneIds[index], pendingAgentMilestoneIds[index + 1]] = [pendingAgentMilestoneIds[index + 1], pendingAgentMilestoneIds[index]];
          renderAgentMilestoneOrderList();
        }, index === pendingAgentMilestoneIds.length - 1),
        makeControl("Rimuovi", () => {
          pendingAgentMilestoneIds = pendingAgentMilestoneIds.filter(itemId => itemId !== id);
          renderAgentMilestoneOrderList();
        }, false)
      );
      row.append(order, text, controls);
      list.append(row);
    });

    select.replaceChildren();
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = "Aggiungi una tappa…";
    select.append(placeholder);
    milestones.filter(item => !pendingAgentMilestoneIds.includes(item.id)).forEach(milestone => {
      const option = document.createElement("option");
      option.value = milestone.id;
      option.textContent = `${milestone.year || ""} · ${milestone.titleIt || milestone.titleEn || milestone.id}`;
      select.append(option);
    });
    byId("agent-milestone-add")?.toggleAttribute("disabled", select.options.length <= 1);
  }

  function ensureAgentGuideModal() {
    if (byId("agent-guide-modal")) return;
    const root = byId("fc-admin-modals-root");
    if (!root) return;

    const modal = document.createElement("div");
    modal.id = "agent-guide-modal";
    modal.className = "fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 hidden";

    const panel = document.createElement("div");
    panel.className = "max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-3xl border border-slate-200 bg-white p-5 text-slate-900 shadow-2xl sm:p-7";
    const header = document.createElement("div");
    header.className = "mb-3 flex items-center justify-between border-b border-slate-100 pb-3";
    const title = document.createElement("h2");
    title.className = "font-bold text-lg";
    title.textContent = "Tappe mostrate nell'Agent";
    const close = document.createElement("button");
    close.type = "button";
    close.className = "rounded-lg px-2 py-1 text-slate-500 hover:bg-slate-100";
    close.setAttribute("aria-label", "Chiudi editor ordine Agent");
    close.textContent = "×";
    close.addEventListener("click", () => hideAdminModal("agent-guide-modal"));
    header.append(title, close);

    const description = document.createElement("p");
    description.className = "mb-4 text-xs leading-relaxed text-slate-600";
    description.textContent = "Seleziona e ordina i milestone da presentare. Titolo, racconto e media provengono dalla scheda di ciascun milestone.";

    const list = document.createElement("ol");
    list.id = "agent-milestone-order-list";
    list.className = "space-y-2";

    const addRow = document.createElement("div");
    addRow.className = "mt-4 flex flex-wrap gap-2";
    const select = document.createElement("select");
    select.id = "agent-milestone-add-select";
    select.className = "min-h-[40px] min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-800";
    const addButton = document.createElement("button");
    addButton.id = "agent-milestone-add";
    addButton.type = "button";
    addButton.className = "min-h-[40px] rounded-xl bg-cyan-700 px-4 text-xs font-semibold text-white hover:bg-cyan-800 disabled:opacity-40";
    addButton.textContent = "Aggiungi";
    addButton.addEventListener("click", () => {
      const state = getState();
      const id = select.value;
      if (!state?.adminUnlocked || !state.data?.milestones?.some(item => item.id === id)) return;
      if (!pendingAgentMilestoneIds.includes(id)) pendingAgentMilestoneIds.push(id);
      renderAgentMilestoneOrderList();
    });
    addRow.append(select, addButton);

    const actions = document.createElement("div");
    actions.className = "mt-5 flex justify-end gap-2 border-t border-slate-100 pt-4";
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50";
    cancel.textContent = "Annulla";
    cancel.addEventListener("click", () => hideAdminModal("agent-guide-modal"));
    const save = document.createElement("button");
    save.type = "button";
    save.className = "rounded-xl bg-cyan-700 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-800";
    save.textContent = "Salva ordine";
    save.addEventListener("click", () => {
      const state = getState();
      const app = window.portfolioAgent;
      if (!state?.adminUnlocked || !app?.saveAdminConfig) return;
      if (!app.saveAdminConfig({ milestoneIds: pendingAgentMilestoneIds })) {
        notify("Seleziona almeno un milestone valido per l'Agent.");
        return;
      }
      commitAdminMutation("Ordine delle tappe Agent salvato nel DOM.");
      hideAdminModal("agent-guide-modal");
    });
    actions.append(cancel, save);

    panel.append(header, description, list, addRow, actions);
    modal.append(panel);
    modal.addEventListener("click", event => {
      if (event.target === modal) hideAdminModal("agent-guide-modal");
    });
    root.append(modal);
  }

  function openAgentGuideModal() {
    const state = getState();
    const agent = window.portfolioAgent;
    if (!state?.adminUnlocked || !agent) return;

    ensureAgentGuideModal();

    const config = typeof agent.getAdminConfig === "function"
      ? agent.getAdminConfig()
      : { milestoneIds: state.data?.agentGuide?.milestoneIds || [] };

    pendingAgentMilestoneIds = Array.isArray(config?.milestoneIds)
      ? [...config.milestoneIds]
      : [];

    renderAgentMilestoneOrderList();
    showAdminModal("agent-guide-modal");
  }

  function hideAdminModal(modalId) {
    byId(modalId)?.classList.add("hidden");
    const root = byId("fc-admin-modals-root");
    if (!root) return;
    const anyOpen = MODAL_IDS.some((id) => {
      const el = byId(id);
      return el && !el.classList.contains("hidden");
    });
    if (!anyOpen) root.classList.add("hidden");
  }

  /* -------------------------------------------------------------------------
   * Modals & Auth Gate
   * ---------------------------------------------------------------------- */

  function setAdminUnlocked(unlocked) {
    const st = getState();
    if (!st) return;
    ensureAdminDomShell();
    st.adminUnlocked = Boolean(unlocked);

    const bar = byId("admin-studio-bar");
    const logoTrigger = byId("header-logo-trigger");

    if (st.adminUnlocked) {
      bar?.classList.remove("hidden");
      logoTrigger?.setAttribute("title", "Clicca per cambiare immagine logo");
      notify("Studio Admin sbloccato.");
    } else {
      bar?.classList.add("hidden");
      logoTrigger?.setAttribute("title", (st.data && st.data.brand && st.data.brand.name) || "");
      if (window.location.search.includes("admin=true") || window.location.hash === "#admin") {
        window.history.replaceState({}, document.title, window.location.pathname);
      }
    }
    refreshAllViews();
  }

  function openSecurityGate() {
    const st = getState();
    if (!st) return;
    if (st.adminUnlocked) {
      setAdminUnlocked(true);
      return;
    }

    st.settingLocalKeyMode = false;
    const mode = (st.data && st.data.security && st.data.security.authMode) || "local_vault";
    let hasLocalKey = false;
    try {
      hasLocalKey = Boolean(localStorage.getItem(LOCAL_VAULT_KEY));
    } catch (_) {}

    setFieldValues({ "sg-passphrase": "", "sg-pin": "" });
    byId("sg-error-box")?.classList.add("hidden");

    const pinWrapper = byId("sg-pin-wrapper");
    const setBtn = byId("sg-use-local-key-btn");
    if (mode === "local_vault" && !hasLocalKey) {
      st.settingLocalKeyMode = true;
      pinWrapper?.classList.add("hidden");
      if (setBtn) setBtn.textContent = "Prima volta: crea la tua chiave locale";
    } else {
      pinWrapper?.classList.toggle("hidden", mode !== "sha256_hash");
      if (setBtn) setBtn.textContent = "Imposta / Reimposta Chiave Locale";
    }

    showAdminModal("security-gate-modal");
    setTimeout(() => byId("sg-passphrase")?.focus(), 60);
  }

  function syncAuthRowsInBrandModal() {
    const mode = getFieldValue("bf-auth-mode");
    byId("bf-auth-external-row")?.classList.toggle("hidden", mode !== "external_endpoint");
    byId("bf-auth-hash-row")?.classList.toggle("hidden", mode !== "sha256_hash");
  }

  function openBrandModal() {
    const st = getState();
    if (!st || !st.data) return;
    const { brand } = st.data;
    st.data.security = st.data.security || { authMode: "local_vault", salt: "fc_salt_v1", externalAuthUrl: "", credentialHash: "" };
    st.tempLogoDataUrl = brand.logoDataUrl || "";

    setFieldValues({
      "bf-name": brand.name || "",
      "bf-role": brand.role || "Computer Science Engineer",
      "bf-logo-url": brand.logoUrl || "",
      "bf-email": brand.email || "",
      "bf-formspree": brand.formspreeUrl || "",
      "bf-cv": brand.cvUrl || "",
      "bf-github": brand.githubUrl || "",
      "bf-linkedin": brand.linkedinUrl || "",
      "bf-analytics": brand.analyticsConfig || "",
      "bf-auth-mode": st.data.security.authMode || "local_vault",
      "bf-auth-endpoint": st.data.security.externalAuthUrl || "",
      "bf-new-pass": "",
      "bf-new-pin": ""
    });
    setFieldValue("bf-logo-file", "");
    setChecked("bf-show-disclaimer", brand.showAnalyticsDisclaimer);

    syncAuthRowsInBrandModal();
    showAdminModal("brand-modal");
  }

  function updateMilestoneCropPreview() {
    const st = getState();
    const urlVal = ((st && st.tempMediaDataUrl) || getFieldValue("ms-media-url")).trim();
    const xVal = clampPos(getFieldValue("ms-pos-x"));
    const yVal = clampPos(getFieldValue("ms-pos-y"));

    const xLbl = byId("ms-pos-x-label");
    const yLbl = byId("ms-pos-y-label");
    if (xLbl) xLbl.textContent = `${xVal}%`;
    if (yLbl) yLbl.textContent = `${yVal}%`;

    syncImagePreview("ms-media-preview-box", "ms-media-preview-img", urlVal, `${xVal}% ${yVal}%`);
  }

  function openMilestoneModal(id = null) {
    const st = getState();
    if (!st || !st.data) return;

    st.tempMediaDataUrl = "";
    setFieldValue("ms-media-file", "");

    const m = id ? st.data.milestones.find((x) => x.id === id) : null;
    if (id && !m) return;

    const titleEl = byId("ms-modal-title");
    if (titleEl) titleEl.textContent = m ? "Modifica Tappa / Progetto" : "Nuova Tappa / Progetto";
    if (!m) byId("milestone-form")?.reset();

    setFieldValues(m ? {
      "ms-id": m.id,
      "ms-year": m.year || "",
      "ms-category": m.categoryId || "software",
      "ms-theme": m.theme || "sky",
      "ms-title-it": m.titleIt || "",
      "ms-title-en": m.titleEn || "",
      "ms-org": m.organization || "",
      "ms-location": m.locationIt || "",
      "ms-summary-it": m.summaryIt || "",
      "ms-summary-en": m.summaryEn || "",
      "ms-solution-it": m.solutionIt || "",
      "ms-solution-en": m.solutionEn || "",
      "ms-outcome-it": m.outcomeIt || "",
      "ms-outcome-en": m.outcomeEn || "",
      "ms-agent-story-it": m.agentStoryIt || "",
      "ms-agent-story-en": m.agentStoryEn || "",
      "ms-agent-media-url": m.agentMediaUrl || "",
      "ms-media-url": m.mediaUrl || "",
      "ms-pos-x": clampPos(m.mediaPosX),
      "ms-pos-y": clampPos(m.mediaPosY),
      "ms-pdf-url": m.pdfUrl || "",
      "ms-live-url": m.liveUrl || "",
      "ms-github-url": m.githubUrl || "",
      "ms-tags": (m.tags || []).join(", ")
    } : { "ms-id": "", "ms-pos-x": 50, "ms-pos-y": 50 });

    updateMilestoneCropPreview();
    showAdminModal("milestone-modal");
  }

  function openVolunteeringModal(id = null) {
    const st = getState();
    if (!st || !st.data) return;
    st.data.volunteering = Array.isArray(st.data.volunteering) ? st.data.volunteering : [];

    const v = id ? st.data.volunteering.find((x) => x.id === id) : null;
    if (id && !v) return;

    const titleEl = byId("vol-modal-title");
    if (titleEl) titleEl.textContent = v ? "Modifica Volontariato" : "Nuova Esperienza di Volontariato";
    if (!v) byId("volunteering-form")?.reset();

    setFieldValues(v ? {
      "vol-id": v.id,
      "vol-title-it": v.titleIt || "",
      "vol-title-en": v.titleEn || "",
      "vol-org": v.organization || "",
      "vol-period": v.period || "",
      "vol-desc-it": v.descIt || "",
      "vol-desc-en": v.descEn || "",
      "vol-image-url": v.imageUrl || ""
    } : { "vol-id": "" });

    syncImagePreview("vol-image-preview-box", "vol-image-preview-img", v ? v.imageUrl : "");
    showAdminModal("volunteering-modal");
  }

  function moveMilestone(id, dir) {
    const st = getState();
    if (!st || !st.data || !Array.isArray(st.data.milestones)) return;
    const list = st.data.milestones;
    const idx = list.findIndex((x) => x.id === id);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= list.length) return;
    [list[idx], list[target]] = [list[target], list[idx]];
    commitAdminMutation();
  }

  /* -------------------------------------------------------------------------
   * Event Wiring
   * ---------------------------------------------------------------------- */

  function bindCardActionDelegation() {
    if (window.__fcAdminCardDelegationBound) return;
    window.__fcAdminCardDelegationBound = true;

    document.body.addEventListener("click", (e) => {
      const st = getState();
      if (!st || !st.adminUnlocked || !st.data) return;

      const target = e.target;
      const editMs = target.closest("[data-edit-ms]");
      if (editMs) {
        e.stopPropagation();
        openMilestoneModal(editMs.getAttribute("data-edit-ms"));
        return;
      }

      const delMs = target.closest("[data-del-ms]");
      if (delMs) {
        e.stopPropagation();
        const id = delMs.getAttribute("data-del-ms");
        if (st.data.milestones.length <= 1) {
          notify("Mantieni almeno una tappa nel percorso.");
          return;
        }
        st.data.milestones = st.data.milestones.filter((x) => x.id !== id);
        commitAdminMutation("Tappa eliminata.");
        return;
      }

      const moveUp = target.closest("[data-move-up]");
      if (moveUp) {
        e.stopPropagation();
        moveMilestone(moveUp.getAttribute("data-move-up"), -1);
        return;
      }

      const moveDown = target.closest("[data-move-down]");
      if (moveDown) {
        e.stopPropagation();
        moveMilestone(moveDown.getAttribute("data-move-down"), 1);
        return;
      }

      const editVol = target.closest("[data-edit-vol]");
      if (editVol) {
        e.stopPropagation();
        openVolunteeringModal(editVol.getAttribute("data-edit-vol"));
        return;
      }

      const delVol = target.closest("[data-del-vol]");
      if (delVol) {
        e.stopPropagation();
        const id = delVol.getAttribute("data-del-vol");
        st.data.volunteering = (st.data.volunteering || []).filter((v) => v.id !== id);
        commitAdminMutation("Esperienza di volontariato rimossa.");
      }
    });
  }

  function wireStaticAdminEvents() {
    if (window.__fcAdminStaticEventsBound) return;
    window.__fcAdminStaticEventsBound = true;
    ensureAdminDomShell();
    bindCardActionDelegation();

    // Gate & Toolbar actions
    byId("sg-close")?.addEventListener("click", () => hideAdminModal("security-gate-modal"));
    byId("sg-cancel")?.addEventListener("click", () => hideAdminModal("security-gate-modal"));
    byId("sg-use-local-key-btn")?.addEventListener("click", () => {
      const st = getState();
      if (!st) return;
      st.settingLocalKeyMode = true;
      byId("sg-pin-wrapper")?.classList.add("hidden");
      const errBox = byId("sg-error-box");
      if (errBox) {
        errBox.textContent = "Digita una nuova chiave personale: verrà salvata solo in questo browser.";
        errBox.classList.remove("hidden");
      }
      byId("sg-passphrase")?.focus();
    });

    byId("security-gate-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const st = getState();
      if (!st || !st.data) return;

      const errBox = byId("sg-error-box");
      const now = Date.now();
      if ((st.lockoutUntil || 0) > now) {
        const secs = Math.ceil((st.lockoutUntil - now) / 1000);
        if (errBox) {
          errBox.textContent = `Troppi tentativi falliti. Riprova tra ${secs} secondi.`;
          errBox.classList.remove("hidden");
        }
        return;
      }

      const pass = getFieldValue("sg-passphrase");
      const pin = getFieldValue("sg-pin").trim();
      const sec = st.data.security || {};
      const mode = sec.authMode || "local_vault";

      if (mode === "external_endpoint" && isSafeUrl(sec.externalAuthUrl)) {
        try {
          const res = await fetch(sec.externalAuthUrl.trim(), {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ token: pass, pin })
          });
          const payload = await res.json().catch(() => ({}));
          if (res.ok && payload.authorized) {
            st.failedAttempts = 0;
            hideAdminModal("security-gate-modal");
            setAdminUnlocked(true);
            return;
          }
        } catch (_) {}
        st.failedAttempts = (st.failedAttempts || 0) + 1;
        if (errBox) {
          errBox.textContent = "Verifica esterna non riuscita.";
          errBox.classList.remove("hidden");
        }
        return;
      }

      const salt = sec.salt || "fc_salt_v1";
      try {
        if (mode === "local_vault") {
          const digest = await computeSha256Hex(`${salt}:local:${pass}`);
          let storedLocal = "";
          try {
            storedLocal = localStorage.getItem(LOCAL_VAULT_KEY) || "";
          } catch (_) {}

          if (st.settingLocalKeyMode || !storedLocal) {
            try {
              localStorage.setItem(LOCAL_VAULT_KEY, digest);
            } catch (_) {}
            st.settingLocalKeyMode = false;
            st.failedAttempts = 0;
            hideAdminModal("security-gate-modal");
            setAdminUnlocked(true);
            notify("Chiave locale salvata in questo browser.");
            return;
          }
          if (digest === storedLocal) {
            st.failedAttempts = 0;
            hideAdminModal("security-gate-modal");
            setAdminUnlocked(true);
            return;
          }
        } else {
          const candidateHash = await computeSha256Hex(`${salt}:${pass}:${pin}`);
          if (sec.credentialHash && candidateHash === sec.credentialHash) {
            st.failedAttempts = 0;
            hideAdminModal("security-gate-modal");
            setAdminUnlocked(true);
            return;
          }
        }
      } catch (err) {
        if (errBox) {
          errBox.textContent = err.message || "Errore nella verifica della chiave.";
          errBox.classList.remove("hidden");
        }
        return;
      }

      st.failedAttempts = (st.failedAttempts || 0) + 1;
      if (st.failedAttempts >= 3) {
        st.lockoutUntil = Date.now() + 30000;
        st.failedAttempts = 0;
        if (errBox) errBox.textContent = "Accesso bloccato per 30 secondi per sicurezza.";
      } else if (errBox) {
        errBox.textContent = `Chiave o credenziali non valide (${st.failedAttempts}/3).`;
      }
      errBox?.classList.remove("hidden");
    });

    byId("btn-quick-logo")?.addEventListener("click", () => byId("quick-logo-file-input")?.click());
    byId("quick-logo-file-input")?.addEventListener("change", (e) => {
      const st = getState();
      const file = e.target.files && e.target.files[0];
      if (!file || !st || !st.data) return;
      readFileAsDataUrl(file, (dataUrl) => {
        st.data.brand.logoDataUrl = dataUrl;
        e.target.value = "";
        commitAdminMutation("Logo aggiornato nel DOM. Clicca Salva su index.html per renderlo permanente.");
      });
    });

    byId("btn-open-brand-modal")?.addEventListener("click", openBrandModal);
    byId("bm-close")?.addEventListener("click", () => hideAdminModal("brand-modal"));
    byId("bm-cancel")?.addEventListener("click", () => hideAdminModal("brand-modal"));

    byId("btn-open-new-milestone")?.addEventListener("click", () => openMilestoneModal(null));
    byId("ms-close")?.addEventListener("click", () => hideAdminModal("milestone-modal"));
    byId("ms-cancel")?.addEventListener("click", () => hideAdminModal("milestone-modal"));

    byId("btn-open-volunteering-modal")?.addEventListener("click", () => openVolunteeringModal(null));
    byId("vol-close")?.addEventListener("click", () => hideAdminModal("volunteering-modal"));
    byId("vol-cancel")?.addEventListener("click", () => hideAdminModal("volunteering-modal"));
    byId("btn-open-agent-guide")?.addEventListener("click", openAgentGuideModal);

    byId("btn-save-persistent-html")?.addEventListener("click", saveChangesPermanentlyToFile);
    byId("btn-publish-github")?.addEventListener("click", publishToGitHub);
    byId("btn-exit-admin")?.addEventListener("click", () => setAdminUnlocked(false));

    byId("btn-reset-defaults")?.addEventListener("click", () => {
      const st = getState();
      if (!st || !initialSnapshot) return;
      st.data = JSON.parse(JSON.stringify(initialSnapshot));
      commitAdminMutation("Dati iniziali ripristinati.");
    });

    // Brand form
    byId("bf-auth-mode")?.addEventListener("change", syncAuthRowsInBrandModal);
    byId("bf-logo-file")?.addEventListener("change", (e) => {
      const st = getState();
      const file = e.target.files && e.target.files[0];
      if (!file || !st) return;
      readFileAsDataUrl(file, (dataUrl) => {
        st.tempLogoDataUrl = dataUrl;
        e.target.value = "";
        notify("Anteprima logo caricata.");
      });
    });

    byId("bf-clear-logo")?.addEventListener("click", () => {
      const st = getState();
      if (!st || !st.data) return;
      st.tempLogoDataUrl = "";
      st.data.brand.logoDataUrl = "";
      st.data.brand.logoUrl = "";
      setFieldValues({ "bf-logo-url": "", "bf-logo-file": "" });
      commitAdminMutation("Monogramma FC ripristinato.");
    });

    byId("brand-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const st = getState();
      if (!st || !st.data) return;

      const logoUrl = getFieldValue("bf-logo-url").trim();
      st.data.brand = {
        ...st.data.brand,
        name: getFieldValue("bf-name").trim(),
        role: getFieldValue("bf-role").trim(),
        logoUrl,
        logoDataUrl: (st.tempLogoDataUrl || !logoUrl) ? (st.tempLogoDataUrl || "") : st.data.brand.logoDataUrl,
        email: getFieldValue("bf-email").trim(),
        formspreeUrl: getFieldValue("bf-formspree").trim(),
        cvUrl: getFieldValue("bf-cv").trim() || "#contatti",
        githubUrl: getFieldValue("bf-github").trim(),
        linkedinUrl: getFieldValue("bf-linkedin").trim(),
        showAnalyticsDisclaimer: Boolean(byId("bf-show-disclaimer")?.checked),
        analyticsConfig: getFieldValue("bf-analytics").trim()
      };

      const selectedMode = getFieldValue("bf-auth-mode") || "local_vault";
      const salt = (st.data.security && st.data.security.salt) || "fc_salt_v1";
      const newPass = getFieldValue("bf-new-pass");
      const newPin = getFieldValue("bf-new-pin").trim();

      st.data.security = {
        ...(st.data.security || {}),
        salt,
        authMode: selectedMode,
        externalAuthUrl: getFieldValue("bf-auth-endpoint").trim()
      };
      if (selectedMode === "sha256_hash" && newPass) {
        try {
          st.data.security.credentialHash = await computeSha256Hex(`${salt}:${newPass}:${newPin}`);
        } catch (err) {
          notify(err.message || "Impossibile calcolare l'hash SHA-256.");
          return;
        }
      }

      commitAdminMutation("Impostazioni salvate nel DOM.");
      hideAdminModal("brand-modal");
    });

    // Milestone form
    byId("ms-media-url")?.addEventListener("input", () => {
      const st = getState();
      if (st) st.tempMediaDataUrl = "";
      updateMilestoneCropPreview();
    });
    byId("ms-media-file")?.addEventListener("change", (e) => {
      const st = getState();
      const file = e.target.files && e.target.files[0];
      if (!file || !st) return;
      readFileAsDataUrl(file, (dataUrl) => {
        st.tempMediaDataUrl = dataUrl;
        e.target.value = "";
        updateMilestoneCropPreview();
      });
    });
    byId("ms-pos-x")?.addEventListener("input", updateMilestoneCropPreview);
    byId("ms-pos-y")?.addEventListener("input", updateMilestoneCropPreview);

    byId("milestone-form")?.addEventListener("submit", (e) => {
      e.preventDefault();
      const st = getState();
      if (!st || !st.data) return;

      const existingId = getFieldValue("ms-id").trim();
      const prev = existingId ? st.data.milestones.find((x) => x.id === existingId) : null;
      const tags = getFieldValue("ms-tags").split(",").map((t) => t.trim()).filter(Boolean);
      const titleIt = getFieldValue("ms-title-it").trim();
      const summaryIt = getFieldValue("ms-summary-it").trim();
      const solutionIt = getFieldValue("ms-solution-it").trim();
      const outcomeIt = getFieldValue("ms-outcome-it").trim();
      const location = getFieldValue("ms-location").trim();
      const mediaUrlInput = getFieldValue("ms-media-url").trim();

      const record = {
        id: existingId || ("ms_" + Date.now()),
        year: getFieldValue("ms-year").trim(),
        categoryId: getFieldValue("ms-category"),
        theme: getFieldValue("ms-theme"),
        icon: (prev && prev.icon) || "code",
        titleIt,
        titleEn: getFieldValue("ms-title-en").trim() || titleIt,
        organization: getFieldValue("ms-org").trim(),
        locationIt: location,
        locationEn: location,
        summaryIt,
        summaryEn: getFieldValue("ms-summary-en").trim() || summaryIt,
        contextIt: (prev && prev.contextIt) || "",
        contextEn: (prev && prev.contextEn) || "",
        solutionIt,
        solutionEn: getFieldValue("ms-solution-en").trim() || solutionIt,
        outcomeIt,
        outcomeEn: getFieldValue("ms-outcome-en").trim() || outcomeIt,
        agentStoryIt: getFieldValue("ms-agent-story-it").trim(),
        agentStoryEn: getFieldValue("ms-agent-story-en").trim(),
        agentMediaUrl: getFieldValue("ms-agent-media-url").trim().slice(0, 2048),
        noteIt: (prev && prev.noteIt) || "",
        noteEn: (prev && prev.noteEn) || "",
        mediaUrl: st.tempMediaDataUrl || mediaUrlInput || (prev && prev.mediaUrl) || "",
        mediaPosX: clampPos(getFieldValue("ms-pos-x")),
        mediaPosY: clampPos(getFieldValue("ms-pos-y")),
        pdfUrl: getFieldValue("ms-pdf-url").trim(),
        liveUrl: getFieldValue("ms-live-url").trim(),
        githubUrl: getFieldValue("ms-github-url").trim(),
        tags
      };

      upsertById(st.data.milestones, record, prev ? existingId : null);
      st.tempMediaDataUrl = "";
      commitAdminMutation("Tappa / Progetto salvato nel DOM.");
      hideAdminModal("milestone-modal");
    });

    // Volunteering form
    byId("vol-image-url")?.addEventListener("input", () => {
      syncImagePreview("vol-image-preview-box", "vol-image-preview-img", getFieldValue("vol-image-url"));
    });

    byId("volunteering-form")?.addEventListener("submit", (e) => {
      e.preventDefault();
      const st = getState();
      if (!st || !st.data) return;
      st.data.volunteering = Array.isArray(st.data.volunteering) ? st.data.volunteering : [];

      const id = getFieldValue("vol-id").trim();
      const titleIt = getFieldValue("vol-title-it").trim();
      const descIt = getFieldValue("vol-desc-it").trim();

      const item = {
        id: id || ("vol_" + Date.now()),
        titleIt,
        titleEn: getFieldValue("vol-title-en").trim() || titleIt,
        organization: getFieldValue("vol-org").trim(),
        period: getFieldValue("vol-period").trim(),
        descIt,
        descEn: getFieldValue("vol-desc-en").trim() || descIt,
        imageUrl: getFieldValue("vol-image-url").trim()
      };

      upsertById(st.data.volunteering, item, id || null);
      commitAdminMutation("Esperienza di volontariato salvata.");
      hideAdminModal("volunteering-modal");
    });
  }

  /* -------------------------------------------------------------------------
   * Initialization & Triggers
   * ---------------------------------------------------------------------- */

  function prepareAdmin() {
    const st = getState();
    if (st && !st.data) {
      st.data = readEmbeddedDomData();
    }
    if (!initialSnapshot && st && st.data) {
      initialSnapshot = JSON.parse(JSON.stringify(st.data));
    }
    ensureAdminDomShell();
    wireStaticAdminEvents();
  }

  function fcInitAdmin() {
    prepareAdmin();
    openSecurityGate();
  }

  window.fcInitAdmin = fcInitAdmin;

  function bootTriggers() {
    prepareAdmin();

    if (!window.__fcAdminShortcutBound) {
      window.__fcAdminShortcutBound = true;
      window.addEventListener("keydown", (e) => {
        if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "e") {
          e.preventDefault();
          fcInitAdmin();
        }
      });
      window.addEventListener("hashchange", () => {
        if (window.location.hash === "#admin") {
          fcInitAdmin();
        }
      });
    }

    const params = new URLSearchParams(window.location.search);
    if (params.get("admin") === "true" || window.location.hash === "#admin") {
      fcInitAdmin();
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootTriggers, { once: true });
  } else {
    bootTriggers();
  }
})();