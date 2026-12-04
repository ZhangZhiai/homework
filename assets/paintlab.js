/* 风格试验台 —— 一切在浏览器本地完成：不联网、不上传、关掉页面就没了。
   这里没有神经网络，只有一串能看懂、能改的像素算子。
   做法对应课程第三篇第 24 节：内容（结构、明暗）+ 风格（颜色、纹理、笔触）分开处理。 */
(function () {
  'use strict';

  var MAX_SIDE = 980;

  var STYLES = [
    { id: 'real',     name: '写实', short: '基线',     desc: '对比与饱和微调' },
    { id: 'sketch',   name: '素描', short: '线条',     desc: '反相模糊减淡 + 排线' },
    { id: 'oil',      name: '油画', short: '厚涂',     desc: 'Kuwahara 保边平滑' },
    { id: 'water',    name: '水彩', short: '晕染',     desc: '色彩分级 + 湿边' },
    { id: 'abstract', name: '抽象', short: '色块',     desc: '块状降采样 + 推色相' },
    { id: 'art',      name: '艺术', short: '渐变',     desc: '渐变映射 + 泛光' },
    { id: 'poster',   name: '海报', short: '色阶',     desc: '色阶压缩 + 描边' },
    { id: 'pixel',    name: '像素', short: '取块',     desc: '降采样后放大' },
    { id: 'neon',     name: '霓虹', short: '边缘',     desc: '边缘发光 + 暗底' }
  ];

  var SAMPLES = [
    { src: '../assets/examples/p1.jpg', label: '仰拍的树' },
    { src: '../assets/examples/p2.jpg', label: '海边小镇' },
    { src: '../assets/examples/p3.jpg', label: '写春联的摊子' },
    { src: '../assets/examples/p4.jpg', label: '雪后小径' }
  ];

  var $ = function (sel, root) { return (root || document).querySelector(sel); };

  var el = {
    lab: $('#lab'),
    frame: $('#canvasFrame'),
    cvB: $('#cvBefore'),
    cvA: $('#cvAfter'),
    layer: $('#cmpLayer'),
    divider: $('#cmpDivider'),
    cmpTag: $('#cmpTag'),
    dropHint: $('#dropHint'),
    note: $('#canvasNote'),
    hudStyle: $('#hudStyle'),
    hudSize: $('#hudSize'),
    hudStrength: $('#hudStrength'),
    hudTime: $('#hudTime'),
    hudState: $('#hudState'),
    progress: $('#progressBar'),
    styleGrid: $('#styleGrid'),
    sampleStrip: $('#sampleStrip'),
    fileInput: $('#fileInput'),
    btnPick: $('#btnPick'),
    btnCompare: $('#btnCompare'),
    btnDownload: $('#btnDownload'),
    strength: $('#strengthRange'),
    strengthVal: $('#strengthVal'),
    grain: $('#grainRange'),
    grainVal: $('#grainVal'),
    paramList: $('#paramList'),
    log: $('#genLog')
  };

  if (!el.lab) return;

  var st = {
    style: 'oil',
    strength: 85,
    grain: 55,
    cmp: 50,
    W: 0,
    H: 0,
    name: '',
    srcCanvas: null,
    srcData: null,
    ready: false,
    busy: false,
    pending: false
  };

  /* ---------------- 基础工具 ---------------- */

  function mk(w, h) {
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    return c;
  }
  function cx(c) { return c.getContext('2d', { willReadFrequently: true }); }
  function dataOf(c) { return cx(c).getImageData(0, 0, c.width, c.height); }
  function put(c, d) { cx(c).putImageData(d, 0, 0); }
  function clone(c) {
    var o = mk(c.width, c.height);
    var x = o.getContext('2d');
    x.drawImage(c, 0, 0);
    return o;
  }
  function clamp(v) { return v < 0 ? 0 : v > 255 ? 255 : v; }
  function rnd(i) {
    var x = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
    return x - Math.floor(x);
  }

  /* 单次模糊：先补边再模糊，避免四周被啃黑 */
  function blur(c, r) {
    if (r <= 0.2) return clone(c);
    var p = Math.ceil(r * 3);
    var pad = mk(c.width + p * 2, c.height + p * 2);
    var pc = pad.getContext('2d');
    pc.drawImage(c, 0, 0, pad.width, pad.height);
    pc.drawImage(c, p, p);
    var out = mk(c.width, c.height);
    var oc = out.getContext('2d');
    oc.filter = 'blur(' + r + 'px)';
    oc.drawImage(pad, -p, -p);
    oc.filter = 'none';
    return out;
  }

  function grayOf(c) {
    var o = mk(c.width, c.height);
    var x = o.getContext('2d');
    x.filter = 'grayscale(1)';
    x.drawImage(c, 0, 0);
    x.filter = 'none';
    return o;
  }

  function downsample(c, maxSide) {
    var s = Math.min(1, maxSide / Math.max(c.width, c.height));
    if (s >= 0.999) return clone(c);
    var o = mk(c.width * s, c.height * s);
    var x = o.getContext('2d');
    x.imageSmoothingEnabled = true;
    x.imageSmoothingQuality = 'high';
    x.drawImage(c, 0, 0, o.width, o.height);
    return o;
  }

  /* Sobel 边缘强度，0..255 */
  function sobel(gd, w, h) {
    var g = new Float32Array(w * h);
    for (var i = 0, n = w * h; i < n; i++) {
      var p = i << 2;
      g[i] = 0.299 * gd.data[p] + 0.587 * gd.data[p + 1] + 0.114 * gd.data[p + 2];
    }
    var e = new Float32Array(w * h);
    function at(x, y) {
      if (x < 0) x = 0; else if (x > w - 1) x = w - 1;
      if (y < 0) y = 0; else if (y > h - 1) y = h - 1;
      return g[y * w + x];
    }
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        var gx = (at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1)) -
                 (at(x - 1, y - 1) + 2 * at(x - 1, y) + at(x - 1, y + 1));
        var gy = (at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1)) -
                 (at(x - 1, y - 1) + 2 * at(x, y - 1) + at(x + 1, y - 1));
        e[y * w + x] = Math.min(255, Math.sqrt(gx * gx + gy * gy) * 0.55);
      }
    }
    return e;
  }

  /* Kuwahara：四个象限里挑方差最小的那块取均值 —— 油画笔触的来源 */
  function kuwahara(d, w, h, r) {
    var sd = d.data;
    var out = new Uint8ClampedArray(sd.length);
    var n = r + 1;
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        var best = Infinity, br = 0, bg = 0, bb = 0;
        for (var q = 0; q < 4; q++) {
          var x0 = x + ((q & 1) ? 0 : -r);
          var y0 = y + ((q & 2) ? 0 : -r);
          var sr = 0, sg = 0, sb = 0, sr2 = 0, sg2 = 0, sb2 = 0, cnt = 0;
          for (var j = 0; j < n; j++) {
            var yy = y0 + j;
            if (yy < 0) yy = 0; else if (yy > h - 1) yy = h - 1;
            for (var i2 = 0; i2 < n; i2++) {
              var xx = x0 + i2;
              if (xx < 0) xx = 0; else if (xx > w - 1) xx = w - 1;
              var p = (yy * w + xx) << 2;
              var R = sd[p], G = sd[p + 1], B = sd[p + 2];
              sr += R; sg += G; sb += B;
              sr2 += R * R; sg2 += G * G; sb2 += B * B;
              cnt++;
            }
          }
          var mr = sr / cnt, mg = sg / cnt, mb = sb / cnt;
          var v = (sr2 / cnt - mr * mr) + (sg2 / cnt - mg * mg) + (sb2 / cnt - mb * mb);
          if (v < best) { best = v; br = mr; bg = mg; bb = mb; }
        }
        var o = (y * w + x) << 2;
        out[o] = br; out[o + 1] = bg; out[o + 2] = bb; out[o + 3] = 255;
      }
    }
    return out;
  }

  function addGrain(c, amt) {
    if (amt <= 0.01) return;
    var d = dataOf(c);
    var a = amt * 34;
    for (var i = 0, n = c.width * c.height; i < n; i++) {
      var p = i << 2;
      var k = (rnd(i * 3.17) - 0.5) * a;
      d.data[p] = clamp(d.data[p] + k);
      d.data[p + 1] = clamp(d.data[p + 1] + k);
      d.data[p + 2] = clamp(d.data[p + 2] + k);
    }
    put(c, d);
  }

  function paperTexture(c, amt) {
    if (amt <= 0.01) return;
    var w = c.width, h = c.height;
    var tile = mk(140, 140);
    var tc = tile.getContext('2d');
    var td = tc.createImageData(140, 140);
    for (var i = 0, n = 140 * 140; i < n; i++) {
      var p = i << 2;
      var v = 150 + rnd(i * 1.7) * 105;
      td.data[p] = v; td.data[p + 1] = v; td.data[p + 2] = v; td.data[p + 3] = 255;
    }
    tc.putImageData(td, 0, 0);
    var x = c.getContext('2d');
    x.save();
    x.globalCompositeOperation = 'overlay';
    x.globalAlpha = amt * 0.55;
    x.fillStyle = x.createPattern(tile, 'repeat');
    x.fillRect(0, 0, w, h);
    x.restore();
  }

  function canvasWeave(c, amt) {
    if (amt <= 0.01) return;
    var x = c.getContext('2d');
    x.save();
    x.globalCompositeOperation = 'overlay';
    x.globalAlpha = amt;
    x.strokeStyle = 'rgba(255,255,255,.5)';
    x.lineWidth = 1;
    for (var i = 0; i < c.width; i += 4) {
      x.beginPath(); x.moveTo(i, 0); x.lineTo(i, c.height); x.stroke();
    }
    x.strokeStyle = 'rgba(0,0,0,.5)';
    for (var j = 0; j < c.height; j += 4) {
      x.beginPath(); x.moveTo(0, j); x.lineTo(c.width, j); x.stroke();
    }
    x.restore();
  }

  function vignette(c, amt) {
    var x = c.getContext('2d');
    var g = x.createRadialGradient(c.width / 2, c.height / 2, Math.min(c.width, c.height) * 0.25,
                                   c.width / 2, c.height / 2, Math.max(c.width, c.height) * 0.72);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,' + (0.45 * amt).toFixed(3) + ')');
    x.save();
    x.globalCompositeOperation = 'multiply';
    x.fillStyle = g;
    x.fillRect(0, 0, c.width, c.height);
    x.restore();
  }

  function bloom(c, amt, radius) {
    var glow = mk(c.width, c.height);
    var gc = glow.getContext('2d');
    gc.filter = 'brightness(1.4) contrast(1.2) blur(' + radius + 'px)';
    gc.drawImage(c, 0, 0);
    gc.filter = 'none';
    var x = c.getContext('2d');
    x.save();
    x.globalCompositeOperation = 'screen';
    x.globalAlpha = amt;
    x.drawImage(glow, 0, 0);
    x.restore();
  }

  /* ---------------- 九种画风 ---------------- */

  var ENGINE = {
    real: function () {
      var o = mk(st.W, st.H);
      var x = o.getContext('2d');
      x.filter = 'contrast(1.04) saturate(1.08) brightness(1.01)';
      x.drawImage(st.srcCanvas, 0, 0);
      x.filter = 'none';
      return o;
    },

    sketch: function () {
      var W = st.W, H = st.H;
      var gs = grayOf(st.srcCanvas);
      var gd = dataOf(gs);
      var inv = mk(W, H);
      var ic = inv.getContext('2d');
      ic.filter = 'invert(1)';
      ic.drawImage(gs, 0, 0);
      ic.filter = 'none';
      var bd = dataOf(blur(inv, Math.max(4, Math.round(Math.min(W, H) * 0.013))));
      var edge = sobel(gd, W, H);
      var s = st.grain / 100;
      var out = mk(W, H);
      var od = cx(out).createImageData(W, H);
      for (var i = 0, n = W * H; i < n; i++) {
        var p = i << 2;
        var base = gd.data[p];
        var v = base * 255 / (255 - bd.data[p] + 10);
        if (v > 255) v = 255;
        v -= edge[i] * (0.34 + 0.46 * s);
        v = v * 0.97 + (rnd(i * 2.13) - 0.5) * (8 + 22 * s);
        v = clamp(v);
        od.data[p] = v;
        od.data[p + 1] = v;
        od.data[p + 2] = clamp(v * 0.99 + 3);
        od.data[p + 3] = 255;
      }
      put(out, od);
      paperTexture(out, 0.35 + 0.45 * s);
      return out;
    },

    oil: function () {
      var small = downsample(st.srcCanvas, 620);
      var r = 3 + Math.round(st.grain / 100);
      var d = dataOf(small);
      var kd = kuwahara(d, small.width, small.height, r);
      var tmp = mk(small.width, small.height);
      put(tmp, new ImageData(kd, small.width, small.height));
      /* 抹掉 Kuwahara 的方格接缝：轻微模糊 + 一层错位重绘，像笔触叠压 */
      var softened = blur(tmp, 0.9);
      var oc0 = softened.getContext('2d');
      oc0.globalAlpha = 0.42;
      oc0.globalCompositeOperation = 'overlay';
      oc0.drawImage(tmp, 0.6, 0.6);
      oc0.globalAlpha = 1;
      oc0.globalCompositeOperation = 'source-over';
      var out = mk(st.W, st.H);
      var x = out.getContext('2d');
      x.imageSmoothingEnabled = true;
      x.imageSmoothingQuality = 'high';
      x.filter = 'saturate(1.16) contrast(1.04)';
      x.drawImage(softened, 0, 0, st.W, st.H);
      x.filter = 'none';
      canvasWeave(out, 0.05 + 0.10 * st.grain / 100);
      addGrain(out, 0.18 + 0.3 * st.grain / 100);
      return out;
    },

    water: function () {
      var W = st.W, H = st.H;
      var soft = blur(st.srcCanvas, Math.max(1.4, Math.min(W, H) * 0.0035));
      var sd = dataOf(soft);
      var gd = dataOf(grayOf(st.srcCanvas));
      var edge = sobel(gd, W, H);
      var s = st.grain / 100;
      var step = 255 / 13;
      var out = mk(W, H);
      var od = cx(out).createImageData(W, H);
      for (var i = 0, n = W * H; i < n; i++) {
        var p = i << 2;
        for (var ch = 0; ch < 3; ch++) {
          var v = sd.data[p + ch];
          v = Math.round(v / step) * step;
          v = 255 - (255 - v) * (0.84 + 0.06 * s);      /* 提亮、减对比 */
          v -= edge[i] * (0.16 + 0.34 * s);             /* 湿边加深 */
          v = clamp(v + (rnd(i * 1.31 + ch) - 0.5) * (5 + 16 * s));
          od.data[p + ch] = v;
        }
        od.data[p + 3] = 255;
      }
      put(out, od);
      paperTexture(out, 0.28 + 0.45 * s);
      return out;
    },

    abstract: function () {
      var bs = Math.max(9, Math.round(Math.min(st.W, st.H) / 20));
      var sw = Math.max(4, Math.round(st.W / bs));
      var sh = Math.max(4, Math.round(st.H / bs));
      var small = mk(sw, sh);
      var sc = small.getContext('2d');
      sc.imageSmoothingEnabled = true;
      sc.imageSmoothingQuality = 'high';
      sc.drawImage(st.srcCanvas, 0, 0, sw, sh);
      var s = st.grain / 100;
      /* 色块随机挪位：让边界不再规整 */
      var sd = dataOf(small);
      var alt = cx(small).createImageData(sw, sh);
      for (var y = 0; y < sh; y++) {
        for (var x = 0; x < sw; x++) {
          var jx = x, jy = y;
          var r = rnd((y * sw + x) * 0.77);
          if (r > 0.72) { jx = Math.min(sw - 1, x + 1); }
          if (r < 0.22) { jy = Math.min(sh - 1, y + 1); }
          var p = (y * sw + x) << 2, q = (jy * sw + jx) << 2;
          alt.data[p] = sd.data[q]; alt.data[p + 1] = sd.data[q + 1];
          alt.data[p + 2] = sd.data[q + 2]; alt.data[p + 3] = 255;
        }
      }
      cx(small).putImageData(alt, 0, 0);

      var out = mk(st.W, st.H);
      var x = out.getContext('2d');
      x.imageSmoothingEnabled = false;
      x.drawImage(small, 0, 0, st.W, st.H);

      var out2 = mk(st.W, st.H);
      var o2 = out2.getContext('2d');
      o2.filter = 'saturate(1.45) contrast(1.14) hue-rotate(' + Math.round(6 + s * 26) + 'deg)';
      o2.drawImage(out, 0, 0);
      o2.filter = 'none';

      var grad = o2.createLinearGradient(0, 0, st.W, st.H);
      grad.addColorStop(0, 'rgba(255,132,64,' + (0.06 + 0.14 * s).toFixed(3) + ')');
      grad.addColorStop(0.55, 'rgba(255,255,255,0)');
      grad.addColorStop(1, 'rgba(64,120,255,' + (0.06 + 0.14 * s).toFixed(3) + ')');
      o2.save();
      o2.globalCompositeOperation = 'overlay';
      o2.fillStyle = grad;
      o2.fillRect(0, 0, st.W, st.H);
      o2.restore();
      addGrain(out2, 0.15 + 0.35 * s);
      return out2;
    },

    art: function () {
      var W = st.W, H = st.H;
      var d = dataOf(st.srcCanvas);
      var out = mk(W, H);
      var od = cx(out).createImageData(W, H);
      var stops = [
        [0.00, 24, 16, 46],
        [0.38, 118, 36, 96],
        [0.70, 222, 116, 92],
        [1.00, 255, 233, 196]
      ];
      function mapRGB(t) {
        for (var i = 1; i < stops.length; i++) {
          if (t <= stops[i][0] || i === stops.length - 1) {
            var a = stops[i - 1], b = stops[i];
            var k = (t - a[0]) / Math.max(0.0001, b[0] - a[0]);
            k = k < 0 ? 0 : k > 1 ? 1 : k;
            return [a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k, a[3] + (b[3] - a[3]) * k];
          }
        }
        return [255, 255, 255];
      }
      for (var i = 0, n = W * H; i < n; i++) {
        var p = i << 2;
        var lum = (0.299 * d.data[p] + 0.587 * d.data[p + 1] + 0.114 * d.data[p + 2]) / 255;
        var c = mapRGB(lum);
        /* 保留一点原色，避免完全变成双色调 */
        od.data[p] = clamp(c[0] * 0.82 + d.data[p] * 0.18);
        od.data[p + 1] = clamp(c[1] * 0.82 + d.data[p + 1] * 0.18);
        od.data[p + 2] = clamp(c[2] * 0.82 + d.data[p + 2] * 0.18);
        od.data[p + 3] = 255;
      }
      put(out, od);
      bloom(out, 0.18 + 0.12 * st.grain / 100, 10);
      addGrain(out, 0.25 + 0.45 * st.grain / 100);
      vignette(out, 0.6 + 0.4 * st.grain / 100);
      return out;
    },

    poster: function () {
      var W = st.W, H = st.H;
      var gd = dataOf(grayOf(st.srcCanvas));
      var edge = sobel(gd, W, H);
      var soft = blur(st.srcCanvas, 1.2);
      var sd = dataOf(soft);
      var levels = 5;
      var step = 255 / (levels - 1);
      var out = mk(W, H);
      var od = cx(out).createImageData(W, H);
      for (var i = 0, n = W * H; i < n; i++) {
        var p = i << 2;
        var e = edge[i] * 0.8;
        for (var ch = 0; ch < 3; ch++) {
          var v = Math.round(sd.data[p + ch] / step) * step;
          v = clamp(v * 1.02 - e * 0.55);
          od.data[p + ch] = v;
        }
        od.data[p + 3] = 255;
      }
      put(out, od);
      return out;
    },

    pixel: function () {
      var f = 10 + Math.round(st.grain / 100 * 12);
      var sw = Math.max(6, Math.round(st.W / f));
      var sh = Math.max(6, Math.round(st.H / f));
      var small = mk(sw, sh);
      var sc = small.getContext('2d');
      sc.imageSmoothingEnabled = true;
      sc.drawImage(st.srcCanvas, 0, 0, sw, sh);
      var out = mk(st.W, st.H);
      var x = out.getContext('2d');
      x.imageSmoothingEnabled = false;
      x.drawImage(small, 0, 0, st.W, st.H);
      return out;
    },

    neon: function () {
      var W = st.W, H = st.H;
      var sd = dataOf(st.srcCanvas);
      var gd = dataOf(grayOf(st.srcCanvas));
      var edge = sobel(gd, W, H);
      var base = mk(W, H);
      var bd = cx(base).createImageData(W, H);
      var s = st.grain / 100;
      for (var i = 0, n = W * H; i < n; i++) {
        var p = i << 2;
        var e = edge[i] / 255;
        var hue = (0.6 + (sd.data[p] / 255) * 0.45) % 1; /* 青 → 紫，跟原色走一点 */
        var r = Math.sin(hue * Math.PI * 2) * 0.5 + 0.5;
        var g2 = Math.sin((hue + 0.33) * Math.PI * 2) * 0.5 + 0.5;
        var b = Math.sin((hue + 0.66) * Math.PI * 2) * 0.5 + 0.5;
        var k = e * (0.9 + 0.5 * s);
        bd.data[p] = clamp(sd.data[p] * 0.10 + r * 255 * k);
        bd.data[p + 1] = clamp(sd.data[p + 1] * 0.10 + g2 * 255 * k);
        bd.data[p + 2] = clamp(sd.data[p + 2] * 0.12 + b * 255 * k);
        bd.data[p + 3] = 255;
      }
      put(base, bd);
      bloom(base, 0.35 + 0.25 * s, 7);
      return base;
    }
  };

  function blendToSource(out) {
    var k = st.strength / 100;
    if (k >= 0.999) return out;
    if (k <= 0.001) return clone(st.srcCanvas);
    var a = st.srcData, b = dataOf(out);
    for (var i = 0, n = a.data.length; i < n; i += 4) {
      b.data[i] = a.data[i] + (b.data[i] - a.data[i]) * k;
      b.data[i + 1] = a.data[i + 1] + (b.data[i + 1] - a.data[i + 1]) * k;
      b.data[i + 2] = a.data[i + 2] + (b.data[i + 2] - a.data[i + 2]) * k;
    }
    put(out, b);
    return out;
  }

  /* ---------------- 渲染 ---------------- */

  function paint() {
    if (!st.ready || st.busy) { st.pending = true; return; }
    st.busy = true;
    st.pending = false;
    setState('处理中…');
    el.progress.style.width = '35%';
    var t0 = (window.performance && performance.now) ? performance.now() : Date.now();

    window.requestAnimationFrame(function () {
      var out;
      try {
        out = ENGINE[st.style]();
        out = blendToSource(out);
      } catch (err) {
        st.busy = false;
        setState('失败');
        el.progress.style.width = '0%';
        log('这张图读不出像素。本地直接双击打开 HTML 时浏览器会拦截，请用本地服务器或线上版。');
        return;
      }

      var actx = el.cvA.getContext('2d');
      actx.clearRect(0, 0, st.W, st.H);
      actx.drawImage(out, 0, 0);

      var t1 = (window.performance && performance.now) ? performance.now() : Date.now();
      var cost = Math.max(1, Math.round(t1 - t0));
      el.hudTime.textContent = cost + ' ms';
      el.progress.style.width = '100%';
      setState('完成');
      st.busy = false;
      updateParams();
      if (st.pending) { st.pending = false; paint(); }
    });
  }

  function schedule() {
    if (st.busy) { st.pending = true; return; }
    paint();
  }

  function setState(t) { el.hudState.textContent = t; }
  function log(t) { el.log.textContent = t; }

  /* ---------------- 载入图片 ---------------- */

  function useImage(img, name) {
    var w = img.naturalWidth || img.width;
    var h = img.naturalHeight || img.height;
    if (!w || !h) { log('这张图读不出来，换一张。'); return; }
    var s = Math.min(1, MAX_SIDE / Math.max(w, h));
    st.W = Math.max(2, Math.round(w * s));
    st.H = Math.max(2, Math.round(h * s));

    var c = mk(st.W, st.H);
    var x = c.getContext('2d');
    x.imageSmoothingEnabled = true;
    x.imageSmoothingQuality = 'high';
    x.drawImage(img, 0, 0, st.W, st.H);
    st.srcCanvas = c;
    st.srcData = dataOf(c);
    st.ready = true;
    st.name = name || '';

    el.cvB.width = st.W; el.cvB.height = st.H;
    el.cvA.width = st.W; el.cvA.height = st.H;
    el.cvB.getContext('2d').drawImage(c, 0, 0);
    el.frame.style.aspectRatio = st.W + ' / ' + st.H;
    el.dropHint.hidden = true;
    setCmp(st.cmp);

    el.hudSize.textContent = st.W + '×' + st.H;
    log('已载入 ' + (name ? name + ' · ' : '') + w + '×' + h + (s < 1 ? '（缩到面布尺寸处理）' : '') + '，画风：' + styleName());
    paint();
  }

  function loadURL(url, name) {
    var img = new Image();
    img.onload = function () { useImage(img, name); };
    img.onerror = function () {
      log('这张图加载失败。本地 file:// 打开时可能被拦截，试试本地服务器或线上版。');
    };
    img.src = url;
  }

  function loadFile(file) {
    if (!file || !/^image\//.test(file.type)) { log('只吃图片文件（JPG / PNG / WebP）。'); return; }
    var fr = new FileReader();
    fr.onload = function () {
      var img = new Image();
      img.onload = function () { useImage(img, file.name); };
      img.onerror = function () { log('这张图打不开。'); };
      img.src = fr.result;
    };
    fr.readAsDataURL(file);
  }

  /* ---------------- 对比分割 ---------------- */

  function setCmp(pct) {
    st.cmp = Math.max(0, Math.min(100, pct));
    el.layer.style.clipPath = 'inset(0 0 0 ' + st.cmp + '%)';
    el.divider.style.left = st.cmp + '%';
    el.cmpTag.style.opacity = st.cmp > 22 ? 1 : 0;
  }

  function framePct(clientX) {
    var r = el.frame.getBoundingClientRect();
    return ((clientX - r.left) / r.width) * 100;
  }

  var dragging = false;
  el.frame.addEventListener('pointerdown', function (e) {
    if (!st.ready) return;
    dragging = true;
    el.frame.setPointerCapture && el.frame.setPointerCapture(e.pointerId);
    setCmp(framePct(e.clientX));
  });
  el.frame.addEventListener('pointermove', function (e) {
    if (!dragging) return;
    setCmp(framePct(e.clientX));
  });
  window.addEventListener('pointerup', function () { dragging = false; });

  el.btnCompare.addEventListener('pointerdown', function (e) {
    e.preventDefault();
    setCmp(100);
  });
  el.btnCompare.addEventListener('pointerup', function () { setCmp(50); });
  el.btnCompare.addEventListener('pointerleave', function () { setCmp(50); });

  /* ---------------- 界面 ---------------- */

  function styleName() {
    for (var i = 0; i < STYLES.length; i++) if (STYLES[i].id === st.style) return STYLES[i].name;
    return '—';
  }

  function buildStyles() {
    STYLES.forEach(function (s) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'style-card' + (s.id === st.style ? ' active' : '');
      b.dataset.style = s.id;
      b.innerHTML = '<b>' + s.name + '</b><small>' + s.desc + '</small>';
      b.addEventListener('click', function () {
        st.style = s.id;
        [].forEach.call(el.styleGrid.children, function (n) { n.classList.remove('active'); });
        b.classList.add('active');
        el.hudStyle.textContent = s.name;
        log('画风切到「' + s.name + '」：' + s.desc + '。');
        schedule();
      });
      el.styleGrid.appendChild(b);
    });
  }

  function buildSamples() {
    SAMPLES.forEach(function (s, i) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'sample-thumb';
      b.title = s.label;
      b.setAttribute('aria-label', '载入示例：' + s.label);
      b.style.backgroundImage = 'url("' + s.src + '")';
      b.addEventListener('click', function () {
        [].forEach.call(el.sampleStrip.children, function (n) { n.classList.remove('on'); });
        b.classList.add('on');
        loadURL(s.src, s.label);
      });
      el.sampleStrip.appendChild(b);
    });
  }

  function updateParams() {
    var rows = [
      ['画风', styleName()],
      ['强度', st.strength + '%'],
      ['颗粒', st.grain + '%'],
      ['处理尺寸', st.W + '×' + st.H],
      ['模式', '本地像素运算']
    ];
    el.paramList.innerHTML = rows.map(function (r) {
      return '<div class="param-row"><span class="k">' + r[0] + '</span><span class="v">' + r[1] + '</span></div>';
    }).join('');
  }

  el.btnPick.addEventListener('click', function () { el.fileInput.click(); });
  el.fileInput.addEventListener('change', function () {
    if (this.files && this.files[0]) loadFile(this.files[0]);
    this.value = '';
  });

  ['dragenter', 'dragover'].forEach(function (t) {
    el.frame.addEventListener(t, function (e) {
      e.preventDefault();
      el.frame.classList.add('drag');
    });
  });
  ['dragleave', 'drop'].forEach(function (t) {
    el.frame.addEventListener(t, function (e) {
      e.preventDefault();
      if (t === 'dragleave' && e.relatedTarget && el.frame.contains(e.relatedTarget)) return;
      el.frame.classList.remove('drag');
    });
  });
  el.frame.addEventListener('drop', function (e) {
    e.preventDefault();
    var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) loadFile(f);
  });

  el.strength.addEventListener('input', function () {
    st.strength = +this.value;
    el.strengthVal.textContent = this.value;
    el.hudStrength.textContent = this.value;
    schedule();
  });
  el.grain.addEventListener('input', function () {
    st.grain = +this.value;
    el.grainVal.textContent = this.value;
    schedule();
  });

  el.btnDownload.addEventListener('click', function () {
    if (!st.ready) { log('先选一张图。'); return; }
    try {
      var url = el.cvA.toDataURL('image/jpeg', 0.92);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'style-' + st.style + '-' + st.strength + '.jpg';
      a.click();
      log('已导出：' + a.download);
    } catch (err) {
      log('导出被浏览器拦了（本地 file:// 打开会这样），用线上版试试。');
    }
  });

  /* 文末四组对照里的「把这张放进试验台 →」 */
  function sampleFor(src) {
    var file = src.split('/').pop();
    for (var i = 0; i < SAMPLES.length; i++) {
      if (SAMPLES[i].src.split('/').pop() === file) return i;
    }
    return -1;
  }

  [].forEach.call(document.querySelectorAll('.ex-try'), function (btn) {
    btn.addEventListener('click', function () {
      var src = btn.getAttribute('data-src');
      if (!src) return;
      var k = sampleFor(src);
      var label = k >= 0 ? SAMPLES[k].label : '';
      [].forEach.call(el.sampleStrip.children, function (n) { n.classList.remove('on'); });
      if (k >= 0 && el.sampleStrip.children[k]) el.sampleStrip.children[k].classList.add('on');
      loadURL(src, label);
      setCmp(50);
      var lab = document.querySelector('.lab');
      if (lab && lab.scrollIntoView) lab.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });

  /* ---------------- 启动 ---------------- */

  buildStyles();
  buildSamples();
  el.hudStyle.textContent = styleName();
  el.hudStrength.textContent = st.strength;
  updateParams();
  setCmp(50);
  log('载入第一张示例…');
  loadURL(SAMPLES[0].src, SAMPLES[0].label);
  if (el.sampleStrip.firstChild) el.sampleStrip.firstChild.classList.add('on');
})();
