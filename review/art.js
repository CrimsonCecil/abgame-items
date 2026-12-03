(() => {
  const D = window.ABGameArtData;
  if (!D) return;
  const R = window.ABGameReview;
  const base = '/abgame-items/';
  const root = new URL('../', document.currentScript.src);
  const fallbackUrl = () => 'https://abgame-review.kccecil.com' + base +
    (location.pathname.startsWith(root.pathname) ? location.pathname.slice(root.pathname.length) : '') + location.hash;
  const store = R && R.online ? R.items(D.doc, { done: '已完成' }) : null;
  const onlineUrl = R ? R.onlineUrl : fallbackUrl;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const done = id => !!store && store.get(id).status === 'done';
  const mounted = new Set();

  const css = `
.abart{margin-top:14px;border:1px solid rgba(0,0,0,.1);border-radius:12px;padding:14px 16px;background:rgba(231,162,30,.05)}
.abart-h{display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px}
.abart-h b{font-size:15px}
.abart-n{font-variant-numeric:tabular-nums;opacity:.8}
.abart-bar{flex:1 1 120px;max-width:240px;height:6px;border-radius:3px;background:rgba(0,0,0,.08);overflow:hidden}
.abart-bar i{display:block;height:100%;background:#2A9E86}
.abart-f{margin-left:auto;font-size:13px;cursor:pointer;user-select:none}
.abart-tip{margin:8px 0 0;font-size:13px;opacity:.75}
.abart-tip.err{color:#C0392B;opacity:1}
.abart h4{margin:14px 0 6px;font-size:13px;opacity:.75}
.abart ul{list-style:none;margin:0;padding:0}
.abart li{display:grid;grid-template-columns:auto 1fr;gap:2px 10px;padding:7px 0;border-top:1px dashed rgba(0,0,0,.08)}
.abart li input{margin:3px 0 0;width:16px;height:16px;cursor:pointer}
.abart li input:disabled{cursor:not-allowed}
.abart li.ok .abart-names{text-decoration:line-through;opacity:.55}
.abart-row{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 8px}
.abart-id{font:12px/1.4 ui-monospace,Consolas,monospace;opacity:.6}
.abart-names code{font:13px/1.4 ui-monospace,Consolas,monospace;word-break:break-all}
.abart-tag{font-size:11px;padding:0 6px;border-radius:8px;background:rgba(0,0,0,.06);white-space:nowrap}
.abart-tag.p0{background:rgba(192,57,43,.12);color:#A93226}
.abart-tag.q{background:rgba(231,162,30,.18);color:#9A6A0B}
.abart-meta{grid-column:2;font-size:12px;opacity:.7;line-height:1.5}
.abart-meta span+span:before{content:' · '}
.abart-empty{font-size:13px;opacity:.6;padding:8px 0}`;
  const style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);

  function tip(el) {
    const url = el.dataset.artPage ? 'https://abgame-review.kccecil.com' + base + encodeURI(el.dataset.artPage) + location.hash : onlineUrl();
    if (!store) return `<p class="abart-tip">此处只读，完成状态只在在线页面显示和勾选。<a href="${esc(url)}">打开在线页面 →</a></p>`;
    const mode = store.mode(), n = store.pendingCount();
    if (mode === 'error') return `<p class="abart-tip err">${esc(store.lastError())}${n ? `（${n} 项待同步，恢复连接后自动提交）` : ''}</p>`;
    if (mode === 'init') return '<p class="abart-tip">正在读取完成状态…</p>';
    return `<p class="abart-tip">勾选即标记完成，所有人共享${n ? `；${n} 项同步中` : ''}。同一资产出现在多个道具下时，勾一处即全部同步。</p>`;
  }

  function row(id, key) {
    const a = D.assets[id], ok = done(id);
    const shared = a.items.filter(k => k !== key).map(k => D.names[k]);
    const at = ok && store.get(id).at;
    return `<li class="${ok ? 'ok' : ''}"><input type="checkbox" data-id="${esc(id)}"${ok ? ' checked' : ''}${store ? '' : ' disabled'} aria-label="${esc(id)} 已完成">
<div class="abart-row"><span class="abart-id">${esc(id)}</span><span class="abart-names">${a.names.map(n => `<code>${esc(n)}</code>`).join('<br>')}</span>
<span class="abart-tag${a.pri === 'P0' ? ' p0' : ''}">${esc(a.pri)}</span><span class="abart-tag${a.state === '待确认' ? ' q' : ''}">${esc(a.state)}</span></div>
<div class="abart-meta"><span>${esc(a.dir)}</span><span>${esc(a.spec)}</span>${shared.length ? `<span>共用：${esc(shared.join('、'))}</span>` : ''}${at ? `<span>${esc(new Date(at).toLocaleString('zh-CN', { hour12: false }))} 完成</span>` : ''}</div></li>`;
  }

  function render(el) {
    const key = el.dataset.art, ids = D.items[key];
    if (!ids || !ids.length) { el.hidden = true; return; }
    const todo = el.dataset.todo === '1';
    const total = ids.length, n = ids.filter(done).length;
    const groups = Object.keys(D.kinds).map(kind => {
      const all = ids.filter(id => D.assets[id].kind === kind);
      if (!all.length) return '';
      const list = todo ? all.filter(id => !done(id)) : all;
      return `<h4>${esc(D.kinds[kind])} · ${store ? `${all.filter(done).length}/` : ''}${all.length}</h4>` +
        (list.length ? `<ul>${list.map(id => row(id, key)).join('')}</ul>` : '<div class="abart-empty">这一类已全部完成</div>');
    }).join('');
    el.innerHTML = `<div class="abart"><div class="abart-h"><b>美术资源清单</b>
<span class="abart-n">${store ? `已完成 ${n} / ${total}` : `共 ${total} 项`}</span>${store ? `<div class="abart-bar"><i style="width:${total ? n / total * 100 : 0}%"></i></div>` : ''}
${store ? `<label class="abart-f"><input type="checkbox" class="abart-todo"${todo ? ' checked' : ''}> 只看未完成</label>` : ''}</div>
${tip(el)}${groups}<p class="abart-tip">来源：${esc(D.source)}（${esc(D.date)}）。ID、命名与目录以该文档为准。</p></div>`;
  }

  function mount(el) {
    if (mounted.has(el)) return;
    mounted.add(el);
    el.addEventListener('change', e => {
      const t = e.target;
      if (t.classList.contains('abart-todo')) { el.dataset.todo = t.checked ? '1' : ''; render(el); return; }
      const id = t.dataset && t.dataset.id;
      if (!id || !store) return;
      if (t.checked !== done(id)) store.setStatus(id, 'done');
    });
    render(el);
  }

  const scan = () => {
    for (const el of mounted) if (!el.isConnected) mounted.delete(el);
    document.querySelectorAll('[data-art]').forEach(mount);
  };
  new MutationObserver(scan).observe(document.documentElement, { childList: true, subtree: true });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', scan); else scan();
  if (store) store.onChange(() => mounted.forEach(el => el.isConnected && render(el)));
  window.ABGameArt = { data: D, store, render: () => mounted.forEach(render) };
})();
