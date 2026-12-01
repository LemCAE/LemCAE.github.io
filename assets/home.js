(() => {
  const THEME_KEY = 'lemcae-theme';
  const LUCK_SEED_KEY = 'lemcae-luck-seed';
  const siteRoot = new URL('../', document.currentScript.src);
  const html = document.documentElement;
  const themeBtn = document.getElementById('theme-toggle');
  const themeLabel = document.getElementById('theme-label');
  const filterBar = document.getElementById('filter-pills');
  const projectList = document.getElementById('project-list');
  const toolList = document.getElementById('tool-list');
  const notesMount = document.getElementById('note-list');
  const projectCountEl = document.getElementById('project-count');
  const noteCountEl = document.getElementById('note-count');
  const clockTimeEl = document.getElementById('clock-time');
  const clockDateEl = document.getElementById('clock-date');
  const luckScoreEl = document.getElementById('luck-score');

  let allProjects = [];
  let activeTag = '全部';
  let luckDate;

  function applyTheme(theme) {
    html.setAttribute('data-theme', theme);
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch (err) {
      console.warn('Failed to save the theme:', err);
    }
    if (themeLabel) {
      themeLabel.textContent = theme === 'dark' ? '浅色模式' : '深色模式';
    }
    if (themeBtn) {
      themeBtn.setAttribute('aria-pressed', String(theme === 'light'));
    }
  }

  function initTheme() {
    const current = html.getAttribute('data-theme') || 'dark';
    applyTheme(current);
    themeBtn?.addEventListener('click', () => {
      const next = html.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      applyTheme(next);
    });
  }

  function updateDailyLuck(now) {
    const localDate = now.getFullYear() * 10000 + (now.getMonth() + 1) * 100 + now.getDate();
    if (localDate === luckDate) return;
    luckDate = localDate;

    try {
      let seed = localStorage.getItem(LUCK_SEED_KEY);
      if (seed === null) {
        seed = String(crypto.getRandomValues(new Uint32Array(1))[0]);
        localStorage.setItem(LUCK_SEED_KEY, seed);
      }

      // Mix the stored seed and local calendar date with the MurmurHash3 finalizer.
      let hash = Number(seed) ^ localDate;
      hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
      hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35);
      const score = ((hash ^ (hash >>> 16)) >>> 0) % 101;
      luckScoreEl.textContent = String(score);
    } catch (err) {
      luckScoreEl.textContent = '暂不可用';
      console.warn('Failed to load the daily luck score:', err);
    }
  }

  function updateClock() {
    if (!clockTimeEl || !clockDateEl) return;
    const now = new Date();
    clockTimeEl.textContent = now.toLocaleTimeString('zh-CN', {
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
    clockDateEl.textContent = now.toLocaleDateString('zh-CN', {
      month: 'short',
      day: 'numeric',
      weekday: 'short'
    });
    if (luckScoreEl) updateDailyLuck(now);
  }

  function createArrowIcon() {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '16');
    svg.setAttribute('height', '16');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', 'M7 17L17 7M7 7h10v10');
    svg.appendChild(path);
    return svg;
  }

  function createProjectCard(project, headingTag) {
    const card = document.createElement('a');
    card.href = new URL(project.url, siteRoot);
    card.className = `card card-interactive project-card${project.featured ? ' project-card-featured' : ''}`;
    card.dataset.accent = project.accent || 'emerald';

    if (project.tag || project.year) {
      const top = document.createElement('div');
      top.className = 'project-top';

      const badge = document.createElement('span');
      badge.className = 'tag-badge';
      badge.textContent = project.tag || '实验';

      const year = document.createElement('span');
      year.className = 'project-year';
      year.textContent = project.year || '';

      top.append(badge, year);
      card.appendChild(top);
    }

    const body = document.createElement('div');
    const title = document.createElement(headingTag);
    title.className = 'project-title';
    title.textContent = project.title;

    const sub = document.createElement('p');
    sub.className = 'project-sub';
    sub.textContent = project.subtitle || '';

    const desc = document.createElement('p');
    desc.className = 'project-desc';
    desc.textContent = project.description || '';

    body.append(title, sub, desc);

    const bottom = document.createElement('div');
    bottom.className = 'project-bottom';

    const highlights = document.createElement('div');
    highlights.className = 'project-highlights';
    for (const item of project.highlights || []) {
      const pill = document.createElement('span');
      pill.className = 'mini-pill';
      pill.textContent = item;
      highlights.appendChild(pill);
    }

    const arrow = document.createElement('span');
    arrow.className = 'arrow-badge';
    arrow.appendChild(createArrowIcon());

    bottom.append(highlights, arrow);
    card.append(body, bottom);
    return card;
  }

  function showListMessage(list, message) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = message;
    list.replaceChildren(empty);
  }

  function renderProjects() {
    if (!projectList) return;

    const filtered = activeTag === '全部'
      ? allProjects
      : allProjects.filter((item) => item.tag === activeTag);

    if (filtered.length === 0) {
      showListMessage(projectList, '这个分类下还没有小网页。');
      return;
    }

    projectList.replaceChildren(...filtered.map((project) => createProjectCard(project, 'h3')));
  }

  function renderTools(tools) {
    if (!toolList) return;
    if (tools.length === 0) {
      showListMessage(toolList, '暂未收录小工具。');
      return;
    }
    toolList.replaceChildren(...tools.map((tool) => createProjectCard(tool, 'h2')));
  }

  function renderFilterPills() {
    if (!filterBar) return;
    filterBar.innerHTML = '';
    const tags = ['全部', ...new Set(allProjects.map((p) => p.tag).filter(Boolean))];
    for (const tag of tags) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'filter-pill';
      btn.textContent = tag;
      btn.setAttribute('aria-pressed', String(tag === activeTag));
      btn.addEventListener('click', () => {
        activeTag = tag;
        renderFilterPills();
        renderProjects();
      });
      filterBar.appendChild(btn);
    }
  }

  function renderNotes(notes) {
    if (!notesMount) return;
    notesMount.innerHTML = '';
    for (const note of notes) {
      const link = document.createElement('a');
      link.href = note.url;
      link.className = 'note-item';

      const title = document.createElement('span');
      title.className = 'note-title';
      title.textContent = note.title;

      const meta = document.createElement('span');
      meta.className = 'note-meta';
      meta.textContent = `${note.category || '笔记'} · ${note.date}`;

      link.append(title, meta);
      notesMount.appendChild(link);
    }
  }

  async function loadManifest() {
    try {
      const res = await fetch(new URL('data/projects.json', siteRoot), { cache: 'no-cache' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      allProjects = Array.isArray(data.projects) ? data.projects : [];
      const tools = Array.isArray(data.tools) ? data.tools : [];
      const notes = Array.isArray(data.notes) ? data.notes : [];

      if (projectCountEl) projectCountEl.textContent = String(allProjects.length + tools.length);
      if (noteCountEl) noteCountEl.textContent = String(notes.length);

      renderFilterPills();
      renderProjects();
      renderTools(tools);
      renderNotes(notes);
    } catch (err) {
      if (projectList) {
        showListMessage(projectList, '暂时无法加载作品列表，请刷新页面重试。');
      }
      if (toolList) {
        showListMessage(toolList, '暂时无法加载小工具列表，请刷新页面重试。');
      }
      console.error('Failed to load projects.json:', err);
    }
  }

  initTheme();
  if (clockTimeEl && clockDateEl) {
    updateClock();
    setInterval(updateClock, 1000);
  }
  if (luckScoreEl) {
    window.addEventListener('storage', (event) => {
      if (event.key !== LUCK_SEED_KEY) return;
      luckDate = undefined;
      updateDailyLuck(new Date());
    });
  }
  if (projectList || toolList || notesMount) {
    loadManifest();
  }
})();
