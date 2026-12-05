// 앱 번들보다 먼저 실행되어 마지막으로 적용된 테마 변수를 즉시 반영한다. (FOUC 방지)
// 값은 앱이 저장한 캐시이며, 형식이 다르면 무시한다.
(function () {
  // 브라우저 주소창(휴대폰) 색을 화면 배경색에 맞춤
  function bar(color) {
    var m = document.querySelector('meta[name="theme-color"]');
    if (m) m.setAttribute('content', color);
  }
  try {
    var raw = localStorage.getItem('stack:theme-cache');
    var root = document.documentElement;
    if (!raw) {
      var dark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      root.dataset.scheme = dark ? 'dark' : 'light';
      root.style.colorScheme = root.dataset.scheme;
      bar(dark ? '#101214' : '#FFFFFF');
      return;
    }
    var cache = JSON.parse(raw);
    var scheme = cache && cache.scheme === 'dark' ? 'dark' : 'light';
    if (cache && cache.system) {
      scheme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    var vars = cache && cache.vars && cache.vars[scheme];
    root.dataset.scheme = scheme;
    root.style.colorScheme = scheme;
    bar(scheme === 'dark' ? '#101214' : '#FFFFFF');
    if (!vars) return;
    if (/^#[0-9a-fA-F]{6}$/.test(vars.bg)) bar(vars.bg);
    for (var k in vars) {
      if (/^[a-z0-9-]{1,32}$/.test(k) && /^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(vars[k])) {
        root.style.setProperty('--c-' + k, vars[k]);
      }
    }
  } catch (e) {}
})();
