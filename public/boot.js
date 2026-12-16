/* Страховка запуска (отдельный файл: защита сайта CSP запрещает встроенные скрипты).
   Если за 8 с приложение не поднялось: шлём ошибку на сервер, один раз сами сбрасываем кэш и service worker
   (частая причина — телефон держит старую копию), а если и это не помогло — экран с кнопками «Обновить» и «Сбросить кэш». */
(function () {
  var errs = [];
  window.addEventListener('error', function (e) {
    if (e.target && e.target !== window) return;   // ошибки загрузки картинок не считаем
    errs.push((e.message || 'error') + ' @ ' + String(e.filename || '').split('/').pop() + ':' + (e.lineno || 0));
  });
  window.addEventListener('unhandledrejection', function (e) { errs.push('promise: ' + String(e.reason && e.reason.message || e.reason)); });
  function wipe() {
    var jobs = [];
    try { if (navigator.serviceWorker) jobs.push(navigator.serviceWorker.getRegistrations().then(function (rs) { return Promise.all(rs.map(function (r) { return r.unregister(); })); })); } catch (x) {}
    try { if (window.caches) jobs.push(caches.keys().then(function (ks) { return Promise.all(ks.map(function (k) { return caches.delete(k); })); })); } catch (x) {}
    return Promise.all(jobs).catch(function () {});
  }
  window.HFBootWipe = wipe;
  setTimeout(function () {
    if (window.HF) { try { sessionStorage.removeItem('hf.bootfix'); } catch (x) {} return; }
    var msg = errs.join(' | ').slice(0, 900) || 'app.js не запустился';
    try { fetch('/api/clientlog', { method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true, body: JSON.stringify({ where: 'boot', msg: msg, ua: navigator.userAgent }) }); } catch (x) {}
    var tried = false; try { tried = sessionStorage.getItem('hf.bootfix') === '1'; } catch (x) {}
    if (!tried) {
      try { sessionStorage.setItem('hf.bootfix', '1'); } catch (x) {}
      wipe().then(function () { location.reload(); });
      return;
    }
    var d = document.createElement('div');
    d.setAttribute('role', 'alert');
    d.style.cssText = 'position:fixed;inset:0;z-index:999;display:grid;place-content:center;gap:12px;padding:24px;text-align:center;background:#0f1411;color:#eef3ee;font:16px/1.4 system-ui,sans-serif';
    var B = 'min-height:48px;padding:0 24px;border:0;border-radius:999px;font:inherit;font-weight:700;';
    d.innerHTML = '<b style="font-size:20px">Приложение не запустилось</b><span>Проверьте интернет и обновите страницу. Если не помогает — сбросьте кэш: записи в дневнике не удалятся.</span>'
      + '<button data-a="r" style="' + B + 'background:#5fd38a;color:#06210f">Обновить</button>'
      + '<button data-a="w" style="' + B + 'background:transparent;color:inherit;border:1.5px solid #3a4a3f">Сбросить кэш</button><small style="opacity:.55;word-break:break-word"></small>';
    d.querySelector('small').textContent = errs.slice(0, 2).join(' · ');
    d.querySelector('[data-a=r]').onclick = function () { location.reload(); };
    d.querySelector('[data-a=w]').onclick = function () { wipe().then(function () { location.reload(); }); };
    document.body.appendChild(d);
  }, 8000);
})();

/* Запасные значки для картинок: вместо встроенных onerror (их блокирует CSP).
   data-fb="" — убрать картинку, data-fb="🎯" — заменить текстом, data-fb-svg="i-run" — значком из спрайта, data-fb-mascot — нарисованным Фитом. */
window.addEventListener('error', function (e) {
  var t = e.target;
  if (!t || t.tagName !== 'IMG') return;
  if (t.hasAttribute('data-fb-svg')) {
    var ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg'), use = document.createElementNS(ns, 'use');
    use.setAttribute('href', '#' + t.getAttribute('data-fb-svg')); svg.appendChild(use); t.replaceWith(svg);
  } else if (t.hasAttribute('data-fb-mascot') && window.HFAdvisor && window.HFAdvisor.MASCOT) {
    t.replaceWith(document.createRange().createContextualFragment(window.HFAdvisor.MASCOT));
  } else if (t.hasAttribute('data-fb')) {
    var v = t.getAttribute('data-fb'); if (v) t.replaceWith(document.createTextNode(v)); else t.remove();
  }
}, true);
