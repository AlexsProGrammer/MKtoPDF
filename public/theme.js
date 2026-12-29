/* Sets the theme before the page is drawn, to avoid a white flash. A file of its own,
   because the security policy does not allow scripts inside the page. See hooks/useTheme.ts. */
(function () {
  var theme;
  try {
    theme = JSON.parse(localStorage.getItem('MD_THEME'));
  } catch {
    theme = null;
  }
  var dark = theme === 'dark' || (theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
})();
