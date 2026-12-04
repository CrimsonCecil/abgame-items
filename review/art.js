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
  // 从描述里抽关键参数，做成一眼可见的标记
  const cleanSpec = sp => String(sp)
    .replace(/^\s*(1024|512|2048)[。.\s]*/, '')
    .replace(/^\s*(材质实例|材质|贴图|母材质)\s*$/, '')
    .trim();
  function keyTags(a, n) {
    const t = [], sp = String(a.spec);
    const size = sp.match(/\b(1024|512|2048)\b/); if (size) t.push(size[1] + ' px');
    const grid = (n.match(/_ICON_(\d)X(\d)$/) || []); if (grid[1]) t.push(grid[1] + '×' + grid[2] + ' 格');
    const sec = sp.match(/(\d+(?:\.\d+)?)\s*s\b/); if (sec) t.push(sec[1] + 's');
    const hex = sp.match(/#[0-9A-Fa-f]{6}/); if (hex) t.push(hex[0]);
    const shared = a.items.length > 1 ? a.items.length + ' 个道具共用' : '';
    if (shared) t.push(shared);
    return t;
  }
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

  /* ---------- 示意图：规则生成的 SVG（静态 / 动态） ---------- */
  const has = (s, re) => re.test(s);
  const durOf = spec => { const m = String(spec).match(/(\d+(?:\.\d+)?)\s*s/); const v = m ? +m[1] : 0; return v ? Math.min(2.6, Math.max(0.9, v * 2)) : 1.6; };
  const hexOf = spec => (String(spec).match(/#[0-9A-Fa-f]{6}/) || [])[0];
  function colorOf(s, spec) {
    const h = hexOf(spec); if (h) return h;
    if (has(s, /火|燃|Flame|Burn|红温|Overheat|Muzzle/)) return '#FF7A2E';
    if (has(s, /水|Jet|Splash|Water/)) return '#3FA9F5';
    if (has(s, /紫|Warn|Morph|Revert|面具/)) return '#9B59D0';
    if (has(s, /绿|Heal|回血/)) return '#6CC870';
    if (has(s, /青|体力|Boost/)) return '#2CE6B8';
    if (has(s, /电|ShortCircuit/)) return '#F5D90A';
    if (has(s, /烟|Smoke|Steam|Dust|尘|喷气|漏气|Deflate|Open|Swallow|Spit/)) return '#B8B2AA';
    if (has(s, /彩虹|Quake/)) return '#F06A47';
    if (has(s, /金|星|Stun|Beam|Shrink|Grow|魔棒/)) return '#FFC93C';
    return '#FFD36B';
  }
  const img = (src, x, y, w, h, extra) => src ? '<image href="' + esc(src) + '" x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" preserveAspectRatio="xMidYMid meet"' + (extra || '') + '/>' :
    '<rect x="' + (x + w * .2) + '" y="' + (y + h * .2) + '" width="' + w * .6 + '" height="' + h * .6 + '" rx="6" fill="#C9B89F"' + (extra || '') + '/>';
  const A = (name, dur, extra) => ' style="animation:aa-' + name + ' ' + dur + 's ease-in-out infinite' + (extra ? ';' + extra : '') + '"';
  const V = o => Object.entries(o).map(([k, v]) => '--' + k + ':' + v).join(';');
  const svg = (body, dark) => '<svg viewBox="0 0 120 90" class="aa-svg' + (dark ? ' dark' : '') + '" aria-hidden="true">' +
    '<defs><radialGradient id="aa-bg" cx=".5" cy=".38" r=".78"><stop offset="0" stop-color="' + (dark ? '#332E3D' : '#FFFDF8') + '"/><stop offset="1" stop-color="' + (dark ? '#221E2A' : '#F1E8D8') + '"/></radialGradient></defs>' +
    '<rect width="120" height="90" fill="url(#aa-bg)"/>' + body + '</svg>';
  function particles(n, cx, cy, col, dur, spread, dir, shape) {
    let s = '';
    for (let i = 0; i < n; i++) {
      const ang = (dir == null ? i / n * Math.PI * 2 : dir + (i / (n - 1 || 1) - .5) * spread) , d = 22 + (i % 3) * 8;
      const dx = Math.cos(ang) * d, dy = Math.sin(ang) * d, delay = (i / n * dur).toFixed(2);
      const st = ' style="' + V({ dx: dx.toFixed(1) + 'px', dy: dy.toFixed(1) + 'px' }) + ';animation:aa-pt ' + dur + 's ease-out ' + delay + 's infinite"';
      if (shape === 'cross') s += '<path d="M' + cx + ' ' + (cy - 3) + 'v6M' + (cx - 3) + ' ' + cy + 'h6" stroke="' + col + '" stroke-width="2.2" stroke-linecap="round"' + st + '/>';
      else if (shape === 'star') s += '<path d="M' + cx + ' ' + (cy - 4) + 'l1.2 2.8 3 .3-2.3 2 .7 3-2.6-1.6-2.6 1.6.7-3-2.3-2 3-.3z" fill="' + col + '"' + st + '/>';
      else if (shape === 'note') s += '<text x="' + cx + '" y="' + cy + '" font-size="10" fill="' + col + '"' + st + '>♪</text>';
      else if (shape === 'block') s += '<rect x="' + (cx - 3) + '" y="' + (cy - 3) + '" width="6" height="6" rx="1" fill="' + ['#F06A47', '#3FA9F5', '#FFC93C', '#6CC870'][i % 4] + '"' + st + '/>';
      else s += '<circle cx="' + cx + '" cy="' + cy + '" r="' + (shape === 'big' ? 4 + (i % 3) : 2 + (i % 2)) + '" fill="' + col + '"' + (shape === 'ring' ? ' fill-opacity=".15" stroke="' + col + '"' : '') + st + '/>';
    }
    return s;
  }
  const rings = (cx, cy, col, dur, n, rx, ry) => Array.from({ length: n || 3 }, (_, i) => '<ellipse cx="' + cx + '" cy="' + cy + '" rx="' + (rx || 26) + '" ry="' + (ry || 26) + '" fill="none" stroke="' + col + '" stroke-width="2.5" style="animation:aa-ring ' + dur + 's ease-out ' + (i * dur / (n || 3)).toFixed(2) + 's infinite"/>').join('');
  const flames = (cx, cy, dur, w) => Array.from({ length: 5 }, (_, i) => '<path d="M' + (cx - w / 2 + i * w / 4) + ' ' + cy + 'q-5-10 0-20q5 10 0 20z" fill="' + ['#FF7A2E', '#FFC93C', '#F04B2E'][i % 3] + '" style="animation:aa-flick ' + (dur / 2).toFixed(2) + 's ease-in-out ' + (i * .11).toFixed(2) + 's infinite alternate"/>').join('');

  function monster(cls, style, dark) {
    return '<g class="aa-o ' + (cls || '') + '"' + (style || '') + '><path d="M42 74q-2-34 18-40q20 6 18 40z" fill="#7B6A8E"/><circle cx="54" cy="48" r="3.2" fill="#fff"/><circle cx="66" cy="48" r="3.2" fill="#fff"/><circle cx="54" cy="48" r="1.4"/><circle cx="66" cy="48" r="1.4"/><path d="M53 58q7 4 14 0" stroke="#fff" fill="none" stroke-width="1.6"/></g>';
  }

  /* 角色火柴人：肩点 (52,38)，按关键词选动作 */
  function figure(n, spec, src, dur) {
    const s = n + ' ' + spec;
    const P = { armR: '', armL: '', body: '', legL: '', legR: '', head: '', prop: true, fx: '', propAt: 'hand', bg: '' };
    const set = o => Object.assign(P, o);
    if (has(s, /Punch/)) set({ armR: A('jab', dur * .5), armL: A('jab', dur * .5, 'animation-delay:' + (dur * .25).toFixed(2) + 's'), fx: has(n, /_03|AM_/) ? particles(6, 92, 46, '#FFC93C', dur, 1.2, 0, 'star') : '' });
    else if (has(s, /Sword|WandWave/)) set({ armR: A('swing', dur), fx: '<path d="M70 22a30 30 0 0 1 8 40" fill="none" stroke="' + (has(s, /Wand/) ? '#FFC93C' : '#4FE3FF') + '" stroke-width="4" stroke-linecap="round" style="animation:aa-flash ' + dur + 's ease-in-out infinite"/>' });
    else if (has(s, /Spray/)) set({ armR: has(n, /Overheat/) ? A('shake', .25) : has(n, /End/) ? A('lower', dur) : has(n, /Start/) ? A('lift', dur) : '', armL: ' style="transform:rotate(-55deg)"', fx: has(n, /Loop/) ? particles(7, 84, 44, '#3FA9F5', 1, .5, 0) : has(n, /Overheat/) ? particles(5, 78, 40, '#B8B2AA', 1.4, 1, -1.57, 'big') : '' });
    else if (has(s, /Hammer|Slam/)) set({ armR: A('slam', dur), armL: A('slam', dur), fx: rings(80, 76, '#F06A47', dur, 2, 18, 5) });
    else if (has(s, /Fire|Shotgun/)) set({ armR: ' style="transform:rotate(-75deg)"', body: A('recoil', dur * .6), fx: particles(5, 86, 40, '#FFB347', dur * .6, .6, 0) });
    else if (has(s, /Blow/)) set({ armR: ' style="transform:rotate(-120deg)"', fx: particles(5, 64, 22, '#9FD8FF', dur, .6, -0.3, 'ring') });
    else if (has(s, /Struggle/)) set({ armR: A('flail', .4), armL: A('flail', .4, 'animation-delay:.2s'), legL: A('kick', .4), legR: A('kick', .4, 'animation-delay:.2s'), prop: false, bg: '<circle cx="52" cy="48" r="32" fill="#9FD8FF" fill-opacity=".25" stroke="#7CC4F2" stroke-width="2"/>' });
    else if (has(s, /Float/)) set({ body: A('bob', dur), prop: false, bg: '<circle cx="52" cy="48" r="32" fill="#B7F0D0" fill-opacity=".3" stroke="#6CC870" stroke-width="2"' + A('bob', dur) + '/>' });
    else if (has(s, /Throw/)) set({ armR: A('throw', dur), fx: '<g' + A('arc', dur) + '>' + img(src, 60, 30, 14, 14) + '</g>', prop: false });
    else if (has(s, /Copter/)) set({ body: has(n, /Fall/) ? A('fall', dur) : has(n, /Land/) ? A('land', dur * 1.4) : A('bob', dur), legL: A('kick', .35), legR: A('kick', .35, 'animation-delay:.17s'), propAt: 'head' });
    else if (has(s, /Flatten/)) set({ body: A('squash', dur), prop: false });
    else if (has(s, /PhoneDial/)) set({ armR: A('dial', .5), propAt: 'front', body: has(n, /Down/) ? ' style="transform:translate(30px,0) rotate(-80deg)"' : '' });
    else if (has(s, /PhoneSwallow/)) set({ body: A('gulp', dur), propAt: 'front' });
    else if (has(s, /PhoneSpit/)) set({ body: A('spit', dur), propAt: 'front' });
    else if (has(s, /MaskOn|HeadphoneOn|CloakOn/)) set({ armR: A('raise', dur), armL: A('raise', dur), propAt: has(s, /Cloak/) ? 'cloak' : 'headon', fx: has(s, /Mask/) ? particles(5, 52, 16, '#9B59D0', dur, 1, -1.57, 'big') : has(s, /Cloak/) ? particles(5, 52, 50, '#B8B2AA', dur, 2, -1.57, 'big') : '' });
    else if (has(s, /HeadphoneOff/)) set({ head: A('shake', .3), propAt: 'neck' });
    else if (has(s, /Eat|Drink/)) set({ armR: A('mouth', dur), head: has(s, /Drink/) ? A('tilt', dur) : '' });
    else if (has(s, /FatInflate|FatDeflate|FatBump/)) set({ prop: false, fx: '<circle cx="52" cy="50" r="16" fill="#F2C38B"' + A(has(n, /Deflate/) ? 'deflate' : has(n, /Bump/) ? 'bump' : 'inflate', dur) + '/>' + (has(n, /Bump/) ? monster('', A('pushed', dur)).replace('<g class="aa-o ', '<g transform="translate(36 6) scale(.6)" class="aa-o ') : '') });
    else if (has(s, /BeatRun|Run/)) set({ body: A('bob', .5), legL: A('kick', .5), legR: A('kick', .5, 'animation-delay:.25s'), armR: A('kick', .5, 'animation-delay:.25s'), armL: A('kick', .5), propAt: 'head', fx: particles(4, 30, 40, '#FF8AD8', 1, .6, 3.14, 'note') });
    const hand = P.prop && P.propAt === 'hand' ? img(src, 66, 38, 16, 16) : '';
    let extra = '';
    if (P.prop && src) {
      if (P.propAt === 'head') extra = img(src, 42, 0, 20, 14, A('spin', .4));
      else if (P.propAt === 'front') extra = img(src, 70, 50, 24, 24);
      else if (P.propAt === 'headon') extra = '<g' + A('puton', dur) + '>' + img(src, 42, 8, 20, 20) + '</g>';
      else if (P.propAt === 'neck') extra = '<g' + A('slide', dur) + '>' + img(src, 42, 14, 20, 16) + '</g>';
      else if (P.propAt === 'cloak') extra = '<g' + A('cloak', dur) + '>' + img(src, 34, 26, 36, 44) + '</g>';
    }
    return svg('<g transform="translate(60 46) scale(1.2) translate(-60 -46)">' + P.bg + '<g class="aa-fig"' + P.body + '>' +
      '<circle cx="52" cy="26" r="8" fill="#FFF7EA" stroke="#3E332A" stroke-width="2.4" class="aa-head"' + P.head + '/>' +
      '<path d="M52 34V58" stroke="#3E332A" stroke-width="3" stroke-linecap="round"/>' +
      '<path d="M52 58L44 78" stroke="#3E332A" stroke-width="3" stroke-linecap="round" class="aa-legl"' + P.legL + '/><path d="M52 58L60 78" stroke="#3E332A" stroke-width="3" stroke-linecap="round" class="aa-legr"' + P.legR + '/>' +
      '<path d="M52 38L40 52" stroke="#3E332A" stroke-width="3" stroke-linecap="round" class="aa-arml"' + P.armL + '/>' +
      '<g class="aa-armr"' + P.armR + '><path d="M52 38L68 46" stroke="#3E332A" stroke-width="3" stroke-linecap="round"/>' + hand + '</g>' + (P.propAt === 'front' ? '' : extra) + '</g>' + (P.propAt === 'front' ? extra : '') + P.fx);
  }

  function preview(a, n, key) {
    const [g] = typeOf(n), s = n + ' ' + a.spec, dur = durOf(a.spec), src = ICON(key);
    const monSrc = a.kind === 'HIT' || /^NS_Mons|^Anim_Mons|^T_Mons/.test(n);
    if (/^SFX_/.test(n)) return sfxPreview(a, n, src);
    // 模型
    if (/^SM_/.test(n) && /PaoPao/.test(n)) return [svg('<circle cx="60" cy="45" r="28" fill="#CDEBFF" fill-opacity=".5" stroke="#7CC4F2" stroke-width="2"' + A('wobble', 2) + '/><path d="M44 34a18 18 0 0 1 14-8" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round"/>'), 1, '球体网格 · 包裹时晃动'];
    if (/^SM_/.test(n)) return [svg('<ellipse cx="60" cy="78" rx="34" ry="6" fill="#DCCFB8"/><g' + A('turn', 3.2, 'animation-timing-function:linear') + '>' + img(src, 18, 6, 84, 74) + '</g>'), 1, '转台预览'];
    if (/^SK_/.test(n)) return [svg('<ellipse cx="60" cy="78" rx="34" ry="6" fill="#DCCFB8"/><g' + A('wig', 1.4) + '>' + img(src, 18, 6, 84, 74) + '<path d="M60 72V30M60 30L34 14M60 30L86 14M60 56L34 60M60 56L86 60" stroke="#F06A47" stroke-width="1.6" stroke-dasharray="3 2"/><circle cx="60" cy="40" r="2.5" fill="#F06A47"/><circle cx="46" cy="28" r="2" fill="#F06A47"/><circle cx="74" cy="28" r="2" fill="#F06A47"/><circle cx="60" cy="64" r="2" fill="#F06A47"/></g>'), 1, '骨骼网格 · 关节可动'];
    // 道具动画
    if (/^Anim_Prop/.test(n)) {
      if (/Rotor/.test(n)) return [svg('<g' + A('bob', 1.4) + '>' + img(src, 30, 20, 60, 56) + '<g' + A('spin', .3, 'animation-timing-function:linear') + '><ellipse cx="60" cy="20" rx="30" ry="3" fill="#3E332A" fill-opacity=".35"/></g></g>'), 1, '旋翼循环'];
      if (/Land/.test(n)) return [svg('<ellipse cx="60" cy="80" rx="22" ry="4" fill="#3E332A" fill-opacity=".15"' + A('shadow', dur) + '/><g' + A('land', dur) + '>' + img(src, 34, 26, 52, 50) + '</g>' + particles(5, 60, 78, '#C9B89F', dur, 1, 3.14, 'big')), 1, '空降落地'];
      if (/Door/.test(n)) return [svg(img(src, 30, 18, 60, 58) + '<rect x="62" y="44" width="16" height="18" rx="2" fill="#FFC93C" stroke="#3E332A"' + A('door', dur) + '/>'), 1, '舱门开合'];
      if (/Dial/.test(n)) return [svg(img(src, 28, 14, 64, 64) + '<circle cx="60" cy="52" r="11" fill="none" stroke="#3E332A" stroke-width="2" stroke-dasharray="4 3"' + A('spin', .8, 'animation-timing-function:linear') + '/>'), 1, '拨盘旋转'];
      if (/Ring/.test(n)) return [svg('<g' + A('shake', .18) + '>' + img(src, 28, 18, 64, 62) + '</g>' + rings(60, 46, '#F06A47', 1, 2, 34, 30) + '<g' + A('hop', .5) + '><rect x="40" y="10" width="40" height="8" rx="4" fill="#3E332A"/></g>'), 1, '响铃震动 + 听筒弹起'];
      if (/Swallow/.test(n)) return [svg('<g' + A('chomp', dur) + '>' + img(src, 28, 14, 64, 64) + '</g><circle cx="94" cy="40" r="6" fill="#FFF7EA" stroke="#3E332A" stroke-width="2"' + A('suck', dur) + '/>'), 1, '张嘴吞人'];
      if (/Spit/.test(n)) return [svg('<g' + A('chomp', dur) + '>' + img(src, 22, 14, 64, 64) + '</g><circle cx="60" cy="40" r="6" fill="#FFF7EA" stroke="#3E332A" stroke-width="2"' + A('spitout', dur) + '/>' + particles(4, 70, 40, '#B8B2AA', dur, .8, 0, 'big')), 1, '「噗」吐出队友'];
      return [svg('<g' + A('wig', dur) + '>' + img(src, 30, 14, 60, 60) + '</g>'), 1, '道具动画'];
    }
    // 怪物受击
    if (/^Anim_Mons/.test(n)) {
      if (/BurnRun/.test(n)) return [svg('<g' + A('run', .5) + '>' + monster() + flames(60, 40, 1, 26) + '</g>'), 1, '着火奔跑'];
      if (/ShortCircuit/.test(n)) return [svg('<g' + A('shake', .12) + '>' + monster() + '</g>'), 1, '短路抽搐'];
      if (/Break/.test(n)) return [svg(['M42 74q-2-20 8-26', 'M78 74q2-20-8-26', 'M50 40q10-8 20 0'].map((d, i) => '<path d="' + d + '" stroke="#7B6A8E" stroke-width="7" fill="none" stroke-linecap="round" style="' + V({ dx: [-18, 18, 0][i] + 'px', dy: [8, 8, 24][i] + 'px', r: [-60, 60, 120][i] + 'deg' }) + ';animation:aa-scatter ' + dur + 's ease-in infinite"/>').join('') + '<circle cx="60" cy="30" r="9" fill="#7B6A8E" style="' + V({ dx: '6px', dy: '40px', r: '90deg' }) + ';animation:aa-scatter ' + dur + 's ease-in infinite"/>'), 1, '散架倒地'];
      if (/Reassemble/.test(n)) return [svg(['M42 74q-2-20 8-26', 'M78 74q2-20-8-26', 'M50 40q10-8 20 0'].map((d, i) => '<path d="' + d + '" stroke="#7B6A8E" stroke-width="7" fill="none" stroke-linecap="round" style="' + V({ dx: [-18, 18, 0][i] + 'px', dy: [8, 8, 24][i] + 'px', r: [-60, 60, 120][i] + 'deg' }) + ';animation:aa-scatter ' + dur + 's ease-out infinite reverse"/>').join('') + '<circle cx="60" cy="30" r="9" fill="#7B6A8E" style="' + V({ dx: '6px', dy: '40px', r: '90deg' }) + ';animation:aa-scatter ' + dur + 's ease-out infinite reverse"/>'), 1, '拼回站起'];
    }
    if (/^T_Mons/.test(n)) return [svg('<rect x="4" y="2" width="112" height="86" rx="4" fill="#fff" stroke="#E2D4BD"/><g>' + monster() + '</g><path d="M40 62q20-16 40 8v12H34z" fill="#2B2420"' + A('fade', 2) + '/>'), 1, '烧黑遮罩 0→1'];
    // 角色动画
    if (/^(Anim|AM)_Char/.test(n)) return [figure(n, a.spec, src, dur), 1, /^AM_/.test(n) ? '蒙太奇（连段）' : '动作示意'];
    // 特效
    if (/^NS_/.test(n)) {
      const col = colorOf(s, a.spec), dk = 1;
      const base = monSrc ? monster() : (/Mons_Common/.test(n) ? monster() : img(src, 6, 20, 46, 46));
      let fx, lab = '粒子示意';
      if (/Burn/.test(n)) { fx = flames(60, 52, 1, 30) + flames(60, 70, 1, 34); lab = '全身起火'; }
      else if (/ShortCircuit/.test(n)) { fx = [0, 1, 2].map(i => '<path d="M' + (46 + i * 12) + ' 30l4 6-5 2 5 8" stroke="#F5D90A" stroke-width="2" fill="none" style="animation:aa-flash .3s steps(2) ' + i * .1 + 's infinite"/>').join(''); lab = '电火花'; }
      else if (/Stun/.test(n)) { fx = '<g' + A('spin', 1, 'animation-timing-function:linear;transform-origin:60px 30px') + '>' + [0, 1, 2].map(i => '<path transform="translate(' + (60 + Math.cos(i * 2.1) * 14) + ' ' + (30 + Math.sin(i * 2.1) * 5) + ')" d="M0-4l1.2 2.8 3 .3-2.3 2 .7 3-2.6-1.6-2.6 1.6.7-3-2.3-2 3-.3z" fill="#FFC93C"/>').join('') + '</g>'; lab = '头顶眩晕星'; }
      else if (/Break/.test(n)) { fx = particles(7, 60, 54, '#7B6A8E', dur, 2, -1.57, 'big'); lab = '零件四散'; }
      else if (/Trail|Wave$|_Wave/.test(n) && !/Wind/.test(n)) { fx = '<path d="M30 70Q60 10 100 40" fill="none" stroke="' + col + '" stroke-width="' + (/Wave/.test(n) ? 7 : 4) + '" stroke-linecap="round" stroke-dasharray="120" style="animation:aa-sweep ' + dur + 's ease-out infinite"/>'; lab = /Wave/.test(n) ? '剑气飞出' : '拖尾'; }
      else if (/Jet|Beam/.test(n)) { fx = '<rect x="46" y="44" width="70" height="' + (/Beam/.test(n) ? 4 : 8) + '" rx="3" fill="' + col + '" style="transform-origin:46px 48px;animation:aa-jet ' + dur + 's ease-out infinite"/>' + particles(5, 100, 48, col, .8, 1, 0); lab = /Beam/.test(n) ? '光束' : '水柱'; }
      else if (/Flame|Spread|Muzzle/.test(n)) { fx = '<path d="M46 47L112 26V70Z" fill="' + col + '" fill-opacity=".55" style="transform-origin:46px 47px;animation:aa-jet ' + (dur * .6).toFixed(2) + 's ease-out infinite"/>' + particles(6, 50, 47, col, .9, .6, 0); lab = /Spread/.test(n) ? '锥形扇面' : /Muzzle/.test(n) ? '枪口焰' : '锥形火焰'; }
      else if (/Wind|RotorWind|Ring$|BeatRing|Aura|Shield|Quake|Shock|StealthRipple/.test(n)) { fx = rings(/Beat|Quake|Rotor/.test(n) ? 60 : 31, /Beat|Quake/.test(n) ? 74 : 47, col, /Beat/.test(n) ? .5 * 4 : dur, /Quake/.test(n) ? 3 : 2, /Beat|Quake/.test(n) ? 40 : 26, /Beat|Quake/.test(n) ? 10 : 26); lab = /Beat/.test(n) ? '节拍光圈' : /Quake/.test(n) ? '三圈波纹' : /Shield|Aura/.test(n) ? '身体光环' : '扩散圈'; }
      else if (/Smoke|Steam|Warn|Dust|Swallow|Spit|Open|Deflate|Overheat/.test(n)) { fx = particles(7, 28, 44, col, dur, 1.2, -1.57, 'big'); lab = '烟雾 / 喷气'; }
      else if (/Heal|Boost|Charge|Grow|Shrink|Eat|Hit|Pop|Splash|Morph|Revert|Inflate|Collapse|Build|BigFist|Fly|Note|SpeedLine|Preview/.test(n)) {
        if (/Heal/.test(n)) fx = rings(31, 60, col, dur, 1, 24, 7) + particles(6, 31, 50, col, dur, .8, -1.57, 'cross');
        else if (/Boost|Charge/.test(n)) fx = particles(7, 31, 50, col, dur, 1, -1.57) + '<circle cx="31" cy="47" r="20" fill="' + col + '" fill-opacity=".25"' + A('flash', dur) + '/>';
        else if (/Shrink|Grow/.test(n)) fx = particles(7, 31, 47, col, dur, 0, null, 'star');
        else if (/Note/.test(n)) fx = particles(5, 36, 46, '#FF8AD8', 1.6, .8, 3.14, 'note');
        else if (/SpeedLine/.test(n)) fx = [0, 1, 2, 3].map(i => '<path d="M' + (60 + i * 8) + ' ' + (28 + i * 10) + 'h40" stroke="' + col + '" stroke-width="2" style="animation:aa-line .5s linear ' + i * .12 + 's infinite"/>').join('');
        else if (/Build|Collapse/.test(n)) fx = particles(8, 70, /Build/.test(n) ? 74 : 40, '', dur, 1.4, /Build/.test(n) ? -1.57 : 1.57, 'block');
        else if (/Preview/.test(n)) fx = '<path d="M40 50Q70 0 100 70" fill="none" stroke="' + col + '" stroke-width="2" stroke-dasharray="4 4" style="animation:aa-dash 1s linear infinite"/><path d="M92 74h16v-6h-8v-10h-8z" fill="' + col + '" fill-opacity=".5"/>';
        else if (/Fly/.test(n)) fx = particles(5, 46, 47, '#9FD8FF', dur, .5, 0, 'ring');
        else if (/BigFist/.test(n)) fx = '<g style="animation:aa-fist ' + dur + 's ease-in infinite">' + img(src, 40, 28, 30, 30) + '</g>';
        else fx = '<circle cx="84" cy="47" r="4" fill="' + col + '"/>' + rings(84, 47, col, dur, 1, 16, 16) + particles(8, 84, 47, col, dur, 0, null, /Eat/.test(n) ? 'block' : '');
        lab = { Heal: '绿圈 + 十字上浮', Boost: '能量脉冲上浮', Charge: '充能闪光', Note: '音符拖尾', SpeedLine: '速度线', Build: '积木搭墙', Collapse: '积木倒塌', Preview: '抛物线 + 落点', BigFist: '大拳头砸出', Fly: '泡泡飞出' }[(n.match(/Heal|Boost|Charge|Note|SpeedLine|Build|Collapse|Preview|BigFist|Fly/) || [])[0]] || '命中 / 爆开';
      } else fx = particles(6, 31, 47, col, dur, 0, null);
      return [svg(base + fx, dk), 1, lab];
    }
    // 材质
    if (/^M_|^MI_/.test(n)) {
      if (/PaoPao/.test(n)) return [svg('<circle cx="60" cy="45" r="28" fill="url(#aa-iri)"' + A('wobble', 2) + '/><defs><linearGradient id="aa-iri" x1="0" x2="1"><stop offset="0" stop-color="' + (/_01$/.test(n) ? '#B7F0D0' : '#F7B7E8') + '" stop-opacity=".7"/><stop offset=".5" stop-color="#BCE3FF" stop-opacity=".4"/><stop offset="1" stop-color="#FFE9A8" stop-opacity=".7"/></linearGradient></defs><path d="M42 32a20 20 0 0 1 14-9" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round"/>'), 1, /_01$/.test(n) ? '保护泡泡（绿）' : /^MI/.test(n) ? '困人泡泡（粉）' : '菲涅尔 + 彩虹薄膜'];
      if (/Stealth/.test(n)) return [svg('<g' + A('ghost', 2.4) + '><circle cx="60" cy="24" r="8" fill="none" stroke="#7CC4F2" stroke-width="2.4"/><path d="M60 32V58M60 58L52 78M60 58L68 78M60 38L48 52M60 38L72 52" stroke="#7CC4F2" stroke-width="3" stroke-linecap="round"/></g>' + rings(60, 50, '#7CC4F2', 2.4, 2, 18, 30), 1), 1, '不可见 → 水波纹 → 半透明'];
      if (/Footprint/.test(n)) return [svg([0, 1, 2, 3].map(i => '<ellipse cx="' + (24 + i * 22) + '" cy="' + (i % 2 ? 46 : 58) + '" rx="5" ry="8" fill="#5A4A3A" style="animation:aa-fade 3s linear ' + (i * .6) + 's infinite reverse"/>').join('')), 1, '脚印贴花 · 3s 淡出'];
      if (/Wipe/.test(n)) return [svg('<rect x="10" y="10" width="100" height="70" rx="4" fill="#3E332A"/><path d="M0 45Q30 20 60 45T120 45" stroke="#FFC93C" stroke-width="4" fill="none" style="animation:aa-wipe .9s ease-in-out infinite"/>', 0), 1, '电话线转场 0.4s'];
      if (/Outline/.test(n)) return [svg(img(src, 32, 14, 56, 56, ' style="filter:drop-shadow(0 0 0 #9FE8FF) drop-shadow(0 0 3px #9FE8FF);animation:aa-flash 1.6s ease-in-out infinite"')), 1, '镜面描边'];
      return [svg('<defs><clipPath id="aa-ball"><circle cx="60" cy="45" r="36"/></clipPath><radialGradient id="aa-sh" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#fff" stop-opacity=".75"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".45"/></radialGradient></defs><g clip-path="url(#aa-ball)"><rect x="24" y="9" width="72" height="72" fill="#D9C7AE"/>' + img(src, 14, 0, 92, 92) + '</g><circle cx="60" cy="45" r="36" fill="url(#aa-sh)"/>'), 0, '材质球'];
    }
    // 贴图
    if (/^T_/.test(n)) {
      const ico = n.match(/_ICON_(\d)X(\d)$/);
      if (ico) {
        const w = +ico[1], h = +ico[2], c = 18, gx = 60 - w * c / 2, gy = 45 - h * c / 2;
        let cells = '';
        for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) cells += '<rect x="' + (gx + x * c) + '" y="' + (gy + y * c) + '" width="' + c + '" height="' + c + '" fill="#3E3A46" stroke="#5E5868"/>';
        return [svg('<rect x="' + (gx - 3) + '" y="' + (gy - 3) + '" width="' + (w * c + 6) + '" height="' + (h * c + 6) + '" rx="3" fill="#2B2733"/>' + cells + img(src, gx + 2, gy + 2, w * c - 4, h * c - 4) + '<text x="116" y="86" text-anchor="end" font-size="9" fill="#8A7C70">' + w + '×' + h + ' 格</text>'), 0, '背包占格 ' + w + '×' + h];
      }
      if (/^T_UI_/.test(n)) return ui(n, a, src);
      if (/Footprint/.test(n)) return [svg('<rect x="20" y="10" width="80" height="70" fill="#000"/><ellipse cx="50" cy="48" rx="9" ry="15" fill="#fff"/><ellipse cx="72" cy="40" rx="9" ry="15" fill="#fff"/>'), 0, '脚型遮罩（黑白）'];
      const suf = texOf(n);
      if (/_N$/.test(n)) return [svg('<rect x="22" y="7" width="76" height="76" fill="#8080FF"/>' + img(src, 22, 7, 76, 76, ' style="filter:grayscale(1) sepia(1) hue-rotate(195deg) saturate(2.4) brightness(1.15);opacity:.85"')), 0, suf];
      if (/_ORM$/.test(n)) return [svg('<rect x="6" y="4" width="108" height="72" rx="3" fill="#7A7A7A"/>' + img(src, 6, 4, 108, 72, ' style="filter:grayscale(1) contrast(1.2)"') + ['#E04B4B', '#4BBF5A', '#4B7BE0'].map((c, i) => '<rect x="' + (6 + i * 36) + '" y="80" width="36" height="5" fill="' + c + '"/>').join('')), 0, 'ORM 三通道'];
      if (/_E$/.test(n)) { const col = hexOf(a.spec) || '#4FE3FF'; return [svg('<rect x="22" y="7" width="76" height="76" fill="#000"/>' + img(src, 22, 7, 76, 76, ' style="filter:brightness(0) invert(1) drop-shadow(0 0 4px ' + col + ');opacity:.9;animation:aa-flash 1.4s ease-in-out infinite"'), 1), 1, '只画发光区域'] }
      if (/_Mask$/.test(n)) return [svg('<rect x="22" y="7" width="76" height="76" fill="#000"/>' + img(src, 22, 7, 76, 76, ' style="filter:grayscale(1) contrast(4) brightness(1.4)"')), 0, suf];
      return [svg('<rect x="10" y="2" width="100" height="86" rx="4" fill="#fff" stroke="#E2D4BD"/>' + img(src, 12, 4, 96, 82)), 0, suf];
    }
    return [svg(img(src, 30, 14, 60, 60)), 0, '示意'];
  }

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
      const fill = /Warn/.test(n) ? '<rect x="22" y="38" width="76" height="14" rx="4" fill="' + col + '"' + A('flash', .4) + '/>' : /GainFlash/.test(n) ? '<rect x="22" y="38" width="44" height="14" rx="4" fill="' + col + '"/><rect x="66" y="38" width="22" height="14" fill="#fff"' + A('flash', .6) + '/><text x="78" y="32" font-size="10" fill="' + col + '" style="animation:aa-pt 1.2s ease-out infinite;--dx:0px;--dy:-14px">+35</text>' : '<rect x="22" y="38" width="76" height="14" rx="4" fill="' + col + '" style="transform-origin:22px 45px;animation:aa-fill 3s linear infinite"/>';
      return [panel('<rect x="20" y="36" width="80" height="18" rx="5" fill="#1B1820" stroke="#5E5868"/>' + (/_Bg$/.test(n) ? '' : fill)), /_Bg$/.test(n) ? 0 : 1, /_Bg$/.test(n) ? '量条底板' : /Warn/.test(n) ? '警示闪烁' : /GainFlash/.test(n) ? '新增段高亮 + 飘字' : '3s 走满'];
    }
    if (/DurabilityCell/.test(n)) return [panel([0, 1, 2, 3, 4].map(i => '<rect x="' + (22 + i * 16) + '" y="38" width="12" height="14" rx="2" fill="' + (/On/.test(n) && i < 3 ? '#FFC93C' : '#5E5868') + '"/>').join('')), 0, /On/.test(n) ? '亮格' : '空格'];
    if (/Reticle|Marker/.test(n)) return [svg('<g style="transform-origin:60px 45px;animation:aa-spin 3s linear infinite"><circle cx="60" cy="45" r="20" fill="none" stroke="' + (/Heli/.test(n) ? '#2CE6B8' : '#F04B2E') + '" stroke-width="3" stroke-dasharray="14 8"/></g><circle cx="60" cy="45" r="3" fill="#F04B2E"/>' + (/Heli/.test(n) ? img(src, 48, 6, 24, 18, A('bob', 1)) : '')), 1, /Heli/.test(n) ? '头顶落点标记' : '预锁准星'];
    if (/Sos|Accept|Decline|Button/.test(n)) { const col = /Accept/.test(n) ? '#4BBF5A' : /Decline/.test(n) ? '#8A8494' : '#E04B4B'; return [svg('<circle cx="60" cy="45" r="22" fill="' + col + '"' + A('beat', 1) + '/><text x="60" y="49" text-anchor="middle" font-size="11" fill="#fff" font-weight="700">' + (/Accept/.test(n) ? '接听' : /Decline/.test(n) ? '挂断' : '求救') + '</text>'), 1, '按钮'] }
    if (/_ICON$/.test(n)) return [svg('<circle cx="60" cy="45" r="24" fill="#2B2733" stroke="#FFC93C" stroke-width="2"/>' + (/Skill/.test(n) ? monster().replace('<g class="aa-o ', '<g transform="translate(36 22) scale(.6)" class="aa-o ') : img(src, 42, 27, 36, 36))), 0, /Skill/.test(n) ? '招式按钮图标' : 'Buff 图标'];
    if (/Badge/.test(n)) return [svg(img(src, 26, 12, 60, 60) + '<path d="M72 10h28v28z" fill="#9FE8FF"/><text x="92" y="22" font-size="8" fill="#26222E" font-weight="700">复</text>'), 0, '角标'];
    if (/Cell/.test(n)) return [panel('<rect x="26" y="28" width="30" height="30" rx="4" fill="#3E3A46" stroke="#8A8494" stroke-dasharray="3 2"/><rect x="64" y="28" width="30" height="30" rx="4" fill="#3E3A46" stroke="#8A8494" stroke-dasharray="3 2"/>'), 0, '货舱格 ×2'];
    if (/Cover/.test(n)) return [panel('<rect x="44" y="22" width="32" height="32" rx="4" fill="#FF8AD8"/><text x="60" y="44" text-anchor="middle" font-size="14" fill="#fff">♪</text>'), 0, '封面'];
    const card = /PhoneCard/.test(n) && /Bg/.test(n);
    const sos = /Sos/.test(n);
    return [panel('<rect x="10" y="12" width="100" height="14" rx="8" fill="' + (sos ? '#E04B4B' : '#3E3A46') + '"/>' + img(src, 18, 32, 34, 34) + '<rect x="58" y="36" width="42" height="5" rx="2" fill="#8A8494"/><rect x="58" y="47" width="30" height="5" rx="2" fill="#8A8494"/>' + (card ? '<rect x="10" y="74" width="100" height="4" rx="2" fill="#FFC93C" style="transform-origin:10px 76px;animation:aa-fill 7s linear infinite reverse"/>' : '')), card ? 1 : 0, card ? '卡底 · 7s 倒计时退色' : /Bar/.test(n) ? '提示条' : /Tip/.test(n) ? '提示底图（文字走本地化）' : '面板底图'];
  }

  const css = `
.abart{margin-top:16px;font-size:14px;--ab-line:#E4D9C6;--ab-mut:#8A7C70}
.abart-top{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;padding:9px 13px;border:1px solid var(--ab-line);border-radius:10px;background:#FFFDF8}
.abart-top b{font-size:13.5px;letter-spacing:.02em}
.abart-n{font-size:12.5px;color:var(--ab-mut);font-variant-numeric:tabular-nums}
.abart-bar{flex:1 1 140px;max-width:300px;height:5px;border-radius:3px;background:#EDE3D2;overflow:hidden}
.abart-bar i{display:block;height:100%;background:#2A9E86;transition:width .3s}
.abart-f{margin-left:auto;display:flex;align-items:center;gap:5px;font-size:12.5px;color:var(--ab-mut);cursor:pointer;user-select:none}
.abart-show{font-size:12.5px;font-weight:700;color:#2A6FB8;text-decoration:none}
.abart-show:hover{text-decoration:underline}
.abart-tabs{display:flex;flex-wrap:wrap;gap:5px;margin:10px 0 0}
.abart-tabs button{display:flex;align-items:center;gap:5px;font:inherit;font-size:13px;padding:4px 11px;border-radius:7px;border:1px solid var(--ab-line);background:#FFFDF8;color:#5B4E42;cursor:pointer}
.abart-tabs button b{font-size:10.5px;line-height:15px;font-variant-numeric:tabular-nums;background:#EDE3D2;border-radius:99px;padding:0 6px;color:#7A6A5A}
.abart-tabs button.on{background:#3E332A;border-color:#3E332A;color:#FFF8EE}
.abart-tabs button.on b{background:#5C4E40;color:#FFE9C4}
.abart-g{margin-top:18px}
.abart-g>h4{display:flex;align-items:baseline;gap:8px;margin:0 0 7px;font-size:13px;font-weight:700;color:#5B4E42;letter-spacing:.02em}
.abart-g>h4:before{content:"";align-self:center;width:3px;height:13px;border-radius:2px;background:#E7A21E}
.abart-g>h4 b{font-size:12px;font-weight:700;color:#9A8A79;font-variant-numeric:tabular-nums}
.abart-g>h4 small{font-weight:400;font-size:12px;color:#A9998A}
.abart ul{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:7px}
.abart li{flex:1 1 660px}
.abart li{display:grid;grid-template-columns:16px minmax(0,1fr);gap:9px;padding:9px 12px 9px 9px;border:1px solid var(--ab-line);border-radius:10px;background:#FFFDF8;min-width:0}
.abart li.ok{background:#F7F5EF}
.abart-side{display:grid;gap:6px;align-content:start;justify-items:end;text-align:right;min-width:0}
.abart li input{margin:2px 0 0;width:15px;height:15px;cursor:pointer;accent-color:#2A9E86}
.abart-bd{display:grid;gap:7px;min-width:0}
.abart-in{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:2px 16px;align-items:start;min-width:0}
.abart-ths{display:flex;flex-wrap:wrap;gap:6px;max-width:312px;min-width:0}
.abart li.wide .abart-ths{max-width:none}
.abart li.wide .abart-pv svg{width:120px;height:90px}

.abart-th{margin:0;display:grid;gap:4px;flex:0 0 138px;width:138px;min-width:0;align-content:start}
.abart-th.solo{flex-basis:136px;width:136px}
.abart-fl{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 6px;min-width:0}
.abart-nm{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 8px;margin:0}
.abart-nm code{font:11.5px/1.5 ui-monospace,Consolas,monospace;color:#4A3E33;word-break:normal;overflow-wrap:anywhere}
.abart-th code{font:10.5px/1.45 ui-monospace,Consolas,monospace;color:#5B4E42;word-break:normal;overflow-wrap:anywhere;letter-spacing:-.1px}
.abart-th .lb{white-space:normal}
.abart-th .lb{display:flex;align-items:center;gap:4px;font-size:10.5px;line-height:1.35;color:#8A7C70}
.abart-dot{width:6px;height:6px;flex:none;border-radius:50%}
.abart-dot.dyn{background:#2A9E86;box-shadow:0 0 0 3px rgba(42,158,134,.14)}
.abart-dot.sta{background:#5C82C0;box-shadow:0 0 0 3px rgba(92,130,192,.13)}
.abart-pv{display:block;padding:0;border:1px solid #EDE3D2;border-radius:9px;background:#F7F1E6;cursor:zoom-in;overflow:hidden;line-height:0;transition:box-shadow .15s}
.abart-pv:hover{box-shadow:0 0 0 2px rgba(231,162,30,.35)}
.abart-pv svg{display:block;width:120px;height:90px}
.abart-th:not(.solo) .abart-pv svg{width:138px;height:104px}
.abart-th.solo .abart-pv svg{width:136px;height:102px}
.abart li.wide .abart-th.solo{flex-basis:136px;width:136px}
.abart li.wide .abart-th.solo .abart-pv svg{width:136px;height:102px}
.abart-pv{cursor:zoom-in}
.abart-lb{position:fixed;inset:0;z-index:90;display:grid;place-items:center;background:rgba(38,32,26,.62);backdrop-filter:blur(2px);cursor:zoom-out;padding:24px}
.abart-lb[hidden]{display:none}
.abart-lb figure{margin:0;display:grid;gap:8px;max-width:min(760px,92vw);width:100%;background:#FFFDF8;border-radius:14px;padding:12px;box-shadow:0 24px 60px rgba(0,0,0,.35)}
.abart-lb svg{display:block;width:100%;height:auto;border-radius:10px}
.abart-lb figcaption{font:12px/1.5 ui-monospace,Consolas,monospace;color:#5B4E42;word-break:break-all;text-align:center}

.abart-hd{display:flex;flex-wrap:wrap;align-items:center;gap:5px}
.abart-id{font:11.5px/1 ui-monospace,Consolas,monospace;color:#A9998A;letter-spacing:.03em}
.tg{font-size:11px;line-height:17px;padding:0 7px;border-radius:5px;background:#F1EADD;color:#6B5B4B;white-space:nowrap}
.tg.p0{background:#FAE3DE;color:#B23A2B;font-weight:700}
.tg.new{background:#DDF0E9;color:#1E7A67}
.tg.q{background:#FBEED2;color:#9A6A0B}
.tg.kind{background:transparent;border:1px solid #E4D9C6;color:#8A7C70;line-height:15px}
.tg.key{background:#EAF1FA;color:#2A5E96;font-variant-numeric:tabular-nums}
.abart-spec{margin:1px 0 0;font-size:13.5px;line-height:1.6;color:#453A30}
.abart-spec.dim{color:#8A7C70;font-size:13px}
.abart-kv i.v{font-family:ui-monospace,Consolas,monospace;font-size:11px;color:#2A5E96}
.abart-dir{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 6px;margin:2px 0 0;font-size:11.5px;line-height:1.55;color:#9A8A79;word-break:break-all}
.abart-dir i{font-style:normal;flex:none;background:#F1EADD;border-radius:4px;padding:0 5px;font-size:10.5px;line-height:16px;color:#7A6A5A}
.abart-dir i.sp{margin-left:10px}
.abart-cm{grid-column:1/-1;display:grid;gap:6px;margin-top:3px;padding:7px 0 0;border-top:1px dashed #EDE3D2}
.abart-cm ol{list-style:none;margin:0;padding:0;display:grid;gap:4px}
.abart-cm ol li{display:flex;gap:8px;align-items:baseline;padding:5px 9px;border:0;border-radius:7px;background:#FFF4DE;font-size:13px;line-height:1.55;color:#453A30;flex:none}
.abart-cm time{flex:none;font:11px/1.6 ui-monospace,Consolas,monospace;color:#B08A4A}
.abart-cm ol li span{white-space:pre-wrap;word-break:break-word}
.abart-cmb{font:inherit;font-size:12px;line-height:20px;padding:0 9px;border-radius:6px;border:1px dashed #D9C9AE;background:transparent;color:#8A6A3A;cursor:pointer;white-space:nowrap}
.abart-cmb.has{border-style:solid;background:#FFF4DE;color:#8A6A3A}
.abart-cmb:hover{border-style:solid;background:#FFF8EA}
.abart-ed{display:grid;gap:6px}
.abart-ed textarea{font:inherit;font-size:13px;line-height:1.55;padding:7px 9px;border:1px solid #E0CFAF;border-radius:8px;background:#fff;resize:vertical;min-height:52px;outline:none}
.abart-ed textarea:focus{border-color:#E7A21E;box-shadow:0 0 0 3px rgba(231,162,30,.16)}
.abart-eb{display:flex;gap:6px}
.abart-eb button{font:inherit;font-size:12.5px;padding:4px 12px;border-radius:6px;border:1px solid #E4D9C6;background:#FFFDF8;color:#5B4E42;cursor:pointer}
.abart-eb button.go{background:#3E332A;border-color:#3E332A;color:#FFF8EE;font-weight:700}
.abart-empty{font-size:12.5px;color:#9A8A79;padding:5px 0}
.abart-note{font-size:11.5px;line-height:1.6;color:#A9998A;margin:9px 0 0}
.abart-source{font-size:11.5px;color:#A9998A;margin:14px 0 0;padding-top:9px;border-top:1px dashed #E4D9C6}
.abart-fab{position:fixed;right:18px;bottom:18px;z-index:60;display:flex;align-items:center;gap:6px;font:inherit;font-size:13.5px;font-weight:700;cursor:pointer;padding:9px 15px;border-radius:99px;border:0;background:#3E332A;color:#FFF8EE;box-shadow:0 6px 20px rgba(62,51,42,.3)}
.abart-fab[hidden]{display:none}
.abart-fab b{font-size:10.5px;line-height:17px;background:#E7A21E;color:#3E332A;border-radius:99px;padding:0 7px;font-variant-numeric:tabular-nums}
.subnav a.abart-nav{background:#3E332A!important;color:#FFF8EE!important;border-color:#3E332A!important}
@media (max-width:720px){
.abart li{flex-basis:100%;padding:8px}
.abart-in{grid-template-columns:auto minmax(0,1fr);gap:2px 9px}
.abart-side{grid-column:1/-1;justify-items:start;text-align:left;margin-top:4px}
.abart-cmb{justify-self:start}
.abart-th,.abart-th.solo,.abart li.wide .abart-th.solo{flex:0 0 96px;width:96px}
.abart-pv svg,.abart-th.solo .abart-pv svg,.abart li.wide .abart-th.solo .abart-pv svg{width:96px;height:72px}
.abart-ths,.abart li.wide .abart-ths{max-width:216px}
.abart-spec{font-size:13px;line-height:1.55}
.abart-fab{right:10px;bottom:10px;padding:8px 12px}
.abart-top{gap:6px 9px;padding:8px 10px}
.abart-note{font-size:11px}}
.aa-svg *{transform-box:fill-box;transform-origin:center}
.aa-fig,.aa-fig *{transform-box:view-box}
.aa-armr,.aa-arml{transform-origin:52px 38px}.aa-legl,.aa-legr{transform-origin:52px 58px}.aa-head{transform-origin:52px 34px}.aa-fig{transform-origin:52px 78px}
.aab-fig{transform-origin:52px 78px}
@keyframes aa-turn{0%,100%{transform:scaleX(1)}25%{transform:scaleX(.2)}50%{transform:scaleX(-1)}75%{transform:scaleX(-.2)}}
@keyframes aa-wig{0%,100%{transform:rotate(-6deg)}50%{transform:rotate(6deg)}}
@keyframes aa-wobble{0%,100%{transform:scale(1,1)}50%{transform:scale(1.08,.92)}}
@keyframes aa-spin{to{transform:rotate(360deg)}}
@keyframes aa-shake{0%,100%{transform:translateX(-2px)}50%{transform:translateX(2px)}}
@keyframes aa-bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-6px)}}
@keyframes aa-hop{0%,100%{transform:translateY(0)}50%{transform:translateY(-8px) rotate(-8deg)}}
@keyframes aa-flash{0%,100%{opacity:.25}50%{opacity:1}}
@keyframes aa-fade{0%{opacity:0}100%{opacity:1}}
@keyframes aa-ring{0%{transform:scale(.2);opacity:1}100%{transform:scale(1.3);opacity:0}}
@keyframes aa-pt{0%{transform:translate(0,0);opacity:0}15%{opacity:1}100%{transform:translate(var(--dx),var(--dy));opacity:0}}
@keyframes aa-flick{from{transform:scaleY(.7)}to{transform:scaleY(1.15)}}
@keyframes aa-sweep{0%{stroke-dashoffset:120;opacity:1}70%{stroke-dashoffset:0;opacity:1}100%{stroke-dashoffset:0;opacity:0}}
@keyframes aa-jet{0%{transform:scaleX(.1);opacity:.2}40%,100%{transform:scaleX(1);opacity:1}}
@keyframes aa-dash{to{stroke-dashoffset:-16}}
@keyframes aa-line{0%{transform:translateX(20px);opacity:0}50%{opacity:1}100%{transform:translateX(-40px);opacity:0}}
@keyframes aa-fill{from{transform:scaleX(0)}to{transform:scaleX(1)}}
@keyframes aa-ring-fill{from{stroke-dashoffset:126}to{stroke-dashoffset:0}}
@keyframes aa-beat{0%,100%{transform:scale(1)}50%{transform:scale(1.08)}}
@keyframes aa-wipe{0%{transform:translateX(-120px)}100%{transform:translateX(120px)}}
@keyframes aa-ghost{0%,100%{opacity:0}40%,60%{opacity:.8}}
@keyframes aa-land{0%{transform:translateY(-60px)}70%,100%{transform:translateY(0)}}
@keyframes aa-shadow{0%{transform:scale(.3)}70%,100%{transform:scale(1)}}
@keyframes aa-door{0%,30%{transform:scaleX(1)}60%,90%{transform:scaleX(.1)}}
@keyframes aa-chomp{0%,100%{transform:scale(1)}40%{transform:scale(1.18,.86)}60%{transform:scale(.92,1.1)}}
@keyframes aa-suck{0%{transform:translate(0,0) scale(1)}60%,100%{transform:translate(-30px,6px) scale(0);opacity:0}}
@keyframes aa-spitout{0%,30%{transform:translate(0,0) scale(0)}80%,100%{transform:translate(40px,30px) scale(1)}}
@keyframes aa-run{0%,100%{transform:translate(-6px,0)}50%{transform:translate(6px,-3px)}}
@keyframes aa-scatter{0%,20%{transform:translate(0,0) rotate(0)}80%,100%{transform:translate(var(--dx),var(--dy)) rotate(var(--r))}}
@keyframes aa-fist{0%{transform:translate(0,0) scale(.6);opacity:0}20%{opacity:1}70%{transform:translate(40px,0) scale(1.6)}100%{transform:translate(44px,0) scale(1.6);opacity:0}}
@keyframes aa-jab{0%,100%{transform:rotate(0)}40%{transform:rotate(-12deg) translateX(10px)}}
@keyframes aa-swing{0%,100%{transform:rotate(-80deg)}45%{transform:rotate(50deg)}}
@keyframes aa-slam{0%,100%{transform:rotate(-150deg)}55%{transform:rotate(-160deg)}70%{transform:rotate(40deg)}}
@keyframes aa-recoil{0%,100%{transform:translateX(0)}15%{transform:translateX(-6px)}}
@keyframes aa-lift{0%{transform:rotate(60deg)}60%,100%{transform:rotate(0)}}
@keyframes aa-lower{0%,30%{transform:rotate(0)}100%{transform:rotate(70deg)}}
@keyframes aa-flail{0%,100%{transform:rotate(-110deg)}50%{transform:rotate(-20deg)}}
@keyframes aa-kick{0%,100%{transform:rotate(-22deg)}50%{transform:rotate(22deg)}}
@keyframes aa-throw{0%{transform:rotate(-150deg)}40%{transform:rotate(-150deg)}60%,100%{transform:rotate(20deg)}}
@keyframes aa-arc{0%,50%{transform:translate(0,-10px);opacity:0}55%{opacity:1}100%{transform:translate(48px,30px);opacity:1}}
@keyframes aa-fall{0%{transform:translateY(-30px)}50%{transform:translateY(-30px) rotate(-10deg)}75%{transform:translateY(0) rotate(0)}100%{transform:translateY(0)}}
@keyframes aa-squash{0%,15%{transform:scaleY(1)}25%,70%{transform:scaleY(.12) scaleX(1.4)}85%,100%{transform:scaleY(1)}}
@keyframes aa-dial{0%,100%{transform:rotate(30deg)}50%{transform:rotate(60deg)}}
@keyframes aa-gulp{0%,20%{transform:none;opacity:1}80%,100%{transform:translate(28px,6px) scale(0);opacity:0}}
@keyframes aa-spit{0%,20%{transform:translate(28px,6px) scale(0);opacity:0}70%,100%{transform:none;opacity:1}}
@keyframes aa-raise{0%,100%{transform:rotate(0)}40%,60%{transform:rotate(-150deg)}}
@keyframes aa-puton{0%{transform:translateY(-14px);opacity:0}50%,100%{transform:translateY(0);opacity:1}}
@keyframes aa-slide{0%,30%{transform:translateY(0)}60%,100%{transform:translateY(16px)}}
@keyframes aa-cloak{0%{opacity:0;transform:translateY(-10px)}40%{opacity:1;transform:none}80%,100%{opacity:.15}}
@keyframes aa-mouth{0%,100%{transform:rotate(0)}40%,70%{transform:rotate(-125deg)}}
@keyframes aa-tilt{0%,100%{transform:rotate(0)}40%,70%{transform:rotate(-25deg)}}
@keyframes aa-inflate{0%,20%{transform:scale(.4)}60%,100%{transform:scale(1.6)}}
@keyframes aa-deflate{0%,30%{transform:scale(1.6)}60%,100%{transform:scale(.4)}}
@keyframes aa-bump{0%,100%{transform:scale(1.5)}50%{transform:scale(1.7) translateX(4px)}}
@keyframes aa-eq{0%,100%{transform:scaleY(1)}50%{transform:scaleY(.55)}}
@keyframes aa-play{0%{transform:translateX(0);opacity:.7}100%{transform:translateX(64px);opacity:.7}}
@keyframes aa-pushed{0%,40%{transform:translateX(0)}70%,100%{transform:translateX(30px)}}
@media (prefers-reduced-motion:reduce){.aa-svg *{animation:none!important}}
`;
  const style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);

  function tip(el) {
    const url = el.dataset.artPage ? 'https://abgame-review.kccecil.com' + base + encodeURI(el.dataset.artPage) + location.hash : onlineUrl();
    if (!store) return '<p class="abart-tip ro">本地只读预览。勾选完成、填写意见请到 <a href="' + esc(url) + '">在线页面</a>。</p>';
    const mode = store.mode(), n = store.pendingCount();
    if (mode === 'error') return '<p class="abart-tip err">' + esc(store.lastError()) + (n ? '（' + n + ' 项待同步，恢复连接后自动提交）' : '') + '</p>';
    if (mode === 'init') return '<p class="abart-tip ro">正在读取完成状态…</p>';
    return '<p class="abart-tip">勾选 = 标记完成；「写意见」= 给这一项留言。两者都实时上云、所有人可见' + (n ? '（' + n + ' 项同步中）' : '') + '。同一资产挂在多个道具下时，任一处的勾选和意见都会同步显示。</p>';
  }

  function row(id, key) {
    const a = D.assets[id], ok = done(id), rec = store ? store.get(id) : { at: 0, notes: [] };
    const shared = a.items.filter(k => k !== key).map(k => D.names[k]);
    const at = ok && rec.at;
    const kind = typeOf(a.names[0])[1];
    const st = a.state === '改造' ? 'new' : a.state === '待确认' ? 'q' : '';
    const solo = a.names.length === 1;
    const ths = a.names.map(n => {
      const [svgs, dyn, lab] = preview(a, n, key);
      const cap = solo ? '' : '<div class="abart-fl"><code>' + esc(n) + '</code>' +
        '<span class="lb"><i class="abart-dot ' + (dyn ? 'dyn' : 'sta') + '"></i>' + (a.kind === 'SFX' ? '' : (dyn ? '动态' : '静态') + ' · ') + esc(lab) + '</span></div>';
      return '<figure class="abart-th' + (solo ? ' solo' : '') + '"><button type="button" class="abart-pv" title="点击放大 / 缩回">' + svgs + '</button>' + cap + '</figure>';
    }).join('');
    const one = solo ? (() => {
      const [svgs, dyn, lab] = preview(a, a.names[0], key);
      return '<p class="abart-nm"><code>' + esc(a.names[0]).replace(/_/g, '_<wbr>') + '</code>' +
        '<span class="lb"><i class="abart-dot ' + (dyn ? 'dyn' : 'sta') + '"></i>' + (a.kind === 'SFX' ? '' : (dyn ? '动态' : '静态') + ' · ') + esc(lab) + '</span></p>';
    })() : '';
    const nn = (rec.notes || []).length;
    return '<li class="' + (ok ? 'ok' : '') + (a.names.length > 2 ? ' wide' : '') + '"><input type="checkbox" data-id="' + esc(id) + '"' + (ok ? ' checked' : '') + (store ? '' : ' disabled') + ' aria-label="' + esc(id) + ' 已完成">' +
      '<div class="abart-bd"><div class="abart-in">' +
      '<div class="abart-ths">' + ths + '</div>' +
      '<div class="abart-tx">' + one + '<div class="abart-hd"><span class="abart-id">' + esc(id) + '</span>' +
      '<span class="tg p0">' + esc(a.pri) + '</span><span class="tg ' + st + '">' + esc(a.state) + '</span><span class="tg kind">' + esc(kind) + '</span>' +
      (a.names.length > 1 ? '<span class="tg">' + a.names.length + ' 个文件</span>' : '') + '</div>' +
      (cleanSpec(a.spec) ? '<p class="abart-spec">' + esc(cleanSpec(a.spec)) + '</p>' : '<p class="abart-spec dim">' + (/^M(I)?_/.test(a.names[0]) ? '与上面同名的模型共用同一套贴图与材质参数，改参数即可，不单独出图。' : '本项按命名与类型交付，无额外描述。') + '</p>') + thm(a, key) +
      '<p class="abart-dir"><i>路径</i><span>' + esc(a.dir) + '</span>' +
      (shared.length ? '<i class="sp">共用</i><span>' + esc(shared.join('、')) + '</span>' : '') + '</p></div>' +
      '<div class="abart-side">' + (at ? '<span class="abart-n">' + esc(new Date(at).toLocaleString('zh-CN', { hour12: false })) + ' 完成</span>' : '') +
      cmBtn(id, nn) + '</div>' +
      '</div>' + comments(id) + '</div></li>';
  }

  // 该资产需要美术做到的要点（从描述里提炼成短句，避免大段文字）
  function thm(a, key) {
    const sp = String(a.spec), out = [];
    const dur = sp.match(/(\d+(?:\.\d+)?)\s*s\b/); if (dur) out.push(['时长', dur[1] + 's']);
    const dist = sp.match(/(\d+(?:\.\d+)?)\s*m\b/); if (dist) out.push(['距离', dist[1] + 'm']);
    const r = sp.match(/半径\s*(\d+(?:\.\d+)?)\s*m/); if (r) out.push(['半径', r[1] + 'm']);
    const bpm = sp.match(/BPM\s*(\d+)/); if (bpm) out.push(['节拍', bpm[1] + ' BPM']);
    const hex = sp.match(/#[0-9A-Fa-f]{6}/); if (hex) out.push(['色号', hex[0]]);
    const px = sp.match(/\b(1024|512|2048)\b/); if (px) out.push(['尺寸', px[1] + 'px']);
    const loop = /循环/.test(sp); if (loop) out.push(['循环', '是']);
    if (/^M(I)?_/.test(a.names[0])) {
      const m = (D.items[key] || []).map(id => D.assets[id]).filter(x => x.names.some(n => /^S[KM]_/.test(n)))[0];
      if (m) out.push(['用于', m.names.find(n => /^S[KM]_/.test(n))]);
    }
    if (!out.length) return '';
    return '<div class="abart-kv">' + out.map(([k, v]) => '<span><i>' + k + '</i>' + esc(v) + '</span>').join('') + '</div>';
  }

  /* ---------- 逐资产意见：写入即上云（art-v1 的 notes），所有人共享 ---------- */
  const drafts = new Map(), opened = new Set();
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
    const list = notes.length ? '<ol>' + notes.map(n => '<li><time>' + fmt(n.at) + '</time><span>' + esc(n.text) + '</span></li>').join('') + '</ol>' : '';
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
        (list.length ? '<ul>' + list.map(id => row(id, key)).join('') + '</ul>' : '<div class="abart-empty">这一类已全部完成</div>') + '</section>';
    }).join('');
    const show = el.dataset.artShow;
    const nn = store ? ids.reduce((c, id) => c + ((store.get(id).notes || []).length), 0) : 0;
    el.innerHTML = '<div class="abart"><div class="abart-top"><b>' + esc(D.names[key]) + '</b>' +
      '<span class="abart-n">' + (store ? '已完成 ' + n + ' / ' + total : '共 ' + total + ' 项') + '</span>' + (store ? '<div class="abart-bar"><i style="width:' + (total ? n / total * 100 : 0) + '%"></i></div>' : '') +
      (store && nn ? '<span class="abart-n">💬 ' + nn + ' 条意见</span>' : '') + (store ? '<label class="abart-f"><input type="checkbox" class="abart-todo"' + (todo ? ' checked' : '') + '> 只看未完成</label>' : '') +
      (show ? '<a class="abart-show"' + (store ? '' : ' style="margin-left:auto"') + ' href="' + esc(show) + '">↑ 对照道具动图</a>' : '') + '</div>' +
      tip(el) + tabs + groups +
      '<p class="abart-note">缩略图按资产类型与描述自动生成，只表达用途与动作意图，不代表最终效果；<i class="abart-dot dyn" style="display:inline-block;vertical-align:middle;margin:0 3px"></i>动态循环 · <i class="abart-dot sta" style="display:inline-block;vertical-align:middle;margin:0 3px"></i>静态单帧。点击放大。</p>' +
      '<p class="abart-source">来源：' + esc(D.source) + '（' + esc(D.date) + '）。ID、命名与目录以该文档为准。</p></div>';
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
      const p = e.target.closest('.abart-pv');
      if (p) { openLb(p); return; }
      const o = e.target.closest('[data-cm-open]');
      if (o) { opened.add(o.dataset.cmOpen); render(el); const t = el.querySelector('[data-cm-ta="' + CSS.escape(o.dataset.cmOpen) + '"]'); if (t) t.focus(); return; }
      const c = e.target.closest('[data-cm-close]');
      if (c) { opened.delete(c.dataset.cmClose); drafts.delete(c.dataset.cmClose); render(el); return; }
      const g = e.target.closest('[data-cm-send]');
      if (g && store) sendNote(el, g.dataset.cmSend);
    });
    el.addEventListener('input', e => { const id = e.target.dataset && e.target.dataset.cmTa; if (id) drafts.set(id, e.target.value); });
    el.addEventListener('keydown', e => { const id = e.target.dataset && e.target.dataset.cmTa; if (id && e.key === 'Enter' && (e.ctrlKey || e.metaKey) && store) { e.preventDefault(); sendNote(el, id); } });
    render(el);
  }

  /* ---------- 点图放大：浮层大图 ---------- */
  const lb = document.createElement('div');
  lb.className = 'abart-lb'; lb.hidden = true;
  lb.addEventListener('click', () => { lb.hidden = true; });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') lb.hidden = true; });
  function openLb(btn) {
    const fig = btn.closest('.abart-th'), svg = btn.querySelector('svg'), code = fig && fig.querySelector('code'), lab = fig && fig.querySelector('.lb');
    lb.innerHTML = '<figure>' + (svg ? svg.outerHTML : '') + '<figcaption>' + (code ? code.textContent : '') + (lab ? ' · ' + lab.textContent.trim() : '') + '</figcaption></figure>';
    document.body.appendChild(lb); lb.hidden = false;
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
    document.querySelectorAll('[data-art]').forEach(mount);
    fab();
  };
  new MutationObserver(ms => { if (ms.every(m => m.target === fabEl || fabEl.contains(m.target))) return; scan(); }).observe(document.documentElement, { childList: true, subtree: true });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', scan); else scan();
  if (store) store.onChange(() => mounted.forEach(el => el.isConnected && render(el)));
  window.ABGameArt = { data: D, store, render: () => mounted.forEach(render), preview };
})();