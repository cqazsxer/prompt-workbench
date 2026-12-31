/* 轻量出图工作台内嵌桥接（仅当 URL 带 ?embed=atelier 时启用；单独打开 8901 时完全不执行任何改动） */
(function () {
  'use strict';

  var qs;
  try { qs = new URLSearchParams(location.search || ''); } catch (_) { return; }
  if (!qs || qs.get('embed') !== 'atelier') return;

  var parentOrigin = 'http://127.0.0.1:8905';
  try {
    var rawParent = qs.get('parent') || '';
    if (rawParent) {
      var u = new URL(rawParent);
      if (u.protocol === 'http:' && (u.hostname === '127.0.0.1' || u.hostname === 'localhost')) {
        parentOrigin = u.origin;
      }
    }
  } catch (_) {}

  window.__atelierBridgeVersion = '1.0.0';

  function currentPolishMode() {
    var el = document.getElementById('selPolish');
    return el ? String(el.value || '') : '';
  }

  function sendToHost(msg) {
    try {
      msg.source = 'atelier-pw-bridge';
      window.parent.postMessage(msg, parentOrigin);
    } catch (_) {}
  }

  function readBlocks() {
    var out = {};
    var els = document.querySelectorAll('#resBody .sec .out[data-k]');
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      var k = el.getAttribute('data-k') || '';
      var txt = (el.textContent || '').trim();
      if (k && txt && txt !== '—') out[k] = txt;
    }
    return out;
  }

  function ensureFillLinks() {
    var secs = document.querySelectorAll('#resBody .sec');
    for (var i = 0; i < secs.length; i++) {
      var r = secs[i].querySelector('.lbl .r');
      if (!r || r.querySelector('[data-atelier-fill]')) continue;
      var u = document.createElement('u');
      u.setAttribute('data-atelier-fill', '1');
      u.textContent = '填入工作台';
      u.title = '把这一块结果直接填入轻量出图工作台（含「负向」的区块自动填入负向框）';
      u.style.cssText = 'color:#2f6fe0;font-weight:700;cursor:pointer;margin-right:10px';
      var copyLink = r.querySelector('[data-copy]');
      if (copyLink) r.insertBefore(u, copyLink);
      else r.appendChild(u);
    }
  }

  function hasInnerDialogOpen() {
    var kids = document.body ? document.body.children : [];
    for (var i = 0; i < kids.length; i++) {
      var el = kids[i];
      if (el.id === 'pwBridgeStyleTag') continue;
      try {
        var cs = getComputedStyle(el);
        if (cs.display !== 'none' && cs.position === 'fixed' && parseInt(cs.zIndex || '0', 10) >= 900) return true;
      } catch (_) {}
    }
    return false;
  }

  function triggerReverseImage(imageBase64, filename, mimeType) {
    var input = document.getElementById('fileImg');
    if (!input) return { ok: false, error: '未找到 8901 图片反推输入框' };
    if (!imageBase64) return { ok: false, error: '图片数据为空' };
    var bin = atob(imageBase64);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    var file = new File([bytes], filename || 'image.png', { type: mimeType || 'image/png' });
    var dt = new DataTransfer();
    dt.items.add(file);
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return { ok: true };
  }

  function initBridge() {
    // 桥接样式（仅内嵌模式生效：分类胶囊独占整行不截断，功能钮横排在下，顶栏防竖排）
    var st = document.createElement('style');
    st.id = 'pwBridgeStyleTag';
    st.textContent =
      '.nl{padding:7px;margin-bottom:6px;}' +
      '.nl textarea{height:74px;padding:7px 9px;}' +
      '.nlrow{margin-top:5px;}' +
      '.catwrap{flex-direction:column;gap:5px;margin-bottom:6px;}' +
      '.catgrid{width:100%;gap:4px;}' +
      '.catgrid .chip{padding:4px 2px;font-size:11.5px;}' +
      '.catact{flex:none;width:100%;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:5px;}' +
      '.catact .act{height:24px;font-size:11px;}' +
      '.submenu{padding:5px 8px;margin-bottom:7px;gap:6px;}' +
      '.submenu-t{flex:none;}' +
      '.submenu-list{flex-wrap:nowrap;overflow-x:auto;overflow-y:hidden;min-width:0;scrollbar-width:thin;}' +
      '.submenu-list span{flex:none;white-space:nowrap;}' +
      '.taglist{grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;overflow-x:hidden;}' +
      '.tag{padding:7px 8px;min-width:0;}' +
      '.tag .zht{padding-left:13px;font-size:12px;}' +
      '.tag i{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}' +
      '.steps{flex-wrap:nowrap;white-space:nowrap;}' +
      '.steps i{white-space:nowrap;}' +
      '.guide{white-space:nowrap;}';
    document.head.appendChild(st);

    // 监听结果区重绘，自动补「填入工作台」链接
    var resBody = document.getElementById('resBody');
    if (resBody && typeof MutationObserver === 'function') {
      var mo = new MutationObserver(function () { ensureFillLinks(); });
      mo.observe(resBody, { childList: true, subtree: true });
    }
    ensureFillLinks();

    // 捕获阶段接管「填入工作台」点击，不影响 8901 原有按钮
    document.addEventListener('click', function (e) {
      var t = e.target && e.target.closest ? e.target.closest('[data-atelier-fill]') : null;
      if (!t) return;
      e.preventDefault();
      e.stopPropagation();
      var sec = t.closest('.sec');
      var outEl = sec ? sec.querySelector('.out[data-k]') : null;
      if (!outEl) return;
      var key = outEl.getAttribute('data-k') || '';
      var text = (outEl.textContent || '').trim();
      if (!text || text === '—') {
        sendToHost({ type: 'host-toast', kind: 'warn', text: '这一块还没有可填入的结果' });
        return;
      }
      sendToHost({ type: 'fill-block', key: key, text: text, polishMode: currentPolishMode() });
    }, true);

    // 顶栏润色模式下拉变化实时同步
    var pmSel = document.getElementById('selPolish');
    if (pmSel) pmSel.addEventListener('change', function () {
      sendToHost({ type: 'polish-mode', mode: currentPolishMode() });
    });

    // 轻量转发 8901 toast 文案到外层工具条（注意 #toast 是首次弹提示时才懒创建的，需每次现查）
    var lastToastSent = '';
    var lastSelCountSent = '';
    setInterval(function () {
      try {
        var toastEl = document.getElementById('toast');
        var msg = toastEl && toastEl.textContent && toastEl.style.opacity !== '0' ? toastEl.textContent : '';
        if (msg !== lastToastSent) {
          lastToastSent = msg;
          if (msg) sendToHost({ type: 'pw-toast-text', text: msg });
        }
        var sc = document.getElementById('selCount');
        var scTxt = sc ? sc.textContent : '';
        if (scTxt !== lastSelCountSent) {
          lastSelCountSent = scTxt;
          sendToHost({ type: 'sel-count', text: scTxt });
        }
      } catch (_) {}
    }, 700);

    // 接收父窗口（轻量工作台）消息
    window.addEventListener('message', function (e) {
      if (e.origin !== parentOrigin) return;
      var d = e.data;
      if (!d || d.source !== 'atelier-lite-host') return;
      if (d.type === 'ping') {
        sendToHost({ type: 'ready', polishMode: currentPolishMode(), bridgeVersion: '1.0.0' });
      } else if (d.type === 'collect') {
        sendToHost({
          type: 'result',
          requestId: d.requestId || '',
          blocks: readBlocks(),
          polishMode: currentPolishMode(),
        });
      } else if (d.type === 'reverse-image') {
        var r;
        try {
          r = triggerReverseImage(d.imageBase64 || '', d.filename || 'image.png', d.mimeType || 'image/png');
        } catch (err) {
          r = { ok: false, error: String((err && err.message) || err) };
        }
        sendToHost({
          type: 'reverse-started',
          requestId: d.requestId || '',
          ok: !!r.ok,
          error: r.error || '',
        });
      }
    });

    // iframe 内 Esc：若 8901 内部没有自己的浮层弹窗开着，则通知外层收起面板
    window.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      if (hasInnerDialogOpen()) return;
      sendToHost({ type: 'esc' });
    });

    sendToHost({ type: 'ready', polishMode: currentPolishMode(), bridgeVersion: '1.0.0' });
  }

  // 等 DOMContentLoaded：保证 app.js 的 boot()/bind()（同样挂在 DOMContentLoaded 且先注册）已先绑定好反推等事件
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initBridge, { once: true });
  } else {
    initBridge();
  }
})();
