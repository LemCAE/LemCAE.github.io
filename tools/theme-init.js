(() => {
  let theme;
  try {
    theme = localStorage.getItem('lemcae-theme');
  } catch {
    // A blocked local store still allows the system theme to be used.
  }
  if (theme !== 'dark' && theme !== 'light') {
    theme = window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  }
  document.documentElement.dataset.theme = theme;
})();
