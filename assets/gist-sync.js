(() => {
  "use strict";

  const CONFIG_KEY = "lemcae-gist-sync:config";
  const API_BASE = "https://api.github.com/gists";

  function readConfig() {
    try {
      const raw = JSON.parse(localStorage.getItem(CONFIG_KEY) ?? "{}") ?? {};
      return {
        token: typeof raw.token === "string" ? raw.token.trim() : "",
        gistId: typeof raw.gistId === "string" ? raw.gistId.trim() : "",
        lastSyncAt: typeof raw.lastSyncAt === "string" ? raw.lastSyncAt : "",
      };
    } catch {
      return { token: "", gistId: "", lastSyncAt: "" };
    }
  }

  function writeConfig(cfg) {
    try {
      const next = {
        token: (cfg.token ?? "").trim(),
        gistId: (cfg.gistId ?? "").trim(),
        lastSyncAt: cfg.lastSyncAt ?? "",
      };
      if (!next.token && !next.gistId) localStorage.removeItem(CONFIG_KEY);
      else localStorage.setItem(CONFIG_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage failures here; the host page handles storage warnings.
    }
  }

  function normalizeGistId(input) {
    const val = String(input ?? "").trim();
    if (!val) return "";
    const urlMatch = val.match(/gist\.github\.com\/(?:[^/]+\/)?([a-f0-9]{16,})/i);
    return urlMatch ? urlMatch[1] : val;
  }

  function snapshotKeys(keys) {
    const items = {};
    for (const key of keys) {
      let raw = null;
      try {
        raw = localStorage.getItem(key);
      } catch {
        raw = null;
      }
      if (raw === null) continue;
      try {
        items[key] = { isJson: true, value: JSON.parse(raw) };
      } catch {
        items[key] = { isJson: false, value: raw };
      }
    }
    return items;
  }

  function decodeItems(items) {
    const out = {};
    if (!items || typeof items !== "object") return out;
    for (const [key, entry] of Object.entries(items)) {
      if (entry && typeof entry === "object" && "value" in entry && "isJson" in entry) {
        out[key] = entry.isJson ? entry.value : String(entry.value);
      } else {
        out[key] = entry;
      }
    }
    return out;
  }

  function readLocalValues(keys) {
    const out = {};
    for (const key of keys) {
      let raw = null;
      try {
        raw = localStorage.getItem(key);
      } catch {
        raw = null;
      }
      if (raw === null) continue;
      try {
        out[key] = JSON.parse(raw);
      } catch {
        out[key] = raw;
      }
    }
    return out;
  }

  function applyLocalValues(keys, valuesMap) {
    for (const key of keys) {
      if (!(key in valuesMap) || valuesMap[key] === undefined || valuesMap[key] === null) {
        localStorage.removeItem(key);
        continue;
      }
      const val = valuesMap[key];
      localStorage.setItem(key, typeof val === "string" ? val : JSON.stringify(val));
    }
  }

  function formatTime(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleString("zh-CN", { hour12: false });
  }

  function injectStyles() {
    if (document.getElementById("lemcae-gist-sync-style")) return;
    const style = document.createElement("style");
    style.id = "lemcae-gist-sync-style";
    style.textContent = `
.lgs-trigger[data-configured="true"] {
  border-color: var(--border-hover, var(--accent));
  color: var(--text);
}
.lgs-backdrop[hidden] { display: none !important; }
.lgs-backdrop {
  position: fixed;
  inset: 0;
  z-index: 80;
  background: var(--backdrop, rgba(5, 8, 13, 0.72));
  display: grid;
  place-items: center;
  padding: 16px;
}
.lgs-dialog {
  width: min(30rem, 100%);
  max-height: min(90vh, 42rem);
  overflow-y: auto;
  border: 1px solid var(--control-border, var(--border));
  border-radius: var(--radius-md, 14px);
  background: var(--surface);
  color: var(--text);
  box-shadow: var(--shadow);
  padding: 1.15rem 1.25rem;
  display: grid;
  gap: .9rem;
}
.lgs-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: .75rem;
}
.lgs-head h2 {
  margin: 0;
  font-size: 1.08rem;
  line-height: 1.35;
}
.lgs-sub {
  margin: .2rem 0 0;
  font-size: .83rem;
  color: var(--text-secondary);
}
.lgs-close {
  width: 2rem;
  height: 2rem;
  border-radius: 999px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--text-secondary);
  font-size: 1.2rem;
  line-height: 1;
  cursor: pointer;
}
.lgs-close:hover { background: var(--surface-hover); color: var(--text); }
.lgs-guide {
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--surface-elevated);
  padding: .55rem .75rem;
  font-size: .83rem;
  line-height: 1.6;
  color: var(--text-secondary);
}
.lgs-guide summary {
  cursor: pointer;
  color: var(--text);
  font-weight: 600;
}
.lgs-guide ol {
  margin: .45rem 0 0;
  padding-left: 1.25rem;
}
.lgs-guide li + li { margin-top: .25rem; }
.lgs-field {
  display: grid;
  gap: .35rem;
}
.lgs-field label {
  font-size: .84rem;
  font-weight: 600;
  color: var(--text);
}
.lgs-input-row {
  display: flex;
  gap: .45rem;
  align-items: center;
}
.lgs-input-row input {
  flex: 1;
  min-width: 0;
  min-height: 2.35rem;
  padding: .38rem .6rem;
  border: 1px solid var(--control-border, var(--border));
  border-radius: 8px;
  background: var(--surface-elevated);
  color: var(--text);
  font: inherit;
  font-size: .88rem;
}
.lgs-btn {
  min-height: 2.35rem;
  padding: .35rem .75rem;
  border: 1px solid var(--control-border, var(--border));
  border-radius: 8px;
  background: var(--surface-elevated);
  color: var(--text);
  font: inherit;
  font-size: .85rem;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
}
.lgs-btn:hover:not(:disabled) { background: var(--surface-hover); }
.lgs-btn:disabled { opacity: .55; cursor: default; }
.lgs-btn.primary {
  background: var(--action-bg, var(--accent-strong, #10b981));
  border-color: var(--action-bg, var(--accent-strong, #10b981));
  color: var(--action-text, #fff);
}
.lgs-btn.primary:hover:not(:disabled) {
  background: var(--action-hover, var(--accent, #34d399));
  border-color: var(--action-hover, var(--accent, #34d399));
}
.lgs-btn.danger {
  border-color: transparent;
  background: var(--danger-soft, rgba(239, 68, 68, .12));
  color: var(--danger, #ef4444);
}
.lgs-actions {
  display: flex;
  flex-wrap: wrap;
  gap: .5rem;
}
.lgs-status {
  margin: 0;
  padding: .52rem .7rem;
  border-radius: 8px;
  background: var(--surface-elevated);
  border: 1px solid var(--border);
  font-size: .83rem;
  line-height: 1.5;
  color: var(--text-secondary);
}
.lgs-status[data-tone="ok"] {
  background: var(--success-soft, var(--accent-soft));
  border-color: var(--border-hover, var(--accent));
  color: var(--success, var(--accent));
}
.lgs-status[data-tone="err"] {
  background: var(--danger-soft, rgba(239, 68, 68, .12));
  border-color: var(--danger, #ef4444);
  color: var(--danger, #ef4444);
}
.lgs-foot {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: .5rem;
  padding-top: .25rem;
  border-top: 1px solid var(--border);
  font-size: .78rem;
  color: var(--text-secondary);
}
`;
    document.head.appendChild(style);
  }

  function mountTriggerButton(customMount) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "icon-btn lgs-trigger";
    btn.setAttribute("aria-label", "多设备 GitHub Gist 云同步");
    btn.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/></svg>' +
      "<span>云同步</span>";

    if (customMount) {
      customMount.appendChild(btn);
      return btn;
    }

    const themeBtn = document.getElementById("theme-toggle");
    if (themeBtn && themeBtn.parentElement) {
      let actions = themeBtn.closest(".topbar-actions");
      if (!actions) {
        actions = document.createElement("div");
        actions.className = "topbar-actions";
        themeBtn.parentElement.insertBefore(actions, themeBtn);
        actions.appendChild(themeBtn);
      }
      actions.insertBefore(btn, themeBtn);
      return btn;
    }

    const topbar = document.querySelector(".topbar");
    if (topbar) {
      topbar.appendChild(btn);
      return btn;
    }

    document.body.appendChild(btn);
    return btn;
  }

  async function requestGist(url, options) {
    const res = await fetch(url, options);
    let data = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }
    if (!res.ok) {
      const msg = data?.message ? `${res.status} ${data.message}` : `HTTP ${res.status}`;
      const err = new Error(msg);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  function buildHeaders(token, withBody = false) {
    const headers = {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
    };
    if (withBody) headers["Content-Type"] = "application/json";
    return headers;
  }

  function createInstance(options) {
    const appId = String(options?.appId ?? "default").replace(/[^a-z0-9_-]/gi, "-");
    const label = options?.label || appId;
    const keys = Array.isArray(options?.keys) ? options.keys.filter(Boolean) : [];
    const mergeFn = typeof options?.merge === "function" ? options.merge : null;
    const onApplied = typeof options?.onApplied === "function" ? options.onApplied : () => location.reload();
    const filename = `lemcae-sync-${appId}.json`;

    injectStyles();
    const triggerBtn = mountTriggerButton(options?.mount);

    const backdrop = document.createElement("div");
    backdrop.className = "lgs-backdrop";
    backdrop.hidden = true;
    backdrop.innerHTML = `
      <div class="lgs-dialog" role="dialog" aria-modal="true" aria-labelledby="lgs-title">
        <div class="lgs-head">
          <div>
            <h2 id="lgs-title">GitHub Gist 云同步</h2>
            <p class="lgs-sub">当前模块：<span class="lgs-mod-name"></span></p>
          </div>
          <button type="button" class="lgs-close" aria-label="关闭同步窗口">×</button>
        </div>
        <details class="lgs-guide">
          <summary>首次配置说明（仅需 1 分钟，全站共用同一个 Gist）</summary>
          <ol>
            <li>在 GitHub 打开 Settings → Developer settings → Personal access tokens，新建一个仅勾选 <strong>Gists（Read and write）</strong> 权限的 Token。</li>
            <li>第一台设备粘贴 Token，Gist ID 留空直接点“上传到云端”，系统会自动创建一个私有 Gist 并记住其 ID。</li>
            <li>另一台设备填入相同的 Token 和 Gist ID，点“从云端拉取”或“合并拉取”即可同步。Token 仅存本地浏览器，不会写入仓库。</li>
          </ol>
        </details>
        <div class="lgs-field">
          <label for="lgs-token">GitHub Token</label>
          <div class="lgs-input-row">
            <input id="lgs-token" type="password" autocomplete="off" spellcheck="false" placeholder="ghp_... 或 github_pat_...">
            <button type="button" class="lgs-btn" data-lgs="toggle-token">显示</button>
          </div>
        </div>
        <div class="lgs-field">
          <label for="lgs-gist-id">Gist ID（首次上传可留空自动创建）</label>
          <div class="lgs-input-row">
            <input id="lgs-gist-id" type="text" autocomplete="off" spellcheck="false" placeholder="32 位 Gist ID 或完整 Gist 链接">
            <button type="button" class="lgs-btn" data-lgs="copy-gist">复制</button>
          </div>
        </div>
        <div class="lgs-actions">
          <button type="button" class="lgs-btn primary" data-lgs="push">上传到云端</button>
          ${mergeFn
            ? '<button type="button" class="lgs-btn" data-lgs="pull-merge">合并拉取</button><button type="button" class="lgs-btn" data-lgs="pull-overwrite">覆盖拉取</button>'
            : '<button type="button" class="lgs-btn" data-lgs="pull-overwrite">从云端拉取</button>'}
        </div>
        <p class="lgs-status" role="status">填入 Token 后即可上传或拉取当前设备的进度与笔记。</p>
        <div class="lgs-foot">
          <span class="lgs-last-sync"></span>
          <button type="button" class="lgs-btn danger" data-lgs="clear-config">清除本机配置</button>
        </div>
      </div>
    `;
    document.body.appendChild(backdrop);

    const modNameEl = backdrop.querySelector(".lgs-mod-name");
    const tokenInput = backdrop.querySelector("#lgs-token");
    const gistInput = backdrop.querySelector("#lgs-gist-id");
    const statusEl = backdrop.querySelector(".lgs-status");
    const lastSyncEl = backdrop.querySelector(".lgs-last-sync");
    const closeBtn = backdrop.querySelector(".lgs-close");
    const actionBtns = [...backdrop.querySelectorAll("[data-lgs]")];

    modNameEl.textContent = label;

    function syncConfiguredBadge() {
      const cfg = readConfig();
      triggerBtn.dataset.configured = String(Boolean(cfg.token && cfg.gistId));
      lastSyncEl.textContent = cfg.lastSyncAt ? `上次同步：${formatTime(cfg.lastSyncAt)}` : "尚未同步";
    }

    function setStatus(text, tone = "info") {
      statusEl.textContent = text;
      statusEl.dataset.tone = tone;
    }

    function setBusy(busy) {
      for (const btn of actionBtns) btn.disabled = busy;
    }

    function openModal() {
      const cfg = readConfig();
      tokenInput.value = cfg.token;
      gistInput.value = cfg.gistId;
      syncConfiguredBadge();
      backdrop.hidden = false;
      (cfg.token ? backdrop.querySelector('[data-lgs="push"]') : tokenInput).focus({ preventScroll: true });
    }

    function closeModal() {
      backdrop.hidden = true;
      triggerBtn.focus({ preventScroll: true });
    }

    function persistInputs() {
      const cfg = readConfig();
      const token = tokenInput.value.trim();
      const gistId = normalizeGistId(gistInput.value);
      gistInput.value = gistId;
      writeConfig({ ...cfg, token, gistId });
      syncConfiguredBadge();
      return { token, gistId };
    }

    async function handlePush() {
      const { token, gistId } = persistInputs();
      if (!token) {
        setStatus("请先输入 GitHub Token。", "err");
        tokenInput.focus();
        return;
      }
      setBusy(true);
      setStatus("正在上传到 GitHub Gist…", "info");
      try {
        const now = new Date().toISOString();
        const payload = {
          format: "lemcae-sync-v1",
          appId,
          updatedAt: now,
          items: snapshotKeys(keys),
        };
        const body = {
          files: {
            [filename]: { content: JSON.stringify(payload, null, 2) },
          },
        };
        let res;
        if (gistId) {
          res = await requestGist(`${API_BASE}/${encodeURIComponent(gistId)}`, {
            method: "PATCH",
            headers: buildHeaders(token, true),
            body: JSON.stringify(body),
          });
        } else {
          res = await requestGist(API_BASE, {
            method: "POST",
            headers: buildHeaders(token, true),
            body: JSON.stringify({
              description: "LemCAE 站点个人学习云同步存档",
              public: false,
              ...body,
            }),
          });
          gistInput.value = res.id;
        }
        writeConfig({ token, gistId: res.id, lastSyncAt: now });
        syncConfiguredBadge();
        setStatus(`上传成功（${Object.keys(payload.items).length} 项数据）。Gist ID：${res.id}`, "ok");
      } catch (err) {
        const hint = err.status === 401 || err.status === 403
          ? "Token 无效或缺少 Gists 读写权限。"
          : err.status === 404
            ? "未找到该 Gist ID，请检查是否填写正确，或清空后重新上传自动创建。"
            : err.message;
        setStatus(`上传失败：${hint}`, "err");
      } finally {
        setBusy(false);
      }
    }

    async function handlePull(mode) {
      const { token, gistId } = persistInputs();
      if (!token || !gistId) {
        setStatus("拉取前请先填入 Token 和 Gist ID。", "err");
        (!token ? tokenInput : gistInput).focus();
        return;
      }
      setBusy(true);
      setStatus("正在从 GitHub Gist 拉取…", "info");
      try {
        const gist = await requestGist(`${API_BASE}/${encodeURIComponent(gistId)}`, {
          method: "GET",
          headers: buildHeaders(token, false),
          cache: "no-store",
        });
        const file = gist?.files?.[filename];
        if (!file) {
          setStatus(`云端 Gist 里还没有「${label}」的存档，请先在原设备上传一次。`, "err");
          return;
        }
        let rawContent = file.content ?? "";
        if (file.truncated && file.raw_url) {
          const rawRes = await fetch(file.raw_url, { cache: "no-store" });
          if (!rawRes.ok) throw new Error(`HTTP ${rawRes.status}`);
          rawContent = await rawRes.text();
        }
        const parsed = JSON.parse(rawContent);
        const remoteMap = decodeItems(parsed?.items);
        let finalMap = remoteMap;
        if (mode === "merge" && mergeFn) {
          const localMap = readLocalValues(keys);
          finalMap = mergeFn(localMap, remoteMap);
        }
        applyLocalValues(keys, finalMap);
        const now = new Date().toISOString();
        writeConfig({ token, gistId, lastSyncAt: now });
        syncConfiguredBadge();
        onApplied();
        const remoteTime = parsed?.updatedAt ? `（云端存档时间：${formatTime(parsed.updatedAt)}）` : "";
        setStatus(`${mode === "merge" ? "已合并云端存档到本地" : "已用云端存档覆盖本地"}${remoteTime}。`, "ok");
      } catch (err) {
        const hint = err.status === 401 || err.status === 403
          ? "Token 无效或无权读取该 Gist。"
          : err.status === 404
            ? "找不到对应的 Gist ID，请核对 ID。"
            : err.message;
        setStatus(`拉取失败：${hint}`, "err");
      } finally {
        setBusy(false);
      }
    }

    triggerBtn.addEventListener("click", openModal);
    closeBtn.addEventListener("click", closeModal);
    backdrop.addEventListener("click", event => {
      if (event.target === backdrop) closeModal();
    });
    backdrop.addEventListener("keydown", event => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeModal();
      }
    });
    tokenInput.addEventListener("change", persistInputs);
    gistInput.addEventListener("change", persistInputs);

    backdrop.addEventListener("click", async event => {
      const btn = event.target.closest("[data-lgs]");
      if (!btn) return;
      const act = btn.dataset.lgs;
      if (act === "toggle-token") {
        const show = tokenInput.type === "password";
        tokenInput.type = show ? "text" : "password";
        btn.textContent = show ? "隐藏" : "显示";
      } else if (act === "copy-gist") {
        const gid = normalizeGistId(gistInput.value);
        if (!gid) {
          setStatus("当前还没有 Gist ID，首次上传会自动生成。", "info");
          return;
        }
        try {
          await navigator.clipboard.writeText(gid);
          setStatus("已复制 Gist ID。", "ok");
        } catch {
          gistInput.select();
          setStatus("请手动复制输入框中的 Gist ID。", "info");
        }
      } else if (act === "push") {
        handlePush();
      } else if (act === "pull-merge") {
        handlePull("merge");
      } else if (act === "pull-overwrite") {
        handlePull("overwrite");
      } else if (act === "clear-config") {
        tokenInput.value = "";
        gistInput.value = "";
        writeConfig({ token: "", gistId: "", lastSyncAt: "" });
        syncConfiguredBadge();
        setStatus("已清除本机的 Token 与 Gist ID 配置（学习记录保留）。", "info");
      }
    });

    syncConfiguredBadge();
    return { open: openModal, close: closeModal };
  }

  window.LemcaeGistSync = {
    init(options) {
      if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", () => createInstance(options), { once: true });
        return null;
      }
      return createInstance(options);
    },
  };
})();
