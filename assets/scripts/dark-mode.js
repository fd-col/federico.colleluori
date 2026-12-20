(function () {
  const THEME_KEY = 'fc_theme';
  const savedTheme = localStorage.getItem(THEME_KEY);
  const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  if (savedTheme === 'dark' || (!savedTheme && prefersDark)) {
    document.documentElement.classList.add('dark');
  }

  const BADGE_THEMES = {
    sky:     { bg: '#0c4a6e', fg: '#e0f2fe', border: 'rgba(56, 189, 248, 0.45)' },
    blue:    { bg: '#1e3a8a', fg: '#dbeafe', border: 'rgba(96, 165, 250, 0.45)' },
    amber:   { bg: '#451a03', fg: '#fef3c7', border: 'rgba(251, 191, 36, 0.45)' },
    orange:  { bg: '#431407', fg: '#ffedd5', border: 'rgba(251, 146, 60, 0.45)' },
    emerald: { bg: '#064e3b', fg: '#d1fae5', border: 'rgba(52, 211, 153, 0.45)' },
    teal:    { bg: '#134e4a', fg: '#ccfbf1', border: 'rgba(45, 212, 191, 0.45)' },
    indigo:  { bg: '#312e81', fg: '#e0e7ff', border: 'rgba(129, 140, 248, 0.45)' },
    slate:   { bg: '#1e293b', fg: '#f8fafc', border: 'rgba(148, 163, 184, 0.35)' }
  };

  function buildBadgeCss() {
    const families = Object.entries(BADGE_THEMES).map(([name, c]) => `
      html.dark [class*="bg-${name}-50"],
      html.dark [class*="bg-${name}-100"],
      html.dark .node-pill [class*="${name}"][class*="rounded"],
      html.dark [id*="guide"] [class*="${name}"][class*="rounded"],
      html.dark [class*="guide"] [class*="${name}"][class*="rounded"] {
        background-color: ${c.bg} !important;
        color: ${c.fg} !important;
        border-color: ${c.border} !important;
      }
    `).join('\n');

    return `
      ${families}
      html.dark .node-pill span[class*="rounded"],
      html.dark [id*="guide"] span[class*="rounded"],
      html.dark [class*="guide"] span[class*="rounded"] {
        background-color: ${BADGE_THEMES.slate.bg} !important;
        color: ${BADGE_THEMES.slate.fg} !important;
        border-color: ${BADGE_THEMES.slate.border} !important;
      }
    `;
  }

  const style = document.createElement('style');
  style.id = 'fc-dark-mode-styles';
  style.textContent = `
    html.dark {
      --bg-page: #0b1120;
      --bg-surface: #111827;
      --bg-elevated: #1e293b;
      --bg-pill: #162033;
      --ink-primary: #f8fafc;
      --ink-secondary: #e2e8f0;
      --ink-muted: #cbd5e1;
      --border-subtle: rgba(148, 163, 184, 0.22);
      color-scheme: dark;
    }

    html.dark, html.dark body, html.dark main, html.dark #app, html.dark [id*="view"] {
      background-color: var(--bg-page) !important;
      background-image: none !important;
      color: var(--ink-primary) !important;
    }

    html.dark header, html.dark header > div, html.dark nav {
      background-color: rgba(11, 17, 32, 0.94) !important;
      background-image: none !important;
      border-color: var(--border-subtle) !important;
    }

    html.dark nav a:not([data-active="true"]):not(.active):not([aria-current="page"]),
    html.dark nav button:not([data-active="true"]):not(.active):not([aria-selected="true"]),
    html.dark [role="tab"]:not([data-active="true"]):not([aria-selected="true"]) {
      background-color: #1e293b !important;
      color: #f1f5f9 !important;
      border: 1px solid rgba(148, 163, 184, 0.28) !important;
      box-shadow: none !important;
    }

    html.dark nav a:not([data-active="true"]):hover,
    html.dark nav button:not([data-active="true"]):hover {
      background-color: #334155 !important;
      color: #ffffff !important;
      border-color: rgba(56, 189, 248, 0.45) !important;
    }

    html.dark nav a[data-active="true"], html.dark nav button[data-active="true"],
    html.dark nav a.active, html.dark nav button.active,
    html.dark nav [aria-current="page"], html.dark nav [aria-selected="true"],
    html.dark [role="tab"][aria-selected="true"] {
      background-color: #0284c7 !important;
      color: #ffffff !important;
      border: 1px solid #38bdf8 !important;
      box-shadow: 0 0 0 1px rgba(56, 189, 248, 0.35), 0 4px 12px rgba(2, 132, 199, 0.35) !important;
    }

    html.dark [class*="bg-white"], html.dark [class*="bg-slate-50"], html.dark [class*="bg-slate-100"],
    html.dark [class*="bg-gray-50"], html.dark [class*="bg-gray-100"],
    html.dark .surface-card, html.dark .card, html.dark section > div[class*="rounded"] {
      background-color: var(--bg-surface) !important;
      background-image: none !important;
      color: var(--ink-primary) !important;
      border-color: var(--border-subtle) !important;
    }

    html.dark [id*="map"], html.dark [id*="roadmap"], html.dark [id*="path"],
    html.dark [class*="roadmap"], html.dark [class*="from-sky"], html.dark [class*="from-slate"],
    html.dark [class*="via-white"], html.dark [class*="to-amber"], html.dark [class*="to-sky"] {
      background-color: #0f172a !important;
      background-image: none !important;
      border-color: var(--border-subtle) !important;
    }

    html.dark .node-pill,
    html.dark button[class*="rounded-full"][class*="flex"],
    html.dark div[class*="rounded-full"][class*="flex"][class*="items-center"][class*="gap-"] {
      background-color: var(--bg-pill) !important;
      color: var(--ink-primary) !important;
      border-color: var(--border-subtle) !important;
    }

    /* Paste inside the <style> block in dark-mode.js */
    html.dark header,
    html.dark header > div,
    html.dark header nav {
      background-color: #0f172a !important;
      background-image: none !important;
      backdrop-filter: none !important;
      border-color: rgba(148, 163, 184, 0.22) !important;
    }

    html.dark #winding-path-container,
    html.dark #winding-path-container > div,
    html.dark #winding-path-container .border-dashed {
      background-color: transparent !important;
      border-color: rgba(148, 163, 184, 0.28) !important;
    }

    html.dark .path-node span.bg-slate-900 {
      background-color: #0284c7 !important;
      color: #ffffff !important;
      border-color: #111827 !important;
    }

    html.dark .bg-gradient-to-br.from-indigo-500.to-sky-600,
    html.dark .bg-gradient-to-r.from-indigo-500.to-sky-600 {
      background-image: linear-gradient(to right, #6366f1, #0284c7) !important;
    }

    ${buildBadgeCss()}

    html.dark h1, html.dark h2, html.dark h3, html.dark h4,
    html.dark .text-slate-950, html.dark .text-slate-900, html.dark .text-slate-800,
    html.dark .text-gray-900, html.dark .text-gray-800 { color: #f8fafc !important; }
    html.dark .text-slate-700, html.dark .text-slate-600, html.dark .text-gray-700, html.dark .text-gray-600 { color: #e2e8f0 !important; }
    html.dark .text-slate-500, html.dark .text-slate-400, html.dark .text-gray-500, html.dark .text-gray-400 { color: #cbd5e1 !important; }
    html.dark [class*="text-sky-"], html.dark [class*="text-blue-"] { color: #7dd3fc !important; }
    html.dark [class*="text-amber-"], html.dark [class*="text-orange-"] { color: #fcd34d !important; }
    html.dark [class*="text-emerald-"], html.dark [class*="text-teal-"] { color: #6ee7b7 !important; }
    html.dark [class*="text-indigo-"], html.dark [class*="text-violet-"] { color: #c4b5fd !important; }

    html.dark [class*="border-slate-"], html.dark [class*="border-gray-"] { border-color: var(--border-subtle) !important; }
    html.dark input, html.dark textarea, html.dark select {
      background-color: #0f172a !important; color: #f8fafc !important; border-color: rgba(148, 163, 184, 0.32) !important;
    }
    html.dark input::placeholder, html.dark textarea::placeholder { color: #94a3b8 !important; }
    html.dark #theme-toggle-btn { background-color: #1e293b !important; border-color: rgba(148, 163, 184, 0.28) !important; color: #fbbf24 !important; }
    html.dark #theme-toggle-btn:hover { background-color: #334155 !important; }
    html.fc-theme-switching,
    html.fc-theme-switching *,
    html.fc-theme-switching *::before,
    html.fc-theme-switching *::after {
      transition: none !important;
    }
  `;
  document.head.appendChild(style);

  function clearNormalizedStyles() {
    document.querySelectorAll('[data-fc-dark-bg="1"]').forEach((el) => {
      el.style.removeProperty('background-color');
      el.style.removeProperty('background-image');
      delete el.dataset.fcDarkBg;
    });
  }

  function syncThemeIcon() {
    const isDark = document.documentElement.classList.contains('dark');
    document.getElementById('theme-icon-sun')?.classList.toggle('hidden', !isDark);
    document.getElementById('theme-icon-moon')?.classList.toggle('hidden', isDark);
    if (!isDark) clearNormalizedStyles();
  }

  let themeSwitchSequence = 0;

  window.toggleTheme = function () {
    const root = document.documentElement;
    const sequence = ++themeSwitchSequence;
    root.classList.add('fc-theme-switching');
    const isDark = root.classList.toggle('dark');
    localStorage.setItem(THEME_KEY, isDark ? 'dark' : 'light');
    syncThemeIcon();
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (sequence === themeSwitchSequence) root.classList.remove('fc-theme-switching');
    }));
  };

  function bindNavActiveState() {
    const navItems = document.querySelectorAll('nav a, nav button');
    if (!navItems.length) return;
    const hasActive = Array.from(navItems).some(
      (el) => el.getAttribute('data-active') === 'true' || el.classList.contains('active') || el.getAttribute('aria-current') === 'page'
    );
    if (!hasActive) navItems[0].setAttribute('data-active', 'true');
    navItems.forEach((item) => {
      if (item.dataset.fcNavBound) return;
      item.dataset.fcNavBound = '1';
      item.addEventListener('click', () => {
        navItems.forEach((el) => el.removeAttribute('data-active'));
        item.setAttribute('data-active', 'true');
      });
    });
  }

  function mountToggleButton() {
    if (!document.body) return;
    if (!document.getElementById('theme-toggle-btn')) {
      const btn = document.createElement('button');
      btn.id = 'theme-toggle-btn';
      btn.type = 'button';
      btn.setAttribute('aria-label', 'Toggle Dark Mode');
      btn.title = 'Switch Theme';
      btn.className = 'w-9 h-9 rounded-xl border border-slate-200/80 bg-white/80 hover:bg-slate-100 flex items-center justify-center text-slate-700 transition cursor-pointer shrink-0';
      btn.innerHTML = `
        <svg id="theme-icon-sun" class="w-4 h-4 hidden text-amber-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="12" cy="12" r="4"></circle>
          <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"></path>
        </svg>
        <svg id="theme-icon-moon" class="w-4 h-4 text-sky-700" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path>
        </svg>
      `;
      btn.addEventListener('click', window.toggleTheme);
      const anchor = document.getElementById('lang-dropdown-wrapper') || document.getElementById('lang-select');
      if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(btn, anchor.nextSibling);
      else (document.querySelector('header > div > div:last-child') || document.querySelector('header'))?.appendChild(btn);
    }

    syncThemeIcon();
    bindNavActiveState();

  }

  if (document.body) mountToggleButton();
  else document.addEventListener('DOMContentLoaded', mountToggleButton, { once: true });
})();