(() => {
  const D = window.ABGameArtData;
  if (!D) return;
  const R = window.ABGameReview;
  const base = '/abgame-items/';
  const root = new URL('../', document.currentScript.src);
  const fallbackUrl = () => 'https://abgame-review.kccecil.com' + base +
    (location.pathname.startsWith(root.pathname) ? location.pathname.slice(root.pathname.length) : '') + location.hash;
  const store = R && R.online ? R.items(D.doc, { done: '已完成' }, { removableNotes: true }) : null;
  const onlineUrl = R ? R.onlineUrl : fallbackUrl;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const done = id => !!store && store.get(id).status === 'done';
  const mounted = new Set();
  // 从描述里抽关键参数，做成一眼可见的标记
  const cleanSpec = sp => String(sp)
    .replace(/^\s*(1024|512|2048)[。.\s]*/, '')
    .replace(/^\s*(材质实例|材质|贴图|母材质)\s*$/, '')
    .trim();
  const ICON = k => { try { return (window.ABGameArtIcon && window.ABGameArtIcon(k)) || ''; } catch (e) { return ''; } };

  /* ---------- 资产类型：按命名前缀把模型 / 材质 / 贴图 / 动画 / 特效分开 ---------- */
  const GROUPS = [
    ['mod', '模型', 'SM 静态网格 / SK 骨骼网格'], ['mat', '材质', 'M 母材质 / MI 材质实例'], ['tex', '贴图', 'BaseColor / Normal / ORM / Emissive 逐张列出'],
    ['pani', '道具动画', '道具自身的骨骼动画'], ['ani', '角色动画', '主角动作 Anim / 蒙太奇 AM'], ['ico', '物品图标', '背包占格图标'],
    ['vfx', '特效', 'Niagara 粒子 NS'], ['vfxres', '特效配套资源', '特效用的网格 / 材质 / 贴图'], ['ui', 'UI', 'HUD 贴图与 UI 材质'], ['hit', '克制受击（怪物侧）', '怪物身上的特效 / 遮罩 / 动作'], ['sfx', '音效', '命名与目录为占位，按音频工程规范替换']];
  const GN = Object.fromEntries(GROUPS.map(g => [g[0], g[1]]));
  const TEX = [[/_ICON(_\d+X\d+)?$/, 'Icon'], [/_B$/, 'BaseColor'], [/_N$/, 'Normal'], [/_ORM$/, 'ORM'], [/_E$/, 'Emissive'], [/_Mask$/, 'Mask']];
  const texOf = n => (TEX.find(t => t[0].test(n)) || [0, /^T_UI_/.test(n) ? 'UI 贴图' : '贴图'])[1];
  function typeOf(n) {
    const p = (n.match(/^([A-Za-z]+)_/) || [])[1] || '';
    if (p === 'SM') return ['mod', '静态网格 SM'];
    if (p === 'SK') return ['mod', '骨骼网格 SK'];
    if (p === 'MI') return ['mat', '材质实例 MI'];
    if (p === 'M') return ['mat', '母材质 M'];
    if (p === 'NS') return ['vfx', 'Niagara 特效 NS'];
    if (p === 'AM') return ['ani', '动画蒙太奇 AM'];
    if (p === 'Anim') return [/^Anim_Prop/.test(n) ? 'pani' : /^Anim_Mons/.test(n) ? 'hit' : 'ani', /^Anim_Mons/.test(n) ? '怪物动画 Anim' : '动画序列 Anim'];
    if (p === 'T') return ['tex', '贴图 · ' + texOf(n)];
    if (p === 'SFX') return ['sfx', '音效'];
    return ['tex', '资源'];
  }
  function groupOf(a) {
    const g = typeOf(a.names[0])[0];
    if (a.kind === 'MOD') return g;
    if (a.kind === 'ICO') return 'ico';
    if (a.kind === 'ANI') return 'ani';
    if (a.kind === 'VFX') return g === 'vfx' ? 'vfx' : 'vfxres';
    if (a.kind === 'UI') return 'ui';
    if (a.kind === 'HIT') return 'hit';
    if (a.kind === 'SFX') return 'sfx';
    return g;
  }

  const hexOf = spec => (String(spec).match(/#[0-9A-Fa-f]{6}/) || [])[0];
  /* ================= 示意图引擎 v2 =================
     画布 240×150。每个示意按「步骤」编排：同一场景里所有元素共用循环时长 T，关键帧写成 T 的百分比，
     图下方的步骤字幕用同一个 T 同步高亮，所以「画面在动什么」和「字幕说到哪一步」始终对得上。
     浅色舞台 = 动作类（主体是角色 / 道具 / 怪物）；深色舞台 = 特效类（剪影只是参照，亮色部分才是要做的）。 */
  const GY = 124, HS = .86, OUT = '#3E332A';
  const kfStyle = document.createElement('style');
  document.head.appendChild(kfStyle);
  const kfReg = new Map();
  let kfNew = '';
  const K = body => { let n = kfReg.get(body); if (!n) { n = 'abk' + kfReg.size.toString(36); kfReg.set(body, n); kfNew += '@keyframes ' + n + '{' + body + '}'; } return n; };
  const kfFlush = () => { if (kfNew) { kfStyle.appendChild(document.createTextNode(kfNew)); kfNew = ''; } };
  const P = n => String(Math.round(n * 10) / 10), P2 = n => String(Math.round(n * 100) / 100);
  // '0,20:rotate(0deg)|40:rotate(-90deg)' → 关键帧
  const fr = (prop, s) => K(s.split('|').map(p => { const i = p.indexOf(':'); return p.slice(0, i).split(',').map(x => x + '%').join(',') + '{' + prop + ':' + p.slice(i + 1) + '}'; }).join(''));
  const tf = s => fr('transform', s), op = s => fr('opacity', s);
  const win = (a, b) => K((a > 0 ? '0%,' + P2(a - .01) + '%{opacity:0}' : '') + a + '%,' + b + '%{opacity:1}' + (b < 100 ? P2(b + .01) + '%,100%{opacity:0}' : ''));
  const fade = (a, b, c, d) => K((a > 0 ? '0%,' : '') + a + '%{opacity:0}' + b + '%,' + c + '%{opacity:1}' + d + '%' + (d < 100 ? ',100%' : '') + '{opacity:0}');
  const sub = (name, dur, delay) => ' style="animation:' + name + ' ' + dur + 's ease-in-out ' + (delay || 0) + 's infinite"';
  const lin = (name, dur, delay) => ' style="animation:' + name + ' ' + dur + 's linear ' + (delay || 0) + 's infinite"';
  const st = t => ' style="transform:' + t + '"';
  const at = (x, y, inner, sc) => '<g transform="translate(' + x + ' ' + y + ')' + (sc ? ' scale(' + sc + ')' : '') + '">' + inner + '</g>';
  const tw = (t, fs) => [...String(t)].reduce((w, ch) => w + (ch.charCodeAt(0) > 255 ? 1 : .56), 0) * fs;
  const txt = (x, y, t, o = {}) => '<text x="' + x + '" y="' + y + '" text-anchor="' + (o.anchor || 'middle') + '" font-size="' + (o.fs || 8.5) + '" font-weight="' + (o.fw || 500) + '" fill="' + (o.fill || '#8A7C70') + '">' + esc(t) + '</text>';
  // 标注：指出「这一项要做的是哪一块」
  const lab = (x, y, t, o = {}) => {
    const fs = 8.5, w = tw(t, fs) + 10, col = o.col || '#E7541E';
    return (o.to ? '<path d="M' + x + ' ' + y + 'L' + o.to[0] + ' ' + o.to[1] + '" stroke="' + col + '" stroke-width="1.1"/><circle cx="' + o.to[0] + '" cy="' + o.to[1] + '" r="1.8" fill="' + col + '"/>' : '') +
      '<rect x="' + P(x - w / 2) + '" y="' + (y - 7) + '" width="' + P(w) + '" height="13" rx="6.5" fill="' + col + '"/>' + txt(x, y + 3, t, { fs, fw: 700, fill: o.fg || '#fff' });
  };
  // 距离 / 范围标尺
  const dim = (x1, x2, y, t, dark) => {
    const c = dark ? '#B4ACC6' : '#9A8A79', w = tw(t, 8) + 6, m = (x1 + x2) / 2;
    if (x2 - x1 < w + 14) return '<path d="M' + x1 + ' ' + (y - 3) + 'v6M' + x2 + ' ' + (y - 3) + 'v6M' + x1 + ' ' + y + 'H' + x2 + '" stroke="' + c + '" stroke-width="1.2" fill="none"/>' + txt(m, y - 5, t, { fs: 8, fill: c });
    return '<path d="M' + x1 + ' ' + (y - 3) + 'v6M' + x2 + ' ' + (y - 3) + 'v6M' + x1 + ' ' + y + 'H' + P(m - w / 2) + 'M' + P(m + w / 2) + ' ' + y + 'H' + x2 + '" stroke="' + c + '" stroke-width="1.2" fill="none"/>' + txt(m, y + 3, t, { fs: 8, fill: c });
  };
  const vdim = (x, y1, y2, t, dark) => {
    const c = dark ? '#B4ACC6' : '#9A8A79';
    return '<path d="M' + (x - 3) + ' ' + y1 + 'h6M' + (x - 3) + ' ' + y2 + 'h6M' + x + ' ' + y1 + 'V' + y2 + '" stroke="' + c + '" stroke-width="1.2" fill="none"/>' + txt(x + 5, (y1 + y2) / 2 + 3, t, { fs: 8, fill: c, anchor: 'start' });
  };
  const arrow = (x1, y1, x2, y2, col, dash) => {
    const a = Math.atan2(y2 - y1, x2 - x1), h = 5;
    return '<path d="M' + x1 + ' ' + y1 + 'L' + x2 + ' ' + y2 + '" stroke="' + col + '" stroke-width="1.6" fill="none"' + (dash ? ' stroke-dasharray="4 3"' : '') + '/><path d="M' + P(x2 - h * Math.cos(a - .5)) + ' ' + P(y2 - h * Math.sin(a - .5)) + 'L' + x2 + ' ' + y2 + 'L' + P(x2 - h * Math.cos(a + .5)) + ' ' + P(y2 - h * Math.sin(a + .5)) + '" stroke="' + col + '" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>';
  };
  const STAR = 'M0-4l1.2 2.8 3 .3-2.3 2 .7 3-2.6-1.6-2.6 1.6.7-3-2.3-2 3-.3z';
  const BLOCKC = ['#F06A47', '#3FA9F5', '#FFC93C', '#6CC870'];
  function shape(kind, col, i, r) {
    if (kind === 'star') return '<path d="' + STAR + '" transform="scale(' + (r || 1.3) + ')" fill="' + col + '"/>';
    if (kind === 'cross') return '<path d="M0 -3.4V3.4M-3.4 0H3.4" stroke="' + col + '" stroke-width="2.4" stroke-linecap="round"/>';
    if (kind === 'note') return '<text font-size="12" text-anchor="middle" y="4" fill="' + col + '">' + (i % 2 ? '♫' : '♪') + '</text>';
    if (kind === 'block') return '<rect x="-3.5" y="-3.5" width="7" height="7" rx="1.2" fill="' + BLOCKC[i % 4] + '" stroke="' + OUT + '" stroke-width=".8"/>';
    if (kind === 'big') return '<circle r="' + ((r || 4.5) + (i % 3) * 1.4) + '" fill="' + col + '" fill-opacity=".72"/>';
    if (kind === 'bit') return '<rect x="-2" y="-1.2" width="4" height="2.4" rx=".6" transform="rotate(' + (i * 47) + ')" fill="' + col + '"/>';
    if (kind === 'ring') return '<circle r="' + ((r || 4) + (i % 3)) + '" fill="' + col + '" fill-opacity=".18" stroke="' + col + '" stroke-width="1.3"/>';
    if (kind === 'vstreak') return '<rect x="-1.3" y="-7" width="2.6" height="14" rx="1.3" fill="' + col + '"/>';
    if (kind === 'streak') return '<rect x="-7" y="-1.3" width="14" height="2.6" rx="1.3" fill="' + col + '"/>';
    return '<circle r="' + ((r || 2.4) + (i % 2) * .8) + '" fill="' + col + '"/>';
  }
  // 持续喷射 / 飘散的粒子（独立小循环，用于循环类资产）
  function flow(x, y, col, o = {}) {
    const n = o.n || 8, dur = o.dur || .7, len = o.len || 60, dir = o.dir || 0, spread = o.spread == null ? .25 : o.spread;
    let r = '';
    for (let i = 0; i < n; i++) {
      const ang = dir + (((i * 5) % n) / (n - 1 || 1) - .5) * spread, L = len * (.75 + (i % 3) * .125);
      r += '<g transform="translate(' + P(x + (o.jx ? ((i * 37) % 11 - 5) * o.jx / 5 : 0)) + ' ' + P(y + (o.jy ? ((i * 53) % 11 - 5) * o.jy / 5 : 0)) + ')"><g style="--dx:' + P(Math.cos(ang) * L) + 'px;--dy:' + P(Math.sin(ang) * L) + 'px;animation:abflow ' + dur + 's linear ' + P2(-i * dur / n) + 's infinite">' +
        shape(o.shape, Array.isArray(col) ? col[i % col.length] : col, i, o.r) + '</g></g>';
    }
    return r;
  }
  const flames = (x, y, w, h, n) => Array.from({ length: n || 5 }, (_, i) => { const px = x - w / 2 + i * w / ((n || 5) - 1); return '<path d="M' + P(px) + ' ' + y + 'q' + P(-h * .28) + ' ' + P(-h * .5) + ' 0 ' + (-h) + 'q' + P(h * .28) + ' ' + P(h * .5) + ' 0 ' + h + 'z" fill="' + ['#FF7A2E', '#FFC93C', '#F04B2E'][i % 3] + '" style="transform-origin:50% 100%;animation:abflick ' + P2(.34 + (i % 3) * .07) + 's ease-in-out ' + P2(-i * .11) + 's infinite alternate"/>'; }).join('');
  const zaps = (x, y, n, col) => Array.from({ length: n || 3 }, (_, i) => '<path d="M' + (x + i * 13 - 13) + ' ' + (y - (i % 2) * 9) + 'l5 7-6 2 6 9" stroke="' + (col || '#F5D90A') + '" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round" style="animation:abblink .32s steps(2) ' + P2(-i * .11) + 's infinite"/>').join('');
  const orbit = (x, y, col) => '<g transform="translate(' + x + ' ' + y + ')">' + [0, 1, 2].map(i => '<g' + lin('aborb', 1.1, -i * .367) + '><path d="' + STAR + '" transform="scale(1.5)" fill="' + (col || '#FFC93C') + '"/></g>').join('') + '</g>';

  /* 场景上下文：T 秒一圈，所有时间点写 0～100 的百分比 */
  function S(T, dark) {
    const an = (...names) => ' style="animation:' + names.map(n => n + ' ' + T + 's ease-in-out infinite').join(',') + '"';
    const anv = (vars, ...names) => ' style="' + vars + ';animation:' + names.map(n => n + ' ' + T + 's ease-in-out infinite').join(',') + '"';
    return {
      T, dark, an,
      show: (a, b, inner) => '<g' + an(win(a, b)) + '>' + inner + '</g>',
      fade: (a, b, c, d, inner) => '<g' + an(fade(a, b, c, d)) + '>' + inner + '</g>',
      move: (frames, inner, cls) => '<g' + (cls ? ' class="' + cls + '"' : '') + an(tf(frames)) + '>' + inner + '</g>',
      burst(x, y, col, a, b, o = {}) {
        const n = o.n || 8, d = o.d || 24, k = K('0%,' + a + '%{transform:translate(0,0) scale(.4);opacity:0}' + P(a + 1.5) + '%{opacity:1}' + b + '%,100%{transform:translate(var(--dx),var(--dy)) scale(1);opacity:0}');
        let r = '';
        for (let i = 0; i < n; i++) {
          const ang = o.dir == null ? i / n * 6.283 + .3 : o.dir + (i / (n - 1 || 1) - .5) * (o.spread == null ? 1 : o.spread), dd = d * (.7 + (i % 3) * .2);
          r += '<g transform="translate(' + x + ' ' + y + ')"><g' + anv('--dx:' + P(Math.cos(ang) * dd) + 'px;--dy:' + P(Math.sin(ang) * dd) + 'px', k) + '>' + shape(o.shape, Array.isArray(col) ? col[i % col.length] : col, i, o.r) + '</g></g>';
        }
        return r;
      },
      ring(x, y, col, a, b, o = {}) {
        const n = o.n || 1, g = (b - a) * .2;
        let r = '';
        for (let i = 0; i < n; i++) {
          const p = a + i * g, q = b - (n - 1 - i) * g * .5;
          r += '<ellipse cx="' + x + '" cy="' + y + '" rx="' + (o.rx || 28) + '" ry="' + (o.ry || o.rx || 28) + '" fill="' + (o.fill || 'none') + '"' + (o.fill ? ' fill-opacity=".18"' : '') + ' stroke="' + (Array.isArray(col) ? col[i % col.length] : col) + '" stroke-width="' + (o.w || 3) + '"' +
            an(K('0%,' + P(p) + '%{transform:scale(.12);opacity:0}' + P(p + 1) + '%{opacity:1}' + P(q) + '%,100%{transform:scale(1);opacity:0}')) + '/>';
        }
        return r;
      },
      slash: (d, col, a, b, w) => '<path d="' + d + '" pathLength="100" fill="none" stroke="' + col + '" stroke-width="' + (w || 5) + '" stroke-linecap="round" stroke-dasharray="100"' +
        an(K('0%,' + a + '%{stroke-dashoffset:100;opacity:0}' + P(a + .5) + '%{stroke-dashoffset:100;opacity:1}' + P(a + (b - a) * .55) + '%{stroke-dashoffset:0;opacity:1}' + b + '%,100%{stroke-dashoffset:0;opacity:0}')) + '/>',
      beam: (x, y, len, h, col, a, b, o = {}) => '<rect x="' + x + '" y="' + (y - h / 2) + '" width="' + len + '" height="' + h + '" rx="' + h / 2 + '" fill="' + col + '"' + (o.op ? ' fill-opacity="' + o.op + '"' : '') +
        ' style="transform-origin:0 50%;animation:' + K('0%,' + a + '%{transform:scaleX(0);opacity:0}' + P(a + .5) + '%{opacity:1}' + P(a + (b - a) * (o.grow || .3)) + '%,' + P(b - 3) + '%{transform:scaleX(1);opacity:1}' + b + '%,100%{transform:scaleX(1);opacity:0}') + ' ' + T + 's ease-out infinite"/>',
      cone: (x, y, len, half, col, a, b, o = {}) => '<path d="M' + x + ' ' + y + 'L' + (x + len) + ' ' + (y - half) + 'Q' + P(x + len + half * .45) + ' ' + y + ' ' + (x + len) + ' ' + (y + half) + 'Z" fill="' + col + '" fill-opacity="' + (o.op || .5) + '"' +
        ' style="transform-origin:0 50%;animation:' + K('0%,' + a + '%{transform:scale(0);opacity:0}' + P(a + .5) + '%{opacity:1}' + P(a + (b - a) * (o.grow || .3)) + '%,' + P(b - 3) + '%{transform:scale(1);opacity:1}' + b + '%,100%{transform:scale(1);opacity:0}') + ' ' + T + 's ease-out infinite"/>',
      puff(x, y, col, a, b, o = {}) {
        const n = o.n || 5, g = (b - a) / (n + 2);
        let r = '';
        for (let i = 0; i < n; i++) {
          const p = a + i * g * .6, q = Math.min(100, p + g * 3.4);
          r += '<circle cx="' + P(x + ((i * 37) % 11 - 5) * (o.sp == null ? 1 : o.sp)) + '" cy="' + y + '" r="' + ((o.r || 5) + i % 3) + '" fill="' + col + '" fill-opacity=".75"' +
            anv('--dx:' + P((o.dx || 0) + ((i * 53) % 13 - 6)) + 'px;--dy:' + P((o.dy == null ? -26 : o.dy) - (i % 3) * 4) + 'px', K('0%,' + P(p) + '%{transform:translate(0,0) scale(.3);opacity:0}' + P(p + 1.5) + '%{opacity:.9}' + P(q) + '%' + (q < 100 ? ',100%' : '') + '{transform:translate(var(--dx),var(--dy)) scale(1.7);opacity:0}')) + '/>';
        }
        return r;
      },
      // 抛射物：a→b 从 (x1,y1) 飞到 (x2,y2)，arc 为抛物线高度，stay 为落点停留到的时间
      proj(x1, y1, x2, y2, a, b, inner, o = {}) {
        const end = o.stay == null ? b : o.stay, m = (a + b) / 2, A1 = 'translate(' + x1 + 'px,' + y1 + 'px)', A2 = 'translate(' + x2 + 'px,' + y2 + 'px)';
        const k1 = K((a > 0 ? '0%,' : '') + a + '%{transform:' + A1 + ';opacity:0}' + P(a + .2) + '%{transform:' + A1 + ';opacity:1;animation-timing-function:linear}' + b + '%{transform:' + A2 + ';opacity:1}' + (end > b ? end + '%{transform:' + A2 + ';opacity:1}' : '') + (end < 100 ? P(end + .2) + '%,100%{transform:' + A2 + ';opacity:0}' : ''));
        const k2 = o.arc ? K((a > 0 ? '0%,' : '') + a + '%{transform:translateY(0);animation-timing-function:ease-out}' + m + '%{transform:translateY(' + (-o.arc) + 'px);animation-timing-function:ease-in}' + b + '%,100%{transform:translateY(0)}') : '';
        return '<g class="aj"' + an(k1) + '>' + (k2 ? '<g class="aj"' + an(k2) + '>' + inner + '</g>' : inner) + '</g>';
      },
      hero: (x, o) => hero(x, Object.assign({ dark }, o)),
      ghost: (x, o) => hero(x, Object.assign({ dark, ghost: true }, o)),
      mon: (x, o) => mon(x, Object.assign({ dark }, o)),
      gmon: (x, o) => mon(x, Object.assign({ dark, ghost: true }, o)),
      dim: (x1, x2, y, t) => dim(x1, x2, y, t, dark),
    };
  }
  const BG = dark => dark ? '#2A2632' : '#FBF5E9';
  function stage(body, dark, noGround) {
    return '<rect width="240" height="150" fill="' + BG(dark) + '"/>' +
      (noGround ? '' : '<rect y="' + GY + '" width="240" height="' + (150 - GY) + '" fill="' + (dark ? '#231F2A' : '#F3E9D6') + '"/><path d="M0 ' + GY + 'H240" stroke="' + (dark ? '#4A4458' : '#E0D2BA') + '" stroke-width="1.4"/>') + body;
  }
  const wrap = (inner, dark) => '<svg viewBox="0 0 240 150" class="ab2' + (dark ? ' dk' : '') + '" aria-hidden="true">' + inner + '</svg>';
  const cap = (x, y, t, dark) => txt(x, y, t, { fs: 8, fill: dark ? '#9D95B0' : '#A39382' });

  /* 角色：脚底为原点，朝右。四肢是可单独转动的关节（0° 垂下，-90° 前平举，-180° 上举） */
  function hero(x, o = {}) {
    const s = o.s || HS, f = o.flip ? -1 : 1, dark = o.dark, gy = o.y == null ? GY : o.y;
    const pal = o.ghost ? (dark ? ['#7A7390', '#7A7390', '#6C6582'] : ['#DCCFBC', '#DCCFBC', '#D0C2AD']) :
      ({ me: ['#FFF1D6', OUT, '#EBD3AC'], mate: ['#D3E8FF', '#2A5E96', '#B0D0F3'], foe: ['#FFD9D0', '#A8402F', '#F1B8AB'] })[o.tint || 'me'];
    const fill = pal[0], line = pal[1], back = pal[2];
    const limb = (ox, oy, len, sty, isBack, end) => '<g transform="translate(' + ox + ' ' + oy + ')"><g class="aj"' + (sty || '') + '>' +
      '<path d="M0 0V' + len + '" stroke="' + line + '" stroke-width="8" stroke-linecap="round"/><path d="M0 0V' + len + '" stroke="' + (isBack ? back : fill) + '" stroke-width="4.6" stroke-linecap="round"/>' +
      (end ? '<g transform="translate(0 ' + len + ')">' + end + '</g>' : '') + '</g></g>';
    const head = '<g transform="translate(0 -52)"><g class="aj"' + (o.head || '') + '>' +
      (o.ears === false ? '' : '<ellipse cx="-4" cy="-26" rx="3.4" ry="9" transform="rotate(-12 -4 -26)" fill="' + back + '" stroke="' + line + '" stroke-width="2"/><ellipse cx="4.5" cy="-27" rx="3.4" ry="9" transform="rotate(8 4.5 -27)" fill="' + fill + '" stroke="' + line + '" stroke-width="2"/>') +
      '<circle cx="1.5" cy="-11" r="11.5" fill="' + fill + '" stroke="' + line + '" stroke-width="2.2"/>' +
      (o.ghost ? '' : '<circle cx="7" cy="-12.5" r="1.7" fill="' + line + '"/><circle cx="9.5" cy="-7.5" r="2.3" fill="#F7A9A0" opacity=".8"/>') + (o.onHead || '') + '</g></g>';
    const torso = '<rect x="-8.5" y="-52" width="17" height="28" rx="8.5" fill="' + fill + '" stroke="' + line + '" stroke-width="2.2"/>';
    const inner = (o.behind || '') + limb(-3.5, -27, 27, o.legB, 1) + limb(0, -45, 21, o.armB, 1, o.holdB) + limb(3.5, -27, 27, o.legF) + torso + (o.onBody || '') + head + limb(0, -45, 21, o.armF, 0, o.holdF);
    const tag = o.tag === false ? '' : cap(x, GY + 11, o.tag || (o.tint === 'mate' ? '队友' : o.tint === 'foe' ? '对手' : '主角'), dark);
    return '<g transform="translate(' + x + ' ' + gy + ') scale(' + P2(s * f) + ' ' + s + ')"' + (o.ghost && o.ghost !== true ? ' opacity="' + o.ghost + '"' : '') + '><g class="aj"' + (o.pos || '') + '><g class="aj"' + (o.body || '') + '>' + inner + '</g></g></g>' + tag;
  }
  // 手部世界坐标（身体不动时）：deg 为手臂角度，ext 为沿手臂再伸出的距离
  const hand = (x, deg, ext, s) => { const r = deg * Math.PI / 180, L = 21 + (ext || 0), k = s || HS; return [Math.round(x - k * L * Math.sin(r)), Math.round(GY + k * (-45 + L * Math.cos(r)))]; };
  const WALK = { legF: sub('abw1', .56), legB: sub('abw2', .56) };

  /* 怪物：blob 通用怪 / bear 抱抱熊 / car 摇摇车 / man 模特怪。脚底为原点 */
  function mon(x, o = {}) {
    const k = o.kind || 'blob', dark = o.dark, g = o.ghost ? (dark ? '#7A7390' : '#DCCFBC') : null, s = o.s || 1;
    const part = i => (o.part ? o.part(i) : '');
    let b, name = '怪物';
    if (k === 'bear') {
      name = '抱抱熊';
      b = '<circle cx="-11" cy="-60" r="5.5" fill="' + (g || '#9A6A3E') + '"/><circle cx="11" cy="-60" r="5.5" fill="' + (g || '#9A6A3E') + '"/>' +
        '<ellipse cx="-15" cy="-30" rx="5" ry="11" transform="rotate(24 -15 -30)" fill="' + (g || '#A9774A') + '"/>' +
        '<ellipse cx="0" cy="-21" rx="17" ry="21" fill="' + (g || '#B9814F') + '"/><ellipse cx="0" cy="-17" rx="10" ry="12" fill="' + (g || '#E6C39A') + '"/><circle cx="0" cy="-50" r="14" fill="' + (g || '#B9814F') + '"/>' +
        (g ? '' : '<circle cx="-5" cy="-52" r="1.8" fill="' + OUT + '"/><circle cx="5" cy="-52" r="1.8" fill="' + OUT + '"/><ellipse cx="0" cy="-46" rx="5" ry="3.6" fill="#E6C39A"/><circle cx="0" cy="-47" r="1.5" fill="' + OUT + '"/>') +
        '<g transform="translate(15 -36)"><g class="aj"' + (o.armF || '') + '><ellipse cx="4" cy="8" rx="5" ry="11" transform="rotate(-28 4 8)" fill="' + (g || '#A9774A') + '"/></g></g>';
    } else if (k === 'car') {
      name = '摇摇车';
      b = '<rect x="-26" y="-8" width="52" height="8" rx="3" fill="' + (g || '#6B6478') + '"/><path d="M-22 -8V-22Q-22 -36 -6 -36H8Q22 -36 24 -20V-8Z" fill="' + (g || '#F2C230') + '"' + (g ? '' : ' stroke="' + OUT + '" stroke-width="1.8"') + '/>' +
        (g ? '' : '<path d="M-4 -32H7Q14 -32 16 -22H-4Z" fill="#BFE3FF" stroke="' + OUT + '" stroke-width="1.4"/><circle cx="20" cy="-15" r="3.2" fill="#fff" stroke="' + OUT + '" stroke-width="1.2"' + (o.light || '') + '/><path d="M12 -12q5 3 9 0" stroke="' + OUT + '" stroke-width="1.4" fill="none"/>') +
        '<circle cx="-13" cy="-6" r="5.5" fill="' + (g ? (dark ? '#6C6582' : '#D0C2AD') : OUT) + '"/><circle cx="13" cy="-6" r="5.5" fill="' + (g ? (dark ? '#6C6582' : '#D0C2AD') : OUT) + '"/>';
    } else if (k === 'man') {
      name = '模特怪';
      const c = g || '#B9B2C6', c2 = g || '#9A92AB';
      b = '<path d="M-3.5 -28L-4.5 -2" stroke="' + c2 + '" stroke-width="6" stroke-linecap="round"' + part(4) + '/><path d="M3.5 -28L4.5 -2" stroke="' + c + '" stroke-width="6" stroke-linecap="round"' + part(5) + '/>' +
        '<path d="M-9 -50L-12 -29" stroke="' + c2 + '" stroke-width="5" stroke-linecap="round"' + part(2) + '/>' +
        '<path d="M-9 -53H9L6 -27H-6Z" fill="' + c + '" stroke="' + c2 + '" stroke-width="1.5" stroke-linejoin="round"' + part(1) + '/>' +
        '<path d="M9 -50L12 -29" stroke="' + c + '" stroke-width="5" stroke-linecap="round"' + part(3) + '/>' +
        '<ellipse cx="0" cy="-63" rx="6.5" ry="8.5" fill="' + c + '" stroke="' + c2 + '" stroke-width="1.5"' + part(0) + '/>';
    } else {
      b = '<path d="M-19 0q-3-40 19-46q22 6 19 46z" fill="' + (g || '#7B6A8E') + '"/>' + (g ? '<circle cx="-6" cy="-27" r="2.6" fill="' + (dark ? '#2A2632' : '#FBF5E9') + '" fill-opacity=".55"/><circle cx="6" cy="-27" r="2.6" fill="' + (dark ? '#2A2632' : '#FBF5E9') + '" fill-opacity=".55"/>' : '<circle cx="-6" cy="-27" r="3.4" fill="#fff"/><circle cx="6" cy="-27" r="3.4" fill="#fff"/><circle cx="-5.4" cy="-27" r="1.5"/><circle cx="6.6" cy="-27" r="1.5"/><path d="M-7 -16q7 4 14 0" stroke="#fff" fill="none" stroke-width="1.7" stroke-linecap="round"/>');
    }
    const tag = o.tag === false ? '' : cap(x, GY + 11, o.tag || name, dark);
    return '<g transform="translate(' + x + ' ' + (o.y == null ? GY : o.y) + ') scale(' + P2(s * (o.flip ? -1 : 1)) + ' ' + s + ')"><g class="aj"' + (o.pos || '') + '><g class="aj"' + (o.body || '') + '>' + b + (o.on || '') + '</g></g></g>' + tag;
  }

  /* 手持道具（手为原点）：剑 / 锤 / 棒类沿 +x（与手臂垂直），枪类沿 +y（顺着手臂） */
  const PR = {
    glove: '<circle r="6.8" fill="#E0483C" stroke="' + OUT + '" stroke-width="2"/><path d="M-3 -2.5h5" stroke="#fff" stroke-opacity=".6" stroke-width="1.6" stroke-linecap="round"/>',
    sword: col => '<path d="M-5 0H2" stroke="' + OUT + '" stroke-width="4.5" stroke-linecap="round"/><path d="M3.5 -5.5V5.5" stroke="' + OUT + '" stroke-width="3" stroke-linecap="round"/><path d="M6 0H38" stroke="' + col + '" stroke-opacity=".35" stroke-width="9" stroke-linecap="round"/><path d="M6 0H38" stroke="' + col + '" stroke-width="3.8" stroke-linecap="round"/>',
    knife: '<path d="M-5 0H2" stroke="' + OUT + '" stroke-width="4.5" stroke-linecap="round"/><path d="M3 -6H24L28 0 24 4H3Z" fill="#E8ECF0" stroke="' + OUT + '" stroke-width="1.8" stroke-linejoin="round"/>',
    hammer: '<path d="M-5 0H26" stroke="#B9814F" stroke-width="4" stroke-linecap="round"/><rect x="22" y="-11" width="13" height="22" rx="4" fill="#FF8AD8" stroke="' + OUT + '" stroke-width="2"/><path d="M26 -11l2.5 -8 3 8z" fill="#FFC93C" stroke="' + OUT + '" stroke-width="1.2" stroke-linejoin="round"/>',
    wand: '<path d="M-5 0H22" stroke="#F7A9D0" stroke-width="3.4" stroke-linecap="round"/><path transform="translate(27 0) scale(1.9)" d="' + STAR + '" fill="#FFC93C" stroke="' + OUT + '" stroke-width=".7"/>',
    sling: '<path d="M0 -6V7M0 7L-6 15M0 7L6 15" stroke="#B9814F" stroke-width="3.4" stroke-linecap="round" fill="none"/><path d="M-6 15Q0 11 6 15" stroke="' + OUT + '" stroke-width="1.4" fill="none"/>',
    gun: kind => kind === 'fire' ? '<rect x="-5" y="-8" width="10" height="18" rx="3.5" fill="#C8402E" stroke="' + OUT + '" stroke-width="2"/><path d="M-7 8H7L9.5 21 4 27H-4L-8 21Z" fill="#E4573B" stroke="' + OUT + '" stroke-width="2" stroke-linejoin="round"/><path d="M6 10l8 -3 -3 8z" fill="#FFC93C" stroke="' + OUT + '" stroke-width="1.2" stroke-linejoin="round"/><circle cx="3.5" cy="16" r="1.6" fill="#fff"/>'
      : kind === 'shot' ? '<rect x="-5.5" y="-8" width="11" height="21" rx="3" fill="#F2A03A" stroke="' + OUT + '" stroke-width="2"/>' + [-7.6, -2, 3.6].map(px => '<rect x="' + px + '" y="12" width="4" height="13" rx="1.5" fill="#B7B1C2" stroke="' + OUT + '" stroke-width="1.3"/>').join('')
        : '<circle cx="8" cy="-2" r="5" fill="#BFE3FF" stroke="' + OUT + '" stroke-width="1.6"/><circle cx="8" cy="9" r="5" fill="#BFE3FF" stroke="' + OUT + '" stroke-width="1.6"/><rect x="-5" y="-8" width="10" height="27" rx="3.5" fill="#4FA3E8" stroke="' + OUT + '" stroke-width="2"/><rect x="-2.5" y="18" width="5" height="7" rx="1.5" fill="' + OUT + '"/>',
    bubbleWand: '<path d="M0 -4V10" stroke="#F06AA8" stroke-width="3" stroke-linecap="round"/><circle cx="0" cy="16" r="6" fill="#CDEBFF" fill-opacity=".5" stroke="#F06AA8" stroke-width="2"/>',
    block: '<rect x="-6.5" y="-6.5" width="13" height="13" rx="2" fill="#F06A47" stroke="' + OUT + '" stroke-width="1.6"/><circle cx="-2.5" cy="-7.5" r="1.8" fill="#F06A47" stroke="' + OUT + '" stroke-width="1"/><circle cx="2.5" cy="-7.5" r="1.8" fill="#F06A47" stroke="' + OUT + '" stroke-width="1"/>',
    can: '<rect x="-5" y="-8" width="10" height="17" rx="2.6" fill="#3D7BE0" stroke="' + OUT + '" stroke-width="1.6"/><rect x="-5" y="-8" width="10" height="3.4" rx="1.5" fill="#D7DDE6" stroke="' + OUT + '" stroke-width="1"/><path d="M1 -3l-4 5h3l-1 4 4-5h-3z" fill="#FFE14D"/>',
    drum: '<path d="M-7 0H1" stroke="#FFF7EA" stroke-width="3.6" stroke-linecap="round"/><path d="M-7 0H1" stroke="' + OUT + '" stroke-width="5.6" stroke-linecap="round" stroke-opacity=".0"/><ellipse cx="8" cy="0" rx="9" ry="6.8" fill="#8BC34A" stroke="' + OUT + '" stroke-width="1.8"/><path d="M4 -2q3 -2 6 0" stroke="#fff" stroke-opacity=".7" stroke-width="1.4" fill="none" stroke-linecap="round"/>',
    mask: '<path d="M-10 -8L-13 -15 -6 -11Q0 -13 6 -11L13 -15 10 -8V4Q0 13 -10 4Z" fill="#9B59D0" stroke="' + OUT + '" stroke-width="1.8" stroke-linejoin="round"/><ellipse cx="-4" cy="-2" rx="2.4" ry="3" fill="#2A2632"/><ellipse cx="4" cy="-2" rx="2.4" ry="3" fill="#2A2632"/><path d="M-4 5q4 3 8 0" stroke="#2A2632" stroke-width="1.4" fill="none"/>',
    // 以下画在头部坐标里（头心 1.5,-11）
    headphone: '<path d="M-10 -11a11.5 11.5 0 0 1 23 0" fill="none" stroke="#FF5FA2" stroke-width="3.4"/><rect x="-14" y="-15" width="6.5" height="11" rx="3" fill="#FF5FA2" stroke="' + OUT + '" stroke-width="1.4"/><rect x="10.5" y="-15" width="6.5" height="11" rx="3" fill="#FF5FA2" stroke="' + OUT + '" stroke-width="1.4"/>',
    copter: spin => '<path d="M1.5 -22V-35" stroke="#B9814F" stroke-width="2.6" stroke-linecap="round"/><ellipse cx="1.5" cy="-36" rx="17" ry="3.2" fill="#F2C230" stroke="' + OUT + '" stroke-width="1.4"' + (spin ? sub('abrot', .28) : '') + '/>',
  };
  // 嗷呜座机（底边中点为原点）：o.dial 拨盘 / o.hs 听筒 / o.mouth 嘴 / o.tongue 舌头
  function phone(o = {}) {
    const holes = [0, 1, 2, 3, 4, 5].map(i => '<circle cx="' + P(Math.cos(i * 1.047) * 5) + '" cy="' + P(Math.sin(i * 1.047) * 5) + '" r="1.3" fill="#D9463C"/>').join('');
    return '<path d="M-20 0L-15 -25H15L20 0Z" fill="#D9463C" stroke="' + OUT + '" stroke-width="2" stroke-linejoin="round"/>' +
      (o.mouth ? '<g transform="translate(0 -5)"><g class="aj"' + o.mouth + '><ellipse cx="0" cy="0" rx="12" ry="5" fill="#3A1418" stroke="' + OUT + '" stroke-width="1.4"/><path d="M-9 -3.4h4v3h-4zM-2 -4.6h4v3h-4zM5 -3.4h4v3h-4z" fill="#fff"/></g></g>' : '<path d="M-8 -5q8 4 16 0" stroke="' + OUT + '" stroke-width="1.6" fill="none" stroke-linecap="round"/>') +
      (o.tongue || '') +
      '<g transform="translate(0 -16)"><g class="aj"' + (o.dial || '') + '><circle r="7.8" fill="#FFF3DC" stroke="' + OUT + '" stroke-width="1.6"/>' + holes + '</g></g>' +
      '<g class="aj"' + (o.hs || '') + '><path d="M-23 -29Q-23 -37 -15 -35H15Q23 -37 23 -29Q23 -25 17 -27H-17Q-23 -25 -23 -29Z" fill="' + (o.hsc || OUT) + '"/></g>';
  }
  // 玩具直升机（起落架底边中点为原点，机头朝右）
  function heli(o = {}) {
    return '<path d="M-14 -3H16M-9 -3V-9M10 -3V-9" stroke="' + OUT + '" stroke-width="2" stroke-linecap="round" fill="none"/>' +
      '<path d="M-18 -22L-44 -25" stroke="#F2C230" stroke-width="5" stroke-linecap="round"/><path d="M-18 -22L-44 -25" stroke="' + OUT + '" stroke-width="1" fill="none" stroke-opacity=".0"/>' +
      '<g transform="translate(-44 -25)"><g' + (o.tail == null ? sub('abrot', .22) : o.tail) + '><ellipse rx="2.2" ry="8" fill="#B7B1C2" stroke="' + OUT + '" stroke-width="1.2"/></g></g>' +
      '<ellipse cx="0" cy="-20" rx="22" ry="12.5" fill="#F2C230" stroke="' + OUT + '" stroke-width="2"/><path d="M8 -29Q19 -27 21 -19H8Z" fill="#BFE3FF" stroke="' + OUT + '" stroke-width="1.4" stroke-linejoin="round"/>' +
      (o.cargo || '') + '<g class="aj"' + (o.door || '') + '><rect x="-10" y="-28" width="14" height="15" rx="2" fill="#E5A91C" stroke="' + OUT + '" stroke-width="1.5"/><path d="M1 -21v3" stroke="' + OUT + '" stroke-width="1.4" stroke-linecap="round"/></g>' +
      '<path d="M0 -32V-37" stroke="' + OUT + '" stroke-width="2.4"/><ellipse cx="0" cy="-38" rx="36" ry="3.4" fill="#B7B1C2" stroke="' + OUT + '" stroke-width="1.3"' + (o.rotor == null ? sub('abrot', .3) : o.rotor) + '/>' + (o.under || '');
  }
  const bubble = (cx, cy, r, col, sty) => '<g' + (sty || '') + '><circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="' + col + '" fill-opacity=".22" stroke="' + col + '" stroke-width="2"/><path d="M' + P(cx - r * .62) + ' ' + P(cy - r * .3) + 'a' + P(r * .7) + ' ' + P(r * .7) + ' 0 0 1 ' + P(r * .42) + ' ' + P(-r * .42) + '" stroke="#fff" stroke-width="2.6" fill="none" stroke-linecap="round" stroke-opacity=".9"/></g>';
  /* ================= 场景表：按资产名匹配，写明标题、步骤字幕与画面 ================= */
  const mk = (T, dark, steps, fn, o) => { const s = S(T, dark); return Object.assign({ T, dark: !!dark, steps, dyn: 1, inner: stage(fn(s), dark, o && o.noGround) }, o); };
  const SC = [];
  const sc = (re, ti, fn) => SC.push([re, ti, fn]);
  const SY = GY - Math.round(45 * HS);                       // 肩高
  const G1 = 'rotate(-58deg) scaleY(.72)', G2 = 'rotate(-50deg) scaleY(.72)', JAB = 'rotate(-90deg) scaleY(1.45)';
  const R0 = 'translateX(0px) rotate(0deg)';
  const flinch = a => tf('0,' + a + ':rotate(0deg)|' + (a + 6) + ':rotate(8deg)|' + (a + 20) + ',100:rotate(0deg)');
  const dummy = (s, x, a, o) => s.gmon(x, Object.assign({ tag: '目标', body: a == null ? '' : s.an(flinch(a)) }, o));
  // 剑 / 锤尖划过的弧线（手臂角 d1→d2，perp 为道具长度）
  const tipAt = (x, deg, perp) => { const r = deg * Math.PI / 180; return [P(x + HS * (-21 * Math.sin(r) + perp * Math.cos(r))), P(SY + HS * (21 * Math.cos(r) + perp * Math.sin(r)))]; };
  const arcOf = (x, d1, d2, perp) => { const a = tipAt(x, d1, perp || 38), b = tipAt(x, d2, perp || 38), R = P(HS * Math.hypot(21, perp || 38)); return 'M' + a[0] + ' ' + a[1] + 'A' + R + ' ' + R + ' 0 ' + (Math.abs(d2 - d1) > 180 ? 1 : 0) + ' ' + (d2 > d1 ? 1 : 0) + ' ' + b[0] + ' ' + b[1]; };
  const CY = '#4FE3FF', GD = '#FFC93C';

  /* ---------- 武器 · 角色动画 ---------- */
  sc(/PunchCombo_01$/, '第 1 拳 · 左拳', c => mk(2.8, 0, [[0, '抱架预备'], [30, '左拳直出'], [55, '收拳回防']], s =>
    dummy(s, 152, 40) + s.hero(84, { holdF: PR.glove, holdB: PR.glove, armF: st(G2),
      armB: s.an(tf('0,28:' + G1 + '|40,52:' + JAB + '|70,100:' + G1)),
      body: s.an(tf('0,28:' + R0 + '|40,52:translateX(7px) rotate(5deg)|70,100:' + R0)) }) +
    s.burst(128, SY, GD, 40, 58, { n: 6, d: 13, shape: 'star' }) + s.show(30, 62, lab(108, SY - 30, '左拳', { to: [118, SY - 6] }))));
  sc(/PunchCombo_02$/, '第 2 拳 · 右拳', c => mk(2.8, 0, [[0, '接第 1 拳'], [30, '右拳直出'], [55, '收拳回防']], s =>
    dummy(s, 152, 40) + s.hero(84, { holdF: PR.glove, holdB: PR.glove, armB: st(G1),
      armF: s.an(tf('0,28:' + G2 + '|40,52:' + JAB + '|70,100:' + G2)),
      body: s.an(tf('0,28:' + R0 + '|40,52:translateX(7px) rotate(5deg)|70,100:' + R0)) }) +
    s.burst(128, SY, GD, 40, 58, { n: 6, d: 13, shape: 'star' }) + s.show(30, 62, lab(108, SY - 30, '右拳', { to: [118, SY - 6] }))));
  sc(/PunchCombo_03$/, '第 3 拳 · 重击', c => mk(3.6, 0, [[0, '后拉蓄力（半拍）'], [38, '重拳砸出'], [50, '放大拳头飞出'], [78, '收势']], s =>
    s.gmon(170, { tag: '目标', pos: s.an(tf('0,60:translateX(0px)|72,92:translateX(24px)|100:translateX(0px)')) }) +
    s.hero(78, { holdF: PR.glove, holdB: PR.glove, armB: st(G1),
      armF: s.an(tf('0,6:' + G2 + '|28,36:rotate(38deg) scaleY(.95)|46,64:rotate(-90deg) scaleY(1.6)|84,100:' + G2)),
      body: s.an(tf('0,6:' + R0 + '|28,36:translateX(-5px) rotate(-10deg)|46,64:translateX(12px) rotate(9deg)|84,100:' + R0)) }) +
    s.proj(118, SY, 152, SY, 48, 62, '<g' + s.an(tf('0,48:scale(.5)|62,100:scale(1.7)')) + '><circle r="9" fill="#E0483C" fill-opacity=".55" stroke="' + GD + '" stroke-width="2" stroke-dasharray="3 2"/></g>') +
    s.burst(156, SY, GD, 60, 78, { n: 8, d: 18, shape: 'star' }) + s.show(48, 78, lab(140, SY - 32, '放大拳头（特效另出）', { col: '#B08A4A' }))));
  sc(/^AM_Char.*PunchCombo$/, '三段连击蒙太奇', c => mk(4.8, 0, [[0, '左拳'], [20, '右拳'], [40, '蓄力重击'], [68, '停手 1s 后重置']], s =>
    s.gmon(160, { tag: '目标', body: s.an(tf('0,8:rotate(0deg)|12:rotate(7deg)|18,26:rotate(0deg)|30:rotate(7deg)|36,52:rotate(0deg)|56:rotate(14deg)|66,100:rotate(0deg)')) }) +
    s.hero(84, { holdF: PR.glove, holdB: PR.glove,
      armB: s.an(tf('0,3:' + G1 + '|9,13:' + JAB + '|20,100:' + G1)),
      armF: s.an(tf('0,20:' + G2 + '|27,31:' + JAB + '|36:' + G2 + '|44,47:rotate(38deg) scaleY(.95)|52,58:rotate(-90deg) scaleY(1.6)|68,100:' + G2)),
      body: s.an(tf('0,3:' + R0 + '|9,13:translateX(6px) rotate(4deg)|20:' + R0 + '|27,31:translateX(6px) rotate(4deg)|36:' + R0 + '|44,47:translateX(-5px) rotate(-10deg)|52,58:translateX(12px) rotate(9deg)|68,100:' + R0)) }) +
    s.show(9, 20, txt(134, SY - 22, '1', { fs: 15, fw: 800, fill: '#E7541E' })) + s.show(27, 38, txt(134, SY - 22, '2', { fs: 15, fw: 800, fill: '#E7541E' })) + s.show(52, 68, txt(136, SY - 24, '3!', { fs: 20, fw: 800, fill: '#E7541E' })) +
    s.burst(132, SY, GD, 9, 18, { n: 5, d: 11, shape: 'star' }) + s.burst(132, SY, GD, 27, 36, { n: 5, d: 11, shape: 'star' }) + s.burst(140, SY, GD, 52, 66, { n: 8, d: 20, shape: 'star' }) +
    s.show(68, 100, lab(120, 22, '停手 1s → 回到第 1 拳', { col: '#8A7C70' }))));

  const swordHero = (s, x, col, armF, body, extra) => s.hero(x, Object.assign({ holdF: PR.sword(col), armB: st('rotate(18deg)'), armF, body }, extra));
  sc(/SwordCombo_01$/, '第 1 刀 · 劈下', c => mk(3, 0, [[0, '举剑'], [34, '第 1 刀劈下'], [58, '收刀（0.6s 内接第 2 刀）']], s =>
    dummy(s, 160, 44) + swordHero(s, 80, CY, s.an(tf('0,6:rotate(-70deg)|26,34:rotate(-165deg)|46,58:rotate(-25deg)|80,100:rotate(-70deg)')), s.an(tf('0,6:rotate(0deg)|26,34:rotate(-5deg)|46,58:rotate(7deg)|80,100:rotate(0deg)'))) +
    s.slash(arcOf(80, -165, -25), CY, 34, 62, 5) + s.burst(138, SY + 4, CY, 46, 62, { n: 6, d: 14 })));
  sc(/SwordCombo_02$/, '第 2 刀 · 反向挥回', c => mk(3, 0, [[0, '接第 1 刀（剑在下）'], [30, '第 2 刀反向挥回'], [58, '收刀']], s =>
    dummy(s, 160, 42) + swordHero(s, 80, CY, s.an(tf('0,22:rotate(-25deg)|42,58:rotate(-150deg)|82,100:rotate(-25deg)')), s.an(tf('0,22:rotate(6deg)|42,58:rotate(-5deg)|82,100:rotate(6deg)'))) +
    s.slash(arcOf(80, -25, -150), CY, 28, 58, 5) + s.burst(138, SY - 8, CY, 36, 52, { n: 6, d: 14 })));
  sc(/SwordCombo_03$/, '第 3 刀 · 放剑气', c => mk(3.8, 0, [[0, '大幅后引蓄力'], [38, '跨步重劈'], [50, '剑气飞出'], [84, '收势']], s =>
    dummy(s, 196, 66, { s: .8 }) + swordHero(s, 66, GD, s.an(tf('0,5:rotate(-70deg)|28,37:rotate(-205deg)|47,66:rotate(-12deg)|88,100:rotate(-70deg)')), s.an(tf('0,5:' + R0 + '|28,37:translateX(-6px) rotate(-12deg)|47,66:translateX(14px) rotate(12deg)|88,100:' + R0))) +
    s.slash(arcOf(80, -205, -12), GD, 37, 60, 7) +
    s.proj(112, SY, 222, SY, 50, 82, '<path d="M-4 -22Q16 0 -4 22Q6 0 -4 -22Z" fill="' + GD + '" fill-opacity=".85"/>') + s.show(50, 84, lab(150, SY - 36, '剑气（特效另出）', { col: '#B08A4A' })) +
    s.show(0, 46, lab(60, 20, '幅度明显大于前两刀', { col: '#8A7C70' }))));
  sc(/^AM_Char.*SwordCombo$/, '三段连击蒙太奇', c => mk(5, 0, [[0, '第 1 刀'], [24, '第 2 刀'], [46, '蓄力放剑气'], [78, '收势']], s => {
    const bean = (x, a) => '<circle cx="' + x + '" cy="26" r="4.5" fill="#8A8494" stroke="' + OUT + '" stroke-width="1.4"/><circle cx="' + x + '" cy="26" r="4.5" fill="' + CY + '" stroke="' + OUT + '" stroke-width="1.4"' + s.an(win(a, 66)) + '/>';
    return dummy(s, 190, 14, { s: .8 }) + bean(72, 14) + bean(86, 36) + s.show(0, 66, txt(112, 29, '蓄能豆', { fs: 8, anchor: 'start' })) +
      swordHero(s, 78, CY, s.an(tf('0,3:rotate(-165deg)|10,22:rotate(-25deg)|32,42:rotate(-150deg)|50,54:rotate(-205deg)|60,74:rotate(-12deg)|90,100:rotate(-165deg)')),
        s.an(tf('0,3:rotate(-5deg)|10,22:rotate(7deg)|32,42:rotate(-5deg)|50,54:translateX(-5px) rotate(-12deg)|60,74:translateX(12px) rotate(12deg)|90,100:rotate(-5deg)'))) +
      s.slash(arcOf(78, -165, -25), CY, 3, 20, 5) + s.slash(arcOf(78, -25, -150), CY, 22, 40, 5) + s.slash(arcOf(90, -205, -12), GD, 54, 72, 7) +
      s.proj(124, SY, 226, SY, 62, 84, '<path d="M-4 -20Q14 0 -4 20Q6 0 -4 -20Z" fill="' + GD + '" fill-opacity=".85"/>');
  }));

  const fireKey = c => c.key === 'r3b' || (c.key !== 'r2b' && /PenHuo/.test(c.n));
  const jetCol = c => fireKey(c) ? ['#FF7A2E', '#FFC93C', '#F04B2E'] : ['#3FA9F5', '#8FD3FF', '#3FA9F5'];
  const jet = (c, x, y, len) => fireKey(c) ? flow(x, y, jetCol(c), { n: 12, len, spread: .5, dur: .6, shape: 'big', r: 3.4 }) : '<rect x="' + x + '" y="' + (y - 3.5) + '" width="' + len + '" height="7" rx="3.5" fill="#3FA9F5" fill-opacity=".8"/>' + flow(x, y, jetCol(c), { n: 8, len, spread: .12, dur: .5, r: 2.2 });
  const sprayHero = (s, c, x, armF, o) => s.hero(x, Object.assign({ holdF: PR.gun(fireKey(c) ? 'fire' : 'water'), armF, armB: o && o.armB || st('rotate(-70deg) scaleY(1.1)') }, o));
  const what = c => fireKey(c) ? '火焰' : '水柱';
  sc(/SprayStart$/, '按住类武器 · 起手', c => mk(2.8, 0, [[0, '枪口朝下待机'], [28, '抬枪起手'], [58, '开始喷射（接循环）']], s => {
    const m = hand(74, -90, 26);
    return sprayHero(s, c, 74, s.an(tf('0,22:rotate(-12deg)|52,100:rotate(-90deg)')), { armB: s.an(tf('0,22:rotate(6deg)|52,100:rotate(-70deg) scaleY(1.1)')) }) + s.show(58, 100, jet(c, m[0], m[1], 96));
  }));
  sc(/SprayLoop$/, '持续喷射 · 循环', c => mk(3.2, 0, [[0, '上半身持枪喷射'], [45, '拖动转向 · 下半身照常移动']], s => {
    const sway = tf('0,100:rotate(-98deg)|50:rotate(-78deg)'), sway2 = tf('0,100:rotate(-8deg)|50:rotate(12deg)');
    return sprayHero(s, c, 70, s.an(sway), Object.assign({ armB: s.an(tf('0,100:rotate(-78deg) scaleY(1.1)|50:rotate(-58deg) scaleY(1.1)')) }, WALK)) +
      at(70, SY, '<g class="aj"' + s.an(sway2) + '>' + jet(c, 41, 0, 100) + '</g>') +
      s.show(45, 100, '<path d="M196 ' + (SY - 26) + 'q10 26 0 52" stroke="#E7541E" stroke-width="1.6" fill="none" stroke-dasharray="4 3"/>' + lab(196, SY - 36, '转向时' + what(c) + '跟着甩'));
  }));
  sc(/SprayEnd$/, '松手收枪', c => mk(2.8, 0, [[0, '喷射中'], [30, '松手 · ' + '喷射中断'], [50, '收枪回待机']], s => {
    const m = hand(74, -90, 26);
    return sprayHero(s, c, 74, s.an(tf('0,48:rotate(-90deg)|78,100:rotate(-12deg)')), { armB: s.an(tf('0,48:rotate(-70deg) scaleY(1.1)|78,100:rotate(6deg)')) }) + s.show(0, 30, jet(c, m[0], m[1], 96));
  }));
  sc(/SprayOverheat$/, '甩枪散热 · 循环', c => mk(2.6, 0, [[0, '枪口朝下，上下甩枪'], [50, fireKey(c) ? '红温 2s 期间循环（时长由程序控制）' : '泄压 1.5s 期间循环（时长由程序控制）']], s => {
    const m = hand(96, -40, 26);
    return sprayHero(s, c, 96, sub('abshk', .36), { armB: st('rotate(8deg)') }) + flow(m[0] + 4, m[1] - 2, fireKey(c) ? '#8D8798' : '#D8E6F2', { n: 7, len: 44, dir: -1.35, spread: .7, dur: 1.2, shape: 'big', r: 3.6 }) +
      lab(170, 40, fireKey(c) ? '龙头冒烟' : '泄压蒸汽', { col: '#8A7C70' });
  }));
  sc(/HammerSlam$/, '举锤捶地', c => mk(3.6, 0, [[0, '双手举锤 0.4s'], [36, '捶地'], [46, '彩虹波纹震开'], [80, '收锤（间隔 1.15s）']], s =>
    s.gmon(176, { pos: s.an(tf('0,50:translateX(0px)|62,90:translateX(14px)|100:translateX(0px)')) }) +
    s.hero(70, { armB: s.an(tf('0,6:rotate(-66deg)|26,35:rotate(-172deg)|43,66:rotate(-52deg) scaleY(1.15)|86,100:rotate(-66deg)')),
      armF: s.an(tf('0,6:rotate(-60deg)|26,35:rotate(-176deg)|43,66:rotate(-48deg) scaleY(1.2)|86,100:rotate(-60deg)')),
      holdF: '<g class="aj"' + s.an(tf('0,6:rotate(-20deg)|26,35:rotate(0deg)|43,66:rotate(72deg)|86,100:rotate(-20deg)')) + '>' + PR.hammer + '</g>',
      body: s.an(tf('0,6:rotate(0deg)|26,35:rotate(-8deg)|43,66:rotate(12deg)|86,100:rotate(0deg)')) }) +
    s.ring(112, GY, ['#F06A47', GD, '#4FC3F7'], 44, 74, { n: 3, rx: 62, ry: 12, w: 2.6 }) + s.show(46, 80, lab(132, GY - 34, '波纹（特效另出）', { col: '#B08A4A' }))));
  sc(/ShotgunFire$/, '单发后坐', c => mk(2.8, 0, [[0, '端枪瞄准'], [30, '开火 · 后坐'], [52, '复位（间隔 0.9s）']], s => {
    const m = hand(70, -90, 26);
    return s.hero(70, { holdF: PR.gun('shot'), armB: st('rotate(-72deg) scaleY(1.1)'), armF: s.an(tf('0,30:rotate(-90deg)|36:rotate(-112deg)|56,100:rotate(-90deg)')),
      body: s.an(tf('0,30:' + R0 + '|36:translateX(-7px) rotate(-8deg)|56,100:' + R0)) }) +
      s.burst(m[0], m[1], '#FFB347', 30, 40, { n: 5, d: 12, dir: 0, spread: 1.4, shape: 'big', r: 2.6 }) + s.burst(m[0], m[1], '#FFE14D', 30, 54, { n: 5, d: 86, dir: 0, spread: .55, r: 2.6 }) +
      s.show(30, 52, arrow(64, 30, 46, 30, '#E7541E') + txt(70, 33, '后坐', { fs: 8.5, fw: 700, fill: '#E7541E', anchor: 'start' }));
  }));

  /* ---------- 功能战利品 · 角色动画 ---------- */
  sc(/BlowBubble$/, '举棒吹泡泡', c => mk(3.4, 0, [[0, '举起泡泡棒'], [28, '对着吹气'], [48, '泡泡飞向目标']], s =>
    s.hero(196, { tint: 'foe', flip: 1, tag: '目标' }) + bubble(196, SY - 4, 32, '#F7A0D8', s.an(fade(74, 82, 96, 100))) +
    s.hero(62, { holdF: PR.bubbleWand, armF: s.an(tf('0,6:rotate(-20deg)|24,84:rotate(-125deg) scaleY(.8)|96,100:rotate(-20deg)')), head: s.an(tf('0,26:rotate(0deg)|32,46:rotate(8deg)|60,100:rotate(0deg)')) }) +
    [0, 1, 2].map(i => s.proj(92, SY - 16, 170 + i * 8, SY - 14 + i * 7, 46 + i * 4, 70 + i * 4, '<circle r="' + (5 + i) + '" fill="#CDEBFF" fill-opacity=".45" stroke="#7CC4F2" stroke-width="1.4"/>')).join('')));
  sc(/BubbleStruggle$/, '困在泡泡里挣扎 · 循环', c => mk(2.4, 0, [[0, '手舞足蹈（要好笑，不要憋屈）'], [50, '困 3s · 连点 8 次可提前破泡']], s =>
    bubble(120, 72, 46, '#F7A0D8', sub('abwob', 1.2)) +
    s.hero(120, { y: 112, tag: false, armF: sub('abflail', .42), armB: sub('abflail', .42, -.21), legF: sub('abw1', .42), legB: sub('abw2', .42), body: sub('abtilt', .84) }) +
    txt(58, 40, '!', { fs: 15, fw: 800, fill: '#E7541E' }) + txt(182, 46, '!', { fs: 15, fw: 800, fill: '#E7541E' })));
  sc(/BubbleFloat$/, '保护泡泡里飘行 · 循环', c => mk(4, 0, [[0, '队友在泡泡里飘行（6s）'], [50, '摇杆控制飘行方向']], s =>
    s.move('0,100:translate(-34px,0px)|25:translate(0px,-9px)|50:translate(34px,0px)|75:translate(0px,7px)', bubble(120, 68, 44, '#7DD9A0') +
      hero(120, { tint: 'mate', y: 104, tag: false, armF: st('rotate(-60deg)'), armB: st('rotate(50deg)'), legF: st('rotate(-18deg)'), legB: st('rotate(22deg)'), body: sub('abtilt', 2) })) +
    arrow(40, 138, 22, 138, '#9A8A79') + arrow(200, 138, 218, 138, '#9A8A79') + txt(120, 141, '摇杆控制方向', { fs: 8 })));
  sc(/ThrowItem$/, '向前抛出', c => mk(3.2, 0, [[0, '后引'], [30, '向前抛出'], [44, '沿抛物线飞向落点']], s =>
    s.hero(58, { holdF: s.show(0, 40, PR.block), armB: st('rotate(20deg)'), armF: s.an(tf('0,5:rotate(-30deg)|24,31:rotate(-205deg)|41,70:rotate(-72deg)|92,100:rotate(-30deg)')),
      body: s.an(tf('0,5:rotate(0deg)|24,31:rotate(-10deg)|41,70:rotate(8deg)|92,100:rotate(0deg)')) }) +
    '<path d="M82 ' + (SY - 6) + 'Q140 4 196 ' + (GY - 8) + '" fill="none" stroke="#C9B89F" stroke-width="1.4" stroke-dasharray="4 4"/>' +
    s.proj(82, SY - 6, 196, GY - 8, 40, 72, PR.block, { arc: 46, stay: 96 }) + lab(196, GY - 26, '落点', { col: '#8A7C70' })));
  const copterHero = (s, x, o) => s.hero(x, Object.assign({ tag: false, onHead: PR.copter(1), armF: st('rotate(-24deg)'), armB: st('rotate(24deg)'), legF: sub('abw1', .44), legB: sub('abw2', .44) }, o));
  sc(/CopterStart$/, '按到头上起飞', c => mk(3.2, 0, [[0, '拿起竹蜻蜓'], [26, '按到头上'], [50, '0.3s 起飞离地']], s =>
    '<ellipse cx="120" cy="' + (GY + 4) + '" rx="16" ry="3" fill="#D9CAB0"/>' +
    s.hero(120, { tag: false, pos: s.an(tf('0,52:translateY(0px)|76,100:translateY(-40px)')),
      armF: s.an(tf('0,8:rotate(-14deg)|30,46:rotate(-176deg) scaleY(.72)|62,100:rotate(-24deg)')), armB: st('rotate(20deg)'),
      holdF: s.show(0, 40, '<g class="aj"' + s.an(tf('0,8:rotate(14deg)|30,100:rotate(176deg)')) + '>' + at(-1.5, 22, PR.copter(0)) + '</g>'), onHead: s.show(40, 100, PR.copter(1)),
      legF: s.an(tf('0,56:rotate(0deg)|66:rotate(-22deg)|76:rotate(18deg)|86:rotate(-22deg)|100:rotate(18deg)')), legB: s.an(tf('0,56:rotate(0deg)|66:rotate(22deg)|76:rotate(-18deg)|86:rotate(22deg)|100:rotate(-18deg)')) }) +
    s.show(52, 100, arrow(160, GY - 8, 160, GY - 44, '#E7541E') + txt(166, GY - 24, '离地', { fs: 8.5, fw: 700, fill: '#E7541E', anchor: 'start' }))));
  sc(/CopterFly$/, '悬空蹬腿 · 循环', c => mk(2.6, 0, [[0, '悬空蹬腿'], [50, '三个角色各自的蹬腿姿势']], s =>
    '<ellipse cx="110" cy="' + (GY + 4) + '" rx="16" ry="3" fill="#D9CAB0"/>' + s.move('0,100:translateY(0px)|50:translateY(-5px)', copterHero(s, 110, { y: GY - 38 })) + vdim(160, GY - 38, GY, '离地 2.5m')));
  sc(/CopterLand$/, '缓缓降落', c => mk(3.4, 0, [[0, '时间到 / 主动结束'], [22, '缓缓下降'], [70, '落地站稳']], s =>
    '<ellipse cx="120" cy="' + (GY + 4) + '" rx="16" ry="3" fill="#D9CAB0"/>' +
    s.hero(120, { tag: false, y: GY, pos: s.an(tf('0,20:translateY(-44px)|68,100:translateY(0px)')), onHead: PR.copter(1), armF: st('rotate(-24deg)'), armB: st('rotate(24deg)'),
      legF: s.an(tf('0:rotate(-20deg)|12:rotate(18deg)|24:rotate(-20deg)|36:rotate(18deg)|48:rotate(-14deg)|60:rotate(8deg)|70,100:rotate(0deg)')), legB: s.an(tf('0:rotate(20deg)|12:rotate(-18deg)|24:rotate(20deg)|36:rotate(-18deg)|48:rotate(14deg)|60:rotate(-8deg)|70,100:rotate(0deg)')) }) +
    s.show(22, 70, arrow(160, GY - 44, 160, GY - 8, '#E7541E'))));
  sc(/CopterFall$/, '受击掉落', c => mk(3.6, 0, [[0, '飞行中'], [14, '受击'], [28, '「啪嗒」掉下来'], [46, '落地硬直 1s']], s =>
    '<ellipse cx="120" cy="' + (GY + 4) + '" rx="16" ry="3" fill="#D9CAB0"/>' +
    s.hero(120, { tag: false, pos: s.an(K('0%,26%{transform:translateY(-44px);animation-timing-function:ease-in}44%,100%{transform:translateY(0px)}')), body: s.an(tf('0,26:rotate(0deg)|44,84:translateX(26px) rotate(-90deg)|96,100:rotate(0deg)')),
      onHead: s.show(0, 26, PR.copter(1)), armF: s.an(tf('0,14:rotate(-24deg)|22,84:rotate(-150deg)|96,100:rotate(-24deg)')), armB: st('rotate(24deg)') }) +
    s.burst(140, GY - 76, '#E7541E', 14, 28, { n: 7, d: 16, shape: 'star' }) + s.show(46, 86, orbit(98, GY - 30))));
  sc(/WandWave$/, '挥棒', c => mk(3, 0, [[0, '举棒'], [30, '向前挥下 0.4s'], [46, '星光光束射出']], s =>
    s.hero(64, { holdF: PR.wand, armB: st('rotate(16deg)'), armF: s.an(tf('0,6:rotate(-60deg)|24,31:rotate(-165deg)|42,82:rotate(-78deg)|96,100:rotate(-60deg)')) }) +
    s.slash(arcOf(64, -165, -78, 30), GD, 31, 50, 3) + s.beam(98, SY - 22, 124, 5, GD, 46, 84, { op: .8 }) + s.burst(100, SY - 22, GD, 46, 70, { n: 6, d: 60, dir: 0, spread: .5, shape: 'star' }) +
    s.show(46, 84, lab(160, SY - 40, '光束（特效另出）', { col: '#B08A4A' }))));
  sc(/Flatten$/, '被踩成纸片', c => mk(3.6, 0, [[0, '缩小状态'], [20, '被踩到'], [34, '变成纸片 1s'], [72, '弹开恢复']], s =>
    s.hero(110, { s: .42, tag: '缩小的主角', body: s.an(tf('0,30:scale(1,1)|34,70:scale(1.7,.07)|78:scale(.8,1.25) translateY(-14px)|88,100:scale(1,1)')) }) +
    s.move('0,16:translateY(-150px)|32,60:translateY(0px)|76,100:translateY(-150px)', '<path d="M92 ' + (GY - 120) + 'V' + (GY - 16) + 'H142Q150 ' + (GY - 16) + ' 150 ' + (GY - 6) + 'V' + (GY - 3) + 'H84V' + (GY - 120) + 'Z" fill="#FFD9D0" stroke="#A8402F" stroke-width="2" stroke-linejoin="round"/>' + txt(118, GY - 40, '对手的脚', { fs: 8, fill: '#A8402F' }))));
  const dialArm = sub('abdial', .5);
  sc(/PhoneDial$/, '拨号', c => mk(3, 0, [[0, '举起座机'], [26, '拨号 0.4s'], [62, '拨出 · 等待接听']], s =>
    s.hero(96, { armB: st('rotate(-82deg)'), holdB: '<g transform="rotate(90)">' + at(0, 2, phone({ dial: lin('abspin', 1) }), .62) + '</g>', armF: s.an(tf('0,20:rotate(-20deg)|30,60:rotate(-96deg)|80,100:rotate(-20deg)')) }) +
    s.ring(124, SY - 12, '#E7541E', 62, 96, { n: 2, rx: 26, w: 2 }) + s.show(26, 62, lab(150, SY - 34, '手指拨转盘', { to: [124, SY - 8] }))));
  sc(/PhoneDial_Down$/, '倒地拨号求救', c => mk(3.2, 0, [[0, '濒死倒地'], [30, '躺着举起座机拨号'], [66, '红色求救来电发出']], s =>
    s.hero(150, { tag: false, body: st('rotate(-88deg)'), armB: st('rotate(-84deg)'), holdB: '<g transform="rotate(90)">' + at(0, 2, phone({ dial: lin('abspin', 1) }), .62) + '</g>',
      armF: s.an(tf('0,24:rotate(-10deg)|36,64:rotate(-98deg)|84,100:rotate(-10deg)')) }) +
    lab(60, 30, '濒死', { col: '#D9463C' }) + s.ring(108, GY - 46, '#D9463C', 66, 98, { n: 2, rx: 30, w: 2.4 }) + s.show(66, 100, txt(108, GY - 82, 'SOS', { fs: 12, fw: 800, fill: '#D9463C' }))));
  sc(/PhoneSwallow$/, '被电话吞进去', c => mk(3.4, 0, [[0, '摘听筒接听'], [24, '被吸向电话'], [52, '一口吞入'], [72, '消失（接全屏转场）']], s =>
    at(172, GY, phone({ mouth: s.an(tf('0,20:scale(1,.3)|34,60:scale(1.5,2.4)|72,100:scale(1,.3)')), hs: s.an(tf('0,10:translateY(0px)|20,100:translateY(-7px) rotate(-8deg)')) }), 1.5) +
    s.hero(76, { tint: 'mate', tag: '接听的队友', armF: s.an(tf('0,8:rotate(-10deg)|18,100:rotate(-120deg)')),
      pos: s.an(tf('0,24:translate(0px,0px) scale(1)|52:translate(96px,-6px) scale(.55)|66,100:translate(110px,-10px) scale(0)')), body: s.an(tf('0,24:rotate(0deg)|52,100:rotate(28deg)')) }) +
    s.show(24, 60, arrow(104, SY - 6, 140, SY + 4, '#E7541E', 1))));
  sc(/PhoneSpit$/, '被吐出来落地', c => mk(3.4, 0, [[0, '呼叫人的电话听筒鼓起'], [22, '「噗」被吐出'], [56, '落地'], [68, '落地保护 0.5s']], s =>
    at(54, GY, phone({ hs: s.an(tf('0,6:scale(1)|16,22:scale(1.25,1.5) translateY(-3px)|32,100:scale(1)')) }), 1.4) +
    '<path d="M70 ' + (GY - 50) + 'Q120 ' + (GY - 118) + ' 166 ' + (GY - 6) + '" fill="none" stroke="#C9B89F" stroke-width="1.4" stroke-dasharray="4 4"/>' +
    s.hero(166, { tint: 'mate', tag: false, pos: s.an(K('0%,22%{transform:translate(-112px,-52px) scale(0);animation-timing-function:ease-out}40%{transform:translate(-52px,-86px) scale(.8);animation-timing-function:ease-in}56%,100%{transform:translate(0px,0px) scale(1)}')),
      body: s.an(tf('0,22:rotate(-160deg)|56,100:rotate(0deg)')), armF: st('rotate(-40deg)'), armB: st('rotate(40deg)') }) +
    s.puff(64, GY - 50, '#B8B2AA', 22, 44, { n: 4, dy: -14 }) + s.ring(166, GY - 36, '#2A9E86', 68, 98, { n: 2, rx: 24, ry: 40, w: 2.2 }) + s.show(68, 100, lab(200, 40, '落地保护', { col: '#2A9E86' }))));
  sc(/MaskOn$/, '戴上怪物面具', c => mk(3.4, 0, [[0, '举起面具'], [30, '戴到脸上'], [48, '头顶冒 1s 紫烟（预警）']], s =>
    s.hero(120, { armB: st('rotate(16deg)'), holdF: s.show(0, 42, '<g class="aj"' + s.an(tf('0,8:rotate(24deg)|32,100:rotate(142deg)')) + '>' + at(4, 0, PR.mask, .9) + '</g>'), onHead: s.show(42, 100, at(4, -10, PR.mask, .95)),
      armF: s.an(tf('0,8:rotate(-24deg)|32,46:rotate(-142deg) scaleY(.7)|64,100:rotate(-24deg)')) }) +
    s.puff(120, GY - 86, '#9B59D0', 48, 96, { n: 6, dy: -22, r: 5 }) + s.show(48, 100, lab(176, 34, '紫烟（特效另出）', { col: '#B08A4A' }))));
  sc(/EatItem$/, '「啊呜」一口吃掉', c => mk(3, 0, [[0, '举到嘴边'], [30, '一口吃掉 0.6s'], [58, '上半身动作 · 可边走边吃']], s =>
    s.hero(116, Object.assign({ armB: st('rotate(14deg)'), holdF: s.show(0, 42, at(2, 2, PR.drum)), armF: s.an(tf('0,6:rotate(-40deg)|28,50:rotate(-138deg) scaleY(.72)|72,100:rotate(-40deg)')),
      head: s.an(tf('0,30:rotate(0deg)|36:rotate(-10deg)|42:rotate(6deg)|50:rotate(-6deg)|58,100:rotate(0deg)')) }, WALK)) +
    s.burst(134, GY - 60, '#8BC34A', 40, 58, { n: 6, d: 14, shape: 'bit' }) + s.show(30, 58, txt(150, GY - 70, '啊呜', { fs: 11, fw: 800, fill: '#E7541E', anchor: 'start' }))));
  const belly = sty => '<circle cx="0" cy="-36" r="13" fill="#FFF1D6" stroke="' + OUT + '" stroke-width="2.2" vector-effect="non-scaling-stroke"' + (sty || '') + '/>';
  sc(/FatInflate$/, '膨胀成球', c => mk(3.2, 0, [[0, '吃下素鸭腿'], [24, '「咕噜」肚子鼓起'], [48, '膨胀成球 · 体型 1.5 倍']], s =>
    '<ellipse cx="120" cy="' + (GY - 42) + '" rx="40" ry="46" fill="none" stroke="#C9B89F" stroke-width="1.2" stroke-dasharray="4 4"' + s.an(fade(40, 52, 96, 100)) + '/>' +
    s.hero(120, { armF: s.an(tf('0,24:rotate(-12deg)|50,100:rotate(-62deg)')), armB: s.an(tf('0,24:rotate(12deg)|50,100:rotate(62deg)')), onBody: belly(s.an(tf('0,22:scale(.6)|34:scale(1.3)|40:scale(1.1)|52,100:scale(2.1)'))),
      body: s.an(tf('0,22:scale(1)|52,100:scale(1.22)')) }) + s.show(48, 100, lab(184, 36, '×1.5'))));
  sc(/FatDeflate$/, '瘪回原样', c => mk(3.2, 0, [[0, '球形状态（13s 到时）'], [32, '「噗」漏气'], [58, '瘪回原样']], s =>
    s.hero(120, { armF: s.an(tf('0,32:rotate(-62deg)|60,100:rotate(-12deg)')), armB: s.an(tf('0,32:rotate(62deg)|60,100:rotate(12deg)')), onBody: belly(s.an(tf('0,32:scale(2.1)|44:scale(1.4)|60,100:scale(.6)'))),
      body: s.an(tf('0,32:scale(1.22)|60,100:scale(1)')) }) + s.puff(84, GY - 34, '#B8B2AA', 32, 62, { n: 5, dx: -34, dy: -4, r: 4 }) + s.show(32, 58, txt(60, GY - 46, '噗', { fs: 12, fw: 800, fill: '#E7541E' }))));
  sc(/FatBump$/, '肚皮弹开对手', c => mk(3.2, 0, [[0, '顶着肚皮靠近'], [34, '肚皮撞上'], [46, '对手被弹开 1.5m']], s =>
    s.hero(182, { tint: 'foe', flip: 1, tag: false, pos: s.an(tf('0,40:translateX(0px)|58,92:translateX(-46px)|100:translateX(0px)')), body: s.an(tf('0,40:rotate(0deg)|50,70:rotate(-18deg)|84,100:rotate(0deg)')) }) +
    s.hero(84, { tag: false, onBody: belly(st('scale(2.1)')), body: st('scale(1.2)'), armF: st('rotate(-60deg)'), armB: st('rotate(60deg)'), pos: s.an(tf('0,6:translateX(0px)|38,60:translateX(44px)|90,100:translateX(0px)')),
      legF: sub('abw1', .5), legB: sub('abw2', .5) }) +
    s.burst(156, GY - 38, GD, 38, 54, { n: 6, d: 14, shape: 'star' }) + s.show(46, 96, dim(182, 228, 140, '弹开 1.5m'))));
  sc(/CloakOn$/, '披上斗篷', c => mk(3.2, 0, [[0, '甩开斗篷'], [22, '披上 0.3s'], [50, '身影隐去（对怪物不可见）']], s =>
    '<g' + s.an(op('0,52:1|72,92:.22|100:1')) + '>' + s.hero(120, { tag: false, armF: s.an(tf('0,6:rotate(-20deg)|20,32:rotate(-150deg)|46,100:rotate(-20deg)')), armB: s.an(tf('0,6:rotate(20deg)|20,32:rotate(150deg)|46,100:rotate(20deg)')),
      behind: '<path d="M-9 -50Q-26 -30 -22 -4H22Q26 -30 9 -50Z" fill="#6C5B9E" stroke="' + OUT + '" stroke-width="2" stroke-linejoin="round" style="transform-origin:50% 0;animation:' + tf('0,18:scale(.1,.2)|34,100:scale(1,1)') + ' ' + s.T + 's ease-out infinite"/>' }) + '</g>' +
    cap(120, GY + 11, '主角') + s.puff(120, GY - 30, '#B8B2AA', 22, 50, { n: 5, sp: 5, dy: -18 }) + s.show(72, 100, lab(184, 36, '队友仍见半透明身影', { col: '#8A7C70' }))));
  sc(/HeadphoneOn$/, '戴上耳机', c => mk(3, 0, [[0, '举起耳机'], [30, '戴到头上'], [52, '音乐响起']], s =>
    s.hero(120, { armF: s.an(tf('0,8:rotate(-20deg)|30,46:rotate(-158deg) scaleY(.8)|66,100:rotate(-20deg)')), armB: s.an(tf('0,8:rotate(20deg)|30,46:rotate(158deg) scaleY(.8)|66,100:rotate(20deg)')),
      onHead: '<g' + s.an(K('0%,10%{transform:translateY(-22px);opacity:0}30%{transform:translateY(-12px);opacity:1}46%,100%{transform:translateY(0px);opacity:1}')) + '>' + PR.headphone + '</g>', head: s.an(tf('0,52:rotate(0deg)|64:rotate(-7deg)|76:rotate(7deg)|88,100:rotate(0deg)')) }) +
    s.burst(120, GY - 70, '#FF5FA2', 52, 92, { n: 5, d: 30, dir: -1.57, spread: 2.2, shape: 'note' })));
  sc(/BeatRun$/, '踩拍跑 · 4 拍循环', c => mk(2.4, 0, [[0, '拍 1'], [25, '拍 2'], [50, '拍 3'], [75, '拍 4 · 重音冲刺']], s =>
    s.hero(96, { tag: false, onHead: PR.headphone, legF: sub('abw1', .6), legB: sub('abw2', .6), armF: sub('abw2', .6), armB: sub('abw1', .6),
      body: s.an(tf('0,74:rotate(6deg)|80,92:rotate(18deg)|100:rotate(6deg)')), pos: s.an(tf('0,74:translateX(0px)|82,92:translateX(34px)|100:translateX(0px)')) }) +
    s.show(76, 96, [0, 1, 2].map(i => '<path d="M' + (60 + i * 5) + ' ' + (GY - 62 + i * 18) + 'h-30" stroke="#FF5FA2" stroke-width="2" stroke-linecap="round"/>').join('')) +
    [0, 1, 2, 3].map(i => '<circle cx="' + (84 + i * 24) + '" cy="139" r="' + (i === 3 ? 6 : 4.5) + '" fill="#E3D6C0"/><circle cx="' + (84 + i * 24) + '" cy="139" r="' + (i === 3 ? 6 : 4.5) + '" fill="' + (i === 3 ? '#FF5FA2' : '#E7A21E') + '"' + s.an(win(i * 25, i * 25 + 24)) + '/>').join('') +
    txt(60, 142, 'BPM 120', { fs: 8 })));
  sc(/HeadphoneOff$/, '耳机滑到脖子', c => mk(3, 0, [[0, '戴着耳机'], [16, '受击'], [32, '耳机滑到脖子上']], s =>
    s.hero(120, { onHead: '<g' + s.an(tf('0,30:translateY(0px) rotate(0deg)|48,90:translate(2px,17px) rotate(8deg)|100:translateY(0px) rotate(0deg)')) + '>' + PR.headphone + '</g>',
      body: s.an(tf('0,16:rotate(0deg)|24:rotate(-10deg)|40,100:rotate(0deg)')), head: s.an(tf('0,16:rotate(0deg)|22:rotate(-12deg)|30:rotate(8deg)|40,100:rotate(0deg)')) }) +
    s.burst(142, GY - 56, '#E7541E', 16, 32, { n: 7, d: 16, shape: 'star' })));
  sc(/DrinkCan$/, '开罐喝一口', c => mk(3.2, 0, [[0, '拉开拉环'], [30, '仰头喝一口'], [64, '放下 · 全程 0.8s']], s =>
    s.hero(118, { holdF: '<g class="aj"' + s.an(tf('0,26:rotate(78deg)|42,60:rotate(108deg)|80,100:rotate(78deg)')) + '>' + at(0, -2, PR.can) + '</g>', armF: s.an(tf('0,26:rotate(-78deg) scaleY(.8)|42,60:rotate(-142deg) scaleY(.7)|80,100:rotate(-78deg) scaleY(.8)')),
      armB: s.an(tf('0,4:rotate(10deg)|12,22:rotate(-92deg) scaleY(.85)|32,100:rotate(10deg)')), head: s.an(tf('0,30:rotate(0deg)|42,60:rotate(-24deg)|76,100:rotate(0deg)')) }) +
    s.puff(138, GY - 52, '#D8E6F2', 12, 30, { n: 3, dy: -12, r: 2.5, sp: 3 }) + s.show(10, 30, txt(152, GY - 56, '嗤咔', { fs: 10, fw: 800, fill: '#E7541E', anchor: 'start' }))));
  /* ---------- 道具自身动画 ---------- */
  const CARGO = '<rect x="-8" y="-9" width="16" height="9" rx="1.5" fill="#C98B4A" stroke="' + OUT + '" stroke-width="1.4"/><path d="M-8 -5H8M0 -9V0" stroke="' + OUT + '" stroke-width="1" stroke-opacity=".5"/>';
  sc(/ZhiShengJi001_RotorLoop$/, '旋翼旋转 · 循环', c => mk(2, 0, [[0, '主旋翼旋转'], [50, '尾桨同步旋转']], s =>
    '<ellipse cx="124" cy="128" rx="50" ry="5" fill="#E6DAC4"/>' + s.move('0,100:translateY(0px)|50:translateY(-4px)', at(132, GY - 18, heli(), 1.7)) +
    lab(204, 18, '主旋翼', { to: [176, 40] }) + lab(30, 36, '尾桨', { to: [56, 60] })));
  sc(/ZhiShengJi001_Land$/, '空降到队友身边', c => mk(4, 0, [[0, '从天而降'], [45, '减速悬停'], [68, '停在队友身边 · 全程 4s']], s =>
    s.hero(186, { tint: 'mate', flip: 1 }) + '<ellipse cx="96" cy="' + (GY + 4) + '" rx="32" ry="4" fill="#D9CAB0"' + s.an(tf('0:scale(.3)|68,100:scale(1)')) + '/>' +
    s.move('0:translateY(-124px)|45:translateY(-24px)|68,100:translateY(0px)', at(96, GY, heli({ under: CARGO }), 1.15)) + s.puff(96, GY, '#C9B89F', 60, 92, { n: 6, sp: 9, dy: -10, r: 4 })));
  sc(/ZhiShengJi001_DoorOpen$/, '舱门打开', c => mk(3, 0, [[0, '舱门关闭'], [28, '舱门滑开 1s'], [62, '露出货舱（对应队友的开舱交互）']], s =>
    '<ellipse cx="124" cy="128" rx="50" ry="5" fill="#E6DAC4"/>' + at(128, GY - 4, heli({ rotor: st('scaleX(1)'), tail: '', cargo: '<rect x="-9" y="-27" width="12" height="13" rx="1.5" fill="#5A4636"/><rect x="-7" y="-22" width="8" height="7" rx="1" fill="#C98B4A" stroke="' + OUT + '" stroke-width="1"/>', door: s.an(tf('0,26:translateX(0px)|60,92:translateX(-15px)|100:translateX(0px)')) }), 1.9) +
    lab(196, 24, '舱门', { to: [124, GY - 44] })));
  sc(/LaoShiDianHua001_Dial$/, '拨盘旋转', c => mk(2.6, 0, [[0, '手指拨动'], [18, '拨盘转动 0.4s'], [56, '回弹归位']], s =>
    at(120, GY, phone({ dial: s.an(tf('0,16:rotate(0deg)|52:rotate(250deg)|80,100:rotate(0deg)')) }), 2.2) + lab(200, 46, '拨盘', { to: [136, GY - 36] })));
  sc(/^Anim_Prop_LaoShiDianHua001_Ring$/, '响铃震动 · 循环', c => mk(2, 0, [[0, '机身震动'], [50, '听筒弹起']], s =>
    '<g' + sub('abjit', .12) + '>' + at(120, GY, phone({ hs: s.an(tf('0,40:translateY(0px) rotate(0deg)|55:translateY(-9px) rotate(-7deg)|70:translateY(0px) rotate(0deg)|82:translateY(-6px) rotate(6deg)|94,100:translateY(0px) rotate(0deg)')) }), 2.2) + '</g>' +
    s.ring(120, GY - 44, '#E7541E', 0, 60, { n: 2, rx: 84, ry: 52, w: 2 }) + lab(204, 22, '听筒', { to: [164, GY - 72] })));
  sc(/^Anim_Prop_LaoShiDianHua001_Swallow$/, '张嘴吞人', c => mk(3.6, 0, [[0, '张嘴'], [22, '伸出舌头卷住队友'], [52, '一口吞下'], [76, '闭嘴']], s =>
    at(156, GY, phone({ mouth: s.an(tf('0,6:scale(1,.3)|20,62:scale(1.5,2.6)|76,100:scale(1,.3)')),
      tongue: '<path d="M-6 -5H-60" fill="none" stroke="#F06A8A" stroke-width="5" stroke-linecap="round" pathLength="100" stroke-dasharray="100"' + s.an(K('0%,22%{stroke-dashoffset:100}40%{stroke-dashoffset:0}60%,100%{stroke-dashoffset:100}')) + '/>' }), 2) +
    s.hero(38, { tint: 'mate', s: .6, pos: s.an(tf('0,40:translate(0px,0px) scale(1)|60,100:translate(170px,-14px) scale(0)')), body: s.an(tf('0,40:rotate(0deg)|60,100:rotate(40deg)')) })));
  sc(/^Anim_Prop_LaoShiDianHua001_Spit$/, '听筒吐出队友', c => mk(3.4, 0, [[0, '听筒鼓起'], [26, '「噗」吐出队友'], [62, '队友落地']], s =>
    at(70, GY, phone({ hs: s.an(tf('0,4:scale(1)|16,26:scale(1.2,1.7) translateY(-3px)|40,100:scale(1)')) }), 2) +
    s.hero(190, { tint: 'mate', s: .6, pos: s.an(K('0%,26%{transform:translate(-160px,-110px) scale(0);animation-timing-function:ease-out}44%{transform:translate(-80px,-160px) scale(.8);animation-timing-function:ease-in}62%,100%{transform:translate(0px,0px) scale(1)}')), body: s.an(tf('0,26:rotate(-200deg)|62,100:rotate(0deg)')) }) +
    s.puff(98, GY - 66, '#B8B2AA', 26, 50, { n: 5, dy: -14, dx: 10 }) + s.show(26, 50, txt(126, 28, '噗', { fs: 14, fw: 800, fill: '#E7541E' }))));

  /* ---------- 怪物受击动画 ---------- */
  sc(/^Anim_Mons_BaoBaoXiong_BurnRun$/, '着火后边跑边拍火 · 循环', c => mk(2.4, 0, [[0, '边跑'], [50, '边拍身上的火']], s =>
    s.mon(120, { kind: 'bear', s: 1.1, pos: s.an(tf('0,100:translateX(-30px)|50:translateX(30px)')), body: sub('abtilt', .4), armF: sub('abpat', .3), on: flames(-2, -56, 26, 20, 4) + flames(-12, -26, 14, 14, 3) }) + lab(200, 26, '火焰（特效另出）', { col: '#B08A4A' })));
  sc(/^Anim_Mons_YaoYaoChe_ShortCircuit$/, '短路停摆抽搐 · 循环', c => mk(2.4, 0, [[0, '原地停摆'], [50, '抽搐']], s =>
    s.mon(120, { kind: 'car', s: 1.5, body: sub('abjit', .1), light: sub('abblink', .22) }) + zaps(120, GY - 76, 3) + lab(196, 26, '电火花（特效另出）', { col: '#B08A4A' })));
  const SCAT = [[18, 55, 120], [-4, 38, 86], [-22, 34, -70], [24, 36, 80], [-16, 12, -84], [20, 12, 78]];
  const scatter = (s, a, b, rev) => i => { const v = SCAT[i]; return ' style="--dx:' + v[0] + 'px;--dy:' + v[1] + 'px;--r:' + v[2] + 'deg;animation:' + K(rev ? '0%,' + a + '%{transform:translate(var(--dx),var(--dy)) rotate(var(--r))}' + b + '%,100%{transform:translate(0px,0px) rotate(0deg)}' : '0%,' + a + '%{transform:translate(0px,0px) rotate(0deg)}' + b + '%,100%{transform:translate(var(--dx),var(--dy)) rotate(var(--r))}') + ' ' + s.T + 's ' + (rev ? 'ease-out' : 'ease-in') + ' infinite"'; };
  sc(/^Anim_Mons_MoTeGuai_Break$/, '散架倒地', c => mk(3, 0, [[0, '被钝击'], [22, '手脚散落'], [58, '散成一堆倒地']], s =>
    s.mon(126, { kind: 'man', s: 1.25, part: scatter(s, 22, 56) }) + s.burst(104, GY - 50, '#E7541E', 10, 28, { n: 7, d: 16, shape: 'star' })));
  sc(/^Anim_Mons_MoTeGuai_Reassemble$/, '拼回站起', c => mk(3.4, 0, [[0, '零件散在地上'], [26, '逐件飞回拼合'], [70, '站起（拼好之前不能动）']], s =>
    s.mon(126, { kind: 'man', s: 1.25, part: scatter(s, 24, 68, 1) }) + s.show(0, 70, lab(200, 30, '拼好前不能动', { col: '#8A7C70' }))));

  /* ---------- 武器 · 特效（深色舞台：灰色剪影是参照，亮色部分才是这一项要做的） ---------- */
  const HL = { col: GD, fg: '#2A2632' };
  const hl = (x, y, t, to) => lab(x, y, t, to ? Object.assign({ to }, HL) : HL);
  sc(/CaiDao001_Trail$/, '刀光拖尾', c => mk(2.6, 1, [[0, '挥刀'], [34, '刀光拖尾（克制，不抢高阶风头）'], [62, '消散']], s =>
    s.ghost(96, { holdF: PR.knife, armB: st('rotate(18deg)'), armF: s.an(tf('0,6:rotate(-70deg)|26,34:rotate(-160deg)|46,60:rotate(-25deg)|84,100:rotate(-70deg)')) }) +
    s.slash(arcOf(96, -160, -25, 28), '#EDE7DA', 34, 64, 3.2) + s.show(34, 66, hl(176, 36, '刀光', [124, SY - 22]))));
  sc(/DanGong001_Trail$/, '石子弹道拖尾', c => mk(2.6, 1, [[0, '拉弓发射'], [18, '石子带拖尾飞行'], [66, '到达射程 10m']], s => {
    const m = hand(34, -90, 14);
    return s.ghost(34, { holdF: PR.sling, armF: st('rotate(-90deg)'), armB: s.an(tf('0,6:rotate(-80deg) scaleY(.7)|14:rotate(-80deg) scaleY(.4)|22,100:rotate(-80deg) scaleY(.7)')) }) + s.gmon(214, { s: .8, tag: false }) +
      s.proj(m[0], m[1], 198, m[1], 18, 66, '<rect x="-36" y="-1.6" width="36" height="3.2" rx="1.6" fill="' + GD + '" fill-opacity=".6"/><circle r="3.6" fill="#EDE7DA"/>') + s.dim(m[0], 198, 139, '射程 10m') + s.show(18, 66, hl(120, m[1] - 22, '拖尾'));
  }));
  sc(/DanGong001_Hit$/, '石子命中', c => mk(2.2, 1, [[0, '石子飞来'], [36, '命中爆点']], s =>
    s.gmon(150, { body: s.an(flinch(36)) }) + s.proj(20, SY, 128, SY, 6, 36, '<circle r="3.6" fill="#EDE7DA"/>') + s.ring(130, SY, '#EDE7DA', 36, 60, { rx: 16, w: 2 }) + s.burst(130, SY, ['#EDE7DA', GD], 36, 64, { n: 8, d: 18, shape: 'bit' })));
  const punchGhost = (s, x, heavy) => s.ghost(x, { holdF: PR.glove, holdB: PR.glove, armB: st(G1),
    armF: s.an(heavy ? tf('0,6:' + G2 + '|26,34:rotate(38deg) scaleY(.95)|44,62:rotate(-90deg) scaleY(1.6)|84,100:' + G2) : tf('0,24:' + G2 + '|36,50:' + JAB + '|70,100:' + G2)),
    body: s.an(heavy ? tf('0,6:' + R0 + '|26,34:translateX(-5px) rotate(-10deg)|44,62:translateX(12px) rotate(9deg)|84,100:' + R0) : tf('0,24:' + R0 + '|36,50:translateX(7px) rotate(5deg)|70,100:' + R0)) });
  sc(/QuanJiShouTao001_Wind$/, '拳风', c => mk(2.6, 1, [[0, '出拳'], [34, '拳风（第 1、2 拳各一次）'], [62, '消散']], s =>
    punchGhost(s, 70) + [0, 1, 2].map(i => s.proj(108 + i * 3, SY, 150 + i * 10, SY, 34 + i * 3, 58 + i * 3, '<path d="M0 ' + (-10 - i * 3) + 'q' + (9 + i * 2) + ' ' + (10 + i * 3) + ' 0 ' + (20 + i * 6) + '" fill="none" stroke="#EDE7DA" stroke-width="' + P(3 - i * .6) + '" stroke-linecap="round"/>')).join('') +
    s.show(34, 62, hl(184, 34, '拳风', [146, SY - 10]))));
  sc(/QuanJiShouTao001_BigFist$/, '放大拳头砸出', c => mk(3.2, 1, [[0, '第 3 拳蓄力'], [42, '放大的拳头砸出去'], [64, '命中']], s =>
    s.gmon(196, { pos: s.an(tf('0,64:translateX(0px)|76,92:translateX(18px)|100:translateX(0px)')) }) + punchGhost(s, 56, 1) +
    s.proj(98, SY, 160, SY, 44, 64, '<g' + s.an(tf('0,44:scale(.5)|64,100:scale(2.6)')) + '>' + PR.glove + '</g>', { stay: 70 }) + s.burst(178, SY, GD, 64, 82, { n: 9, d: 22, shape: 'star' }) +
    s.show(42, 74, hl(132, 24, '放大拳头'))));
  sc(/QuanJiShouTao001_Shock$/, '重击命中冲击圈', c => mk(2.8, 1, [[0, '重击命中'], [22, '冲击圈扩散'], [40, '配合击退 3m']], s =>
    s.gmon(96, { tag: false, pos: s.an(tf('0,24:translateX(0px)|52,90:translateX(84px)|100:translateX(0px)')) }) + s.ring(84, SY + 6, [GD, '#fff'], 20, 52, { n: 2, rx: 36, w: 3.2 }) + s.burst(84, SY + 6, GD, 20, 44, { n: 8, d: 26, shape: 'star' }) + s.dim(96, 180, 139, '击退 3m')));
  const bigGun = (x, y) => '<rect x="' + (x + 8) + '" y="' + (y + 16) + '" width="16" height="28" rx="4" fill="#D98A2B" stroke="' + OUT + '" stroke-width="2"/><rect x="' + x + '" y="' + (y - 20) + '" width="64" height="40" rx="8" fill="#F2A03A" stroke="' + OUT + '" stroke-width="2"/>' + [-13, 0, 13].map(dy => '<rect x="' + (x + 62) + '" y="' + (y + dy - 5) + '" width="30" height="10" rx="3" fill="#B7B1C2" stroke="' + OUT + '" stroke-width="1.6"/>').join('');
  sc(/SanTouRuanDanQiang001_Muzzle$/, '三口同时喷焰', c => mk(2.2, 1, [[0, '扣扳机'], [30, '三个枪口同时喷焰'], [58, '熄灭']], s =>
    bigGun(26, 70) + [-13, 0, 13].map(dy => s.cone(120, 70 + dy, 46, 9, '#FFB347', 30, 58, { op: .9, grow: .25 }) + s.cone(120, 70 + dy, 24, 5, '#FFF3B0', 30, 54, { op: .95, grow: .25 })).join('') +
    s.show(30, 60, hl(198, 26, '枪口焰 ×3')), { noGround: 1 }));
  sc(/SanTouRuanDanQiang001_Spread$/, '5 颗弹丸锥形扇面', c => mk(2.6, 1, [[0, '开火'], [16, '5 颗弹丸成扇面散开'], [64, '到达射程 5m']], s => {
    const m = hand(34, -90, 26);
    return s.ghost(34, { holdF: PR.gun('shot'), armF: st('rotate(-90deg)'), armB: st('rotate(-72deg) scaleY(1.1)') }) +
      '<path d="M' + m[0] + ' ' + m[1] + 'L196 ' + (m[1] - 40) + 'M' + m[0] + ' ' + m[1] + 'L196 ' + (m[1] + 40) + '" stroke="#6C6582" stroke-width="1.2" stroke-dasharray="4 4" fill="none"/>' +
      [-2, -1, 0, 1, 2].map(i => s.proj(m[0], m[1], 196, m[1] + i * 17, 16, 64, '<rect x="-12" y="-1.4" width="12" height="2.8" rx="1.4" fill="#FFE14D" fill-opacity=".5"/><circle r="3.4" fill="#FFE14D"/>')).join('') + s.dim(m[0], 196, 139, '射程 5m');
  }));
  sc(/SanTouRuanDanQiang001_Hit$/, '弹丸命中', c => mk(2.8, 1, [[0, '弹丸命中'], [26, '2m 内命中更重'], [44, '带击退 1m']], s =>
    s.gmon(110, { tag: false, pos: s.an(tf('0,30:translateX(0px)|52,90:translateX(40px)|100:translateX(0px)')) }) + [-1, 0, 1].map(i => s.proj(20, SY + i * 10, 92, SY + i * 8, 8, 26, '<circle r="3.2" fill="#FFE14D"/>')).join('') +
    s.burst(94, SY, ['#FFE14D', '#FFB347'], 26, 50, { n: 10, d: 24 }) + s.ring(94, SY, '#FFE14D', 26, 46, { rx: 22, w: 2.4 }) + s.dim(110, 150, 139, '击退 1m')));
  const jetScene = fire => mk(3, 1, [[0, fire ? '锥形火焰持续喷射' : '粗水柱持续喷射'], [45, '拖动转向时' + (fire ? '火焰' : '水柱') + '跟着甩']], s => {
    const m = hand(34, -90, 26), cc = { key: fire ? 'r3b' : 'r2b', n: '' }, len = fire ? 112 : 152;
    return s.ghost(34, { holdF: PR.gun(fire ? 'fire' : 'water'), armF: s.an(tf('0,100:rotate(-96deg)|50:rotate(-82deg)')), armB: st('rotate(-72deg) scaleY(1.1)') }) +
      at(34, SY, '<g class="aj"' + s.an(tf('0,100:rotate(-6deg)|50:rotate(8deg)')) + '>' + (fire ? '<path d="M40 0L' + (40 + len) + ' -30Q' + (54 + len) + ' 0 ' + (40 + len) + ' 30Z" fill="#FF7A2E" fill-opacity=".38"/>' : '') + jet(cc, 40, 0, len) + '</g>') + s.dim(m[0], m[0] + len, 139, fire ? '锥形 6m' : '直线 10m');
  });
  sc(/GaoYaShuiQiang001_Jet$/, '粗水柱 · 循环', c => jetScene(0));
  sc(/PenHuoLongTou001_Flame$/, '锥形火焰 · 循环', c => jetScene(1));
  sc(/GaoYaShuiQiang001_Splash$/, '命中水花 · 循环', c => mk(2.4, 1, [[0, '水柱命中'], [50, '持续命中时水花循环']], s =>
    s.gmon(162) + '<rect x="0" y="' + (SY - 4) + '" width="142" height="8" rx="4" fill="#3FA9F5" fill-opacity=".8"/>' + flow(20, SY, '#8FD3FF', { n: 6, len: 118, spread: .05, dur: .5, r: 2 }) +
    flow(142, SY, ['#8FD3FF', '#3FA9F5', '#fff'], { n: 12, len: 34, dir: 3.14, spread: 3.4, dur: .6, r: 2.6 }) + hl(110, 30, '水花', [138, SY - 14])));
  sc(/GaoYaShuiQiang001_Steam$/, '强制泄压蒸汽', c => mk(2.8, 1, [[0, '喷满 3s'], [20, '强制泄压 · 蒸汽喷出 1.5s'], [80, '散尽']], s => {
    const m = hand(100, -40, 26);
    return s.ghost(100, { holdF: PR.gun('water'), armF: st('rotate(-40deg)'), armB: st('rotate(8deg)') }) + s.puff(m[0] + 4, m[1] - 4, '#E4EEF6', 20, 84, { n: 8, dy: -42, dx: 16, r: 5, sp: 4 }) + s.show(20, 84, hl(186, 32, '蒸汽'));
  }));
  const swordGhost = (s, x, col, armF, o) => s.ghost(x, Object.assign({ holdF: PR.sword(col), armB: st('rotate(18deg)'), armF }, o));
  sc(/GuangNengJian001_Trail$/, '青色刀光', c => mk(2.6, 1, [[0, '挥刀'], [32, '第 1、2 刀刀光 #4FE3FF'], [64, '消散']], s =>
    swordGhost(s, 96, CY, s.an(tf('0,6:rotate(-70deg)|24,32:rotate(-165deg)|44,60:rotate(-25deg)|84,100:rotate(-70deg)'))) + s.slash(arcOf(96, -165, -25), CY, 32, 66, 7) +
    s.show(32, 66, hl(186, 30, '刀光', [134, SY - 24]))));
  sc(/GuangNengJian001_Charge$/, '蓄满闪光 · 青变金', c => mk(3, 1, [[0, '青色剑身，已亮 1 颗豆'], [40, '第 2 颗豆亮满的瞬间'], [46, '闪光 · 剑身由青变金']], s => {
    const t = tipAt(110, -120, 22);
    return s.ghost(110, { armB: st('rotate(18deg)'), armF: st('rotate(-120deg)'), holdF: '<g' + s.an(win(0, 44)) + '>' + PR.sword(CY) + '</g><g' + s.an(win(44, 100)) + '>' + PR.sword(GD) + '</g>' }) +
      '<circle cx="104" cy="16" r="4.5" fill="' + CY + '"/><circle cx="118" cy="16" r="4.5" fill="#6C6582"/><circle cx="118" cy="16" r="4.5" fill="' + CY + '"' + s.an(win(40, 100)) + '/>' +
      s.ring(+t[0], +t[1], ['#fff', GD], 44, 70, { n: 2, rx: 30, w: 3 }) + s.burst(+t[0], +t[1], [GD, '#fff'], 44, 72, { n: 10, d: 30, shape: 'star' }) + s.show(44, 76, hl(190, 30, '变色闪光'));
  }));
  sc(/GuangNengJian001_Aura$/, '豆满期间身上光圈 · 循环', c => mk(2.4, 1, [[0, '人物身上光圈循环'], [50, '放出剑气或停手 3s 豆清空后消失']], s =>
    '<ellipse cx="120" cy="' + GY + '" rx="30" ry="7" fill="' + GD + '" fill-opacity=".35"' + sub('abpulse', 1.2) + '/>' + s.ring(120, GY, GD, 0, 60, { rx: 36, ry: 8, w: 2.4 }) + s.ring(120, GY, GD, 50, 100, { rx: 36, ry: 8, w: 2.4 }) +
    swordGhost(s, 120, GD, st('rotate(-70deg)')) + flow(120, GY - 4, GD, { n: 9, len: 74, dir: -1.57, spread: .3, dur: 1.6, r: 1.8, jx: 22 }) + hl(196, 44, '人物光圈', [152, GY - 2])));
  sc(/GuangNengJian001_Wave$/, '第 3 刀剑气', c => mk(3, 1, [[0, '第 3 刀挥出'], [22, '剑气飞行 8m'], [40, '穿透一排']], s =>
    [112, 150, 188].map((x, i) => s.gmon(x, { s: .62, tag: false, body: s.an(flinch(36 + i * 12)) })).join('') +
    swordGhost(s, 34, GD, s.an(tf('0,4:rotate(-190deg)|18,60:rotate(-12deg)|86,100:rotate(-190deg)'))) +
    s.proj(66, GY - 30, 228, GY - 30, 22, 74, '<path d="M-5 -24Q18 0 -5 24Q7 0 -5 -24Z" fill="' + GD + '"/><path d="M-12 -14Q-2 0 -12 14" fill="none" stroke="' + GD + '" stroke-opacity=".5" stroke-width="3"/>') + s.dim(66, 228, 139, '飞行 8m · 穿透一排')));
  sc(/GuangNengJian001_Hit$/, '刀砍 / 剑气命中', c => mk(2.2, 1, [[0, '砍中'], [22, '命中爆点']], s =>
    s.gmon(132, { body: s.an(flinch(20)) }) + s.slash('M106 ' + (SY - 22) + 'L150 ' + (SY + 26), CY, 14, 46, 4) + s.slash('M150 ' + (SY - 20) + 'L108 ' + (SY + 24), '#fff', 20, 50, 2.6) + s.burst(128, SY + 2, [CY, '#fff'], 22, 56, { n: 10, d: 26 })));
  sc(/WanJuChuiZi001_Quake$/, '三圈彩虹波纹', c => mk(3, 1, [[0, '捶地'], [20, '三圈彩虹波纹（半径 3m）'], [48, '一圈怪被震开 1m']], s =>
    s.gmon(200, { s: .7, tag: false, pos: s.an(tf('0,44:translateX(0px)|60,90:translateX(22px)|100:translateX(0px)')) }) + s.gmon(26, { s: .7, tag: false, pos: s.an(tf('0,44:translateX(0px)|60,90:translateX(-22px)|100:translateX(0px)')) }) +
    s.ring(124, GY, ['#F06A47', GD, '#4FC3F7'], 20, 62, { n: 3, rx: 96, ry: 17, w: 3 }) +
    s.ghost(78, { tag: false, armF: st('rotate(-48deg) scaleY(1.2)'), armB: st('rotate(-52deg) scaleY(1.15)'), body: st('rotate(12deg)'), holdF: '<g transform="rotate(72)">' + PR.hammer + '</g>' }) + s.dim(124, 220, 141, '半径 3m')));
  sc(/^NS_Mons_Common_Stun$/, '头顶眩晕星', c => mk(2.2, 1, [[0, '怪物头顶眩晕星 · 1s（已有通用眩晕特效则直接复用）']], s => s.gmon(120, { s: 1.3 }) + orbit(120, GY - 70) + hl(196, 30, '眩晕星', [138, GY - 70])));
  sc(/^NS_Mons_Common_Burn$/, '燃烧挂件', c => mk(3, 1, [[0, '被点燃'], [14, '身上燃烧 · 持续 3s'], [84, '熄灭']], s =>
    s.gmon(120, { s: 1.3 }) + s.fade(8, 16, 80, 90, flames(120, GY - 52, 34, 26, 5) + flames(120, GY - 14, 46, 22, 5)) + s.show(14, 84, hl(196, 30, '燃烧 3s'))));
  const dragonHead = heat => '<rect x="50" y="84" width="18" height="28" rx="5" fill="#A8402F" stroke="' + OUT + '" stroke-width="2"/><rect x="34" y="52" width="70" height="34" rx="10" fill="#C8402E" stroke="' + OUT + '" stroke-width="2"/><path d="M100 46H150L176 60 168 84H100Z" fill="#6E3A34" stroke="' + OUT + '" stroke-width="2" stroke-linejoin="round"/><path d="M101 47H150L175 60.5 167 83H101Z" fill="#FF6A2A"' + heat + '/><path d="M120 46l8 -16 8 16z" fill="#FFC93C" stroke="' + OUT + '" stroke-width="1.5" stroke-linejoin="round"/><circle cx="146" cy="60" r="4" fill="#fff"/><circle cx="147" cy="60" r="1.8" fill="' + OUT + '"/><path d="M150 76H171" stroke="' + OUT + '" stroke-width="2" stroke-linecap="round"/>';
  sc(/PenHuoLongTou001_Overheat$/, '红温冒烟', c => mk(3.2, 1, [[0, '喷满 3s'], [18, '龙头红温 + 冒烟'], [62, '冷却 2s']], s =>
    dragonHead(s.an(op('0,6:0|20,60:.95|96,100:0'))) + s.puff(150, 44, '#8D8798', 18, 80, { n: 8, dy: -30, sp: 8, r: 5 }) + s.show(18, 62, hl(210, 26, '冒烟')), { noGround: 1 }));

  /* ---------- 克制受击（怪物侧）特效 ---------- */
  sc(/^NS_Mons_BaoBaoXiong_Burn$/, '抱抱熊全身起火', c => mk(2.4, 1, [[0, '全身起火'], [50, '边跑边烧']], s =>
    s.gmon(120, { kind: 'bear', s: 1.1, pos: s.an(tf('0,100:translateX(-30px)|50:translateX(30px)')), on: flames(0, -56, 30, 22, 5) + flames(0, -22, 36, 24, 5) + flames(-16, -2, 16, 12, 3) }) + hl(200, 24, '全身火焰')));
  sc(/^NS_Mons_YaoYaoChe_ShortCircuit$/, '摇摇车冒电火花', c => mk(2.4, 1, [[0, '被水柱喷到'], [30, '短路 · 冒电火花']], s =>
    s.gmon(124, { kind: 'car', s: 1.5, tag: false }) + s.beam(0, GY - 30, 86, 7, '#3FA9F5', 0, 40, { op: .8, grow: .5 }) + s.show(30, 100, zaps(124, GY - 74, 3) + zaps(146, GY - 40, 2) + hl(204, 24, '电火花')) + txt(120, 143, '车灯乱闪用材质自发光参数做，不出新贴图', { fs: 7.5, fill: '#9D95B0' })));
  sc(/^NS_Mons_MoTeGuai_Break$/, '模特怪散架碎屑', c => mk(3, 1, [[0, '被钝击'], [22, '手脚掉一地 · 碎屑飞溅']], s =>
    s.gmon(126, { kind: 'man', s: 1.25, part: scatter(s, 22, 56) }) + s.burst(124, GY - 50, ['#EDE7DA', GD], 22, 60, { n: 12, d: 40, shape: 'bit' }) + s.puff(126, GY - 4, '#8D8798', 44, 80, { n: 5, sp: 10, dy: -12 })));
  sc(/^T_Mons_BaoBaoXiongBurn_Mask$/, '烧黑遮罩 0→1', c => mk(3, 0, [[0, '参数 0：原毛色'], [30, '逐渐烧黑'], [70, '参数 1：全身焦黑']], s =>
    s.mon(120, { kind: 'bear', s: 1.15, tag: false, on: '<g' + s.an(op('0,10:0|70,92:.88|100:0')) + '><ellipse cx="0" cy="-21" rx="17" ry="21" fill="#2B2420"/><circle cx="0" cy="-50" r="14" fill="#2B2420"/><circle cx="-11" cy="-60" r="5.5" fill="#2B2420"/><circle cx="11" cy="-60" r="5.5" fill="#2B2420"/></g>' }) +
    '<rect x="70" y="136" width="100" height="5" rx="2.5" fill="#E3D6C0"/><rect x="70" y="136" width="100" height="5" rx="2.5" fill="#2B2420" style="transform-origin:0 50%;animation:' + tf('0,10:scaleX(0)|70,92:scaleX(1)|100:scaleX(0)') + ' 3s ease-in-out infinite"/>' + txt(62, 141, '0', { fs: 8 }) + txt(178, 141, '1', { fs: 8 })));
  /* ---------- 功能战利品 · 特效与特效配套 ---------- */
  const gh = o => hero(120, Object.assign({ ghost: true, dark: 1, y: 112, tag: false }, o));
  sc(/^SM_Prop_PaoPao001$/, '泡泡球体网格', c => mk(3, 1, [[0, '球体：能包住一个角色或一只小型怪']], s =>
    gh() + '<circle cx="120" cy="72" r="46" fill="none" stroke="#B4ACC6" stroke-width="1.6"/>' + [14, 30].map(r => '<ellipse cx="120" cy="72" rx="46" ry="' + r + '" fill="none" stroke="#B4ACC6" stroke-width=".8" stroke-opacity=".6"/><ellipse cx="120" cy="72" rx="' + r + '" ry="46" fill="none" stroke="#B4ACC6" stroke-width=".8" stroke-opacity=".6"/>').join(''), { dyn: 0, noGround: 1 }));
  sc(/^M_Prop_PaoPao001$/, '半透明泡泡 shader', c => mk(3, 1, [[0, '边缘菲涅尔高光 + 彩虹薄膜 + 折射'], [50, '包裹时挤压、飘动时晃动']], s =>
    gh() + '<g' + s.an(tf('0,100:scale(1,1)|25:scale(1.1,.9)|50:scale(1,1)|75:scale(.94,1.06)')) + '><circle cx="120" cy="72" r="46" fill="#BCE3FF" fill-opacity=".14"/><circle cx="120" cy="72" r="44" fill="none" stroke="#F7A0D8" stroke-width="5" stroke-opacity=".7"' + lin('abhue', 3) + '/><circle cx="120" cy="72" r="47.5" fill="none" stroke="#fff" stroke-width="1.6" stroke-opacity=".9"/><path d="M90 54a36 36 0 0 1 22 -20" stroke="#fff" stroke-width="3.4" fill="none" stroke-linecap="round"/></g>' +
    hl(202, 22, '菲涅尔高光', [164, 58]) + hl(36, 26, '彩虹薄膜', [80, 56]), { noGround: 1 }));
  sc(/^MI_Prop_PaoPao001$/, '困人泡泡', c => mk(3, 1, [[0, '困住对手和小型怪的泡泡']], s => bubble(120, 72, 46, '#F7A0D8', sub('abwob', 1.6)) + gh() + hl(200, 22, '困人'), { noGround: 1 }));
  sc(/^MI_Prop_PaoPao001_01$/, '保护泡泡', c => mk(3, 1, [[0, '保护队友的泡泡，颜色要和困人泡泡分得开']], s => bubble(120, 72, 46, '#7DD9A0', sub('abwob', 1.6)) + gh() + hl(196, 22, '保护队友'), { noGround: 1 }));
  sc(/PaoPao001_Fly$/, '小泡泡飞向目标', c => mk(2.6, 1, [[0, '吹出'], [14, '小泡泡飞向目标 0.3s'], [58, '包住目标']], s =>
    s.ghost(40, { holdF: PR.bubbleWand, armF: st('rotate(-125deg) scaleY(.8)') }) + s.ghost(196, { flip: 1, tag: '目标' }) +
    [0, 1, 2, 3].map(i => s.proj(70, SY - 16, 176, SY - 12 + (i - 1.5) * 10, 14 + i * 4, 50 + i * 4, '<circle r="' + (4 + i % 3 * 1.5) + '" fill="#CDEBFF" fill-opacity=".4" stroke="#9FD8FF" stroke-width="1.5"/>')).join('') + bubble(196, SY - 4, 34, '#9FD8FF', s.an(fade(56, 64, 94, 100)))));
  sc(/PaoPao001_Pop$/, '泡泡破裂水花', c => mk(2.4, 1, [[0, '泡泡完整'], [36, '破裂'], [42, '水花四溅']], s =>
    s.ghost(120, { tag: false }) + bubble(120, SY - 4, 44, '#9FD8FF', s.an(K('0%,30%{transform:scale(1);opacity:1}36%{transform:scale(1.12);opacity:1}38%,100%{transform:scale(1.2);opacity:0}'))) +
    s.burst(120, SY - 4, ['#9FD8FF', '#fff'], 37, 70, { n: 14, d: 56, shape: 'ring', r: 2.4 }) + s.ring(120, SY - 4, '#9FD8FF', 37, 60, { rx: 56, w: 2 })));
  const wall = (x, sty, c2) => '<g' + (sty || '') + '><path d="M' + x + ' ' + GY + 'V' + (GY - 44) + 'H' + (x + 30) + 'L' + (x + 76) + ' ' + GY + 'Z" fill="' + (c2 || '#F06A47') + '" stroke="' + OUT + '" stroke-width="2" stroke-linejoin="round"/>' +
    [0, 1, 2].map(i => '<path d="M' + x + ' ' + (GY - 11 - i * 11) + 'H' + P(x + 30 + (33 - i * 11) * 1.045) + '" stroke="' + OUT + '" stroke-opacity=".35" stroke-width="1"/>').join('') + [0, 1].map(i => '<path d="M' + (x + 12 + i * 12) + ' ' + GY + 'V' + (GY - 44) + '" stroke="' + OUT + '" stroke-opacity=".2" stroke-width="1"/>').join('') +
    '<path d="M' + (x + 8) + ' ' + (GY - 44) + 'v-16" stroke="' + OUT + '" stroke-width="1.6"/><path d="M' + (x + 8) + ' ' + (GY - 60) + 'l12 4 -12 4z" fill="#FFC93C" stroke="' + OUT + '" stroke-width="1"/></g>';
  sc(/JiMuQiang001_Preview$/, '落点预览', c => mk(2.4, 1, [[0, '抛出前：抛物线'], [50, '落点处 L 形投影']], s =>
    s.ghost(40, { armF: st('rotate(-200deg)'), holdF: PR.block }) + '<path d="M56 ' + (SY - 30) + 'Q120 -6 176 ' + GY + '" fill="none" stroke="' + GD + '" stroke-width="2.2" stroke-dasharray="4 4"' + lin('abdash', .6) + '/>' +
    '<path d="M150 ' + (GY + 3) + 'h56v10h-36v8h-20z" fill="' + GD + '" fill-opacity=".4" stroke="' + GD + '" stroke-width="1.6"' + sub('abpulse', 1.2) + '/>' + hl(206, 70, 'L 形投影', [190, GY + 6]) + hl(120, 14, '抛物线')));
  sc(/JiMuQiang001_Build$/, '积木飞起搭成墙', c => mk(3.2, 1, [[0, '落地'], [14, '积木飞起'], [44, '「哗啦啦」搭成墙']], s =>
    wall(84, s.an(fade(40, 56, 94, 100))) + [0, 1, 2, 3, 4, 5, 6, 7].map(i => s.proj(120 + (i - 3.5) * 4, GY - 4, 90 + (i % 4) * 16, GY - 10 - (i % 3) * 13, 12 + i * 3, 40 + i * 2, shape('block', '', i), { arc: 44 + i * 4, stay: 50 })).join('') + s.puff(120, GY, '#8D8798', 6, 30, { n: 5, sp: 10, dy: -10 })));
  sc(/JiMuQiang001_Hit$/, '墙被击中碎屑', c => mk(2.4, 1, [[0, '武器击中积木墙'], [26, '碎屑飞溅 · 掉 1 格耐久']], s =>
    wall(96, s.an(tf('0,24:translateX(0px)|28:translateX(3px)|34,100:translateX(0px)'))) + s.slash('M40 ' + (GY - 60) + 'L92 ' + (GY - 24), '#EDE7DA', 8, 30, 3) + s.burst(98, GY - 26, BLOCKC, 26, 56, { n: 9, d: 30, dir: 3.6, spread: 2, shape: 'bit' }) +
    [0, 1, 2, 3, 4].map(i => '<rect x="' + (160 + i * 12) + '" y="14" width="9" height="9" rx="2" fill="' + (i < 4 ? GD : '#5E5868') + '"' + (i === 3 ? s.an(op('0,26:1|32,100:.15')) : '') + '/>').join('') + txt(156, 22, '耐久', { fs: 8, fill: '#B4ACC6', anchor: 'end' })));
  sc(/JiMuQiang001_Collapse$/, '积木倒塌散落', c => mk(3, 1, [[0, '耐久打空'], [20, '墙体垮塌'], [36, '积木散落一地']], s =>
    wall(84, s.an(K('0%,18%{opacity:1;transform:translate(0,0)}22%{opacity:1;transform:translate(2px,0)}30%,100%{opacity:0;transform:translate(0,10px)}'))) +
    [0, 1, 2, 3, 4, 5, 6, 7, 8].map(i => s.proj(92 + (i % 4) * 14, GY - 10 - (i % 3) * 13, 56 + i * 16, GY - 4, 24 + i, 50 + i * 2, shape('block', '', i), { arc: 16 + (i % 3) * 8, stay: 94 })).join('') + s.puff(120, GY, '#8D8798', 26, 60, { n: 6, sp: 14, dy: -14 })));
  sc(/ZhuQingTing001_Wind$/, '飞行风圈 · 循环', c => mk(2, 1, [[0, '竹蜻蜓飞行时旋翼下方的风圈']], s =>
    hero(120, { ghost: true, dark: 1, y: GY - 16, tag: false, onHead: PR.copter(1), armF: st('rotate(-24deg)'), armB: st('rotate(24deg)') }) + s.ring(121, GY - 90, '#EDE7DA', 0, 60, { rx: 34, ry: 7, w: 2 }) + s.ring(121, GY - 90, '#EDE7DA', 50, 100, { rx: 34, ry: 7, w: 2 }) +
    flow(121, GY - 88, '#EDE7DA', { n: 6, len: 26, dir: 1.57, spread: 1.4, dur: .8, r: 1.3, jx: 14 }) + hl(198, 26, '风圈', [154, GY - 90])));
  sc(/MoFaXianNvBang001_Beam$/, '星光光束', c => mk(2.8, 1, [[0, '挥棒'], [20, '星光光束射出'], [60, '照到目标']], s => {
    const m = tipAt(34, -78, 30);
    return s.ghost(34, { holdF: PR.wand, armF: st('rotate(-78deg)'), armB: st('rotate(16deg)') }) + s.ghost(206, { flip: 1, tag: '目标' }) + s.beam(+m[0], +m[1], 190 - m[0], 6, GD, 20, 86, { op: .75, grow: .45 }) +
      s.show(24, 86, flow(+m[0], +m[1], [GD, '#fff'], { n: 8, len: 130, spread: .12, dur: .9, shape: 'star', r: 1.1 })) + s.dim(+m[0], 190, 139, '照射距离 6～9m');
  }));
  sc(/MoFaXianNvBang001_Shrink$/, '缩小星尘', c => mk(2.6, 1, [[0, '被光束照到'], [24, '「咻」缩小 0.4s'], [44, '星尘散开']], s =>
    s.ghost(120, { tag: '目标', body: s.an(tf('0,24:scale(1)|40,90:scale(.4)|100:scale(1)')) }) + s.burst(120, SY, [GD, '#fff'], 26, 70, { n: 12, d: 44, shape: 'star' }) + s.ring(120, SY, GD, 24, 50, { rx: 40, w: 2 }) +
    s.show(24, 60, arrow(176, SY - 34, 152, SY - 12, GD) + arrow(64, SY - 34, 88, SY - 12, GD))));
  sc(/MoFaXianNvBang001_Grow$/, '恢复原大小', c => mk(2.6, 1, [[0, '缩小状态时间到'], [26, '变回原大小']], s =>
    s.ghost(120, { tag: '目标', body: s.an(tf('0,26:scale(.4)|44,90:scale(1)|100:scale(.4)')) }) + s.burst(120, GY - 16, [GD, '#fff'], 26, 64, { n: 10, d: 40, dir: -1.57, spread: 2.6, shape: 'star' }) + s.ring(120, SY, GD, 26, 56, { rx: 40, w: 2 })));
  sc(/^NS_Prop_LaoShiDianHua001_Ring$/, '响铃震动声波', c => mk(2, 1, [[0, '响铃时的震动声波 · 循环']], s =>
    '<g' + sub('abjit', .12) + '>' + at(120, GY, phone({ hsc: '#8D8798' }), 1.6) + '</g>' + [0, 1].map(i => '<path d="M' + (166 + i * 14) + ' ' + (GY - 62) + 'q14 22 0 44" fill="none" stroke="' + GD + '" stroke-width="2.6" stroke-linecap="round"' + sub('abpulse', .6, -i * .2) + '/><path d="M' + (74 - i * 14) + ' ' + (GY - 62) + 'q-14 22 0 44" fill="none" stroke="' + GD + '" stroke-width="2.6" stroke-linecap="round"' + sub('abpulse', .6, -i * .2) + '/>').join('') + hl(206, 24, '声波')));
  sc(/^NS_Prop_LaoShiDianHua001_Swallow$/, '吸入与烟雾', c => mk(3, 1, [[0, '张嘴'], [16, '吸入气流'], [56, '吞下 · 冒烟']], s =>
    at(164, GY, phone({ hsc: '#8D8798', mouth: s.an(tf('0,6:scale(1,.3)|16,56:scale(1.5,2.6)|70,100:scale(1,.3)')) }), 1.8) + s.ghost(56, { tint: 'mate', tag: '队友', s: .7, pos: s.an(tf('0,20:translate(0px,0px) scale(1)|56,100:translate(140px,-10px) scale(0)')) }) +
    s.show(16, 56, flow(70, GY - 30, '#EDE7DA', { n: 7, len: 76, dir: .1, spread: .3, dur: .7, shape: 'streak', jy: 26 }) + hl(104, 24, '吸入气流')) + s.puff(164, GY - 16, '#B8B2AA', 56, 92, { n: 6, sp: 9, dy: -30 })));
  sc(/^NS_Prop_LaoShiDianHua001_Spit$/, '「噗」与落地烟雾', c => mk(3, 1, [[0, '听筒鼓起'], [20, '「噗」喷出气团'], [56, '落地烟雾']], s =>
    at(58, GY, phone({ hsc: '#8D8798', hs: s.an(tf('0,4:scale(1)|14,20:scale(1.2,1.7)|34,100:scale(1)')) }), 1.6) +
    s.ghost(180, { tint: 'mate', tag: '队友', s: .7, pos: s.an(K('0%,20%{transform:translate(-160px,-76px) scale(0);animation-timing-function:ease-out}38%{transform:translate(-80px,-116px) scale(.8);animation-timing-function:ease-in}56%,100%{transform:translate(0px,0px) scale(1)}')) }) +
    s.puff(74, GY - 54, '#EDE7DA', 20, 48, { n: 6, dx: 22, dy: -18 }) + s.puff(180, GY - 2, '#B8B2AA', 56, 90, { n: 6, sp: 12, dy: -10 }) + s.show(56, 96, hl(206, 56, '落地烟雾'))));
  sc(/HuZiYanJingMianJu001_Warn$/, '变身前紫烟预警', c => mk(2.8, 1, [[0, '戴上面具'], [10, '头顶冒 1s 紫烟（给对手预警）'], [80, '接变身']], s =>
    s.ghost(120, { onHead: at(4, -10, PR.mask, .95) }) + s.puff(120, GY - 84, '#B77BEA', 10, 84, { n: 9, dy: -30, sp: 6, r: 5 }) + s.show(10, 80, lab(196, 26, '紫烟 1s', { col: '#B77BEA', fg: '#2A2632' }))));
  const morph = (s, toMon) => { const h = s.ghost(120, { tag: false }), m = s.gmon(120, { tag: false, s: 1.25 }); return '<g' + s.an(win(0, 34)) + '>' + (toMon ? h : m) + '</g><g' + s.an(win(34, 100)) + '>' + (toMon ? m : h) + '</g>' +
    s.puff(120, GY - 36, '#B77BEA', 26, 66, { n: 9, sp: 14, dy: -20, r: 8 }) + s.burst(120, GY - 36, ['#B77BEA', '#fff'], 30, 60, { n: 10, d: 44, shape: 'star' }) + s.show(28, 56, txt(120, 24, '砰', { fs: 16, fw: 800, fill: '#fff' })); };
  sc(/HuZiYanJingMianJu001_Morph$/, '「砰」地变身', c => mk(2.8, 1, [[0, '主角'], [30, '「砰」烟雾爆开'], [40, '变成怪物']], s => morph(s, 1)));
  sc(/HuZiYanJingMianJu001_Revert$/, '「砰」地变回原形', c => mk(2.8, 1, [[0, '变身状态（时间到 / 变身血量打空）'], [30, '「砰」烟雾爆开'], [40, '变回原形']], s => morph(s, 0)));
  const fatBall = sty => '<circle cx="0" cy="-36" r="13" fill="#7A7390"' + sty + '/>';
  sc(/SuYaTui001_Eat$/, '吃鸭腿碎屑', c => mk(2.4, 1, [[0, '咬下'], [20, '食物碎屑飞出']], s =>
    s.ghost(120, { holdF: at(2, 2, PR.drum), armF: st('rotate(-138deg) scaleY(.72)') }) + s.burst(136, GY - 60, ['#8BC34A', '#C5E1A5'], 20, 60, { n: 9, d: 22, dir: .3, spread: 2.4, shape: 'bit' }) + s.show(20, 60, hl(190, 30, '碎屑'))));
  sc(/SuYaTui001_Inflate$/, '膨胀气浪', c => mk(2.6, 1, [[0, '肚子鼓起'], [26, '膨胀瞬间气浪']], s =>
    s.ghost(120, { onBody: fatBall(s.an(tf('0,22:scale(.6)|34,100:scale(2.4)'))), armF: st('rotate(-62deg)'), armB: st('rotate(62deg)') }) + s.ring(120, GY - 34, ['#EDE7DA', '#fff'], 26, 64, { n: 2, rx: 74, ry: 46, w: 3 }) + s.burst(120, GY - 34, '#EDE7DA', 26, 60, { n: 10, d: 64 }) + s.show(26, 64, hl(200, 22, '气浪'))));
  sc(/SuYaTui001_Shield$/, '3s 无敌身体光效', c => mk(2.8, 1, [[0, '吃下后 3s 无敌 · 身体光效'], [40, '对手打上来被弹开（看得出打不动）']], s =>
    '<ellipse cx="120" cy="' + (GY - 38) + '" rx="42" ry="46" fill="' + GD + '" fill-opacity=".16" stroke="' + GD + '" stroke-width="2.4"' + sub('abpulse', 1) + '/>' + s.ghost(120, { onBody: fatBall(st('scale(2.4)')), armF: st('rotate(-62deg)'), armB: st('rotate(62deg)') }) +
    s.proj(214, GY - 50, 166, GY - 44, 40, 54, '<path d="M0 0h14" stroke="#F04B2E" stroke-width="4" stroke-linecap="round"/>') + s.burst(164, GY - 44, [GD, '#fff'], 54, 76, { n: 7, d: 18, dir: 0, spread: 2.4, shape: 'star' }) + hl(200, 20, '无敌 3s')));
  sc(/SuYaTui001_Deflate$/, '瘪回漏气', c => mk(2.6, 1, [[0, '球形状态'], [24, '漏气喷出'], [62, '瘪回']], s =>
    s.ghost(120, { onBody: fatBall(s.an(tf('0,24:scale(2.4)|62,100:scale(.6)'))), armF: s.an(tf('0,24:rotate(-62deg)|62,100:rotate(-12deg)')), armB: s.an(tf('0,24:rotate(62deg)|62,100:rotate(12deg)')) }) +
    s.show(24, 62, flow(92, GY - 34, '#EDE7DA', { n: 8, len: 60, dir: 3.14, spread: .5, dur: .6, shape: 'big', r: 2.6 }) + hl(40, 26, '漏气'))));
  sc(/YinShenDouPeng001_Smoke$/, '披上 / 现形烟雾', c => mk(2.8, 1, [[0, '披上斗篷'], [14, '烟雾包住身体'], [50, '身影隐去（现形时同款烟雾）']], s =>
    '<g' + s.an(op('0,30:1|56,90:.15|100:1')) + '>' + s.ghost(120, { tag: false }) + '</g>' + s.puff(120, GY - 30, '#C9C3D6', 14, 70, { n: 10, sp: 12, dy: -34, r: 7 }) + hl(198, 26, '烟雾')));
  const W3 = [0, 34, 67, 100];
  sc(/^M_Char_StealthDistort$/, '隐身扭曲材质 · 三档', c => mk(3.6, 1, [[0, '① 完全不可见'], [34, '② 水波纹轮廓（对手 3～5m）'], [67, '③ 半透明（对手 3m 内 / 队友视角）']], s =>
    [[44, '不可见', .07], [120, '水波纹轮廓', .3], [196, '半透明', .6]].map((v, i) => '<g opacity="' + v[2] + '">' + hero(v[0], { ghost: true, dark: 1, tag: false, s: .8 }) + '</g>' +
      (i === 1 ? '<ellipse cx="121" cy="' + (GY - 36) + '" rx="17" ry="38" fill="none" stroke="#7CC4F2" stroke-width="1.6"' + sub('abwob', .9) + '/><ellipse cx="121" cy="' + (GY - 36) + '" rx="22" ry="43" fill="none" stroke="#7CC4F2" stroke-opacity=".5" stroke-width="1.2"' + sub('abwob', .9, -.3) + '/>' : '') +
      (i === 0 ? '<ellipse cx="45" cy="' + (GY - 36) + '" rx="17" ry="38" fill="none" stroke="#6C6582" stroke-width="1" stroke-dasharray="3 3"/>' : '') +
      '<rect x="' + (v[0] - 35) + '" y="5" width="70" height="140" rx="6" fill="none" stroke="' + GD + '" stroke-width="1.6"' + s.an(win(W3[i], W3[i + 1])) + '/>' + txt(v[0], 141, '①②③'[i] + ' ' + v[1], { fs: 8, fill: '#B4ACC6' })).join('')));
  sc(/StealthRipple$/, '隐身轮廓水波纹', c => mk(2.4, 1, [[0, '隐身时身体轮廓的水波纹'], [50, '救援读条时更明显']], s =>
    '<g opacity=".28">' + s.ghost(120, { tag: false }) + '</g>' + [0, 1, 2].map(i => '<ellipse cx="121" cy="' + (GY - 38) + '" rx="' + (18 + i * 7) + '" ry="' + (42 + i * 6) + '" fill="none" stroke="#7CC4F2" stroke-width="' + P(2 - i * .4) + '"' + s.an(op('0:.25|25:.5|50:.9|75:1|100:.25'), tf('0,100:scale(1,1)|25:scale(1.05,.97)|75:scale(.96,1.03)')) + '/>').join('') +
    s.show(50, 100, lab(190, 26, '救援读条：更明显', { col: '#7CC4F2', fg: '#2A2632' }))));
  const FOOT = ['<ellipse rx="4.5" ry="8"/><circle cx="-3.6" cy="-10.5" r="1.8"/><circle cx="0" cy="-12.2" r="1.8"/><circle cx="3.6" cy="-10.5" r="1.8"/>', '<path d="M-1 -9Q-7 -7 -6 2Q-5 8 -1 8Z"/><path d="M1 -9Q7 -7 6 2Q5 8 1 8Z"/>', '<path d="M0 8L-8 -5Q-4 -11 0 -6Q4 -11 8 -5Z"/><path d="M-2.4 8h4.8l-2.4 4z"/>'];
  const foot = (x, y, k, fill, rot, sty, sc2) => '<g transform="translate(' + x + ' ' + y + ') rotate(' + (rot == null ? 90 : rot) + ') scale(' + (sc2 || 1) + ')"><g fill="' + fill + '"' + (sty || '') + '>' + FOOT[k] + '</g></g>';
  sc(/^M_Char_Footprint$/, '脚印贴花 · 3s 淡出', c => mk(3.6, 1, [[0, '隐身时每走 1m 留一个脚印'], [50, '每个脚印 3s 内渐隐（对手 6m 内可见）']], s =>
    '<g opacity=".22">' + hero(208, { ghost: true, dark: 1, tag: false, legF: sub('abw1', .56), legB: sub('abw2', .56) }) + '</g>' +
    [0, 1, 2, 3, 4].map(i => foot(34 + i * 34, GY + 13 + (i % 2 ? 4 : -3), 0, '#EDE7DA', 90, s.an(K((i ? '0%,' : '') + (i * 12) + '%{opacity:0}' + (i * 12 + 3) + '%{opacity:.95}' + Math.min(100, i * 12 + 52) + '%' + (i * 12 + 52 < 100 ? ',100%' : '') + '{opacity:0}')))).join('') + s.dim(34, 68, GY - 8, '1m') + hl(120, 40, '渐隐参数 1 → 0')));
  sc(/^MI_Char_.*Footprint$/, '三个角色的脚印贴花实例', c => mk(3, 1, [[0, '三个角色各一个实例（脚型为示意）']], s =>
    ['兔', '猪', '鱼'].map((t, i) => foot(60 + i * 60, 72, i, '#EDE7DA', 0, '', 2.8) + txt(60 + i * 60, 128, t, { fs: 10, fill: '#B4ACC6' })).join(''), { dyn: 0, noGround: 1 }));
  sc(/^T_Char_.*Footprint_Mask$/, '三个角色的脚型遮罩', c => mk(3, 0, [[0, '黑白遮罩：三个角色各自的脚型（脚型为示意）']], s =>
    '<rect x="12" y="12" width="216" height="104" rx="6" fill="#000"/>' + ['兔', '猪', '鱼'].map((t, i) => foot(60 + i * 60, 68, i, '#fff', 0, '', 2.8) + txt(60 + i * 60, 136, t, { fs: 10 })).join(''), { dyn: 0, noGround: 1 }));
  sc(/ZhiShengJi001_RotorWind$/, '螺旋桨风圈 · 循环', c => mk(2, 1, [[0, '螺旋桨下方的风圈循环']], s =>
    at(120, GY - 40, heli(), 1.2) + s.ring(120, GY, '#EDE7DA', 0, 60, { rx: 70, ry: 11, w: 2.2 }) + s.ring(120, GY, '#EDE7DA', 50, 100, { rx: 70, ry: 11, w: 2.2 }) + flow(120, GY - 36, '#EDE7DA', { n: 6, len: 30, dir: 1.57, spread: 1.6, dur: .7, r: 1.4, jx: 30 }) + hl(206, 50, '风圈', [182, GY - 2])));
  sc(/ZhiShengJi001_LandDust$/, '降落扬尘', c => mk(3, 1, [[0, '下降'], [40, '接近地面扬尘'], [70, '落稳']], s =>
    s.move('0:translateY(-70px)|46,100:translateY(0px)', at(120, GY, heli(), 1.2)) + s.puff(92, GY - 2, '#C9B89F', 36, 84, { n: 6, dx: -34, dy: -12, sp: 6 }) + s.puff(148, GY - 2, '#C9B89F', 36, 84, { n: 6, dx: 34, dy: -12, sp: 6 }) + s.show(36, 90, hl(208, 70, '扬尘'))));
  const beatDots = s => [0, 1, 2, 3].map(i => '<circle cx="' + (84 + i * 24) + '" cy="140" r="' + (i === 3 ? 5.5 : 4) + '" fill="#4A4458"/><circle cx="' + (84 + i * 24) + '" cy="140" r="' + (i === 3 ? 5.5 : 4) + '" fill="' + (i === 3 ? '#FF5FA2' : GD) + '"' + s.an(win(i * 25, i * 25 + 24)) + '/>').join('') + txt(56, 143, 'BPM 120', { fs: 8, fill: '#B4ACC6' });
  const runGhost = (s, x, o) => s.ghost(x, Object.assign({ tag: false, onHead: PR.headphone, legF: sub('abw1', .6), legB: sub('abw2', .6), armF: sub('abw2', .6), armB: sub('abw1', .6), body: st('rotate(8deg)') }, o));
  sc(/TouDaiErJi001_BeatRing$/, '脚下节拍光圈', c => mk(2.4, 1, [[0, '拍 1'], [25, '拍 2'], [50, '拍 3'], [75, '拍 4 · 重音']], s =>
    [0, 1, 2, 3].map(i => s.ring(120, GY, i === 3 ? '#FF5FA2' : GD, i * 25, i * 25 + 24, { rx: i === 3 ? 62 : 42, ry: i === 3 ? 12 : 8, w: i === 3 ? 3.4 : 2.4 })).join('') + runGhost(s, 120) + beatDots(s)));
  sc(/TouDaiErJi001_Note$/, '身后音符拖尾', c => mk(2.4, 1, [[0, '跑动时身后飘出音符 · 循环']], s => runGhost(s, 156) + flow(138, GY - 50, ['#FF8AD8', GD, '#9FD8FF'], { n: 6, len: 96, dir: 3.3, spread: .5, dur: 1.8, shape: 'note' }) + lab(56, 24, '音符拖尾', { col: '#FF8AD8', fg: '#2A2632' })));
  sc(/TouDaiErJi001_SpeedLine$/, '冲刺速度线', c => mk(2.4, 1, [[0, '拍 1～3：正常跑'], [75, '拍 4 重音冲刺 0.3s · 出速度线（最后 2s Drop 段同款）']], s =>
    runGhost(s, 110, { pos: s.an(tf('0,74:translateX(0px)|82,92:translateX(34px)|100:translateX(0px)')) }) + s.show(75, 97, [0, 1, 2, 3, 4].map(i => '<path d="M' + (20 + (i % 2) * 14) + ' ' + (GY - 70 + i * 15) + 'h' + (58 - (i % 3) * 10) + '" stroke="#EDE7DA" stroke-width="2.4" stroke-linecap="round"' + sub('abpulse', .2, -i * .05) + '/>').join('')) + beatDots(s)));

  /* ---------- 药品 · 特效 ---------- */
  sc(/XueYao003_Heal$/, '回血绿光 + 十字上浮', c => mk(2.6, 1, [[0, '读条结束'], [14, '一圈短促绿光'], [26, '绿色十字粒子上浮']], s =>
    s.ghost(120) + s.ring(120, GY, '#6CC870', 14, 44, { rx: 44, ry: 10, w: 3.4 }) + '<ellipse cx="120" cy="' + (GY - 36) + '" rx="26" ry="42" fill="#6CC870" fill-opacity=".25"' + s.an(fade(14, 20, 34, 50)) + '/>' +
    s.burst(120, GY - 20, '#6CC870', 24, 84, { n: 8, d: 62, dir: -1.57, spread: 1.1, shape: 'cross' }) + lab(198, 26, '#6CC870', { col: '#6CC870', fg: '#1E3A22' })));
  sc(/NengLiangYinLiao001_Open$/, '开罐喷气', c => mk(2.4, 1, [[0, '拉开拉环'], [20, '拉环处喷气']], s =>
    at(120, 86, '<g transform="scale(4.2)">' + PR.can + '</g>') + s.puff(124, 48, '#E4EEF6', 20, 70, { n: 7, dy: -30, dx: 8, sp: 3, r: 3.4 }) + s.show(20, 70, hl(196, 26, '喷气', [134, 40])), { noGround: 1 }));
  sc(/NengLiangYinLiao001_Boost$/, '体力脉冲上浮', c => mk(2.6, 1, [[0, '喝完瞬间'], [14, '青绿色体力脉冲上浮']], s =>
    s.ghost(120) + '<ellipse cx="120" cy="' + (GY - 36) + '" rx="26" ry="42" fill="#2CE6B8" fill-opacity=".3"' + s.an(fade(14, 20, 40, 60)) + '/>' + s.ring(120, GY - 10, '#2CE6B8', 14, 60, { n: 2, rx: 40, ry: 9, w: 3 }) +
    s.burst(120, GY - 10, '#2CE6B8', 16, 80, { n: 9, d: 66, dir: -1.57, spread: .9, shape: 'vstreak' }) + lab(198, 26, '#2CE6B8', { col: '#2CE6B8', fg: '#0E3A30' })));
  /* ---------- 材质 / UI 材质里带动态的几项 ---------- */
  sc(/PhoneLineWipe/, '电话线转场', c => mk(2.6, 1, [[0, '接听者被吞入'], [20, '电话线卷过全屏（实际 0.4s）'], [56, '再卷一次 · 切到呼叫人身边']], s =>
    '<rect x="30" y="14" width="180" height="104" rx="8" fill="#5B8FB0"/>' + txt(120, 70, '接听者视角', { fs: 10, fill: '#fff' }) + '<g' + s.an(win(53, 100)) + '><rect x="30" y="14" width="180" height="104" rx="8" fill="#B08A5B"/>' + txt(120, 70, '呼叫人身边', { fs: 10, fill: '#fff' }) + '</g>' +
    '<rect x="30" y="14" width="180" height="104" rx="8" fill="#17141C"' + s.an(K('0%,20%{clip-path:inset(0 100% 0 0)}50%,56%{clip-path:inset(0 0 0 0)}86%,100%{clip-path:inset(0 0 0 100%)}')) + '/>' +
    s.move('0,20:translateX(0px)|50:translateX(180px)|50.1,56:translateX(0px)|86,100:translateX(180px)', '<path d="M30 14q-12 8 0 16t0 16 0 16 0 16 0 16 0 16 0 8" fill="none" stroke="' + GD + '" stroke-width="4" stroke-linecap="round"/>') +
    '<rect x="30" y="14" width="180" height="104" rx="8" fill="none" stroke="#6C6582" stroke-width="2"/>' + txt(120, 138, '屏幕空间全屏转场', { fs: 8, fill: '#B4ACC6' }), { noGround: 1 }));
  const bigSword = col => '<path d="M34 75H60" stroke="' + OUT + '" stroke-width="12" stroke-linecap="round"/><path d="M34 75H60" stroke="#6C6582" stroke-width="8" stroke-linecap="round"/><path d="M66 55V95" stroke="#6C6582" stroke-width="7" stroke-linecap="round"/><path d="M76 75H206" stroke="' + col + '" stroke-opacity=".3" stroke-width="30" stroke-linecap="round"' + sub('abpulse', 1.4) + '/><path d="M76 75H206" stroke="' + col + '" stroke-width="12" stroke-linecap="round"/><path d="M80 75H200" stroke="#fff" stroke-opacity=".8" stroke-width="3" stroke-linecap="round"/>';
  sc(/^MI_Prop_GuangNengJian001$/, '常态 · 剑身青光', c => mk(2, 1, [[0, '常态：剑身发青光 #4FE3FF']], s => bigSword(CY), { noGround: 1 }));
  sc(/^MI_Prop_GuangNengJian001_01$/, '蓄满态 · 剑身金光', c => mk(2, 1, [[0, '两颗蓄能豆亮起时切换为金光（能用颜色参数切换就不单做）']], s => bigSword(GD), { noGround: 1 }));
  sc(/^MI_Prop_PenHuoLongTou001$/, '枪温参数 0→1', c => mk(3, 1, [[0, '枪温 0：龙头自发光暗'], [30, '升温'], [70, '枪温 1：龙头发红 #FF6A2A']], s =>
    '<g transform="translate(0 -8)">' + dragonHead(s.an(op('0,10:0|70,92:.95|100:0'))) + '</g><rect x="70" y="136" width="100" height="5" rx="2.5" fill="#4A4458"/><rect x="70" y="136" width="100" height="5" rx="2.5" fill="#FF6A2A" style="transform-origin:0 50%;animation:' + tf('0,10:scaleX(0)|70,92:scaleX(1)|100:scaleX(0)') + ' 3s ease-in-out infinite"/>' +
    txt(62, 141, '0', { fs: 8, fill: '#B4ACC6' }) + txt(178, 141, '1', { fs: 8, fill: '#B4ACC6' }) + txt(120, 131, '枪温参数', { fs: 8, fill: '#B4ACC6' }), { noGround: 1 }));
  const cubeFace = (x, y, sz, cols, sty) => { let r = ''; for (let i = 0; i < 9; i++) r += '<rect x="' + (x + (i % 3) * sz) + '" y="' + (y + ((i / 3) | 0) * sz) + '" width="' + (sz - 2) + '" height="' + (sz - 2) + '" rx="2" fill="' + cols[(i * 5 + 1) % cols.length] + '"' + (sty ? sty(i) : '') + '/>'; return '<rect x="' + (x - 3) + '" y="' + (y - 3) + '" width="' + (sz * 3 + 4) + '" height="' + (sz * 3 + 4) + '" rx="4" fill="#17141C"/>' + r; };
  sc(/^MI_Prop_MoFang001_01$|^T_Prop_MoFang001_01_/, '高级魔方 · 与普通款分得开', c => mk(3, 1, [[0, '左：普通魔方（存量）'], [50, '右：高级魔方（金属 / 炫彩质感，带自发光）']], s =>
    cubeFace(32, 48, 18, ['#E04B4B', '#3FA9F5', '#FFC93C', '#6CC870', '#fff', '#F2913D']) + txt(58, 122, '普通', { fs: 9, fill: '#B4ACC6' }) + arrow(98, 74, 124, 74, '#6C6582') +
    cubeFace(140, 34, 24, ['#FFE9A8', '#BCE3FF', '#F7B7E8', '#B7F0D0'], i => ' style="animation:abhue 3s linear ' + P2(-i * .33) + 's infinite"') + '<path d="M144 38l62 62" stroke="#fff" stroke-opacity=".55" stroke-width="9" stroke-linecap="round"' + sub('abpulse', 1.6) + '/>' + txt(175, 124, '高级', { fs: 9, fill: GD }), { noGround: 1 }));
  sc(/^M_UI_CopyOutline$/, '复刻品镜面描边', c => mk(2.4, 1, [[0, '复刻品图标外圈的镜面描边 · 流光循环']], s =>
    '<rect x="78" y="33" width="84" height="84" rx="12" fill="#3E3A46"/>' + pic(c.src, 90, 45, 60, 60) + '<rect x="78" y="33" width="84" height="84" rx="12" fill="none" stroke="#9FE8FF" stroke-width="4"/><rect x="78" y="33" width="84" height="84" rx="12" fill="none" stroke="#fff" stroke-width="4" pathLength="100" stroke-dasharray="18 82"' + lin('abdash100', 2.4) + '/>', { noGround: 1 }));

  /* ---------- 几个需要画出结构的模型 ---------- */
  sc(/^SM_Prop_JiMuQiang001$/, 'L 型积木墙', c => mk(3, 0, [[0, '宽 3m、高 2m；一侧陡壁不能爬，一侧缓坡能走上去，顶上插小旗']], s =>
    wall(76) + s.hero(196, { s: .5, tag: false, flip: 1 }) + lab(40, 34, '陡壁 · 不能爬', { to: [76, GY - 26], col: '#8A7C70' }) + lab(186, 44, '缓坡 · 能走上去', { to: [132, GY - 22], col: '#2A9E86' }) + lab(120, 16, '小旗', { to: [90, GY - 56], col: '#8A7C70' }) +
    dim(76, 152, 139, '宽 3m') + '<path d="M66 ' + (GY - 44) + 'V' + GY + 'M63 ' + (GY - 44) + 'h6M63 ' + GY + 'h6" stroke="#9A8A79" stroke-width="1.2" fill="none"/>' + txt(62, GY - 4, '高 2m', { fs: 8, fill: '#9A8A79', anchor: 'end' }), { dyn: 0 }));
  sc(/^SM_Prop_JiMuKuai00\d$/, '积木散件', c => { const i = +c.n.slice(-1) - 1, col = BLOCKC[i % 4], o = 'fill="' + col + '" stroke="' + OUT + '" stroke-width="2" stroke-linejoin="round"';
    const b = ['<rect x="92" y="62" width="56" height="56" rx="4" ' + o + '/>', '<rect x="66" y="84" width="108" height="34" rx="4" ' + o + '/>', '<path d="M70 118H170L70 62Z" ' + o + '/>', '<path d="M68 118V72Q68 60 80 60H160Q172 60 172 72V118H146V96Q146 84 120 84Q94 84 94 96V118Z" ' + o + '/>'][i % 4];
    return mk(3, 0, [[0, ['方块', '长条', '斜坡', '拱形'][i % 4] + '（示意）']], s => b + [0, 1].map(k => '<circle cx="' + (i === 1 ? 96 + k * 48 : 108 + k * 24) + '" cy="' + (i === 1 ? 82 : 58) + '" r="5" ' + o + '/>').join(''), { dyn: 0, sig: c.n }); });
  sc(/^SM_Env_(XiangPi|QianBi)001$/, '微缩层的大号道具', c => mk(3, 0, [[0, /XiangPi/.test(c.n) ? '橡皮：对缩小后的角色来说是一堵矮墙' : '铅笔：对缩小后的角色来说是一根长梁']], s =>
    (/XiangPi/.test(c.n) ? '<rect x="96" y="' + (GY - 56) + '" width="110" height="56" rx="8" fill="#F7A9D0" stroke="' + OUT + '" stroke-width="2"/><rect x="96" y="' + (GY - 56) + '" width="44" height="56" rx="8" fill="#7CC4F2" stroke="' + OUT + '" stroke-width="2"/>'
      : '<g transform="rotate(-14 150 ' + (GY - 20) + ')"><rect x="70" y="' + (GY - 34) + '" width="130" height="24" rx="3" fill="#FFC93C" stroke="' + OUT + '" stroke-width="2"/><path d="M200 ' + (GY - 34) + 'L228 ' + (GY - 22) + ' 200 ' + (GY - 10) + 'Z" fill="#F2D2A9" stroke="' + OUT + '" stroke-width="2" stroke-linejoin="round"/><path d="M218 ' + (GY - 26) + 'L228 ' + (GY - 22) + ' 218 ' + (GY - 18) + 'Z" fill="' + OUT + '"/><rect x="58" y="' + (GY - 34) + '" width="14" height="24" rx="3" fill="#F7A9D0" stroke="' + OUT + '" stroke-width="2"/></g>') +
    s.hero(52, { s: .38, tag: '缩小的主角' }), { dyn: 0, sig: c.n }));
  sc(/^SM_Env_(QianBiHe|HuoChaiHe)001$/, '可以打开的微缩容器', c => mk(3, 0, [[0, '合上'], [40, /QianBiHe/.test(c.n) ? '铅笔盒打开，可以钻进去' : '火柴盒抽开，可以钻进去']], s =>
    (/QianBiHe/.test(c.n) ? '<rect x="84" y="' + (GY - 34) + '" width="130" height="34" rx="6" fill="#7CC4F2" stroke="' + OUT + '" stroke-width="2"/><rect x="84" y="' + (GY - 44) + '" width="130" height="12" rx="5" fill="#4FA3E8" stroke="' + OUT + '" stroke-width="2" style="transform-origin:100% 100%;animation:' + tf('0,30:rotate(0deg)|60,90:rotate(38deg)|100:rotate(0deg)') + ' 3s ease-in-out infinite"/>'
      : '<rect x="96" y="' + (GY - 40) + '" width="110" height="40" rx="4" fill="#E0483C" stroke="' + OUT + '" stroke-width="2"/><g' + s.an(tf('0,30:translateX(0px)|60,90:translateX(-46px)|100:translateX(0px)')) + '><rect x="100" y="' + (GY - 34) + '" width="102" height="28" rx="2" fill="#F2D2A9" stroke="' + OUT + '" stroke-width="2"/><rect x="104" y="' + (GY - 30) + '" width="94" height="20" rx="2" fill="#5A4636"/></g>') +
    s.hero(46, { s: .38, tag: '缩小的主角' }), { sig: c.n }));
  sc(/^SM_Prop_ZhiShengJiHuoXiang001$/, '机腹货箱', c => mk(3, 0, [[0, '挂在机腹的货箱 · 载重 2 格，与机体共用贴图和材质']], s =>
    '<g opacity=".35">' + at(120, GY - 40, heli({ rotor: st('scaleX(1)'), tail: '' }), 1.5) + '</g>' + at(120, GY - 40, CARGO, 2.6) + lab(196, 100, '货箱', { to: [140, GY - 52] }), { dyn: 0 }));
  sc(/^SM_Prop_TouDaiErJi001_01$/, '耳机挂脖形态', c => mk(3, 0, [[0, '戴头上'], [50, '挂脖子（靠挂点能解决就不做这个变体）']], s =>
    s.hero(74, { tag: '戴头上', onHead: PR.headphone }) + arrow(104, GY - 50, 136, GY - 50, '#9A8A79') + s.hero(170, { tag: '挂脖子', onHead: '<g transform="translate(2 17) rotate(8)">' + PR.headphone + '</g>' }) +
    '<rect x="42" y="12" width="64" height="126" rx="8" fill="none" stroke="#E7541E" stroke-width="1.6"' + s.an(win(0, 50)) + '/><rect x="138" y="12" width="64" height="126" rx="8" fill="none" stroke="#E7541E" stroke-width="1.6"' + s.an(win(50, 100)) + '/>'));  sc(/^SK_Prop_ZhiShengJi001$/, '玩具直升机 · 骨骼网格', c => mk(2, 0, [[0, '骨骼至少包含主旋翼、尾桨、舱门；机腹留货箱挂点 Socket']], s =>
    '<ellipse cx="124" cy="128" rx="50" ry="5" fill="#E6DAC4"/>' + at(128, GY - 14, heli({ under: '<circle cx="0" cy="-8" r="2.4" fill="#E7541E"/>' }), 1.6) +
    lab(206, 16, '主旋翼', { to: [174, 49] }) + lab(28, 32, '尾桨', { to: [58, 68] }) + lab(210, 76, '舱门', { to: [126, 80] }) + lab(196, 138, '货箱挂点 Socket', { to: [128, 97] })));
  sc(/^SK_Prop_LaoShiDianHua001$/, '嗷呜座机 · 骨骼网格', c => mk(3, 0, [[0, '由存量静态网格改成骨骼网格：能张嘴、有舌头，拨盘能转，听筒能弹起']], s =>
    at(120, GY, phone({ mouth: s.an(tf('0,100:scale(1,.5)|50:scale(1.15,1.5)')), dial: lin('abspin', 3), hs: s.an(tf('0,100:translateY(0px) rotate(0deg)|50:translateY(-5px) rotate(-5deg)')) }), 2.2) +
    lab(206, 22, '听筒', { to: [162, GY - 70] }) + lab(206, 64, '拨盘', { to: [136, GY - 36] }) + lab(34, 96, '嘴 + 舌头', { to: [100, GY - 10] })));
  const cloakPath = '<path d="M-9 -50Q-26 -30 -22 -4H22Q26 -30 9 -50Z" fill="#6C5B9E" stroke="' + OUT + '" stroke-width="2" stroke-linejoin="round"/>';
  sc(/^SK_Prop_YinShenDouPeng001$/, '披在身上的形态', c => mk(3, 0, [[0, '披在角色身上的蒙皮形态：披上后对怪物不可见，队友始终看到半透明身影']], s =>
    s.hero(84, { behind: cloakPath }) + '<g opacity=".38">' + s.hero(164, { tag: false, behind: cloakPath }) + '</g>' + cap(164, GY + 11, '队友看到的半透明身影'), { dyn: 0 }));
  /* ================= 每个文件一格示意，再按资产拼成一张图 ================= */
  const pic = (src, x, y, w, h, extra) => src ? '<image href="' + esc(src) + '" x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" preserveAspectRatio="xMidYMid meet"' + (extra || '') + '/>' :
    '<rect x="' + (x + w * .2) + '" y="' + (y + h * .2) + '" width="' + w * .6 + '" height="' + h * .6 + '" rx="8" fill="#D8CBB8"' + (extra || '') + '/>';
  // 旧版 120×90 小图（UI / 图标 / 音效）沿用，嵌进新画布
  const img = pic;
  const A = (name, dur, extra) => ' style="animation:aa-' + name + ' ' + dur + 's ease-in-out infinite' + (extra ? ';' + extra : '') + '"';
  const svg = (body, dark) => ({ body, dark: !!dark });
  const miniMon = () => at(60, 62, '<path d="M-19 0q-3-40 19-46q22 6 19 46z" fill="#7B6A8E"/><circle cx="-6" cy="-27" r="3.4" fill="#fff"/><circle cx="6" cy="-27" r="3.4" fill="#fff"/><circle cx="-5.4" cy="-27" r="1.5"/><circle cx="6.6" cy="-27" r="1.5"/>', .72);
  function sfxPreview(a, n, src) {
    const loop = /Loop/.test(n) || /循环/.test(a.spec), heavy = /重|低音|闷|Slam|Heavy|Burp/.test(n + a.spec);
    const col = /Warn|Sos|红温|急/.test(n + a.spec) ? '#E04B4B' : /Heal|Boost|Bean|确认|充能/.test(n + a.spec) ? '#2A9E86' : '#E7A21E';
    const N = 16, x0 = 50, step = 4.1;
    const bars = Array.from({ length: N }, (_, i) => {
      const t = i / (N - 1);
      const env = loop ? .55 + .32 * Math.abs(Math.sin(i * .85)) + .1 * Math.cos(i * 2.1)
        : Math.max(.1, Math.exp(-i / (heavy ? 9 : 5.5)) * (i < 2 ? .45 + i * .35 : 1));
      const h = Math.max(4, env * 56), x = x0 + i * step;
      return '<rect x="' + x.toFixed(1) + '" y="' + (44 - h / 2).toFixed(1) + '" width="3" height="' + h.toFixed(1) + '" rx="1.5" fill="' + col + '" fill-opacity=".92" style="animation:aa-eq ' + (loop ? .9 : 1.7) + 's ease-in-out ' + (i * .05).toFixed(2) + 's infinite"/>';
    }).join('');
    const sweep = '<rect x="' + x0 + '" y="16" width="1.3" height="56" fill="#3E332A" opacity=".4" style="animation:aa-play ' + (loop ? 1.6 : 1.4) + 's linear infinite"/>';
    const axis = '<path d="M' + (x0 - 2) + ' 44H' + (x0 + (N - 1) * step + 5) + '" stroke="#E7DCC8" stroke-width="1.2"/>';
    return [svg(img(src, 4, 22, 40, 40) + axis + bars + sweep), loop ? 1 : 0, loop ? '音频 · 循环' : '音频 · 单次'];
  }

  function ui(n, a, src) {
    const s = n + ' ' + a.spec;
    const panel = (body, dk) => svg('<rect x="10" y="12" width="100" height="66" rx="8" fill="#2B2733" stroke="#5E5868"/>' + body, dk);
    if (/WeaponSlot/.test(n)) return [svg('<rect x="34" y="16" width="52" height="52" rx="8" fill="#3E3A46" stroke="' + (/Select/.test(n) ? '#FFC93C' : '#5E5868') + '" stroke-width="' + (/Select/.test(n) ? 3 : 1.5) + '"' + (/Select/.test(n) ? A('flash', 1.2) : '') + '/>' + img(src, 38, 20, 44, 44)), /Select/.test(n) ? 1 : 0, /Select/.test(n) ? '选中态（金框闪）' : '底板（无品质色）'];
    if (/EnergyBean/.test(n)) return [svg('<circle cx="60" cy="38" r="9" fill="#F7F1E6" stroke="#3E332A" stroke-width="2"/>' + [48, 72].map(x => '<circle cx="' + x + '" cy="18" r="5" fill="' + (/On/.test(n) ? '#4FE3FF' : '#8A8494') + '"' + (/On/.test(n) ? A('flash', 1) : '') + '/>').join('') + '<path d="M60 47V70" stroke="#3E332A" stroke-width="3"/>'), /On/.test(n) ? 1 : 0, /On/.test(n) ? '亮起' : '未亮（头顶 2 颗）'];
    if (/Ring/.test(n)) return [panel('<circle cx="60" cy="45" r="20" fill="none" stroke="#5E5868" stroke-width="6"/><circle cx="60" cy="45" r="20" fill="none" stroke="' + (/Tap/.test(n) ? '#9FD8FF' : '#FFC93C') + '" stroke-width="6" stroke-dasharray="126" transform="rotate(-90 60 45)" style="animation:aa-ring-fill 3s linear infinite"/>' + img(src, 48, 33, 24, 24)), 1, /Tap/.test(n) ? '连点进度环' : '剩余时长环'];
    if (/Gauge|Hp|Stamina|MorphHp|Progress|BeatBar|GainFlash/.test(n)) {
      const col = /Heat|Warn/.test(n) ? '#F04B2E' : /Water/.test(n) ? '#3FA9F5' : /Hp/.test(n) ? '#6CC870' : /Stamina/.test(n) ? '#2CE6B8' : '#FFC93C';
      const fill = /Warn/.test(n) ? '<rect x="22" y="38" width="76" height="14" rx="4" fill="' + col + '"' + A('flash', .4) + '/>' : /GainFlash/.test(n) ? '<rect x="22" y="38" width="44" height="14" rx="4" fill="' + col + '"/><rect x="66" y="38" width="22" height="14" fill="#fff"' + A('flash', .6) + '/><text x="78" y="32" font-size="10" fill="' + col + '" style="animation:aa-pt 1.2s ease-out infinite;--dx:0px;--dy:-14px">+35</text>' : '<rect x="22" y="38" width="76" height="14" rx="4" fill="' + col + '" style="transform-origin:0 50%;animation:aa-fill 3s linear infinite"/>';
      return [panel('<rect x="20" y="36" width="80" height="18" rx="5" fill="#1B1820" stroke="#5E5868"/>' + (/_Bg$/.test(n) ? '' : fill)), /_Bg$/.test(n) ? 0 : 1, /_Bg$/.test(n) ? '量条底板' : /Warn/.test(n) ? '警示闪烁' : /GainFlash/.test(n) ? '新增段高亮 + 飘字' : '3s 走满'];
    }
    if (/DurabilityCell/.test(n)) return [panel([0, 1, 2, 3, 4].map(i => '<rect x="' + (22 + i * 16) + '" y="38" width="12" height="14" rx="2" fill="' + (/On/.test(n) && i < 3 ? '#FFC93C' : '#5E5868') + '"/>').join('')), 0, /On/.test(n) ? '亮格' : '空格'];
    if (/Reticle|Marker/.test(n)) return [svg('<g style="animation:aa-spin 3s linear infinite"><circle cx="60" cy="45" r="20" fill="none" stroke="' + (/Heli/.test(n) ? '#2CE6B8' : '#F04B2E') + '" stroke-width="3" stroke-dasharray="14 8"/></g><circle cx="60" cy="45" r="3" fill="#F04B2E"/>' + (/Heli/.test(n) ? img(src, 48, 6, 24, 18, A('bob', 1)) : '')), 1, /Heli/.test(n) ? '头顶落点标记' : '预锁准星'];
    if (/SosButton|Accept|Decline/.test(n)) { const col = /Accept/.test(n) ? '#4BBF5A' : /Decline/.test(n) ? '#8A8494' : '#E04B4B'; return [svg('<circle cx="60" cy="45" r="22" fill="' + col + '"' + A('beat', 1) + '/><text x="60" y="49" text-anchor="middle" font-size="11" fill="#fff" font-weight="700">' + (/Accept/.test(n) ? '接听' : /Decline/.test(n) ? '挂断' : '求救') + '</text>'), 1, '按钮'] }
    if (/_ICON$/.test(n)) return [svg('<circle cx="60" cy="45" r="24" fill="#2B2733" stroke="#FFC93C" stroke-width="2"/>' + (/Skill/.test(n) ? miniMon() : img(src, 42, 27, 36, 36))), 0, /Skill/.test(n) ? '招式按钮图标' : 'Buff 图标'];
    if (/Badge/.test(n)) return [svg(img(src, 26, 12, 60, 60) + '<path d="M72 10h28v28z" fill="#9FE8FF"/><text x="92" y="22" font-size="8" fill="#26222E" font-weight="700">复</text>'), 0, '角标'];
    if (/Cell/.test(n)) return [panel('<rect x="26" y="28" width="30" height="30" rx="4" fill="#3E3A46" stroke="#8A8494" stroke-dasharray="3 2"/><rect x="64" y="28" width="30" height="30" rx="4" fill="#3E3A46" stroke="#8A8494" stroke-dasharray="3 2"/>'), 0, '货舱格 ×2'];
    if (/Cover/.test(n)) return [panel('<rect x="44" y="22" width="32" height="32" rx="4" fill="#FF8AD8"/><text x="60" y="44" text-anchor="middle" font-size="14" fill="#fff">♪</text>'), 0, '封面'];
    const card = /PhoneCard/.test(n) && /Bg/.test(n);
    const sos = /Sos/.test(n);
    return [panel('<rect x="10" y="12" width="100" height="14" rx="8" fill="' + (sos ? '#E04B4B' : '#3E3A46') + '"/>' + img(src, 18, 32, 34, 34) + '<rect x="58" y="36" width="42" height="5" rx="2" fill="#8A8494"/><rect x="58" y="47" width="30" height="5" rx="2" fill="#8A8494"/>' + (card ? '<rect x="10" y="74" width="100" height="4" rx="2" fill="#FFC93C" style="transform-origin:0 50%;animation:aa-fill 7s linear infinite reverse"/>' : '')), card ? 1 : 0, card ? '卡底 · 7s 倒计时退色' : /Bar/.test(n) ? '提示条' : /Tip/.test(n) ? '提示底图（文字走本地化）' : '面板底图'];
  }

  const TEXN = { B: '固有色', N: '法线', ORM: 'ORM', E: '自发光', Mask: '遮罩' };
  const sufOf = n => (n.match(/_(B|N|ORM|E|Mask)$/) || [])[1] || '';
  function swatch(c, n, x, y, w, h) {
    const k = sufOf(n), col = hexOf(c.a.spec) || '#4FE3FF';
    const bgc = { N: '#8080FF', ORM: '#7A7A7A', E: '#000', Mask: '#000' }[k] || '#fff';
    const f = { N: 'filter:grayscale(1) sepia(1) hue-rotate(195deg) saturate(2.4) brightness(1.15);opacity:.85', ORM: 'filter:grayscale(1) contrast(1.2)', E: 'filter:brightness(0) invert(1) drop-shadow(0 0 3px ' + col + ');opacity:.92', Mask: 'filter:grayscale(1) contrast(4) brightness(1.4)' }[k];
    return '<svg x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice"><rect width="100" height="100" fill="' + bgc + '"/>' + pic(c.src, 6, 6, 88, 88, f ? ' style="' + f + '"' : '') + '</svg>' +
      '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="5" fill="none" stroke="#D9CAB0" stroke-width="1.4"/>' +
      (k === 'ORM' ? ['#E04B4B', '#4BBF5A', '#4B7BE0'].map((cc, i) => '<rect x="' + P(x + i * w / 3) + '" y="' + (y + h - 5) + '" width="' + P(w / 3) + '" height="5" fill="' + cc + '"/>').join('') : '');
  }
  const NUM = '①②③④⑤⑥⑦⑧';
  // 一套模型贴图（B / N / ORM / E）并排成一张
  function texComposite(a, key) {
    const c = { a, key, src: ICON(key) }, n = a.names.length, gap = 8, w = Math.min(74, (224 - (n - 1) * gap) / n), x0 = (240 - (n * w + (n - 1) * gap)) / 2;
    const body = a.names.map((nm, i) => { const x = P(x0 + i * (w + gap)), k = sufOf(nm); return swatch(c, nm, +x, 24, w, w) + txt(+x + w / 2, 24 + w + 14, NUM[i] + ' ' + (TEXN[k] || k), { fs: 9, fw: 700, fill: '#5B4E42' }) + txt(+x + w / 2, 24 + w + 26, '_' + k + (k === 'ORM' ? ' · AO/粗糙/金属' : ''), { fs: 7.5 }); }).join('');
    return { svg: wrap('<rect width="240" height="150" fill="' + BG(0) + '"/>' + body, 0), steps: [], T: 0, dyn: 0, dark: false, labs: a.names.map(nm => TEXN[sufOf(nm)] || '贴图'), ti: '贴图 ×' + n + '（' + a.names.map(nm => TEXN[sufOf(nm)]).join(' / ') + '）' };
  }
  let uidN = 0;
  function cellOf(a, n, key) {
    const c = { a, n, key, src: ICON(key), s: n + ' ' + a.spec };
    if (/^SFX_/.test(n)) { const r = sfxPreview(a, n, c.src); return { vb: [120, 90], inner: r[0].body, dark: false, dyn: r[1], lab: r[2], steps: [], sig: 'sfx:' + n }; }
    for (let i = 0; i < SC.length; i++) if (SC[i][0].test(n)) { const r = SC[i][2](c); return Object.assign(r, { vb: [240, 150], ti: r.ti || SC[i][1], lab: SC[i][1], sig: 'sc' + i + (r.sig || '') }); }
    const ico = n.match(/_ICON_(\d)X(\d)$/);
    if (ico) {
      const w = +ico[1], h = +ico[2], cs = Math.min(34, 104 / Math.max(w, h * 1.25)), gx = 120 - w * cs / 2, gy = 70 - h * cs / 2;
      let cells = '';
      for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) cells += '<rect x="' + P(gx + x * cs) + '" y="' + P(gy + y * cs) + '" width="' + P(cs) + '" height="' + P(cs) + '" fill="#3E3A46" stroke="#5E5868"/>';
      return { vb: [240, 150], inner: '<rect width="240" height="150" fill="' + BG(0) + '"/><rect x="' + P(gx - 4) + '" y="' + P(gy - 4) + '" width="' + P(w * cs + 8) + '" height="' + P(h * cs + 8) + '" rx="4" fill="#2B2733"/>' + cells + pic(c.src, gx + 3, gy + 3, w * cs - 6, h * cs - 6) + txt(120, 142, '背包占格 ' + w + '×' + h, { fs: 9, fw: 700, fill: '#5B4E42' }), dark: false, dyn: 0, lab: '背包占格 ' + w + '×' + h, steps: [], sig: 'ico:' + n };
    }
    const ring = n.match(/^T_UI_(DurationRing|TapRing)_(Bg|Fill)$/);
    if (ring) {
      const col = ring[1] === 'TapRing' ? '#9FD8FF' : '#FFC93C', fill = ring[2] === 'Fill';
      return { vb: [120, 90], inner: '<rect x="10" y="12" width="100" height="66" rx="8" fill="#2B2733" stroke="#5E5868"/><circle cx="60" cy="45" r="20" fill="none" stroke="#5E5868" stroke-width="6"' + (fill ? ' stroke-opacity=".35" stroke-dasharray="3 3"' : '') + '/>' +
        (fill ? '<circle cx="60" cy="45" r="20" fill="none" stroke="' + col + '" stroke-width="6" stroke-dasharray="126" transform="rotate(-90 60 45)" style="animation:aa-ring-fill 3s linear infinite"/>' : ''), dark: false, dyn: fill ? 1 : 0, lab: fill ? (ring[1] === 'TapRing' ? '填充 · 随连点次数走' : '填充 · 随剩余时长走') : '环底', steps: [], sig: 'ui:' + n };
    }
    const skill = n.match(/^T_UI_Skill_(\w+)_ICON$/);
    if (skill) {
      const kind = { YaoYaoChe: 'car', MoTeGuai: 'man', BaoBaoXiong: 'bear' }[skill[1]];
      return { vb: [120, 90], inner: '<circle cx="60" cy="45" r="30" fill="#2B2733" stroke="#FFC93C" stroke-width="2.4"/>' + mon(60, { kind, y: kind === 'car' ? 58 : 66, s: kind === 'car' ? .78 : kind ? .58 : .8, tag: false }), dark: false, dyn: 0, lab: '招式按钮图标', steps: [], sig: 'ui:' + n };
    }
    if (/MusicPlayer_BeatBar$/.test(n)) return { vb: [120, 90], inner: '<rect x="10" y="12" width="100" height="66" rx="8" fill="#2B2733" stroke="#5E5868"/>' + [0, 1, 2, 3].map(i => '<rect x="' + (24 + i * 19) + '" y="' + (i === 3 ? 32 : 38) + '" width="14" height="' + (i === 3 ? 26 : 14) + '" rx="3" fill="#5E5868"/><rect x="' + (24 + i * 19) + '" y="' + (i === 3 ? 32 : 38) + '" width="14" height="' + (i === 3 ? 26 : 14) + '" rx="3" fill="' + (i === 3 ? '#FF5FA2' : '#FFC93C') + '" style="animation:' + win(i * 25, i * 25 + 24) + ' 2.4s linear infinite"/>').join(''), dark: false, dyn: 1, lab: '节拍条', steps: [], sig: 'ui:' + n };
    if (/^T_UI_/.test(n)) { const r = ui(n, a, c.src); return { vb: [120, 90], inner: r[0].body, dark: r[0].dark, dyn: r[1], lab: r[2], steps: [], sig: 'ui:' + n }; }
    if (/^S[MK]_/.test(n)) {
      const sk = /^SK_/.test(n);
      return { vb: [240, 150], inner: '<rect width="240" height="150" fill="' + BG(0) + '"/><ellipse cx="120" cy="124" rx="72" ry="9" fill="#EADFCB"/>' + pic(c.src, 54, 8, 132, 112) +
        (sk ? '<path d="M120 110V46M120 46L86 24M120 46L154 24M120 84L88 94M120 84L152 94" stroke="#F06A47" stroke-width="2" stroke-dasharray="4 3" fill="none"/>' + [[120, 46], [120, 84], [86, 24], [154, 24]].map(p => '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="3" fill="#F06A47"/>').join('') : '') +
        txt(120, 144, '图为策划案示意，仅供方向参考', { fs: 7.5 }), dark: false, dyn: 0, lab: sk ? '骨骼网格' : '静态网格', steps: sk ? [[0, '骨骼网格：橙色虚线示意可动关节']] : [], sig: 'm:' + n };
    }
    if (/^M_|^MI_/.test(n)) {
      const id = 'abu' + (uidN++);
      return { vb: [240, 150], inner: '<rect width="240" height="150" fill="' + BG(0) + '"/><defs><clipPath id="' + id + '"><circle cx="120" cy="72" r="54"/></clipPath><radialGradient id="' + id + 'g" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#fff" stop-opacity=".75"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".45"/></radialGradient></defs>' +
        '<g clip-path="url(#' + id + ')"><rect x="66" y="18" width="108" height="108" fill="#D9C7AE"/>' + pic(c.src, 52, 4, 136, 136) + '</g><circle cx="120" cy="72" r="54" fill="url(#' + id + 'g)"/>' + txt(120, 144, '材质球示意', { fs: 7.5 }), dark: false, dyn: 0, lab: '材质球', steps: [], sig: 'mat:' + n };
    }
    if (/^T_/.test(n)) return { vb: [240, 150], inner: '<rect width="240" height="150" fill="' + BG(0) + '"/>' + swatch(c, n, 66, 12, 108, 108) + txt(120, 138, TEXN[sufOf(n)] || '贴图', { fs: 9, fw: 700, fill: '#5B4E42' }), dark: false, dyn: 0, lab: TEXN[sufOf(n)] || '贴图', steps: [], sig: 'tex:' + n };
    return { vb: [240, 150], inner: '<rect width="240" height="150" fill="' + BG(0) + '"/>' + pic(c.src, 70, 20, 100, 100) + txt(120, 140, '示意待补', { fs: 8 }), dark: false, dyn: 0, lab: '示意', steps: [], sig: 'x:' + n, missing: 1 };
  }
  const LABFIX = [[/MorphHp_Bg$/, '血条底板'], [/MorphHp_Fill$/, '血条填充'], [/HeliLoad_Panel$/, '面板底图'], [/HeliLoad_Cell$/, '货舱格'], [/DurabilityCell_Off$/, '空格'], [/DurabilityCell_On$/, '亮格'], [/_Beat_0(\d)$/, 'Beat 段']];
  function specLabs(a) {
    const first = String(a.spec).split('。')[0], i = first.indexOf('：');
    if (i < 0) return null;
    const parts = first.slice(i + 1).split(/、| \/ /).map(s => s.trim()).filter(Boolean);
    return parts.length === a.names.length ? parts : null;
  }
  const nest = (c, x, y, w, h) => '<svg x="' + P(x) + '" y="' + P(y) + '" width="' + P(w) + '" height="' + P(h) + '" viewBox="0 0 ' + c.vb[0] + ' ' + c.vb[1] + '">' + c.inner + '</svg>';
  const pvCache = new Map();
  // 一个资产一张示意图：单文件铺满；多文件按格拼在一起并编号
  function previewOf(id, key) {
    const ck = id + '|' + key;
    if (pvCache.has(ck)) return pvCache.get(ck);
    const a = D.assets[id];
    let r;
    if (a.names.length > 1 && a.names.every(n => /^T_/.test(n) && !/^T_UI_/.test(n) && sufOf(n)) && !SC.some(s => s[0].test(a.names[0]))) r = texComposite(a, key);
    else {
      const cells = [];
      a.names.forEach((n, i) => { const c = cellOf(a, n, key), p = cells.find(x => x.sig === c.sig); if (p) p.idx.push(i); else { c.idx = [i]; cells.push(c); } });
      if (cells.length === 1) {
        const c = cells[0];
        r = { svg: wrap(c.vb[0] === 240 ? c.inner : '<rect width="240" height="150" fill="' + BG(c.dark) + '"/>' + nest(c, 0, 0, 240, 150), c.dark), steps: c.steps || [], T: c.T || 0, dyn: c.dyn, dark: c.dark, ti: c.ti, labs: a.names.map(() => c.lab), missing: c.missing };
      } else {
        const n = cells.length, cols = n <= 4 ? 2 : 3, rows = Math.ceil(n / cols), gap = 4, cw = (240 - gap * (cols + 1)) / cols, ch = Math.min(cw * .7, (150 - gap * (rows + 1)) / rows), y0 = (150 - rows * ch - (rows - 1) * gap) / 2;
        const body = cells.map((c, i) => { const x = gap + (i % cols) * (cw + gap) + (i >= n - (n % cols) && n % cols ? (cols - n % cols) * (cw + gap) / 2 : 0), y = y0 + ((i / cols) | 0) * (ch + gap); return '<rect x="' + P(x) + '" y="' + P(y) + '" width="' + P(cw) + '" height="' + P(ch) + '" rx="5" fill="' + BG(c.dark) + '"/>' + nest(c, x, y, cw, ch) + '<circle cx="' + P(x + 9) + '" cy="' + P(y + 9) + '" r="7" fill="#3E332A"/>' + txt(x + 9, y + 12, String(i + 1), { fs: 9, fw: 700, fill: '#FFF8EE' }); }).join('');
        const labs = []; cells.forEach(c => c.idx.forEach(i => { labs[i] = c.lab; }));
        const sl = specLabs(a);
        a.names.forEach((nm, i) => { const f = LABFIX.find(x => x[0].test(nm)); if (sl) labs[i] = sl[i]; else if (f) labs[i] = f[1] + (/Beat_0/.test(nm) ? ' ' + nm.slice(-1) : ''); });
        r = { svg: wrap('<rect width="240" height="150" fill="#EFE5D2"/>' + body, 0), steps: [], T: 0, dyn: cells.some(c => c.dyn), dark: false, labs, tile: cells.map(c => c.idx),
          cells: cells.map(c => ({ idx: c.idx, svg: wrap(c.vb[0] === 240 ? c.inner : '<rect width="240" height="150" fill="' + BG(c.dark) + '"/>' + nest(c, 0, 0, 240, 150), c.dark) })) };
      }
    }
    kfFlush();
    pvCache.set(ck, r);
    return r;
  }  const KFCSS = `
.ab2{display:block;width:100%;height:auto}
.ab2 *{transform-box:fill-box;transform-origin:center}
.ab2 [transform],.ab2 .aj{transform-box:view-box;transform-origin:0 0}
.ab2 text{font-family:inherit}
@keyframes abflow{0%{transform:translate(0,0) scale(.5);opacity:0}12%{opacity:1}100%{transform:translate(var(--dx),var(--dy)) scale(1.25);opacity:0}}
@keyframes abflick{from{transform:scale(.85,.7)}to{transform:scale(1.05,1.15)}}
@keyframes abblink{0%{opacity:1}100%{opacity:.1}}
@keyframes aborb{0%,100%{transform:translate(15px,0)}25%{transform:translate(0,4px)}50%{transform:translate(-15px,0)}75%{transform:translate(0,-4px)}}
@keyframes abw1{0%,100%{transform:rotate(-26deg)}50%{transform:rotate(26deg)}}
@keyframes abw2{0%,100%{transform:rotate(26deg)}50%{transform:rotate(-26deg)}}
@keyframes abrot{0%,100%{transform:scaleX(1)}50%{transform:scaleX(.12)}}
@keyframes abspin{to{transform:rotate(360deg)}}
@keyframes abshk{0%,100%{transform:rotate(-28deg)}50%{transform:rotate(-52deg)}}
@keyframes abwob{0%,100%{transform:scale(1,1)}50%{transform:scale(1.06,.94)}}
@keyframes abflail{0%,100%{transform:rotate(-150deg)}50%{transform:rotate(-40deg)}}
@keyframes abtilt{0%,100%{transform:rotate(-7deg)}50%{transform:rotate(7deg)}}
@keyframes abdial{0%,100%{transform:rotate(-100deg)}50%{transform:rotate(-84deg)}}
@keyframes abjit{0%,100%{transform:translate(-1.5px,0)}50%{transform:translate(1.5px,0)}}
@keyframes abbob{0%,100%{transform:translateY(0)}50%{transform:translateY(-5px)}}
@keyframes abpulse{0%,100%{opacity:.25}50%{opacity:1}}
@keyframes abpat{0%,100%{transform:rotate(-30deg)}50%{transform:rotate(50deg)}}
@keyframes abhue{to{filter:hue-rotate(360deg)}}
@keyframes abdash{to{stroke-dashoffset:-16}}@keyframes abdash100{to{stroke-dashoffset:-100}}
`;
  const UICSS = `
.abart{margin-top:16px;font-size:14px;--ab-line:#E4D9C6;--ab-mut:#8A7C70;--ab-ink:#3E332A}
.abart-top{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;padding:9px 13px;border:1px solid var(--ab-line);border-radius:10px;background:#FFFDF8}
.abart-top b{font-size:14px;letter-spacing:.02em}
.abart-n{font-size:12.5px;color:var(--ab-mut);font-variant-numeric:tabular-nums}
.abart-bar{flex:1 1 140px;max-width:300px;height:5px;border-radius:3px;background:#EDE3D2;overflow:hidden}
.abart-bar i{display:block;height:100%;background:#2A9E86;transition:width .3s}
.abart-f{margin-left:auto;display:flex;align-items:center;gap:5px;font-size:12.5px;color:var(--ab-mut);cursor:pointer;user-select:none}
.abart-show{font-size:12.5px;font-weight:700;color:#2A6FB8;text-decoration:none}
.abart-show:hover{text-decoration:underline}
.abart-tip{margin:8px 2px 0;font-size:12.5px;line-height:1.6;color:var(--ab-mut)}
.abart-tip.err{color:#B23A2B}
.abart-tip a{color:#2A6FB8;font-weight:700}
.abart-how{display:flex;flex-wrap:wrap;gap:6px 16px;margin:8px 0 0;padding:8px 12px;border-radius:9px;background:#F6EFE1;font-size:12.5px;line-height:1.5;color:#6B5B4B}
.abart-how span{display:inline-flex;align-items:center;gap:6px}
.abart-how i{flex:none;width:22px;height:14px;border-radius:3px;border:1px solid #D9CAB0}
.abart-how i.lt{background:#FBF5E9}.abart-how i.dk{background:#2A2632;border-color:#2A2632}
.abart-how i.st{width:auto;height:auto;border:0;border-radius:99px;padding:0 7px;background:#3E332A;color:#FFF8EE;font-style:normal;font-size:11px;line-height:17px}
.abart-tabs{display:flex;flex-wrap:wrap;gap:5px;margin:10px 0 0}
.abart-tabs button{display:flex;align-items:center;gap:5px;font:inherit;font-size:13px;padding:4px 11px;border-radius:7px;border:1px solid var(--ab-line);background:#FFFDF8;color:#5B4E42;cursor:pointer}
.abart-tabs button b{font-size:10.5px;line-height:15px;font-variant-numeric:tabular-nums;background:#EDE3D2;border-radius:99px;padding:0 6px;color:#7A6A5A}
.abart-tabs button.on{background:#3E332A;border-color:#3E332A;color:#FFF8EE}
.abart-tabs button.on b{background:#5C4E40;color:#FFE9C4}
.abart-g{margin-top:20px}
.abart-g>h4{display:flex;align-items:baseline;gap:8px;margin:0 0 8px;font-size:14px;font-weight:700;color:#453A30;letter-spacing:.02em}
.abart-g>h4:before{content:"";align-self:center;width:4px;height:15px;border-radius:2px;background:#E7A21E}
.abart-g>h4 b{font-size:12px;font-weight:700;color:#9A8A79;font-variant-numeric:tabular-nums}
.abart-g>h4 small{font-weight:400;font-size:12px;color:#A9998A}
.abart ul.abr-list{list-style:none;margin:0;padding:0;display:grid;gap:10px}
.abr{display:grid;grid-template-columns:300px minmax(0,1fr) auto;gap:6px 18px;padding:12px;border:1px solid var(--ab-line);border-radius:12px;background:#FFFDF8;min-width:0}
.abr.sta{grid-template-columns:216px minmax(0,1fr) auto}
.abr.ok{background:#F5F3EC}
.abr.ok .abr-fig{opacity:.75}
.abr-pv{display:grid;gap:7px;align-content:start;min-width:0}
.abr-fig{position:relative;display:block;width:100%;padding:0;border:1px solid #E6DAC6;border-radius:10px;background:#FBF5E9;cursor:zoom-in;overflow:hidden;line-height:0;transition:box-shadow .15s}
.abr-fig:hover{box-shadow:0 0 0 3px rgba(231,162,30,.35)}
.abr-fig .bd{position:absolute;left:7px;top:7px;display:flex;align-items:center;gap:4px;font-size:11px;line-height:17px;padding:0 7px;border-radius:99px;background:rgba(255,253,248,.92);color:#5B4E42;box-shadow:0 1px 2px rgba(0,0,0,.12)}
.abr-fig .bd:before{content:"";width:6px;height:6px;border-radius:50%;background:#5C82C0}
.abr-fig .bd.dyn:before{background:#2A9E86;box-shadow:0 0 0 3px rgba(42,158,134,.18)}
.abr-fig .zm{position:absolute;right:7px;bottom:7px;font-size:11px;line-height:17px;padding:0 7px;border-radius:99px;background:rgba(62,51,42,.78);color:#FFF8EE;opacity:0;transition:opacity .15s}
.abr-fig:hover .zm{opacity:1}
.abr-strip{list-style:none;margin:2px 0 0;padding:0;display:flex;flex-wrap:wrap;gap:6px}
.abr-strip>li{flex:1 1 150px;min-width:0;max-width:212px;display:grid;gap:3px;align-content:start;padding:3px 3px 5px;border:1.5px solid #E6DAC6;border-radius:9px;color:#8A7C70}
.abr-strip>li>div{border-radius:6px;overflow:hidden;line-height:0}
.abr-strip>li>p{margin:0;padding:0 3px;display:flex;gap:5px;align-items:baseline;font-size:12px;line-height:1.4;color:inherit}
.abr-strip>li>p i{flex:none;width:15px;height:15px;border-radius:50%;border:1px solid currentColor;font-style:normal;font-size:10px;line-height:13px;text-align:center;font-weight:700}
.abr-strip>li{cursor:zoom-in}
.abr-strip>li:hover>div{box-shadow:0 0 0 2px rgba(231,162,30,.5)}
.abr-strip>li:focus-visible{outline:2px solid #E7A21E;outline-offset:1px}
.abr-strip.frozen>li{animation:none!important;cursor:pointer}
.abr-strip.frozen>li.sel{border-color:#E7541E;background-color:#FFF0E4;color:#2E2620}
.ablb .abr-strip{justify-content:center}
.ablb .abr-strip>li{flex-basis:180px;max-width:250px}
.abr-cap{margin:0;font-size:12px;line-height:1.55;color:#6B5B4B}
.abr-tx{display:grid;gap:7px;align-content:start;min-width:0}
.abr-h{display:flex;flex-wrap:wrap;align-items:center;gap:6px}
.abr-h h5{margin:0 4px 0 0;font-size:16px;line-height:1.35;font-weight:700;color:#2E2620;letter-spacing:.01em}
.tg{font-size:11px;line-height:18px;padding:0 7px;border-radius:5px;background:#F1EADD;color:#6B5B4B;white-space:nowrap}
.tg.p0{background:#FAE3DE;color:#B23A2B;font-weight:700}
.tg.p1{background:#FBEED2;color:#9A6A0B;font-weight:700}
.tg.p2{background:#EEEAE2;color:#7A6A5A;font-weight:700}
.tg.new{background:#DDF0E9;color:#1E7A67}
.tg.mod{background:#E4ECFA;color:#2A5E96}
.tg.q{background:#FBEED2;color:#9A6A0B}
.tg.kind{background:transparent;border:1px solid #E4D9C6;color:#8A7C70;line-height:16px}
.abr-files{list-style:none;margin:0;padding:0;display:grid;gap:3px}
.abr-files li{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 8px;min-width:0}
.abr-files .no{flex:none;font-size:11px;font-weight:700;color:#FFF8EE;background:#3E332A;border-radius:50%;width:16px;height:16px;line-height:16px;text-align:center;align-self:center}
.abr-files code{font:12.5px/1.5 ui-monospace,Consolas,monospace;color:#3E332A;background:#F4ECDD;border-radius:5px;padding:1px 7px;overflow-wrap:anywhere;cursor:copy}
.abr-files code:hover{background:#FBEED2}
.abr-files code.done{background:#DDF0E9}
.abr-files .lb{font-size:12px;color:#8A7C70}
.abr-req{margin:0;padding:0 0 0 1.15em;font-size:14px;line-height:1.65;color:#3E332A}
.abr-req li{margin:0;padding:0}
.abr-req li::marker{color:#E7A21E}
p.abr-req{padding:0}
.abr-req.dim{color:#8A7C70;font-size:13px}
.abart-kv{display:flex;flex-wrap:wrap;gap:5px}
.abart-kv span{display:inline-flex;align-items:center;gap:5px;font-size:12px;line-height:20px;padding:0 8px 0 0;border-radius:6px;background:#EAF1FA;color:#24507F;font-variant-numeric:tabular-nums}
.abart-kv span i{font-style:normal;align-self:stretch;display:flex;align-items:center;padding:0 6px;border-radius:6px 0 0 6px;background:#D6E4F5;color:#4A6C92;font-size:11px}
.abart-kv span b{width:11px;height:11px;border-radius:3px;border:1px solid rgba(0,0,0,.18)}
.abart-dir{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 6px;margin:0;font-size:11.5px;line-height:1.6;color:#9A8A79;word-break:break-all}
.abart-dir i{font-style:normal;flex:none;background:#F1EADD;border-radius:4px;padding:0 5px;font-size:10.5px;line-height:16px;color:#7A6A5A}
.abart-dir i.sp{margin-left:10px}
.abart-dir .id{font:11.5px/1.6 ui-monospace,Consolas,monospace;color:#A9998A;letter-spacing:.03em;margin-right:6px}
.abr-side{display:grid;gap:8px;align-content:start;justify-items:end;text-align:right;min-width:92px}
.abr-done{display:flex;align-items:center;gap:6px;font-size:12.5px;color:#5B4E42;cursor:pointer;user-select:none;white-space:nowrap;padding:3px 9px;border:1px solid var(--ab-line);border-radius:7px;background:#fff}
.abr-done input{margin:0;width:15px;height:15px;cursor:pointer;accent-color:#2A9E86}
.abr.ok .abr-done{background:#DDF0E9;border-color:#B9DDD1;color:#1E7A67;font-weight:700}
.abr-done input:disabled{cursor:not-allowed}
.abart-cm{grid-column:1/-1;display:grid;gap:6px;margin-top:2px;padding:8px 0 0;border-top:1px dashed #EDE3D2}
.abart-cm ol{list-style:none;margin:0;padding:0;display:grid;gap:4px}
.abart-cm ol li{display:flex;gap:8px;align-items:baseline;padding:5px 9px;border-radius:7px;background:#FFF4DE;font-size:13px;line-height:1.55;color:#453A30}
.abart-del{flex:none;margin-left:auto;font:inherit;font-size:11.5px;line-height:18px;padding:0 8px;border-radius:5px;border:1px solid #E8D5AE;background:#FFFDF8;color:#9A6A3A;cursor:pointer}
.abart-del:hover{border-color:#E3B5AB;background:#FBE9E5;color:#B23A2B}
.abart-cm time{flex:none;font:11px/1.6 ui-monospace,Consolas,monospace;color:#B08A4A}
.abart-cm ol li span{white-space:pre-wrap;word-break:break-word}
.abart-cmb{font:inherit;font-size:12px;line-height:22px;padding:0 9px;border-radius:6px;border:1px dashed #D9C9AE;background:transparent;color:#8A6A3A;cursor:pointer;white-space:nowrap}
.abart-cmb.has{border-style:solid;background:#FFF4DE}
.abart-cmb:hover{border-style:solid;background:#FFF8EA}
.abart-ed{display:grid;gap:6px}
.abart-ed textarea{font:inherit;font-size:13px;line-height:1.55;padding:7px 9px;border:1px solid #E0CFAF;border-radius:8px;background:#fff;resize:vertical;min-height:52px;outline:none}
.abart-ed textarea:focus{border-color:#E7A21E;box-shadow:0 0 0 3px rgba(231,162,30,.16)}
.abart-eb{display:flex;gap:6px}
.abart-eb button{font:inherit;font-size:12.5px;padding:4px 12px;border-radius:6px;border:1px solid #E4D9C6;background:#FFFDF8;color:#5B4E42;cursor:pointer}
.abart-eb button.go{background:#3E332A;border-color:#3E332A;color:#FFF8EE;font-weight:700}
.abart-empty{font-size:12.5px;color:#9A8A79;padding:5px 0}
.abart-note{font-size:11.5px;line-height:1.6;color:#A9998A;margin:12px 0 0}
.abart-source{font-size:11.5px;color:#A9998A;margin:10px 0 0;padding-top:9px;border-top:1px dashed #E4D9C6}
.abart-fab{position:fixed;right:18px;bottom:18px;z-index:60;display:flex;align-items:center;gap:6px;font:inherit;font-size:13.5px;font-weight:700;cursor:pointer;padding:9px 15px;border-radius:99px;border:0;background:#3E332A;color:#FFF8EE;box-shadow:0 6px 20px rgba(62,51,42,.3)}
.abart-fab[hidden]{display:none}
.abart-fab b{font-size:10.5px;line-height:17px;background:#E7A21E;color:#3E332A;border-radius:99px;padding:0 7px;font-variant-numeric:tabular-nums}
.subnav a.abart-nav{background:#3E332A!important;color:#FFF8EE!important;border-color:#3E332A!important}
.abart-lb{position:fixed;inset:0;z-index:90;display:grid;place-items:center;background:rgba(38,32,26,.66);backdrop-filter:blur(2px);padding:20px;overflow:auto}
.abart-lb[hidden]{display:none}
.ablb{display:grid;grid-template-rows:auto minmax(0,1fr);width:min(900px,96vw);max-height:94vh;overflow:hidden;background:#FFFDF8;border-radius:16px;box-shadow:0 24px 60px rgba(0,0,0,.35);font-size:14px;color:#3E332A}
.ablb-hd{display:flex;align-items:center;gap:10px;padding:10px 12px 10px 18px;border-bottom:1px solid #EDE3D2}
.ablb-hd h5{flex:1;min-width:0;margin:0;font-size:17px;line-height:1.4}
.ablb-hd h5 small{margin-left:8px;font-weight:400;font-size:12px;color:#9A8A79}
.ablb-x{flex:none;width:36px;height:36px;border-radius:50%;border:0;background:#3E332A;color:#FFF8EE;font-size:22px;line-height:34px;cursor:pointer}
.ablb-x:hover,.ablb-x:focus-visible{background:#E7541E;outline:none}
.ablb-bd{overflow:auto;display:grid;gap:10px;align-content:start;padding:14px 18px 18px}
.ablb-main{cursor:default}
.ablb-ctl{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:6px 12px;min-height:28px;font-size:13px;color:#6B5B4B}
.ablb-ctl button{font:inherit;font-size:13px;font-weight:700;padding:3px 14px;border-radius:99px;border:0;background:#3E332A;color:#FFF8EE;cursor:pointer}
.ablb-cells{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:12px}
.ablb-cells figure{margin:0;display:grid;gap:5px;align-content:start}
.ablb-cells figure>div{border:1px solid #E6DAC6;border-radius:10px;overflow:hidden;line-height:0}
.ablb-cells figcaption{display:flex;gap:7px;align-items:flex-start;font-size:12.5px;line-height:1.5;color:#6B5B4B}
.ablb-cells figcaption i{flex:none;width:17px;height:17px;margin-top:1px;border-radius:50%;background:#3E332A;color:#FFF8EE;font-style:normal;font-size:11px;line-height:17px;text-align:center;font-weight:700}
.ablb-cells figcaption span{display:flex;flex-wrap:wrap;gap:1px 8px;align-items:baseline;min-width:0}
.ablb-cells code{font:12px/1.5 ui-monospace,Consolas,monospace;color:#3E332A;overflow-wrap:anywhere}
.ablb-cells em{font-style:normal;color:#8A7C70}
.ablb-main{border:1px solid #E6DAC6;border-radius:12px;overflow:hidden;line-height:0;max-width:640px;width:100%;justify-self:center}
.ablb .abr-cap{text-align:center;font-size:13px}
.ablb-sub{margin:4px 0 0;font-size:12px;font-weight:700;color:#8A7C70;letter-spacing:.04em}
.ablb-files{margin:0;font:12px/1.6 ui-monospace,Consolas,monospace;color:#5B4E42;word-break:break-all}
.ablb-spec{margin:0;font-size:13.5px;line-height:1.65;color:#453A30}
@media (max-width:900px){
.abr,.abr.sta{grid-template-columns:230px minmax(0,1fr);gap:8px 14px}
.abr.sta{grid-template-columns:170px minmax(0,1fr)}
.abr-side{grid-column:1/-1;grid-auto-flow:column;justify-content:start;justify-items:start;align-items:center;text-align:left}}
@media (max-width:620px){
.abr,.abr.sta{grid-template-columns:minmax(0,1fr);padding:10px}
.abr.sta .abr-pv{max-width:260px}
.abr-pv{max-width:420px}
.abr-strip>li{flex:1 1 130px;max-width:200px}
.abr-h h5{font-size:15px}
.abr-req{font-size:13.5px}
.abart-fab{right:10px;bottom:10px;padding:8px 12px}
.abart-top{gap:6px 9px;padding:8px 10px}
.ablb-bd{padding:10px 12px 14px}
.ablb-hd{padding-left:12px}}
@keyframes aa-flash{0%,100%{opacity:.25}50%{opacity:1}}
@keyframes aa-fill{from{transform:scaleX(0)}to{transform:scaleX(1)}}
@keyframes aa-ring-fill{from{stroke-dashoffset:126}to{stroke-dashoffset:0}}
@keyframes aa-spin{to{transform:rotate(360deg)}}
@keyframes aa-bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-6px)}}
@keyframes aa-beat{0%,100%{transform:scale(1)}50%{transform:scale(1.08)}}
@keyframes aa-pt{0%{transform:translate(0,0);opacity:0}15%{opacity:1}100%{transform:translate(var(--dx),var(--dy));opacity:0}}
@keyframes aa-eq{0%,100%{transform:scaleY(1)}50%{transform:scaleY(.55)}}
@keyframes aa-play{0%{transform:translateX(0);opacity:.7}100%{transform:translateX(64px);opacity:.7}}
@media (prefers-reduced-motion:reduce){.ab2 *,.abr-strip>li{animation-play-state:paused!important}}
/* ---------- 美术资产总览 ---------- */
.ovo{--ab-line:#E4D9C6;--ab-mut:#8A7C70;--ab-ink:#3E332A;margin-top:14px;font-size:14px;color:var(--ab-ink)}
.ovo-set{padding:12px 14px;border:1px solid var(--ab-line);border-radius:12px;background:#FFFDF8}
.ovo-row{display:flex;flex-wrap:wrap;gap:10px 16px;align-items:flex-end}
.ovo-row label,.ovo-days label{display:grid;gap:3px;font-size:12.5px;color:#6B5B4B}
.ovo-row label span small,.ovo-days label span small{display:block;font-size:11px;font-weight:400;color:#A9998A;line-height:1.3}
.ovo input[type=number]{width:92px;font:inherit;font-size:14px;padding:5px 8px;border:1px solid #D9CAB0;border-radius:7px;background:#fff;color:#2E2620;font-variant-numeric:tabular-nums}
.ovo input[type=number]:focus{outline:2px solid #E7A21E;outline-offset:0;border-color:#E7A21E}
.ovo-row label.ck{display:flex;align-items:center;gap:6px;align-self:center}
.ovo-row button{font:inherit;font-size:12.5px;padding:5px 12px;border-radius:7px;border:1px solid #D9CAB0;background:#FBF5E9;color:#6B5B4B;cursor:pointer;align-self:center}
.ovo-row button:hover{background:#F2E8D5}
.ovo details{margin-top:10px}
.ovo summary{cursor:pointer;font-size:12.5px;font-weight:700;color:#6B5B4B}
.ovo-days{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:8px 12px;margin-top:8px}
.ovo-hint{margin:8px 2px 0;font-size:12.5px;line-height:1.6;color:var(--ab-mut)}
.ovo-res{min-width:0}
.ovo-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px;margin-top:12px}
.ovo-k{--c:#3E332A;display:grid;gap:2px;padding:11px 14px;border:1px solid var(--ab-line);border-top:3px solid var(--c);border-radius:12px;background:#FFFDF8}
.ovo-k small{font-size:12px;color:var(--ab-mut)}
.ovo-k b{font-size:28px;line-height:1.15;font-weight:800;color:var(--c);font-variant-numeric:tabular-nums}
.ovo-k b em{font-style:normal;font-size:13px;font-weight:600;color:#6B5B4B;margin-left:2px}
.ovo-k span{font-size:12px;line-height:1.5;color:var(--ab-mut)}
.ovo-h{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 10px;margin:22px 0 8px;font-size:14.5px;font-weight:700;color:#453A30}
.ovo-h:before{content:"";align-self:center;width:4px;height:15px;border-radius:2px;background:#E7A21E}
.ovo-h small{font-weight:400;font-size:12px;color:#A9998A}
.ovo-seq{display:flex;gap:3px;height:34px;margin:0 0 10px}
.ovo-seq span{display:flex;align-items:center;gap:6px;padding:0 10px;min-width:64px;border-radius:7px;font-size:12.5px;font-weight:700;color:#fff;white-space:nowrap;overflow:hidden}
.ovo-seq b{font-size:11px;background:rgba(0,0,0,.2);border-radius:99px;padding:0 6px}
.ovo-seq .sp0{background:#D8573A}.ovo-seq .sp1{background:#E7A21E}.ovo-seq .sp2{background:#9A8A79}
.ovo-tw{overflow-x:auto;border:1px solid var(--ab-line);border-radius:12px;background:#FFFDF8}
.ovo-t{width:100%;border-collapse:collapse;font-size:13px;font-variant-numeric:tabular-nums}
.ovo-t th{padding:8px 12px;text-align:left;font-size:12px;font-weight:700;color:var(--ab-mut);background:#F6EFE1;border-bottom:1px solid var(--ab-line);white-space:nowrap}
.ovo-t td{padding:7px 12px;border-bottom:1px solid #F0E7D6;white-space:nowrap}
.ovo-t tr:last-child td{border-bottom:0}
.ovo-t td small{color:#A9998A;font-size:11.5px}
.ovo-t td.ovo-bar{width:34%;min-width:120px}
.ovo-t td.ovo-bar span{display:block;height:8px;border-radius:4px;background:#EDE3D2;overflow:hidden}
.ovo-t td.ovo-bar i{display:block;height:100%;border-radius:4px}
.ovo-t a{color:#2A6FB8;font-weight:700;text-decoration:none}
.ovo-t a:hover{text-decoration:underline}
.ovo-dot{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:7px;vertical-align:baseline}
.ovo .tg{display:inline-block;font-size:11px;font-weight:700;line-height:17px;padding:0 7px;border-radius:99px}
@media (max-width:620px){.ovo-k b{font-size:24px}.ovo input[type=number]{width:80px}.ovo-t td.ovo-bar{display:none}.ovo-t th:nth-child(4):not(:last-child){display:none}}

.ovo-types button{padding:4px 10px}
.ovo-types .ovo-dot{margin-right:0}
.ovo-types button.on .ovo-dot{box-shadow:0 0 0 2px rgba(255,255,255,.5)}
.ovo-i{margin-top:16px}
.ovo-i>h4{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 10px;margin:0 0 6px;font-size:14.5px;font-weight:700;color:#453A30}
.ovo-i>h4 a{color:#2A6FB8;text-decoration:none}
.ovo-i>h4 a:hover{text-decoration:underline}
.ovo-i>h4 small{font-weight:400;font-size:12px;color:#A9998A}
.ovo-i>ul{list-style:none;margin:0;padding:0;border:1px solid var(--ab-line);border-radius:12px;background:#FFFDF8;overflow:hidden}
.ovo-r{display:grid;grid-template-columns:34px minmax(0,1fr) minmax(150px,32%);align-items:center;gap:8px 12px;padding:8px 12px;border-bottom:1px solid #F0E7D6}
.ovo-r:last-child{border-bottom:0}
.ovo-r.ok{background:#F5F3EC}
.ovo-r.ok .ovo-n b{color:#9A8A79;text-decoration:line-through}
.ovo-c{display:grid;place-items:center;cursor:pointer}
.ovo-c input{width:18px;height:18px;accent-color:#2A9E86;cursor:pointer}
.ovo-c input:disabled{cursor:not-allowed}
.ovo-n{display:flex;flex-wrap:wrap;align-items:center;gap:3px 7px;min-width:0}
.ovo-n b{font-size:14px;color:#2E2620}
.ovo-n code{flex-basis:100%;font:11.5px/1.45 ui-monospace,Consolas,monospace;color:#9A8A79;overflow-wrap:anywhere}
.ovo-n .tg{display:inline-flex;align-items:center;gap:4px}
.ovo-n .tg .ovo-dot{margin-right:0;width:7px;height:7px}
.ovo-d{display:flex;align-items:center;gap:8px;min-width:0}
.ovo-d span{flex:1;height:8px;border-radius:4px;background:#EDE3D2;overflow:hidden;min-width:60px}
.ovo-d span i{display:block;height:100%;border-radius:4px}
.ovo-d b{flex:none;min-width:48px;text-align:right;font-size:13px;font-variant-numeric:tabular-nums;color:#453A30}
.ovo-r.ok .ovo-d b{color:#A9998A}
.ovo-empty{margin:6px 2px;font-size:12.5px;color:var(--ab-mut)}
@media (max-width:620px){.ovo-r{grid-template-columns:30px minmax(0,1fr)}.ovo-d{grid-column:2}}
`;

  /* ================= 美术资产总览：逐项工期（并行制作）+ 勾选完成，勾选即时影响剩余工时 ================= */
  const OV_DOCS = {
    W: { n: '武器', c: '#E8643C', path: '武器/V0.9/ABGame_武器策划_V0.9.html', review: 'weapon-v9' },
    L: { n: '功能战利品', c: '#E7A21E', path: '功能战利品/V0.8/ABGame_功能战利品策划_V0.8.html' },
    M: { n: '药品', c: '#E05A6D', path: '药品/V0.4/ABGame_药品策划_V0.4.html' }
  };
  const OV_GCOL = { mod: '#C77B3C', mat: '#B59A6B', tex: '#8E8A6A', pani: '#D2693F', ani: '#E7A21E', ico: '#6FA86B', vfx: '#7F6BD6', vfxres: '#A596E0', ui: '#3D8FF0', hit: '#CC5C7C', sfx: '#2A9E86' };
  // 占位工期（人天 / 单位）。没有团队实际产能数据，按常见做法给的起点，页面里可逐类修改。
  const OV_DAYS = { mod: 3, mat: .5, tex: .4, pani: 2, ani: 1.5, ico: .5, vfx: 2, vfxres: .75, ui: .4, hit: 1.5, sfx: .5 };
  const OV_UNIT = { tex: '每个文件', ui: '每个文件' };
  const OV_GDEF = ['ani', 'pani', 'vfx', 'hit'];
  const OV_DEF = { art: 1, aud: 1, wd: 5, eff: 80, goal: 12, withQ: true, onlyAdopt: true, hideDone: false, groups: OV_GDEF, days: OV_DAYS };
  const OV_KEY = 'abgame/art-plan/v1';
  const ovLoad = () => {
    let s = {};
    try { s = JSON.parse(localStorage.getItem(OV_KEY)) || {}; } catch (e) {}
    const num = (v, d, lo, hi) => { v = +v; return isFinite(v) && v >= lo && v <= hi ? v : d; };
    const days = {}; for (const k in OV_DAYS) days[k] = num(s.days && s.days[k], OV_DAYS[k], 0, 60);
    const groups = Array.isArray(s.groups) ? s.groups.filter(g => g in OV_DAYS) : OV_GDEF.slice();
    return { art: num(s.art, OV_DEF.art, 0.5, 50), aud: num(s.aud, OV_DEF.aud, 0.5, 50), wd: num(s.wd, OV_DEF.wd, 1, 7), eff: num(s.eff, OV_DEF.eff, 20, 100), goal: num(s.goal, OV_DEF.goal, 1, 200), withQ: s.withQ !== false, onlyAdopt: s.onlyAdopt !== false, hideDone: s.hideDone === true, groups, days };
  };
  const ovSave = p => { try { localStorage.setItem(OV_KEY, JSON.stringify(p)); } catch (e) {} };
  const fx = (n, d) => { d = d == null ? 1 : d; const m = Math.pow(10, d); return (Math.round(n * m) / m).toString(); };
  // 一个资产要多少人天
  function ovCost(a, g, p) {
    let d = p.days[g] * ((g === 'tex' || g === 'ui') ? a.names.length : 1);
    const n0 = a.names[0];
    if (g === 'ani' && /^AM_/.test(n0)) d *= .35;
    if (g === 'mod' && /^SK_/.test(n0)) d *= 1.6;
    if (g === 'mat' && /^M_/.test(n0)) d *= 3;
    if (g === 'ui' && /^M_/.test(n0)) d *= 2.5;
    if (a.state === '改造') d *= .6;
    if (a.state === '沿用') d = 0;
    return d;
  }
  const ovRow = (id, p) => { const a = D.assets[id], g = groupOf(a); return { id, a, g, doc: id[0], pri: a.pri, d: ovCost(a, g, p), fin: done(id), aud: g === 'sfx' }; };
  const dayCap = p => p.wd * p.eff / 100;
  const ovLink = (key, path) => {
    const here = decodeURI(location.pathname).endsWith('/' + path);
    return here ? '#' + key : new URL(path.split('/').map(encodeURIComponent).join('/'), root).href + '#' + key;
  };
  // 武器评审结论：只读拉取（不开第二份评审队列，避免重复上传）
  let ovAdopt = null, ovAdoptAt = 0;
  const ovFetchAdopt = () => {
    if (!store || document.hidden || Date.now() - ovAdoptAt < 15000) return;
    ovAdoptAt = Date.now();
    fetch(base + 'api/reviews/' + OV_DOCS.W.review, { cache: 'no-store', redirect: 'error' }).then(r => r.json()).then(d => {
      const next = new Set((d.status || []).filter(s => s.status === 'adopt').map(s => s.item_id));
      if (!ovAdopt || ovAdopt.size !== next.size || [...next].some(k => !ovAdopt.has(k))) { ovAdopt = next; ovMounted.forEach(el => el.isConnected && el._ovUpdate && el._ovUpdate()); }
    }).catch(() => {});
  };
  const ovTitleCache = new Map();
  function ovTitle(id, key) {
    const ck = id + '|' + key;
    if (!ovTitleCache.has(ck)) { let t = ''; try { const pv = previewOf(id, key); t = titleOf(D.assets[id], pv); kfFlush(); } catch (e) { t = D.assets[id].names[0]; } ovTitleCache.set(ck, t); }
    return ovTitleCache.get(ck);
  }

  const ovMounted = new Set();
  function ovMount(el) {
    if (ovMounted.has(el)) return;
    ovMounted.add(el);
    const p = ovLoad();
    let scope = String(el.dataset.artOv || 'all').toUpperCase();
    if (scope !== 'ALL' && !OV_DOCS[scope]) scope = 'ALL';
    scope = scope === 'ALL' ? 'all' : scope;
    const dayInputs = Object.keys(OV_DAYS).map(g => '<label><span>' + esc(GN[g]) + '<small>' + (OV_UNIT[g] || '每项') + '</small></span><input type="number" min="0" max="60" step="0.1" data-ov-day="' + g + '" value="' + p.days[g] + '"></label>').join('');
    const ck = (k, t) => '<label class="ck"><input type="checkbox" data-ov="' + k + '"' + (p[k] ? ' checked' : '') + '><span>' + t + '</span></label>';
    el.innerHTML = '<div class="ovo"><div class="ovo-set"><div class="ovo-row">' +
      '<label><span>美术人数<small>并行做不同资产</small></span><input type="number" min="0.5" max="50" step="0.5" data-ov="art" value="' + p.art + '"></label>' +
      '<label><span>音效人数</span><input type="number" min="0.5" max="50" step="0.5" data-ov="aud" value="' + p.aud + '"></label>' +
      '<label><span>每周工作日</span><input type="number" min="1" max="7" step="0.5" data-ov="wd" value="' + p.wd + '"></label>' +
      '<label><span>有效产出比例 %<small>扣掉会议、返工、等评审</small></span><input type="number" min="20" max="100" step="5" data-ov="eff" value="' + p.eff + '"></label>' +
      '<label><span>目标周数<small>算需要几个人</small></span><input type="number" min="1" max="200" step="1" data-ov="goal" value="' + p.goal + '"></label>' +
      ck('onlyAdopt', '只算通过评审的武器') + ck('withQ', '含「待确认」条目') + ck('hideDone', '隐藏已完成') +
      '<button type="button" data-ov-reset>恢复默认</button></div>' +
      '<details><summary>每类资产的单项工期（人天，可逐项改）</summary><div class="ovo-days">' + dayInputs + '</div>' +
      '<p class="ovo-hint">工期是我按常见做法给的占位值，不是你们的真实产能，请改成实际数据。改造 ×0.6，骨骼网格 ×1.6，母材质 ×3，蒙太奇 ×0.35，沿用不计。修改保存在本浏览器，各页面共用。</p></details></div>' +
      '<div class="ovo-res"></div></div>';
    const res = el.querySelector('.ovo-res');
    const update = () => {
      const keysOf = sc => Object.keys(D.items).filter(k => D.items[k].length && (sc === 'all' || D.items[k][0][0] === sc));
      const adoptOk = k => !(p.onlyAdopt && ovAdopt && D.items[k][0][0] === 'W' && !ovAdopt.has(k));
      const gOn = new Set(p.groups);
      const rowsFor = sc => { const m = new Map(); keysOf(sc).filter(adoptOk).forEach(k => D.items[k].forEach(id => { if (!m.has(id)) m.set(id, ovRow(id, p)); })); return m; };
      const qOk = r => !(r.a.state === '待确认' && !p.withQ);
      const base = rowsFor(scope);
      const inView = [...base.values()].filter(r => qOk(r) && gOn.has(r.g));
      const todo = inView.filter(r => !r.fin), nDone = inView.length - todo.length;
      const dAll = todo.reduce((s, r) => s + r.d, 0), cap = dayCap(p);
      const mx = todo.reduce((m, r) => r.d > m.d ? r : m, { d: 0 });
      const avg = todo.length ? dAll / todo.length : 0;
      // 并行：不同美术同时做不同资产。周期 = max(最长的那一项, 总人天 ÷ 人数)
      const pools = [false, true].map(aud => { const rs = todo.filter(r => r.aud === aud), ppl = aud ? p.aud : p.art, t = rs.reduce((s, r) => s + r.d, 0), m = rs.reduce((x, r) => Math.max(x, r.d), 0); return { rs, t, m, ppl, w: rs.length ? Math.max(m / cap, t / (ppl * cap)) : 0 }; });
      const weeks = Math.max(pools[0].w, pools[1].w);
      const perWeek = avg ? (pools[0].rs.length ? p.art : p.aud) * cap / avg : 0;
      const need = pools.map(x => x.t / (p.goal * cap));
      const longest = mx.d / cap;
      const kpi = (t, v, s, c) => '<div class="ovo-k" style="--c:' + c + '"><small>' + t + '</small><b>' + v + '</b><span>' + s + '</span></div>';
      const kpis = kpi('要做的资产', todo.length + '<em> 项</em>', '共 ' + inView.length + ' 项 · 已完成 ' + nDone + (store ? '' : '（本地预览无法勾选）'), '#3E332A') +
        kpi('单项工期', fx(avg, 1) + '<em> 天</em>', '平均 · 最长 ' + fx(mx.d, 1) + ' 天' + (mx.a ? '：' + esc(mx.a.names[0].replace(/^Anim_Char_H_|^NS_Prop_/, '')) : ''), '#E7541E') +
        kpi('并行预计', fw(weeks) + '<em> 周</em>', '按 ' + fx(pools[1].rs.length && !pools[0].rs.length ? p.aud : p.art, 1) + ' 人同时做不同资产；人再多也不会短于最长一项 ' + fw(longest) + ' 周', '#2A9E86') +
        kpi('每周能做', fx(perWeek, 1) + '<em> 项</em>', '总工期 ' + fx(dAll, 0) + ' 人天', '#7F6BD6') +
        kpi(p.goal + ' 周做完需要', fx(Math.ceil(need[0] * 2) / 2, 1) + '<em> 人</em>', pools[1].rs.length ? '美术；音效另需 ' + fx(Math.ceil(need[1] * 2) / 2, 1) + ' 人' : '同时开工，各做各的资产', '#C77B3C');
      const gcnt = {}; [...base.values()].filter(qOk).forEach(r => { gcnt[r.g] = (gcnt[r.g] || 0) + 1; });
      const chips = '<div class="abart-tabs ovo-types">' + GROUPS.filter(g => gcnt[g[0]]).map(g => '<button type="button" data-ov-grp="' + g[0] + '" class="' + (gOn.has(g[0]) ? 'on' : '') + '"><i class="ovo-dot" style="background:' + OV_GCOL[g[0]] + '"></i>' + esc(g[1]) + '<b>' + gcnt[g[0]] + '</b></button>').join('') + '</div>';
      const tabs = '<div class="abart-tabs ovo-scope">' + [['all', '三类合计']].concat(Object.keys(OV_DOCS).map(k => [k, OV_DOCS[k].n])).map(([k, t]) => {
        const rs = [...rowsFor(k).values()].filter(r => qOk(r) && gOn.has(r.g));
        return '<button type="button" data-ov-scope="' + k + '" class="' + (scope === k ? 'on' : '') + '">' + t + '<b>' + rs.length + '</b></button>';
      }).join('') + '</div>';
      const maxD = Math.max.apply(null, inView.map(r => r.d).concat([.1]));
      const keys = keysOf(scope), skipped = keys.filter(k => !adoptOk(k));
      const secs = keys.filter(adoptOk).map(k => {
        const rs = D.items[k].map(id => base.get(id)).filter(r => r && qOk(r) && gOn.has(r.g) && !(p.hideDone && r.fin));
        const all = D.items[k].map(id => base.get(id)).filter(r => r && qOk(r) && gOn.has(r.g));
        if (!all.length) return '';
        const left = all.filter(r => !r.fin), doc = OV_DOCS[k ? D.items[k][0][0] : 'W'];
        const sum = left.reduce((s, r) => s + r.d, 0), mxr = left.reduce((m, r) => Math.max(m, r.d), 0);
        const lis = rs.map(r => {
          const fin = r.fin, t = ovTitle(r.id, k), nm = r.a.names.length > 1 ? r.a.names[0] + ' 等 ' + r.a.names.length + ' 个文件' : r.a.names[0];
          return '<li class="ovo-r' + (fin ? ' ok' : '') + '"><label class="ovo-c" title="' + (store ? '勾选 = 已制作完成，会同步到资产清单并从工期里扣掉' : '在线页面才能勾选') + '"><input type="checkbox" data-ov-done="' + esc(r.id) + '"' + (fin ? ' checked' : '') + (store ? '' : ' disabled') + ' aria-label="' + esc(r.id) + ' 已完成"></label>' +
            '<div class="ovo-n"><b>' + esc(t) + '</b><span class="tg ' + r.pri.toLowerCase() + '">' + esc(r.pri) + '</span><span class="tg kind"><i class="ovo-dot" style="background:' + OV_GCOL[r.g] + '"></i>' + esc(GN[r.g]) + '</span>' + (r.a.state === '待确认' ? '<span class="tg q">待确认</span>' : '') + '<code>' + esc(r.id) + ' · ' + esc(nm) + '</code></div>' +
            '<div class="ovo-d"><span><i style="width:' + Math.max(2, r.d / maxD * 100) + '%;background:' + (fin ? '#C9BFAE' : OV_GCOL[r.g]) + '"></i></span><b>' + (r.d ? fx(r.d, 1) + ' 天' : '沿用') + '</b></div></li>';
        }).join('');
        return '<section class="ovo-i"><h4><i class="ovo-dot" style="background:' + doc.c + '"></i><a href="' + esc(ovLink(k, doc.path)) + '">' + esc(D.names[k]) + '</a><small>已完成 ' + (all.length - left.length) + ' / ' + all.length + (left.length ? ' · 剩 ' + fx(sum, 1) + ' 人天 · 单项最长 ' + fx(mxr, 1) + ' 天' : ' · 全部做完')+ '</small></h4>' + (lis ? '<ul>' + lis + '</ul>' : '<p class="ovo-empty">这个道具的资产都已完成</p>') + '</section>';
      }).join('');
      const note = (skipped.length ? '<p class="ovo-hint">没算进来的武器（评审未通过或未评审）：' + skipped.map(k => esc(D.names[k])).join('、') + '。</p>' : '') +
        (p.onlyAdopt && !ovAdopt && store ? '<p class="ovo-hint">正在读取武器评审结论…</p>' : '') +
        (!store && p.onlyAdopt ? '<p class="ovo-hint">本地预览读不到评审结论，武器按全部计算。</p>' : '');
      res.innerHTML = tabs + chips + '<div class="ovo-kpis">' + kpis + '</div>' + note +
        '<h4 class="ovo-h">逐项工期<small>每个资产单独看，不同美术并行制作，所以不把工期加起来排队；勾选「已完成」会同步到资产清单，并立刻从上面的工期里扣掉</small></h4>' +
        (secs || '<p class="ovo-empty">当前筛选下没有资产，可在上面选择资产类型</p>') +
        '<p class="abart-note">并行周期 = 取「最长的单项」和「总人天 ÷ 人数 ÷ 每周有效天数」里较大的一个，每周有效天数 = 每周工作日 × 有效产出比例。条目、状态、优先级来自 ' + esc(D.source) + '（' + esc(D.date) + '）。</p>';
    };
    el._ovUpdate = update;
    const bool = new Set(['withQ', 'onlyAdopt', 'hideDone']);
    el.addEventListener('input', e => {
      const t = e.target, k = t.dataset && t.dataset.ov, g = t.dataset && t.dataset.ovDay;
      if (k && bool.has(k)) p[k] = t.checked;
      else if (k) { const v = parseFloat(t.value); if (isFinite(v) && v > 0) p[k] = v; }
      else if (g) { const v = parseFloat(t.value); if (isFinite(v) && v >= 0) p.days[g] = v; }
      else return;
      ovSave(p); update();
    });
    el.addEventListener('change', e => {
      const id = e.target.dataset && e.target.dataset.ovDone;
      if (id && store && e.target.checked !== done(id)) store.setStatus(id, 'done');
    });
    el.addEventListener('click', e => {
      const s = e.target.closest('[data-ov-scope]');
      if (s) { scope = s.dataset.ovScope; update(); return; }
      const g = e.target.closest('[data-ov-grp]');
      if (g) { const k = g.dataset.ovGrp, i = p.groups.indexOf(k); if (i < 0) p.groups.push(k); else p.groups.splice(i, 1); ovSave(p); update(); return; }
      if (e.target.closest('[data-ov-reset]')) {
        Object.assign(p, { art: OV_DEF.art, aud: OV_DEF.aud, wd: OV_DEF.wd, eff: OV_DEF.eff, goal: OV_DEF.goal, withQ: true, onlyAdopt: true, hideDone: false, groups: OV_GDEF.slice(), days: Object.assign({}, OV_DAYS) });
        ovSave(p);
        el.querySelectorAll('[data-ov]').forEach(i => { if (i.type === 'checkbox') i.checked = p[i.dataset.ov]; else i.value = p[i.dataset.ov]; });
        el.querySelectorAll('[data-ov-day]').forEach(i => { i.value = p.days[i.dataset.ovDay]; });
        update();
      }
    });
    update();
    ovFetchAdopt();
    if (store) store.onChange(() => { if (el.isConnected) update(); });
  }
  setInterval(() => { if (ovMounted.size) ovFetchAdopt(); }, 20000);
  const fw = w => w <= 0 ? '0' : w < .1 ? '<0.1' : fx(w, 1);

  /* ================= 列表渲染 ================= */
  {
    const style = document.createElement('style');
    style.textContent = KFCSS + UICSS;
    document.head.insertBefore(style, kfStyle);
  }
  const ITEMN = Object.values(D.names).map(s => s.replace(/[(（].*$/, ''));
  // 中文标题：场景表里写了就用，否则取描述的第一句
  function titleOf(a, pv) {
    if (pv.ti) return pv.ti;
    const n0 = a.names[0], kind = typeOf(n0)[1].replace(/ [A-Za-z]+$/, '');
    const ico = n0.match(/_ICON_(\d)X(\d)$/);
    if (ico) return '背包图标 ' + ico[1] + '×' + ico[2];
    const parts = cleanSpec(a.spec).split(/[。；，：]/).map(s => s.trim()).filter(Boolean);
    const model = /^S[MK]_/.test(n0);
    if (!model && parts.length > 1 && ITEMN.includes(parts[0].replace(/[(（].*$/, ''))) parts.shift();
    let t = parts[0] || '';
    if (!t || t === '同上') return kind;
    if (/^MI?_/.test(n0) && t.length > 22) return kind;
    if (model && (ITEMN.includes(t.replace(/[(（].*$/, '')) || (t.length <= 10 && !/的/.test(t)))) t += ' · ' + (/^SK_/.test(n0) ? '骨骼模型' : '模型');
    return t.length > 26 ? t.slice(0, 25) + '…' : t;
  }
  const OFF = '{border-color:#E6DAC6;background-color:transparent;color:#8A7C70}', ON = '{border-color:#E7541E;background-color:#FFF0E4;color:#2E2620}';
  const stepKf = (a, b) => K((a > 0 ? '0%,' + P2(a - .01) + '%' + OFF : '') + a + '%,' + b + '%' + ON + (b < 100 ? P2(b + .01) + '%,100%' + OFF : ''));
  const isSeq = pv => (pv.steps || []).length > 1 && pv.T > 0;
  // 单步 / 静态：图下一行说明
  const capHtml = pv => !isSeq(pv) && (pv.steps || []).length ? '<p class="abr-cap">' + pv.steps.map(s => esc(s[1])).join(' · ') + '</p>' : '';
  // 多步动作：分解帧。每格把同一段动画定格在该步，当前播到哪一步就高亮哪一格
  function stripHtml(pv) {
    if (!isSeq(pv)) return '';
    const st = pv.steps;
    return '<ol class="abr-strip">' + st.map((s, k) => { const p = s[0], q = k + 1 < st.length ? st[k + 1][0] : 100;
      return '<li role="button" tabindex="0" title="点击放大这一帧" data-step="' + k + '" data-at="' + Math.round((p + (q - p) * .62) / 100 * pv.T * 1000) + '" data-t="' + pv.T + '" style="animation:' + stepKf(p, q) + ' ' + pv.T + 's linear infinite"><div>' + pv.svg + '</div><p><i>' + (k + 1) + '</i>' + esc(s[1]) + '</p></li>'; }).join('') + '</ol>';
  }
  const freezeBox = (box, t, T) => (box && box.getAnimations ? box.getAnimations({ subtree: true }) : []).forEach(an => { try { an.pause(); const d = an.effect.getComputedTiming().duration; an.currentTime = Math.abs(d - T) < 2 ? t : t % d; } catch (e) {} });
  function freezeStills(root) {
    requestAnimationFrame(() => root.querySelectorAll('.abr-strip>li').forEach(f => freezeBox(f.firstElementChild, +f.dataset.at, +f.dataset.t * 1000)));
  }
  // 关键参数：从描述里提出来做成标签，扫一眼就能看到时长 / 距离 / 色号
  function thm(a, key) {
    const sp = String(a.spec), out = [];
    const near = (i, words, dflt) => { const m = sp.slice(Math.max(0, i - 9), i).match(new RegExp('(' + words + ')[^，。；、]{0,5}$')); return m ? m[1] : dflt; };
    let m, c = 0;
    const reS = /(\d+(?:\.\d+)?)\s*s(?![A-Za-z])/g;
    while ((m = reS.exec(sp)) && c < 3) { out.push([near(m.index, '间隔|全程|持续|冷却|硬直|停手|前摇|保护|无敌|飞行|泄压|红温|喷满|每拍|淡出|预警|举锤|困|冲刺', '时长'), m[1] + 's']); c++; }
    const reM = /(\d+(?:\.\d+)?(?:～\d+(?:\.\d+)?)?)\s*m(?![A-Za-z])/g; c = 0;
    while ((m = reM.exec(sp)) && c < 3) { out.push([near(m.index, '射程|击退|半径|直线|飞行|离地|震开|弹开|宽|高|距离|每走|对手', '距离'), m[1] + 'm']); c++; }
    const bpm = sp.match(/BPM\s*(\d+)/); if (bpm) out.push(['节拍', bpm[1] + ' BPM']);
    const hex = sp.match(/#[0-9A-Fa-f]{6}/); if (hex) out.push(['色号', hex[0], hex[0]]);
    const px = sp.match(/^\s*(1024|512|2048)\b/); if (px) out.push(['尺寸', px[1] + ' px']);
    if (/循环/.test(sp)) out.push(['播放', '循环']);
    if (/上半身/.test(sp)) out.push(['范围', '上半身']);
    if (/^Anim_Char|^AM_Char/.test(a.names[0])) out.push(['数量', '三角色共用一套']);
    if (/^M(I)?_Prop/.test(a.names[0])) {
      const m = (D.items[key] || []).map(id => D.assets[id]).filter(x => x.names.some(n => /^S[KM]_/.test(n)))[0];
      if (m) out.push(['用于', m.names.find(n => /^S[KM]_/.test(n))]);
    }
    if (!out.length) return '';
    return '<div class="abart-kv">' + out.map(v => '<span><i>' + v[0] + '</i>' + (v[2] ? '<b style="background:' + v[2] + '"></b>' : '') + esc(v[1]) + '</span>').join('') + '</div>';
  }
  function reqHtml(a, title) {
    const all = cleanSpec(a.spec).split('。').map(s => s.trim()).filter(Boolean), ss = all.filter(s => s !== title && title.indexOf(s + ' · ') !== 0);
    if (all.length && !ss.length) return '';
    if (!ss.length) return '<p class="abr-req dim">' + (/^M(I)?_/.test(a.names[0]) ? '与同名模型共用同一套贴图与材质参数，改参数即可，不单独出图。' : '按命名与类型交付，无额外要求。') + '</p>';
    if (ss.length === 1) return '<p class="abr-req">' + esc(ss[0]) + '</p>';
    return '<ul class="abr-req">' + ss.map(s => '<li>' + esc(s) + '</li>').join('') + '</ul>';
  }

  function tip(el) {
    const url = el.dataset.artPage ? 'https://abgame-review.kccecil.com' + base + encodeURI(el.dataset.artPage) + location.hash : onlineUrl();
    if (!store) return '<p class="abart-tip ro">本地只读预览。勾选完成、填写意见请到 <a href="' + esc(url) + '">在线页面</a>。</p>';
    const mode = store.mode(), n = store.pendingCount();
    if (mode === 'error') return '<p class="abart-tip err">' + esc(store.lastError()) + (n ? '（' + n + ' 项待同步，恢复连接后自动提交）' : '') + '</p>';
    if (mode === 'init') return '<p class="abart-tip ro">正在读取完成状态…</p>';
    return '<p class="abart-tip">勾选「已完成」= 标记完成；「写意见」= 给这一项留言，写错了可以删除。两者都实时上云、所有人可见' + (n ? '（' + n + ' 项同步中）' : '') + '。同一资产挂在多个道具下时，任一处的勾选和意见都会同步显示。</p>';
  }

  function row(id, key) {
    const a = D.assets[id], ok = done(id), rec = store ? store.get(id) : { at: 0, notes: [] };
    const pv = previewOf(id, key), multi = a.names.length > 1;
    const shared = a.items.filter(k => k !== key).map(k => D.names[k]);
    const at = ok && rec.at, nn = (rec.notes || []).length;
    const kind = typeOf(a.names[0])[1];
    const stc = a.state === '改造' ? 'mod' : a.state === '待确认' ? 'q' : a.state === '新建' ? 'new' : '';
    const files = a.names.map((n, i) => {
      const no = pv.tile ? pv.tile.findIndex(g => g.includes(i)) + 1 : multi ? i + 1 : 0;
      return '<li>' + (no ? '<span class="no">' + no + '</span>' : '') + '<code data-copy="' + esc(n) + '" title="点击复制文件名">' + esc(n).replace(/_/g, '_<wbr>') + '</code>' + (multi && pv.labs && pv.labs[i] ? '<span class="lb">' + esc(pv.labs[i]) + '</span>' : '') + '</li>';
    }).join('');
    const title = titleOf(a, pv);
    return '<li class="abr' + (ok ? ' ok' : '') + (pv.T || pv.tile ? '' : ' sta') + '">' +
      '<div class="abr-pv"><button type="button" class="abr-fig" data-pv="' + esc(id + '|' + key) + '" title="点击放大">' + pv.svg +
      '<span class="zm">点击放大</span></button>' + capHtml(pv) + '</div>' +
      '<div class="abr-tx"><div class="abr-h"><h5>' + esc(title) + '</h5><span class="tg ' + esc(a.pri.toLowerCase()) + '">' + esc(a.pri) + '</span><span class="tg ' + stc + '">' + esc(a.state) + '</span><span class="tg kind">' + esc(kind) + '</span>' +
      (multi ? '<span class="tg kind">' + a.names.length + ' 个文件</span>' : '') + '</div>' +
      '<ul class="abr-files">' + files + '</ul>' + reqHtml(a, title) + thm(a, key) + stripHtml(pv) +
      '<p class="abart-dir"><span class="id">' + esc(id) + '</span><i>路径</i><span>' + esc(a.dir) + '</span>' + (shared.length ? '<i class="sp">共用</i><span>' + esc(shared.join('、')) + '</span>' : '') + '</p></div>' +
      '<div class="abr-side"><label class="abr-done"><input type="checkbox" data-id="' + esc(id) + '"' + (ok ? ' checked' : '') + (store ? '' : ' disabled') + ' aria-label="' + esc(id) + ' 已完成">已完成</label>' +
      (at ? '<span class="abart-n">' + esc(fmt(at)) + '</span>' : '') + cmBtn(id, nn) + '</div>' + comments(id) + '</li>';
  }

  /* ---------- 逐资产意见：写入即上云（art-v1 的 notes），所有人共享 ---------- */
  const drafts = new Map(), opened = new Set(), canDel = !!store && store.canRemoveNotes === true;
  const fmt = at => { const d = new Date(at), p = n => String(n).padStart(2, '0'); return p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()); };
  function cmBtn(id, nn) {
    if (!store) return '';
    return '<button type="button" class="abart-cmb' + (nn ? ' has' : '') + '" data-cm-open="' + esc(id) + '">💬 ' + (nn ? nn + ' 条意见' : '写意见') + '</button>';
  }
  function comments(id) {
    if (!store) return '';
    const notes = (store.get(id).notes || []).slice().sort((x, y) => x.at - y.at);
    const open = opened.has(id);
    if (!notes.length && !open) return '';
    const list = notes.length ? '<ol>' + notes.map(n => '<li><time>' + fmt(n.at) + '</time><span>' + esc(n.text) + '</span>' + (canDel && n.id ? '<button type="button" class="abart-del" data-cm-del="' + esc(n.id) + '" data-cm-item="' + esc(id) + '" title="删除这条意见">删除</button>' : '') + '</li>').join('') + '</ol>' : '';
    const ed = open ? '<div class="abart-ed"><textarea data-cm-ta="' + esc(id) + '" rows="2" maxlength="2000" placeholder="写给美术的意见，所有人可见（Ctrl+Enter 提交）">' + esc(drafts.get(id) || '') + '</textarea>' +
      '<div class="abart-eb"><button type="button" class="go" data-cm-send="' + esc(id) + '">提交意见</button><button type="button" data-cm-close="' + esc(id) + '">取消</button></div></div>' : '';
    return '<div class="abart-cm">' + list + ed + '</div>';
  }
  function sendNote(el, id) {
    const ta = el.querySelector('[data-cm-ta="' + CSS.escape(id) + '"]'), text = ta ? ta.value.trim() : '';
    if (!text) { if (ta) ta.focus(); return; }
    if (store.addNote(id, text)) { drafts.delete(id); opened.delete(id); render(el); }
  }

  function render(el) {
    const fa = document.activeElement, keep = fa && fa.dataset && fa.dataset.cmTa && el.contains(fa) ? [fa.dataset.cmTa, fa.selectionStart, fa.selectionEnd] : null;
    renderInner(el);
    if (keep) { const t = el.querySelector('[data-cm-ta="' + CSS.escape(keep[0]) + '"]'); if (t) { t.focus(); try { t.setSelectionRange(keep[1], keep[2]); } catch (e) {} } }
  }

  function renderInner(el) {
    const key = el.dataset.art, ids = D.items[key];
    if (!ids || !ids.length) { el.hidden = true; return; }
    const todo = el.dataset.todo === '1', tab = el.dataset.tab || '';
    const total = ids.length, n = ids.filter(done).length;
    const by = {}; ids.forEach(id => (by[groupOf(D.assets[id])] = by[groupOf(D.assets[id])] || []).push(id));
    const gs = GROUPS.filter(g => by[g[0]]);
    const tabs = '<div class="abart-tabs" role="tablist"><button type="button" data-tab="" class="' + (tab ? '' : 'on') + '">全部<b>' + total + '</b></button>' +
      gs.map(g => '<button type="button" data-tab="' + g[0] + '" class="' + (tab === g[0] ? 'on' : '') + '">' + g[1] + '<b>' + by[g[0]].length + '</b></button>').join('') + '</div>';
    const groups = gs.filter(g => !tab || tab === g[0]).map(([k, t, sub]) => {
      const all = by[k], list = todo ? all.filter(id => !done(id)) : all;
      return '<section class="abart-g"><h4>' + esc(t) + '<b>· ' + (store ? all.filter(done).length + '/' : '') + all.length + '</b><small>' + esc(sub) + '</small></h4>' +
        (list.length ? '<ul class="abr-list">' + list.map(id => row(id, key)).join('') + '</ul>' : '<div class="abart-empty">这一类已全部完成</div>') + '</section>';
    }).join('');
    const show = el.dataset.artShow;
    const nn = store ? ids.reduce((c, id) => c + ((store.get(id).notes || []).length), 0) : 0;
    el.innerHTML = '<div class="abart"><div class="abart-top"><b>' + esc(D.names[key]) + '</b>' +
      '<span class="abart-n">' + (store ? '已完成 ' + n + ' / ' + total : '共 ' + total + ' 项') + '</span>' + (store ? '<div class="abart-bar"><i style="width:' + (total ? n / total * 100 : 0) + '%"></i></div>' : '') +
      (store && nn ? '<span class="abart-n">💬 ' + nn + ' 条意见</span>' : '') + (store ? '<label class="abart-f"><input type="checkbox" class="abart-todo"' + (todo ? ' checked' : '') + '> 只看未完成</label>' : '') +
      (show ? '<a class="abart-show"' + (store ? '' : ' style="margin-left:auto"') + ' href="' + esc(show) + '">↑ 对照道具动图</a>' : '') + '</div>' +
      tip(el) +
      '<div class="abart-how"><span><i class="lt"></i>浅色底：动作 / 模型，主体就是要做的</span><span><i class="dk"></i>深色底：特效，灰色剪影只是参照，亮色部分才是要做的</span><span><i class="st">1</i>右侧分解帧：动画播到哪一步，哪一格亮起</span><span>动图和每一帧都能点开放大，点 × 返回</span></div>' +
      tabs + groups +
      '<p class="abart-note">示意图按资产描述绘制，为了看清动作统一放慢播放，只表达「做什么动作、出现在哪、先后顺序」，不代表最终美术效果；时长、距离以右侧标签和文字为准。</p>' +
      '<p class="abart-source">来源：' + esc(D.source) + '（' + esc(D.date) + '）。ID、命名与目录以该文档为准。</p></div>';
    kfFlush();
    freezeStills(el);
    fab();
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
    el.addEventListener('click', e => {
      const b = e.target.closest('.abart-tabs>button[data-tab]');
      if (b && el.contains(b)) { el.dataset.tab = b.dataset.tab; render(el); return; }
      const sf = e.target.closest('.abr-strip>li');
      if (sf) { const r = sf.closest('.abr'), f = r && r.querySelector('.abr-fig'); if (f) openLb(f.dataset.pv, +sf.dataset.step); return; }
      const p = e.target.closest('.abr-fig');
      if (p) { openLb(p.dataset.pv); return; }
      const d = e.target.closest('[data-cm-del]');
      if (d) { if (canDel && window.confirm('删除这条意见？删除后所有人都看不到。')) store.removeNote(d.dataset.cmItem, d.dataset.cmDel); return; }
      const cp = e.target.closest('[data-copy]');
      if (cp) { const done1 = () => { cp.classList.add('done'); cp.title = '已复制'; setTimeout(() => { cp.classList.remove('done'); cp.title = '点击复制文件名'; }, 1200); }; try { navigator.clipboard.writeText(cp.dataset.copy).then(done1, () => {}); } catch (err) {} return; }
      const o = e.target.closest('[data-cm-open]');
      if (o) { opened.add(o.dataset.cmOpen); render(el); const t = el.querySelector('[data-cm-ta="' + CSS.escape(o.dataset.cmOpen) + '"]'); if (t) t.focus(); return; }
      const c = e.target.closest('[data-cm-close]');
      if (c) { opened.delete(c.dataset.cmClose); drafts.delete(c.dataset.cmClose); render(el); return; }
      const g = e.target.closest('[data-cm-send]');
      if (g && store) sendNote(el, g.dataset.cmSend);
    });
    el.addEventListener('input', e => { const id = e.target.dataset && e.target.dataset.cmTa; if (id) drafts.set(id, e.target.value); });
    el.addEventListener('keydown', e => {
      if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('.abr-strip>li')) { e.preventDefault(); e.target.click(); return; }
      const id = e.target.dataset && e.target.dataset.cmTa; if (id && e.key === 'Enter' && (e.ctrlKey || e.metaKey) && store) { e.preventDefault(); sendNote(el, id); }
    });
    render(el);
  }

  /* ---------- 点图放大：大图 + 分解帧。点某一帧 = 大图定格在那一步；× / Esc / 点空白处返回 ---------- */
  const lb = document.createElement('div');
  lb.className = 'abart-lb'; lb.hidden = true;
  let lbPv = null;
  const closeLb = () => { lb.hidden = true; lb.innerHTML = ''; lbPv = null; };
  function lbStep(k) {
    const main = lb.querySelector('.ablb-main'), strip = lb.querySelector('.abr-strip'), ctl = lb.querySelector('.ablb-ctl');
    if (!main || !strip || !lbPv) return;
    const st = lbPv.steps, on = k != null && k >= 0 && k < st.length;
    main.innerHTML = lbPv.svg;
    strip.classList.toggle('frozen', on);
    [...strip.children].forEach((li, i) => li.classList.toggle('sel', on && i === k));
    if (ctl) ctl.innerHTML = on ? '<span>定格在第 ' + (k + 1) + ' 步：' + esc(st[k][1]) + '</span><button type="button" data-lb-play>▶ 播放全程</button>' : '<span>循环播放中 · 点下面任意一帧可定格放大</span>';
    if (on) { const li = strip.children[k]; requestAnimationFrame(() => freezeBox(main, +li.dataset.at, +li.dataset.t * 1000)); }
  }
  lb.addEventListener('click', e => {
    if (e.target === lb || e.target.closest('.ablb-x')) { closeLb(); return; }
    const li = e.target.closest('.abr-strip>li');
    if (li) { lbStep(+li.dataset.step); return; }
    if (e.target.closest('[data-lb-play]') || (e.target.closest('.ablb-main') && lb.querySelector('.abr-strip.frozen'))) lbStep(null);
  });
  lb.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('.abr-strip>li')) { e.preventDefault(); e.target.click(); } });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !lb.hidden) closeLb(); });
  window.addEventListener('hashchange', () => { if (!lb.hidden) closeLb(); });
  function openLb(ref, step) {
    const i = ref.indexOf('|'), id = ref.slice(0, i), key = ref.slice(i + 1), a = D.assets[id];
    if (!a) return;
    const pv = lbPv = previewOf(id, key), seq = isSeq(pv);
    const body = pv.cells ? '<div class="ablb-cells">' + pv.cells.map((c, n) => '<figure><div>' + c.svg + '</div><figcaption><i>' + (n + 1) + '</i><span>' + c.idx.map(x => '<code>' + esc(a.names[x]) + '</code>').join('') +
        (pv.labs[c.idx[0]] ? '<em>' + esc(pv.labs[c.idx[0]]) + '</em>' : '') + '</span></figcaption></figure>').join('') + '</div>'
      : '<div class="ablb-main">' + pv.svg + '</div>' + capHtml(pv) + (seq ? '<div class="ablb-ctl"></div>' + stripHtml(pv) : '') + '<p class="ablb-files">' + a.names.map(esc).join('<br>') + '</p>';
    lb.innerHTML = '<div class="ablb" role="dialog" aria-modal="true" aria-label="示意图放大"><div class="ablb-hd"><h5>' + esc(titleOf(a, pv)) + '<small>' + esc(id) + ' · ' + esc(D.names[key] || '') + '</small></h5>' +
      '<button type="button" class="ablb-x" aria-label="关闭，返回列表" title="返回列表（Esc）">×</button></div>' +
      '<div class="ablb-bd">' + body + (cleanSpec(a.spec) ? '<p class="ablb-spec">' + esc(cleanSpec(a.spec)) + '</p>' : '') + '</div></div>';
    kfFlush();
    document.body.appendChild(lb); lb.hidden = false;
    freezeStills(lb);
    if (seq) lbStep(step == null ? null : step);
    const x = lb.querySelector('.ablb-x'); if (x) x.focus({ preventScroll: true });
  }

  /* ---------- 快速跳转：页内目录高亮 + 右下角悬浮按钮 ---------- */
  const fabEl = document.createElement('button');
  fabEl.type = 'button'; fabEl.className = 'abart-fab'; fabEl.hidden = true;
  let fabTarget = null, inView = false;
  const io = 'IntersectionObserver' in window ? new IntersectionObserver(es => { es.forEach(x => { if (x.target === fabTarget) inView = x.isIntersecting; }); fabSync(); }) : null;
  function fabSync() { const h = !fabTarget || !fabTarget.isConnected || inView || fabTarget.hidden; if (fabEl.hidden !== h) fabEl.hidden = h; }
  function fab() {
    const els = [...mounted].filter(el => el.isConnected && !el.hidden && D.items[el.dataset.art]);
    const el = els[0] || null;
    if (el !== fabTarget) { if (io && fabTarget) io.unobserve(fabTarget); fabTarget = el; inView = false; if (io && el) io.observe(el); }
    if (el) { const ids = D.items[el.dataset.art], h = '🎨 美术与音效<b>' + (store ? ids.filter(done).length + '/' : '') + ids.length + '</b>'; if (fabEl.innerHTML !== h) fabEl.innerHTML = h; if (!fabEl.isConnected && document.body) document.body.appendChild(fabEl); }
    fabSync();
  }
  function jump(el) {
    const pane = el.closest('[data-p8pane]');
    if (pane && pane.hidden) { const b = document.querySelector('[data-p8="' + pane.dataset.p8pane + '"]'); if (b) b.click(); }
    const pv = el.previousElementSibling, h = pv && /^H[1-4]$/.test(pv.tagName) ? pv : el.closest('section.sec') || el;
    h.style.scrollMarginTop = (window.innerWidth <= 860 ? 160 : 72) + 'px';
    setTimeout(() => h.scrollIntoView({ behavior: 'smooth', block: 'start' }), 30);
  }
  fabEl.addEventListener('click', () => fabTarget && jump(fabTarget));

  const scan = () => {
    for (const el of mounted) if (!el.isConnected) mounted.delete(el);
    for (const el of ovMounted) if (!el.isConnected) ovMounted.delete(el);
    document.querySelectorAll('[data-art]').forEach(mount);
    document.querySelectorAll('[data-art-ov]').forEach(ovMount);
    fab();
  };
  new MutationObserver(ms => { if (ms.every(m => m.target === fabEl || fabEl.contains(m.target) || m.target === kfStyle || m.target === lb || lb.contains(m.target))) return; scan(); }).observe(document.documentElement, { childList: true, subtree: true });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', scan); else scan();
  if (store) store.onChange(() => mounted.forEach(el => el.isConnected && render(el)));
  window.ABGameArt = { data: D, store, render: () => mounted.forEach(render), previewOf, cellOf };
})();