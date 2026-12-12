// Runs before the page is drawn (it is in <head>), so a phone set to the dark theme never flashes the
// light one while the rest of the app loads. app.js keeps the theme in step after that.
(function () {
  var t = null;
  try { t = localStorage.getItem('baithak.theme'); } catch (e) { /* storage blocked: follow the phone */ }
  if (t !== 'dark' && t !== 'light') t = window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  document.documentElement.dataset.theme = t;
}());
