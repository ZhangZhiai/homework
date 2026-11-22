/* XOR 训练场 · 2-2-1 MLP 的前向、反向传播与 Adam，全部在浏览器里跑 */
(function () {
  'use strict';

  var MAX_EPOCH = 300;
  var TARGET_LOSS = 0.03;
  var BASE_EPS = 45; // 1x 速度下每秒训练的轮数
  var SAMPLES = [
    { x1: 0, x2: 0, y: 0, label: '00' },
    { x1: 0, x2: 1, y: 1, label: '01' },
    { x1: 1, x2: 0, y: 1, label: '10' },
    { x1: 1, x2: 1, y: 0, label: '11' }
  ];
  var KEYS = ['W11', 'W12', 'W21', 'W22', 'b1', 'b2', 'v1', 'v2', 'c'];
  var INIT = { W11: 2, W12: -2, W21: -2, W22: 2, b1: -1, b2: -1, v1: 3, v2: 3, c: -2.5 };
  var TRAJ_KEYS = {
    W11: 'W₁₁  x₁→h₁', W12: 'W₁₂  x₁→h₂', W21: 'W₂₁  x₂→h₁', W22: 'W₂₂  x₂→h₂',
    b1: 'b₁  隐藏偏置', b2: 'b₂  隐藏偏置', v1: 'v₁  h₁→输出', v2: 'v₂  h₂→输出', c: 'c   输出偏置'
  };

  var $ = function (id) { return document.getElementById(id); };
  var arena = $('arena');
  var lossSpark = $('lossSpark');
  var trajChart = $('trajChart');
  var S = null;
  var raf = null;
  var lastTs = 0;
  var lastPaint = 0;

  /* ---------------- 数学 ---------------- */
  function sigmoid(z) {
    if (z >= 0) return 1 / (1 + Math.exp(-z));
    var e = Math.exp(z);
    return e / (1 + e);
  }
  function forward(p, x1, x2) {
    var h1 = sigmoid(p.W11 * x1 + p.W21 * x2 + p.b1);
    var h2 = sigmoid(p.W12 * x1 + p.W22 * x2 + p.b2);
    var z = p.v1 * h1 + p.v2 * h2 + p.c;
    return { h1: h1, h2: h2, z: z, y: sigmoid(z) };
  }
  function bceLogit(z, y) {
    return Math.max(z, 0) - z * y + Math.log1p(Math.exp(-Math.abs(z)));
  }
  function evaluate(p) {
    var loss = 0, cap = 0, probs = [], preds = [];
    for (var i = 0; i < SAMPLES.length; i++) {
      var s = SAMPLES[i];
      var f = forward(p, s.x1, s.x2);
      probs.push(f.y);
      var pred = f.y >= 0.5 ? 1 : 0;
      preds.push(pred);
      if (pred === s.y) cap++;
      loss += bceLogit(f.z, s.y);
    }
    return { loss: loss / SAMPLES.length, cap: cap, probs: probs, preds: preds };
  }
  function gradients(p) {
    var g = { W11: 0, W12: 0, W21: 0, W22: 0, b1: 0, b2: 0, v1: 0, v2: 0, c: 0 };
    var N = SAMPLES.length;
    for (var i = 0; i < N; i++) {
      var s = SAMPLES[i];
      var f = forward(p, s.x1, s.x2);
      var dz = (f.y - s.y) / N;
      g.v1 += dz * f.h1;
      g.v2 += dz * f.h2;
      g.c += dz;
      var d1 = dz * p.v1 * f.h1 * (1 - f.h1);
      var d2 = dz * p.v2 * f.h2 * (1 - f.h2);
      g.W11 += d1 * s.x1; g.W21 += d1 * s.x2; g.b1 += d1;
      g.W12 += d2 * s.x1; g.W22 += d2 * s.x2; g.b2 += d2;
    }
    return g;
  }

  /* ---------------- 状态 ---------------- */
  function cloneParams(p) {
    var o = {};
    for (var i = 0; i < KEYS.length; i++) o[KEYS[i]] = p[KEYS[i]];
    return o;
  }
  function zeroKeys() {
    var o = {};
    for (var i = 0; i < KEYS.length; i++) o[KEYS[i]] = 0;
    return o;
  }
  function snapshot(epoch, p, loss, cap) {
    return { epoch: epoch, p: cloneParams(p), loss: loss, cap: cap };
  }
  function freshState(lr, speed) {
    var p = cloneParams(INIT);
    var ev = evaluate(p);
    return {
      p: p, m: zeroKeys(), s: zeroKeys(), adamT: 0,
      epoch: 0, lr: lr || 0.03, speed: speed || 1,
      running: false, won: false, ended: false, view: 'input',
      hist: [snapshot(0, p, ev.loss, ev.cap)],
      bestLoss: ev.loss, maxCap: ev.cap, stars: 0, winLR: null,
      acc: 0, particles: [], flags: {}, logText: '', winToken: 0, shownWin: false
    };
  }

  function stepOnce() {
    if (S.won || S.ended || S.epoch >= MAX_EPOCH) return;
    var g = gradients(S.p);
    S.adamT++;
    var beta1 = 0.9, beta2 = 0.999, eps = 1e-7;
    var c1 = 1 - Math.pow(beta1, S.adamT);
    var c2 = 1 - Math.pow(beta2, S.adamT);
    for (var i = 0; i < KEYS.length; i++) {
      var k = KEYS[i];
      S.m[k] = beta1 * S.m[k] + (1 - beta1) * g[k];
      S.s[k] = beta2 * S.s[k] + (1 - beta2) * g[k] * g[k];
      var mh = S.m[k] / c1;
      var sh = S.s[k] / c2;
      S.p[k] -= S.lr * mh / (Math.sqrt(sh) + eps);
    }
    S.epoch++;
    var ev = evaluate(S.p);
    S.hist.push(snapshot(S.epoch, S.p, ev.loss, ev.cap));
    if (ev.cap > S.maxCap) S.maxCap = ev.cap;
    if (ev.loss < S.bestLoss) S.bestLoss = ev.loss;

    if (!S.flags.cap4 && ev.cap === 4) {
      S.flags.cap4 = true;
      setLog('EP ' + pad(S.epoch) + ' · 4/4 全部分对，但 confidence 还不够，继续压 loss。');
    }
    if (!S.flags.loss03 && ev.loss <= 0.3) {
      S.flags.loss03 = true;
      setLog('EP ' + pad(S.epoch) + ' · loss 跌破 0.30，边界开始有形状了。');
    }
    if (!S.flags.loss02 && ev.loss <= 0.2) {
      S.flags.loss02 = true;
      setLog('EP ' + pad(S.epoch) + ' · 隐藏单元开始分工：h₁ 盯住 (1,0)，h₂ 盯住 (0,1)。');
    }
    if (!S.flags.loss01 && ev.loss <= 0.1) {
      S.flags.loss01 = true;
      setLog('EP ' + pad(S.epoch) + ' · loss < 0.10，第二项任务完成。');
    }
    if (!S.flags.loss005 && ev.loss <= 0.05) {
      S.flags.loss005 = true;
      setLog('EP ' + pad(S.epoch) + ' · 只差最后一点：把边界继续推向四个角落。');
    }

    if (ev.cap === 4 && ev.loss <= TARGET_LOSS) {
      win(ev);
    } else if (S.epoch >= MAX_EPOCH) {
      endRun(ev);
    }
  }

  function win(ev) {
    S.running = false;
    S.won = true;
    S.ended = true;
    S.winLR = S.lr;
    S.stars = S.epoch <= 100 ? 3 : S.epoch <= 200 ? 2 : 1;
    setLog('CLEAR · EP ' + pad(S.epoch) + ' · loss ' + ev.loss.toFixed(4) + ' · ' + starText(S.stars));
    spawnParticles();
    var token = ++S.winToken;
    setTimeout(function () {
      if (S.winToken !== token || !S.won) return;
      $('winStars').textContent = starText(S.stars);
      $('winText').innerHTML = '4/4 全对 · loss <b>' + ev.loss.toFixed(4) + '</b> · 用了 ' + S.epoch + ' 轮' +
        (S.stars < 3 ? '<br />想拿三星？把学习率调到 <b>0.10</b> 再跑一局。' : '<br />又快又稳，这一局很干净。');
      $('winOverlay').classList.add('show');
      S.shownWin = true;
      updateUI();
    }, 320);
  }

  function endRun(ev) {
    S.running = false;
    S.ended = true;
    var hint = S.lr < 0.05
      ? '学习率偏小，试试 0.10。'
      : ev.cap === 4 ? '四个点都对了，只差把 loss 压到 0.03。' : '再跑一局，或者换个学习率。';
    setLog('EP 300 · 训练结束，loss ' + ev.loss.toFixed(4) + '。' + hint);
  }

  function setLog(text) {
    S.logText = text;
    var el = $('trainLog');
    if (el) el.textContent = text;
  }
  function pad(n) {
    return String(n).padStart(3, '0');
  }
  function starText(n) {
    return '★'.repeat(n) + '☆'.repeat(3 - n);
  }

  /* ---------------- 训练循环 ---------------- */
  function startLoop() {
    if (raf === null) {
      lastTs = performance.now();
      raf = requestAnimationFrame(tick);
    }
  }
  function tick(ts) {
    var dt = Math.min(0.08, Math.max(0, (ts - lastTs) / 1000));
    lastTs = ts;
    if (S.running) {
      S.acc += dt * BASE_EPS * S.speed;
      var n = Math.floor(S.acc);
      S.acc -= n;
      for (var i = 0; i < n && S.running; i++) stepOnce();
    }
    if (S.particles.length) updateParticles(dt);
    // 训练时最多 24fps 刷新界面，避免主线程被重绘占满
    if (!S.running || ts - lastPaint > 42) {
      updateUI();
      render();
      lastPaint = ts;
    }
    if (S.running || S.particles.length) {
      raf = requestAnimationFrame(tick);
    } else {
      raf = null;
    }
  }
  function wake() {
    if (raf === null) startLoop();
  }

  /* ---------------- DOM 更新 ---------------- */
  function updateUI() {
    var last = S.hist[S.hist.length - 1];
    $('hudEpoch').textContent = pad(S.epoch);
    $('hudLoss').textContent = last.loss.toFixed(4);
    $('hudCapture').textContent = String(last.cap);
    $('hudState').textContent = S.running ? '训练中' : S.won ? '已通关' : S.ended ? '已结束' : S.epoch > 0 ? '暂停' : '待机';
    $('progressBar').style.width = (S.epoch / MAX_EPOCH * 100).toFixed(2) + '%';
    var hint = $('arenaHint');
    if (hint) hint.classList.toggle('hide', S.epoch > 0 || S.running);

    var m1 = S.maxCap === 4;
    var m2 = S.bestLoss <= 0.1;
    var m3 = S.won;
    setMission('capture', m1);
    setMission('loss', m2);
    setMission('clear', m3);
    var done = (m1 ? 1 : 0) + (m2 ? 1 : 0) + (m3 ? 1 : 0);
    $('missionCount').textContent = done + '/3';

    // 参数面板
    for (var i = 0; i < 4; i++) {
      var key = ['W11', 'W12', 'W21', 'W22'][i];
      var cell = document.getElementById(key.toLowerCase());
      cell.querySelector('.wv').textContent = S.p[key].toFixed(3);
      cell.classList.toggle('pos', S.p[key] > 0.02);
      cell.classList.toggle('neg', S.p[key] < -0.02);
    }
    setBar('b1', S.p.b1, 10);
    setBar('b2', S.p.b2, 10);
    setBar('v1', S.p.v1, 12);
    setBar('v2', S.p.v2, 12);
    setBar('c', S.p.c, 10);

    // 按钮
    var runBtn = $('btnRun');
    runBtn.textContent = S.running ? '⏸ 暂停' : (S.won || S.ended) ? '↻ 再来一局' : (S.epoch > 0 ? '▶ 继续' : '▶ 开始训练');
    var locked = S.running || S.won || S.ended || S.epoch >= MAX_EPOCH;
    $('btnStep').disabled = locked;
    $('btnStep10').disabled = locked;

    // 状态文字
    var st = $('arenaStatus');
    if (S.view === 'hidden') {
      st.textContent = last.cap === 4 ? 'h 空间：一条直线分开 4 个点' : 'h 空间：样本还在移动';
      st.classList.toggle('ok', last.cap === 4);
    } else {
      st.textContent = S.won ? '已通关 · 边界清晰' : last.cap === 4 ? '4/4 已占领 · 还需压低 loss' : '线性不可分 · 还差 ' + (4 - last.cap) + ' 个点';
      st.classList.toggle('ok', S.won);
    }
  }
  function setMission(name, done) {
    var el = document.querySelector('[data-mission="' + name + '"]');
    if (el) el.classList.toggle('done', done);
  }
  function setBar(key, val, scale) {
    var bar = document.getElementById('bar-' + key);
    var label = document.getElementById('val-' + key);
    if (!bar || !label) return;
    var pct = Math.min(Math.abs(val) / scale, 1) * 50;
    bar.style.width = pct + '%';
    bar.style.left = val >= 0 ? '50%' : (50 - pct) + '%';
    bar.classList.toggle('neg', val < 0);
    label.textContent = (val >= 0 ? '+' : '') + val.toFixed(2);
  }

  /* ---------------- 画布工具 ---------------- */
  function fit(canvas) {
    var rect = canvas.getBoundingClientRect();
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = Math.max(1, Math.round(rect.width));
    var h = Math.max(1, Math.round(rect.height));
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    var ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx: ctx, w: w, h: h };
  }
  function cssVar(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  }
  function rgbOf(hex) {
    hex = hex.replace('#', '');
    if (hex.length === 3) hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
    return [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)];
  }
  function rgba(hex, a) {
    var c = rgbOf(hex);
    return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')';
  }
  function mixHex(a, b, t) {
    var A = rgbOf(a), B = rgbOf(b);
    return 'rgb(' + Math.round(A[0] + (B[0] - A[0]) * t) + ',' +
      Math.round(A[1] + (B[1] - A[1]) * t) + ',' +
      Math.round(A[2] + (B[2] - A[2]) * t) + ')';
  }
  function probFill(p, accent, rose, bg) {
    var t = Math.abs(p - 0.5) * 2;
    var base = p >= 0.5 ? accent : rose;
    var light = document.documentElement.dataset.theme === 'light';
    return rgba(base, (light ? 0.32 : 0.46) * Math.pow(t, 0.8) + 0.05);
  }

  /* ---------------- 决策边界 ---------------- */
  function renderArena() {
    var f = fit(arena);
    var ctx = f.ctx, W = f.w, H = f.h;
    var C = {
      bg: cssVar('--code-bg'), text: cssVar('--text'), muted: cssVar('--muted'),
      faint: cssVar('--faint'), line: cssVar('--line-strong'),
      accent: cssVar('--accent'), rose: cssVar('--rose'), lime: cssVar('--lime'),
      panel: cssVar('--panel'), strong: cssVar('--text-strong')
    };
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = C.bg;
    ctx.fillRect(0, 0, W, H);

    var pad = 50;
    var plotW = W - pad * 2;
    var plotH = H - pad * 2;
    var d0 = 0, d1 = 1;

    if (S.view === 'input') drawInputView(ctx, W, H, pad, plotW, plotH, d0, d1, C);
    else drawHiddenView(ctx, W, H, pad, plotW, plotH, C);

    drawParticles(ctx);
  }

  function drawInputView(ctx, W, H, pad, plotW, plotH, d0, d1, C) {
    var p = S.p;
    var N = 44;
    var px = function (v) { return pad + (v - d0) / (d1 - d0) * plotW; };
    var py = function (v) { return pad + (1 - (v - d0) / (d1 - d0)) * plotH; };
    var cw = plotW / N, ch = plotH / N;

    var grid = [];
    for (var j = 0; j <= N; j++) {
      var row = [];
      var y = d0 + j / N * (d1 - d0);
      for (var i = 0; i <= N; i++) {
        var x = d0 + i / N * (d1 - d0);
        row.push(forward(p, x, y).y);
      }
      grid.push(row);
    }
    for (j = 0; j < N; j++) {
      for (i = 0; i < N; i++) {
        var avg = (grid[j][i] + grid[j][i + 1] + grid[j + 1][i] + grid[j + 1][i + 1]) / 4;
        ctx.fillStyle = probFill(avg, C.accent, C.rose, C.bg);
        ctx.fillRect(pad + i * cw, pad + (N - 1 - j) * ch, cw + 0.7, ch + 0.7);
      }
    }

    // p = 0.5 的等高线
    ctx.save();
    ctx.beginPath();
    ctx.rect(pad, pad, plotW, plotH);
    ctx.clip();
    ctx.strokeStyle = rgba(C.strong, 0.62);
    ctx.lineWidth = 1.4;
    ctx.setLineDash([]);
    contour(ctx, grid, N, d0, d1, pad, plotW, plotH);
    ctx.restore();

    // 边框
    ctx.strokeStyle = C.line;
    ctx.lineWidth = 1;
    ctx.strokeRect(pad + 0.5, pad + 0.5, plotW - 1, plotH - 1);

    // 轴标签
    ctx.fillStyle = C.faint;
    ctx.font = '10px ui-monospace, SFMono-Regular, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('x₁ →', W / 2, H - 12);
    ctx.save();
    ctx.translate(15, H / 2 + 18);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText('x₂ →', 0, 0);
    ctx.restore();

    // 四个 XOR 样本
    for (var s = 0; s < SAMPLES.length; s++) {
      var smp = SAMPLES[s];
      var f = forward(p, smp.x1, smp.x2);
      var cx = px(smp.x1), cy = py(smp.x2);
      var correct = (f.y >= 0.5 ? 1 : 0) === smp.y;
      var color = smp.y === 1 ? C.accent : C.rose;

      if (correct) {
        ctx.beginPath();
        ctx.arc(cx, cy, 15, 0, Math.PI * 2);
        ctx.strokeStyle = rgba(C.lime, 0.55);
        ctx.lineWidth = 1.4;
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(cx, cy, 15, 0, Math.PI * 2);
        ctx.setLineDash([3, 4]);
        ctx.strokeStyle = rgba(C.rose, 0.55);
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.beginPath();
      ctx.arc(cx, cy, 9, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.strokeStyle = C.bg;
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = C.strong;
      ctx.font = '700 10px ui-monospace, SFMono-Regular, Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(smp.label, cx, cy - 20);
      ctx.fillStyle = C.muted;
      ctx.font = '9px ui-monospace, SFMono-Regular, Consolas, monospace';
      ctx.fillText('y=' + smp.y, cx, cy + 25);
      ctx.fillStyle = correct ? C.lime : C.rose;
      ctx.fillText(f.y.toFixed(2), cx, cy + 37);
    }
  }

  function contour(ctx, grid, N, d0, d1, pad, plotW, plotH) {
    var px = function (i) { return pad + i / N * plotW; };
    var py = function (j) { return pad + (1 - j / N) * plotH; };
    var f = function (a, b) {
      if (Math.abs(b - a) < 1e-9) return 0.5;
      return Math.max(0, Math.min(1, (0.5 - a) / (b - a)));
    };
    for (var j = 0; j < N; j++) {
      for (var i = 0; i < N; i++) {
        var tl = grid[j + 1][i], tr = grid[j + 1][i + 1];
        var br = grid[j][i + 1], bl = grid[j][i];
        var idx = (tl > 0.5 ? 8 : 0) | (tr > 0.5 ? 4 : 0) | (br > 0.5 ? 2 : 0) | (bl > 0.5 ? 1 : 0);
        if (idx === 0 || idx === 15) continue;
        var T = [i + f(tl, tr), j + 1];
        var B = [i + f(bl, br), j];
        var L = [i, j + f(bl, tl)];
        var R = [i + 1, j + f(br, tr)];
        var segs = [];
        switch (idx) {
          case 1: case 14: segs = [[L, B]]; break;
          case 2: case 13: segs = [[B, R]]; break;
          case 3: case 12: segs = [[L, R]]; break;
          case 4: case 11: segs = [[T, R]]; break;
          case 6: case 9: segs = [[T, B]]; break;
          case 7: case 8: segs = [[T, L]]; break;
          case 5: segs = [[T, L], [B, R]]; break;
          case 10: segs = [[T, R], [B, L]]; break;
        }
        for (var k = 0; k < segs.length; k++) {
          var a = segs[k][0], b = segs[k][1];
          ctx.moveTo(px(a[0]), py(a[1]));
          ctx.lineTo(px(b[0]), py(b[1]));
        }
      }
    }
    ctx.stroke();
  }

  function drawHiddenView(ctx, W, H, pad, plotW, plotH, C) {
    var p = S.p;
    var N = 32;
    var px = function (v) { return pad + v * plotW; };
    var py = function (v) { return pad + (1 - v) * plotH; };
    var cw = plotW / N, ch = plotH / N;
    for (var j = 0; j < N; j++) {
      for (var i = 0; i < N; i++) {
        var h1 = i / N, h2 = j / N;
        var pr = sigmoid(p.v1 * h1 + p.v2 * h2 + p.c);
        ctx.fillStyle = probFill(pr, C.accent, C.rose, C.bg);
        ctx.fillRect(pad + i * cw, pad + (N - 1 - j) * ch, cw + 0.7, ch + 0.7);
      }
    }
    ctx.save();
    ctx.beginPath();
    ctx.rect(pad, pad, plotW, plotH);
    ctx.clip();
    ctx.strokeStyle = rgba(C.strong, 0.75);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    var pts;
    if (Math.abs(p.v2) >= Math.abs(p.v1)) {
      pts = [[-0.5, -(p.v1 * -0.5 + p.c) / p.v2], [1.5, -(p.v1 * 1.5 + p.c) / p.v2]];
    } else {
      pts = [[-(p.v2 * -0.5 + p.c) / p.v1, -0.5], [-(p.v2 * 1.5 + p.c) / p.v1, 1.5]];
    }
    ctx.moveTo(px(pts[0][0]), py(pts[0][1]));
    ctx.lineTo(px(pts[1][0]), py(pts[1][1]));
    ctx.stroke();
    ctx.restore();

    ctx.strokeStyle = C.line;
    ctx.lineWidth = 1;
    ctx.strokeRect(pad + 0.5, pad + 0.5, plotW - 1, plotH - 1);

    ctx.fillStyle = C.faint;
    ctx.font = '10px ui-monospace, SFMono-Regular, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('h₁ →', W / 2, H - 12);
    ctx.save();
    ctx.translate(15, H / 2 + 18);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText('h₂ →', 0, 0);
    ctx.restore();

    for (var s = 0; s < SAMPLES.length; s++) {
      var smp = SAMPLES[s];
      var f = forward(p, smp.x1, smp.x2);
      var cx = px(f.h1), cy = py(f.h2);
      var correct = (f.y >= 0.5 ? 1 : 0) === smp.y;
      ctx.beginPath();
      ctx.arc(cx, cy, 9, 0, Math.PI * 2);
      ctx.fillStyle = smp.y === 1 ? C.accent : C.rose;
      ctx.fill();
      ctx.strokeStyle = C.bg;
      ctx.lineWidth = 2;
      ctx.stroke();
      if (correct) {
        ctx.beginPath();
        ctx.arc(cx, cy, 14, 0, Math.PI * 2);
        ctx.strokeStyle = rgba(C.lime, 0.6);
        ctx.lineWidth = 1.3;
        ctx.stroke();
      }
      ctx.fillStyle = C.strong;
      ctx.font = '700 10px ui-monospace, SFMono-Regular, Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(smp.label, cx, cy - 19);
    }
    ctx.fillStyle = C.muted;
    ctx.font = '9px ui-monospace, SFMono-Regular, Consolas, monospace';
    ctx.textAlign = 'left';
    ctx.fillText('2 个隐藏单元 = 2 个新坐标', pad + 2, pad + 14);
  }

  /* ---------------- 粒子 ---------------- */
  function spawnParticles() {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var colors = [cssVar('--accent'), cssVar('--lime'), cssVar('--amber'), cssVar('--rose')];
    S.particles = [];
    for (var i = 0; i < 46; i++) {
      S.particles.push({
        x: 0.5, y: 0.48,
        vx: (Math.random() - 0.5) * 1.4,
        vy: (Math.random() - 0.75) * 1.5,
        life: 1.2 + Math.random() * 0.8,
        age: 0,
        r: 1.6 + Math.random() * 2.2,
        c: colors[i % colors.length]
      });
    }
  }
  function updateParticles(dt) {
    for (var i = S.particles.length - 1; i >= 0; i--) {
      var pt = S.particles[i];
      pt.age += dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += 1.9 * dt;
      if (pt.age >= pt.life) S.particles.splice(i, 1);
    }
  }
  function drawParticles(ctx) {
    if (!S.particles.length) return;
    var W = arena.clientWidth, H = arena.clientHeight;
    for (var i = 0; i < S.particles.length; i++) {
      var pt = S.particles[i];
      var a = Math.max(0, 1 - pt.age / pt.life);
      ctx.fillStyle = rgba(pt.c, a);
      ctx.beginPath();
      ctx.arc(pt.x * W, pt.y * H, pt.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /* ---------------- 图表 ---------------- */
  function renderSpark() {
    var f = fit(lossSpark);
    var ctx = f.ctx, W = f.w, H = f.h;
    ctx.clearRect(0, 0, W, H);
    var accent = cssVar('--accent'), line = cssVar('--line-strong'), lime = cssVar('--lime');
    var maxY = 0.62;
    var x = function (e) { return 2 + (e / MAX_EPOCH) * (W - 4); };
    var y = function (v) { return H - 3 - Math.min(v / maxY, 1) * (H - 7); };

    ctx.strokeStyle = rgba(lime, 0.5);
    ctx.setLineDash([2, 3]);
    ctx.beginPath();
    ctx.moveTo(0, y(TARGET_LOSS));
    ctx.lineTo(W, y(TARGET_LOSS));
    ctx.stroke();
    ctx.setLineDash([]);

    if (S.hist.length > 1) {
      ctx.beginPath();
      for (var i = 0; i < S.hist.length; i++) {
        var h = S.hist[i];
        if (i === 0) ctx.moveTo(x(h.epoch), y(h.loss));
        else ctx.lineTo(x(h.epoch), y(h.loss));
      }
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      var last = S.hist[S.hist.length - 1];
      ctx.beginPath();
      ctx.arc(x(last.epoch), y(last.loss), 2.2, 0, Math.PI * 2);
      ctx.fillStyle = accent;
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(x(0), y(S.hist[0].loss), 2.2, 0, Math.PI * 2);
      ctx.fillStyle = accent;
      ctx.fill();
    }
  }

  function renderTraj() {
    var f = fit(trajChart);
    var ctx = f.ctx, W = f.w, H = f.h;
    ctx.clearRect(0, 0, W, H);
    var key = $('trajSelect').value;
    var vals = S.hist.map(function (h) { return h.p[key]; });
    var min = Math.min.apply(null, vals);
    var max = Math.max.apply(null, vals);
    if (max - min < 0.02) { max += 0.01; min -= 0.01; }
    var pad = 4;
    var x = function (e) { return pad + (e / MAX_EPOCH) * (W - pad * 2); };
    var y = function (v) { return H - pad - (v - min) / (max - min) * (H - pad * 2); };
    var accent = cssVar('--accent'), line = cssVar('--line-strong');

    if (min < 0 && max > 0) {
      ctx.strokeStyle = rgba(line, 0.9);
      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      ctx.moveTo(0, y(0));
      ctx.lineTo(W, y(0));
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (vals.length > 1) {
      ctx.beginPath();
      for (var i = 0; i < vals.length; i++) {
        var e = S.hist[i].epoch;
        if (i === 0) ctx.moveTo(x(e), y(vals[i]));
        else ctx.lineTo(x(e), y(vals[i]));
      }
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x(S.hist[S.hist.length - 1].epoch), y(vals[vals.length - 1]), 2.4, 0, Math.PI * 2);
      ctx.fillStyle = accent;
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(x(0), y(vals[0]), 2.4, 0, Math.PI * 2);
      ctx.fillStyle = accent;
      ctx.fill();
    }
    ctx.fillStyle = cssVar('--muted');
    ctx.font = '9px ui-monospace, SFMono-Regular, Consolas, monospace';
    ctx.textAlign = 'right';
    ctx.fillText(vals[vals.length - 1].toFixed(2), W - 2, y(vals[vals.length - 1]) - 4);
  }

  function render() {
    renderArena();
    renderSpark();
    renderTraj();
  }

  /* ---------------- 控件 ---------------- */
  function reset(autoStart) {
    var lr = S ? S.lr : 0.03;
    var speed = S ? S.speed : 1;
    S.winToken++;
    S = freshState(lr, speed);
    $('winOverlay').classList.remove('show');
    $('lrRange').value = String(Math.round(lr * 100));
    $('lrValue').textContent = lr.toFixed(2);
    document.querySelectorAll('.speed button').forEach(function (b) {
      b.classList.toggle('active', Number(b.dataset.speed) === speed);
    });
    setLog('EP 000 · 初始化：四个点只分对 2 个，loss 0.5620。');
    updateUI();
    render();
    if (autoStart) {
      S.running = true;
      updateUI();
      startLoop();
    }
  }

  function bind() {
    $('btnRun').addEventListener('click', function () {
      if (S.running) {
        S.running = false;
        setLog('EP ' + pad(S.epoch) + ' · 已暂停。参数停在这里，可以继续。');
        updateUI();
        return;
      }
      if (S.won || S.ended) {
        reset(true);
        return;
      }
      S.running = true;
      if (S.epoch === 0) setLog('EP 000 · 开始训练：前向 → 算 loss → 反向传播 → Adam 更新。');
      else setLog('EP ' + pad(S.epoch) + ' · 继续训练。');
      updateUI();
      startLoop();
    });

    $('btnStep').addEventListener('click', function () {
      if (S.running || S.won || S.ended) return;
      stepOnce();
      updateUI();
      render();
    });
    $('btnStep10').addEventListener('click', function () {
      if (S.running || S.won || S.ended) return;
      for (var i = 0; i < 10 && !S.won && !S.ended; i++) stepOnce();
      updateUI();
      render();
    });
    $('btnReset').addEventListener('click', function () { reset(false); });

    document.querySelectorAll('.speed button').forEach(function (btn) {
      btn.addEventListener('click', function () {
        S.speed = Number(btn.dataset.speed);
        document.querySelectorAll('.speed button').forEach(function (b) {
          b.classList.toggle('active', b === btn);
        });
        if (!S.running) setLog('训练速度调整为 ' + S.speed + '×。');
        else setLog('训练速度调整为 ' + S.speed + '×。');
      });
    });

    $('lrRange').addEventListener('input', function () {
      S.lr = Number(this.value) / 100;
      $('lrValue').textContent = S.lr.toFixed(2);
      if (!S.running) setLog('学习率设为 ' + S.lr.toFixed(2) + '，点开始训练试试。');
      render();
    });

    document.querySelectorAll('.tabs button').forEach(function (btn) {
      btn.addEventListener('click', function () {
        S.view = btn.dataset.view;
        document.querySelectorAll('.tabs button').forEach(function (b) {
          var on = b === btn;
          b.classList.toggle('active', on);
          b.setAttribute('aria-selected', on ? 'true' : 'false');
        });
        updateUI();
        render();
      });
    });

    $('trajSelect').addEventListener('change', renderTraj);
    $('winAgain').addEventListener('click', function () { reset(true); });
    $('winClose').addEventListener('click', function () {
      $('winOverlay').classList.remove('show');
      setLog('EP ' + pad(S.epoch) + ' · 已通关。切到「隐藏层」看看它是怎么分开的。');
    });

    window.addEventListener('resize', function () { scheduleResize(); });
    if (window.ResizeObserver) {
      new ResizeObserver(function () { scheduleResize(); }).observe(arena.parentElement);
    }
    new MutationObserver(function () { render(); }).observe(document.documentElement, {
      attributes: true, attributeFilter: ['data-theme']
    });
  }

  var resizeRaf = null;
  function scheduleResize() {
    if (resizeRaf !== null) return;
    resizeRaf = requestAnimationFrame(function () {
      resizeRaf = null;
      render();
    });
  }

  // 初始化
  var sel = $('trajSelect');
  Object.keys(TRAJ_KEYS).forEach(function (k) {
    var opt = document.createElement('option');
    opt.value = k;
    opt.textContent = TRAJ_KEYS[k];
    sel.appendChild(opt);
  });
  S = freshState(0.03, 1);
  setLog('EP 000 · 初始化：四个点只分对 2 个，loss 0.5620。');
  bind();
  updateUI();
  render();
})();
