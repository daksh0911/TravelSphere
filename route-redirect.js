(function () {
  var p = window.location.pathname;
  if (p !== '/' && !p.endsWith('/index.html') && !/\.[^/]+$/.test(p) && !window.location.hash) {
    window.location.replace('/#' + p + window.location.search);
  }
})();
