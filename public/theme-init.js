// 앱 번들보다 먼저 실행되어 마지막으로 적용된 테마 변수를 즉시 반영한다. (FOUC 방지)
// 값은 앱이 저장한 캐시이며, 형식이 다르면 무시한다.
(function () {
  // 브라우저 주소창 · 상태 표시줄(휴대폰) 색을 화면 배경색에 맞춤
  // 아이폰 홈 화면 앱: 상태 표시줄은 켤 때 한 번 정해짐 → 배경이 어두우면 투명(흰 글자), 밝으면 기본(흰 바탕 · 검은 글자)
  function bar(color) {
    var m = document.querySelector('meta[name="theme-color"]');
    if (m) m.setAttribute('content', color);
    var ios = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
    if (ios) ios.setAttribute('content', isDark(color) ? 'black-translucent' : 'default');
  }
  function isDark(hex) {
    var c = /^#([0-9a-fA-F]{2})([0-9a-fA-F]{2})([0-9a-fA-F]{2})/.exec(hex || '');
    if (!c) return true;
    var lum = [c[1], c[2], c[3]].map(function (h) {
      var v = parseInt(h, 16) / 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * lum[0] + 0.7152 * lum[1] + 0.0722 * lum[2] < 0.4;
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
