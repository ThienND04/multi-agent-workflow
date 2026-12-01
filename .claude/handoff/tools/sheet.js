(() => {
  const ids = ['master-01','master-02','master-03','coder-01','coder-02','coder-03','coder-04','coder-05','coder-06','coder-07','coder-08','coder-09',
    'reviewer-01','tester-01','tester-02','tester-03','tester-04','coder-10','coder-11','coder-12'];
  const role = id => id.split('-')[0];
  const colors = COLORS;
  let s = '<rect x="0" y="0" width="720" height="400" fill="#c98d58"/>' + defs();
  ids.forEach((id, k) => {
    const cx = 20 + k * 35, c = colors[k % colors.length];
    s += standFront(cx, 10, look(id), role(id), c, '');
    s += standBack(cx, 60, look(id), role(id), c);
    s += sitBack(cx, 112, look(id), role(id), c, 'type');
    const L = look(id);
    s += '<text x="' + cx + '" y="160" font-size="5" text-anchor="middle" fill="#2b1d16">' + L.style + (L.fem ? ' F' : ' M') + '</text>';
  });
  const holds = ['cup','paper','lens','book','cheer','sit'];
  holds.forEach((h, k) => { s += standFront(30 + k * 40, 180, look('coder-0' + (k + 1)), 'coder', colors[k], h); });
  s += sitBack(280, 182, look('coder-03'), 'coder', colors[2], 'hand');
  s += sitBack(320, 182, look('coder-04'), 'coder', colors[3], 'stretch');
  s += sitBack(360, 182, look('master-01'), 'master', colors[0], 'idle');
  s += standFront(400, 180, OWNER_LOOK, 'boss', '#2f6fe0', '');
  s += '<g transform="translate(440,180)">' + foremanArt('stand') + '</g>';
  s += '<g transform="translate(480,180)">' + foremanArt('whistle') + '</g>';
  const styles = ['short','spiky','buzz','curly','long','bob','ponytail','bun','pigtails','braid','pixie','bald'];
  const skins = ['#fbe0c4','#f5cfa6','#e8b585','#c98d5e','#9c6b45','#6e4a30'];
  styles.forEach((st, k) => {
    const bk = Object.keys(BUILDS);
    const L = { key: 'x' + k, style: st, fem: k >= 4 && k < 11, hair: HAIR[k % HAIR.length], skin: skins[k % 6], glasses: k % 3 === 0,
      beard: k === 0 ? 'beard' : k === 11 ? 'mustache' : '', earring: k === 5, clip: k === 9, hat: k === 2 ? Object.keys(HATS)[0] : '', skirt: k === 6 || k === 8,
      build: bk[k % bk.length], second: SECOND[k % SECOND.length], variant: k };
    const cx = 20 + k * 35;
    s += standFront(cx, 250, L, ['coder','tester','master','reviewer'][k % 4], colors[k % colors.length], '');
    s += standBack(cx, 300, L, ['coder','tester','master','reviewer'][k % 4], colors[k % colors.length]);
    s += sitBack(cx, 352, L, ['coder','tester','master','reviewer'][k % 4], colors[k % colors.length], 'type');
    s += '<text x="' + cx + '" y="398" font-size="5" text-anchor="middle" fill="#2b1d16">' + st + '/' + L.build + '</text>';
  });
  const div = document.createElement('div');
  div.style.cssText = 'position:fixed;left:0;top:0;width:1280px;height:2400px;background:#c98d58;z-index:99999';
  div.innerHTML = '<svg viewBox="0 0 720 400" width="1280" height="711" style="shape-rendering:crispEdges">' + s + '</svg>';
  document.body.appendChild(div);
})()
