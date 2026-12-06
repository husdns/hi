/* EMIS Epic Bridge — runs inside the EMIS Epic page that the user has already
   opened and logged into, in the user's own browser. It only types values into
   form fields the user is looking at. It never logs in, never touches CAPTCHA,
   never presses Save/Submit, never sends data anywhere. */
(function () {
  'use strict';
  var W = window, D = document;
  var MAP_KEY = 'emisAssistantFieldMap.v1';
  var PANEL_ID = 'emis-assistant-bridge';
  if (W.__emisBridge && D.getElementById(PANEL_ID)) { W.__emisBridge.toggle(); return; }

  function norm(s) {
    return String(s || '')
      .replace(/[ؐ-ًؚ-ٰٟـ]/g, '')
      .replace(/[إأآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
      .replace(/[*:：‏‎]/g, ' ').replace(/[^؀-ۿA-Za-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ').trim();
  }
  function b64decode(s) {
    s = s.replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    var bin = atob(s), bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }
  function b64encode(str) {
    var bytes = new TextEncoder().encode(str), bin = '';
    bytes.forEach(function (b) { bin += String.fromCharCode(b); });
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function decodePayload(text) {
    var m = String(text || '').match(/EMIS1:([A-Za-z0-9_\-]+)/);
    if (!m) return null;
    try { var p = JSON.parse(b64decode(m[1])); return p && p.v === 1 && p.students ? p : null; } catch (e) { return null; }
  }
  function loadMap() { try { return JSON.parse(localStorage.getItem(MAP_KEY) || '{}'); } catch (e) { return {}; } }
  function saveMap(m) { try { localStorage.setItem(MAP_KEY, JSON.stringify(m)); } catch (e) {} }

  function isControl(el) {
    if (!el || el.nodeType !== 1) return false;
    var t = el.tagName;
    if (t === 'TEXTAREA' || t === 'SELECT') return true;
    if (t === 'INPUT') {
      var ty = (el.type || 'text').toLowerCase();
      return ['text', 'search', 'tel', 'email', 'number', ''].indexOf(ty) >= 0;
    }
    return false;
  }
  function visible(el) {
    if (!el || !el.getClientRects) return false;
    if (el.disabled || el.readOnly) return false;
    var r = el.getClientRects();
    if (r.length === 0 && !W.__emisBridgeTestMode) return false;
    var cs = W.getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none';
  }
  function controls(root) {
    return Array.prototype.filter.call((root || D).querySelectorAll('input,textarea,select'), function (el) { return isControl(el) && visible(el) && !el.closest('#' + PANEL_ID); });
  }
  function labelFor(el) {
    if (el.id) {
      var l = D.querySelector('label[for="' + CSS.escape(el.id) + '"]');
      if (l) return l.textContent;
    }
    var wrap = el.closest('label');
    if (wrap) return wrap.textContent;
    if (el.getAttribute('aria-label')) return el.getAttribute('aria-label');
    var lb = el.getAttribute('aria-labelledby');
    if (lb) { var e2 = D.getElementById(lb.split(' ')[0]); if (e2) return e2.textContent; }
    var p = el.parentElement;
    for (var depth = 0; p && depth < 5 && p !== D.body; depth++, p = p.parentElement) {
      var n = p.querySelectorAll('input,textarea,select').length;
      if (n > 1) break;
      var t = textExcluding(p, el);
      if (norm(t)) return t;
    }
    return el.getAttribute('placeholder') || el.getAttribute('title') || el.name || '';
  }
  function textExcluding(container, el) {
    var out = '', tw = D.createTreeWalker(container, NodeFilter.SHOW_TEXT);
    for (var n = tw.nextNode(); n; n = tw.nextNode()) {
      var pe = n.parentElement;
      if (el.contains(n) || (pe && pe.closest('select,script,style,option'))) continue;
      out += ' ' + n.nodeValue;
    }
    return out;
  }
  function selectorFor(el) {
    if (el.id) return '#' + CSS.escape(el.id);
    if (el.name) { var s = el.tagName.toLowerCase() + '[name="' + CSS.escape(el.name) + '"]'; if (D.querySelectorAll(s).length === 1) return s; }
    var path = [], n = el;
    while (n && n.nodeType === 1 && n !== D.body) {
      var idx = 1, sib = n;
      while ((sib = sib.previousElementSibling)) if (sib.tagName === n.tagName) idx++;
      path.unshift(n.tagName.toLowerCase() + ':nth-of-type(' + idx + ')');
      n = n.parentElement;
    }
    return 'body > ' + path.join(' > ');
  }
  function findField(label) {
    var map = loadMap(), key = norm(label);
    if (map[key]) { try { var m = D.querySelector(map[key]); if (m && isControl(m)) return { el: m, how: 'learned' }; } catch (e) {} }
    var list = controls();
    var exact = list.filter(function (el) { return norm(labelFor(el)) === key; });
    if (exact.length === 1) return { el: exact[0], how: 'label' };
    if (exact.length > 1) return { error: 'ambiguous', count: exact.length };
    var attr = list.filter(function (el) {
      return [el.getAttribute('placeholder'), el.getAttribute('aria-label'), el.getAttribute('title')].some(function (a) { return a && norm(a) === key; });
    });
    if (attr.length === 1) return { el: attr[0], how: 'attribute' };
    return { error: 'notfound' };
  }
  function setValue(el, value) {
    if (el.tagName === 'SELECT') {
      var opt = Array.prototype.find.call(el.options, function (o) { return norm(o.textContent) === norm(value) || o.value === value; });
      if (!opt) return false;
      el.value = opt.value;
    } else {
      var proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      var setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
      el.focus();
      setter.call(el, value);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.dispatchEvent(new Event('blur', { bubbles: true }));
    return true;
  }
  function verify(el, value) {
    if (el.tagName === 'SELECT') { var o = el.options[el.selectedIndex]; return !!o && (norm(o.textContent) === norm(value) || o.value === value); }
    return el.value === value;
  }
  function mark(el, ok) {
    el.style.outline = ok ? '3px solid #2fbf71' : '3px solid #e5484d';
    el.style.outlineOffset = '2px';
  }

  /* ---------- panel UI (shadow DOM so EMIS styles are untouched) ---------- */
  var host = D.createElement('div');
  host.id = PANEL_ID;
  host.style.cssText = 'position:fixed;inset-inline:0;bottom:0;z-index:2147483647;';
  var root = host.attachShadow({ mode: 'open' });
  root.innerHTML =
    '<style>' +
    ':host{all:initial}*{box-sizing:border-box;font-family:system-ui,"Segoe UI",Tahoma,sans-serif}' +
    '.p{direction:rtl;margin:8px;padding:12px;border-radius:18px;background:#0b1530f2;color:#eef1f8;box-shadow:0 10px 30px #0008;max-height:70vh;overflow:auto;font-size:14px;line-height:1.6}' +
    '.h{display:flex;align-items:center;gap:8px;justify-content:space-between;margin-bottom:8px}.t{font-weight:700;color:#e3c06f}' +
    'textarea{width:100%;min-height:54px;border-radius:12px;border:1px solid #3a4a78;background:#101d40;color:#fff;padding:8px;font-size:13px;direction:ltr}' +
    'button{min-height:44px;border-radius:12px;border:0;padding:0 14px;font-weight:600;font-size:14px;cursor:pointer;background:#1f2e5c;color:#eef1f8}' +
    'button.g{background:#d4af5a;color:#13183a}button:active{transform:scale(.96)}button:disabled{opacity:.45}' +
    '.row{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}.m{margin-top:8px;font-size:13px}.ok{color:#5be39a}.bad{color:#ff8a8f}.warn{color:#f1c76b}' +
    'ol{margin:6px 0;padding-inline-start:20px}li{margin:2px 0}' +
    '</style>' +
    '<div class="p" role="dialog" aria-label="مساعد EMIS">' +
    '<div class="h"><span class="t">مساعد EMIS — التعبئة</span><button id="x" aria-label="إغلاق">✕</button></div>' +
    '<div id="pick"><textarea id="code" placeholder="EMIS1:..." aria-label="رمز الطالب"></textarea>' +
    '<div class="row"><button id="clip">لصق من الحافظة</button><button id="load" class="g">قراءة الرمز</button><button id="disc">اكتشاف حقول الصفحة</button></div></div>' +
    '<div id="cur" hidden><div id="who" class="m"></div><ol id="list"></ol>' +
    '<div class="row"><button id="fill" class="g">تعبئة الحقول</button><button id="prev">السابق</button><button id="next">الطالب التالي</button><button id="learn" hidden>علّمني مكان الحقل</button></div></div>' +
    '<div id="msg" class="m" aria-live="polite"></div>' +
    '<div class="m warn">لن يضغط المساعد زر الحفظ أبداً. راجع الحقول ثم احفظ بنفسك.</div>' +
    '</div>';
  D.body.appendChild(host);
  var $ = function (id) { return root.getElementById(id); };
  var state = { payload: null, idx: 0, stoppedAt: -1 };

  function say(text, cls) { var m = $('msg'); m.textContent = text; m.className = 'm ' + (cls || ''); }
  function render() {
    var p = state.payload;
    $('cur').hidden = !p;
    if (!p) return;
    var s = p.students[state.idx];
    $('who').textContent = 'الطالب ' + (state.idx + 1) + ' من ' + p.students.length;
    var ol = $('list'); ol.innerHTML = '';
    s.fields.forEach(function (f) { var li = D.createElement('li'); li.textContent = f.label + ': ' + f.value; ol.appendChild(li); });
    $('prev').disabled = state.idx === 0;
    $('next').disabled = state.idx >= p.students.length - 1;
  }
  function load(text) {
    var p = decodePayload(text);
    if (!p) { say('الرمز غير صالح. انسخه من تطبيق المساعد مرة أخرى.', 'bad'); return false; }
    state.payload = p; state.idx = 0; render();
    say('تمت قراءة ' + p.students.length + ' طالب. افتح صفحة إضافة طالب ثم اضغط «تعبئة الحقول».', 'ok');
    return true;
  }
  function fill() {
    var s = state.payload.students[state.idx], done = 0;
    $('learn').hidden = true;
    for (var i = 0; i < s.fields.length; i++) {
      var f = s.fields[i];
      if (!f.value) continue;
      var r = findField(f.emisLabel || f.label);
      if (r.error) {
        state.stoppedAt = i;
        $('learn').hidden = false;
        say('توقفت عند «' + f.label + '»: ' + (r.error === 'ambiguous' ? 'وُجد أكثر من حقل بنفس الاسم.' : 'لم أجد هذا الحقل في الصفحة.') + ' اضغط «علّمني مكان الحقل» ثم المس الحقل الصحيح.', 'bad');
        return { ok: false, done: done, field: f.label, error: r.error };
      }
      if (!setValue(r.el, f.value) || !verify(r.el, f.value)) {
        mark(r.el, false);
        state.stoppedAt = i;
        say('توقفت عند «' + f.label + '»: لم تثبت القيمة في الحقل. أدخلها يدوياً.', 'bad');
        return { ok: false, done: done, field: f.label, error: 'verify' };
      }
      mark(r.el, true);
      done++;
    }
    say('تمت تعبئة ' + done + ' حقل والتحقق منها. راجعها ثم اضغط حفظ في EMIS بنفسك.', 'ok');
    return { ok: true, done: done };
  }
  function learn() {
    var f = state.payload.students[state.idx].fields[state.stoppedAt];
    say('المس الآن حقل «' + f.label + '» في صفحة EMIS…', 'warn');
    host.style.pointerEvents = 'none'; host.style.opacity = '.35';
    function onPick(ev) {
      var el = ev.target;
      if (!isControl(el)) return;
      ev.preventDefault(); ev.stopPropagation();
      D.removeEventListener('click', onPick, true);
      host.style.pointerEvents = ''; host.style.opacity = '';
      var map = loadMap(); map[norm(f.emisLabel || f.label)] = selectorFor(el); saveMap(map);
      say('تم حفظ مكان «' + f.label + '». أعد التعبئة.', 'ok');
      $('learn').hidden = true;
    }
    D.addEventListener('click', onPick, true);
  }
  function discover() {
    var list = controls().map(function (el, i) {
      return { order: i + 1, label: norm(labelFor(el)), tag: el.tagName.toLowerCase(), required: !!(el.required || el.getAttribute('aria-required') === 'true'), options: el.tagName === 'SELECT' ? Array.prototype.slice.call(el.options, 0, 40).map(function (o) { return o.textContent.trim(); }) : undefined };
    }).filter(function (x) { return x.label; });
    var code = 'EMISFIELDS:' + b64encode(JSON.stringify({ v: 1, fields: list }));
    $('code').value = code;
    try { navigator.clipboard.writeText(code); } catch (e) {}
    say('وُجد ' + list.length + ' حقل. نُسخ الرمز؛ الصقه في المساعد ← الإعدادات ← حقول EMIS.', 'ok');
    return list;
  }

  $('x').onclick = function () { host.hidden = true; };
  $('load').onclick = function () { load($('code').value); };
  $('clip').onclick = function () {
    if (!navigator.clipboard || !navigator.clipboard.readText) { say('المتصفح لا يسمح بالقراءة من الحافظة. الصق الرمز يدوياً في المربع.', 'warn'); return; }
    navigator.clipboard.readText().then(function (t) { $('code').value = t; load(t); }, function () { say('رُفض الوصول للحافظة. الصق الرمز يدوياً (ضغطة مطوّلة ← لصق).', 'warn'); });
  };
  $('fill').onclick = fill;
  $('learn').onclick = learn;
  $('disc').onclick = discover;
  $('prev').onclick = function () { state.idx = Math.max(0, state.idx - 1); render(); say(''); };
  $('next').onclick = function () { state.idx = Math.min(state.payload.students.length - 1, state.idx + 1); render(); say('افتح صفحة إضافة طالب جديدة ثم اضغط «تعبئة الحقول».'); };

  W.__emisBridge = {
    toggle: function () { host.hidden = !host.hidden; },
    load: load, fill: fill, discover: discover, findField: findField, labelFor: labelFor,
  };
})();
