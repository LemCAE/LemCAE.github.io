(() => {
  const storageKey = 'lemcae-theme';
  const root = document.documentElement;
  let theme;
  try {
    theme = localStorage.getItem(storageKey);
  } catch {
    // The theme can still be switched for the current page.
  }
  if (theme !== 'light' && theme !== 'dark') {
    theme = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  }
  root.dataset.theme = theme;

  document.addEventListener('DOMContentLoaded', () => {
    const toggle = document.getElementById('theme-toggle');
    const label = document.getElementById('theme-label');

    function update() {
      toggle.setAttribute('aria-pressed', String(theme === 'light'));
      label.textContent = theme === 'dark' ? '浅色模式' : '深色模式';
    }

    update();
    toggle.addEventListener('click', () => {
      theme = theme === 'dark' ? 'light' : 'dark';
      root.dataset.theme = theme;
      update();
      try {
        localStorage.setItem(storageKey, theme);
      } catch {
        // The active theme remains available without persistence.
      }
      document.dispatchEvent(new Event('lemcae-theme-change'));
    });
  });
})();
