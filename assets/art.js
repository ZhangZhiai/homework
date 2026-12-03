/* 作业三 · 提示词画布
   把提示词解析成参数，再用 Canvas 从噪点里"生成"水果。
   这里没有神经网络：规则解析 + 程序化绘制。
*/
(function () {
  'use strict';

  /* ---------------- 基础工具 ---------------- */
  function hsl(h, s, l, a) {
    h = ((h % 360) + 360) % 360;
    return 'hsla(' + h.toFixed(0) + ',' + Math.round(s) + '%,' + Math.round(l) + '%,' + (a == null ? 1 : a) + ')';
  }
  function hash(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function palette(hue, sat, light, shift) {
    var l = clamp(light + (shift || 0), 14, 76);
    return {
      hi: hsl(hue - 4, Math.min(96, sat + 12), Math.min(92, l + 28)),
      main: hsl(hue, sat, l),
      dark: hsl(hue - 10, sat * 0.98, Math.max(18, l - 24)),
      deep: hsl(hue - 16, sat * 0.9, Math.max(10, l - 36)),
      leaf: hsl(126, 42, 32),
      leafHi: hsl(92, 50, 48)
    };
  }

  /* ---------------- 绘图零件 ---------------- */
  function leafShape(c, x, y, len, rot, pal) {
    c.save();
    c.translate(x, y);
    c.rotate(rot);
    var g = c.createLinearGradient(-len, 0, len, 0);
    g.addColorStop(0, hsl(118, 44, 24));
    g.addColorStop(0.55, pal.leaf);
    g.addColorStop(1, pal.leafHi);
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(-len * 0.95, 0);
    c.quadraticCurveTo(-len * 0.1, -len * 0.5, len * 0.95, 0);
    c.quadraticCurveTo(-len * 0.1, len * 0.5, -len * 0.95, 0);
    c.closePath();
    c.fill();
    c.strokeStyle = 'rgba(255,255,255,.26)';
    c.lineWidth = Math.max(1, len * 0.05);
    c.beginPath(); c.moveTo(-len * 0.82, 0); c.lineTo(len * 0.72, 0); c.stroke();
    c.restore();
  }

  function shadow(c, cx, cy, r, m) {
    var dark = m.bg === 'dark' ? 0.55 : 0.34;
    var dy = (m.fruit === 'watermelon' && m.cut) ? 0.58 : 1.02;
    var sx = (m.fruit === 'watermelon' && m.cut) ? 1.3 : 1;
    c.save();
    c.translate(cx + r * 0.04, cy + r * dy);
    c.scale(sx, 0.3);
    var g = c.createRadialGradient(0, 0, r * 0.15, 0, 0, r * 1.08);
    g.addColorStop(0, 'rgba(0,0,0,' + dark + ')');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.beginPath(); c.arc(0, 0, r * 1.08, 0, Math.PI * 2); c.fill();
    c.restore();
  }

  function texture(c, pal, cx, cy, r, style, rand, opts) {
    var i, x, y, a, len, rad, rg;
    if (style === 'oil') {
      for (i = 0; i < 90; i++) {
        a = rand() * Math.PI * 2;
        rad = Math.sqrt(rand()) * r * 1.02;
        var x0 = cx + Math.cos(a) * rad;
        var y0 = cy + Math.sin(a) * rad * 0.95;
        var curl = 0.2 + rand() * 0.35;
        len = r * (0.09 + rand() * 0.2);
        c.beginPath();
        c.moveTo(x0, y0);
        c.quadraticCurveTo(
          x0 + Math.cos(a + curl) * len * 0.55, y0 + Math.sin(a + curl) * len * 0.55,
          x0 + Math.cos(a + curl) * len, y0 + Math.sin(a + curl) * len
        );
        c.strokeStyle = rand() > 0.35 ? pal.hi : pal.main;
        c.globalAlpha = 0.06 + rand() * 0.14;
        c.lineWidth = r * (0.045 + rand() * 0.05);
        c.lineCap = 'round';
        c.stroke();
      }
      c.globalAlpha = 1;
    } else if (style === 'water') {
      for (i = 0; i < 7; i++) {
        x = cx + (rand() * 2 - 1) * r * 0.85;
        y = cy + (rand() * 2 - 1) * r * 0.85;
        rg = c.createRadialGradient(x, y, 1, x, y, r * (0.28 + rand() * 0.42));
        rg.addColorStop(0, rand() > 0.5 ? 'rgba(255,255,255,.32)' : 'rgba(0,0,0,.15)');
        rg.addColorStop(1, 'rgba(255,255,255,0)');
        c.fillStyle = rg;
        c.beginPath(); c.arc(x, y, r * 0.8, 0, Math.PI * 2); c.fill();
      }
    } else if (style === 'sketch') {
      for (i = 0; i < 44; i++) {
        y = cy + (rand() * 2 - 1) * r * 1.1;
        x = cx - r * 1.1 + rand() * r * 0.7;
        len = r * (0.4 + rand() * 1.1);
        c.strokeStyle = 'rgba(52,52,58,' + (0.16 + rand() * 0.24) + ')';
        c.lineWidth = r * 0.012;
        c.beginPath(); c.moveTo(x, y); c.lineTo(x + len, y + len * 0.2); c.stroke();
      }
    } else {
      var count = opts && opts.speckle ? 240 : 80;
      for (i = 0; i < count; i++) {
        x = cx + (rand() * 2 - 1) * r * 1.1;
        y = cy + (rand() * 2 - 1) * r * 1.1;
        c.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.06)';
        c.beginPath(); c.arc(x, y, r * (0.008 + rand() * 0.022), 0, Math.PI * 2); c.fill();
      }
    }
  }

  function bodyFill(c, path, cx, cy, r, pal, style, rand, opts) {
    opts = opts || {};
    c.save();
    var g;
    if (opts.grad) {
      g = opts.grad(c, cx, cy, r);
    } else {
      g = c.createRadialGradient(cx - r * 0.38, cy - r * 0.46, r * 0.05, cx + r * 0.08, cy + r * 0.14, r * (opts.spread || 1.45));
      g.addColorStop(0, pal.hi);
      g.addColorStop(0.42, pal.main);
      g.addColorStop(1, pal.dark);
    }
    c.fillStyle = g;
    if (style === 'water') c.globalAlpha = 0.94;
    c.fill(path);
    c.globalAlpha = 1;

    var v = c.createRadialGradient(cx - r * 0.2, cy - r * 0.28, r * 0.2, cx + r * 0.12, cy + r * 0.2, r * 1.12);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(0.7, 'rgba(0,0,0,.04)');
    v.addColorStop(1, 'rgba(0,0,0,.34)');
    c.fillStyle = v;
    c.fill(path);

    c.save();
    c.clip(path);
    texture(c, pal, cx, cy, r, style, rand, opts);
    c.restore();
    c.restore();
  }

  function spec(c, cx, cy, r, style) {
    c.save();
    c.translate(cx - r * 0.4, cy - r * 0.46);
    c.rotate(-0.55);
    var g = c.createRadialGradient(0, 0, 1, 0, 0, r * 0.34);
    g.addColorStop(0, style === 'sketch' ? 'rgba(255,255,255,.5)' : 'rgba(255,255,255,.36)');
    g.addColorStop(0.6, 'rgba(255,255,255,.08)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.beginPath(); c.ellipse(0, 0, r * 0.3, r * 0.16, 0, 0, Math.PI * 2); c.fill();
    c.restore();
    c.fillStyle = 'rgba(255,255,255,.16)';
    c.beginPath(); c.arc(cx + r * 0.44, cy + r * 0.46, r * 0.055, 0, Math.PI * 2); c.fill();
  }

  function sphere(c, cx, cy, r, pal, style, rand) {
    var p = new Path2D();
    p.arc(cx, cy, r, 0, Math.PI * 2);
    bodyFill(c, p, cx, cy, r, pal, style, rand, {});
    spec(c, cx, cy, r, style);
  }

  /* ---------------- 水果 ---------------- */
  var FRUITS = {
    apple: {
      name: '苹果', kw: ['苹果', 'apple', '红苹果', '青苹果'],
      hue: 2, sat: 76, light: 49,
      path: function (p, cx, cy, r) {
        p.moveTo(cx, cy - r * 0.58);
        p.bezierCurveTo(cx - r * 0.34, cy - r * 0.94, cx - r * 0.98, cy - r * 0.52, cx - r * 0.98, cy + r * 0.12);
        p.bezierCurveTo(cx - r * 0.98, cy + r * 0.82, cx - r * 0.38, cy + r * 1.0, cx, cy + r * 0.8);
        p.bezierCurveTo(cx + r * 0.38, cy + r * 1.0, cx + r * 0.98, cy + r * 0.82, cx + r * 0.98, cy + r * 0.12);
        p.bezierCurveTo(cx + r * 0.98, cy - r * 0.52, cx + r * 0.34, cy - r * 0.94, cx, cy - r * 0.58);
        p.closePath();
      },
      extra: function (c, cx, cy, r, pal) {
        c.save();
        c.strokeStyle = 'hsl(26,34%,24%)';
        c.lineWidth = r * 0.055;
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(cx + r * 0.04, cy - r * 0.56);
        c.quadraticCurveTo(cx + r * 0.12, cy - r * 0.88, cx + r * 0.22, cy - r * 1.0);
        c.stroke();
        c.restore();
        leafShape(c, cx + r * 0.56, cy - r * 0.86, r * 0.36, -0.5, pal);
      }
    },

    strawberry: {
      name: '草莓', kw: ['草莓', 'strawberry', '士多啤梨'],
      hue: 352, sat: 80, light: 50,
      path: function (p, cx, cy, r) {
        p.moveTo(cx, cy - r * 0.9);
        p.bezierCurveTo(cx + r * 0.74, cy - r * 0.92, cx + r * 0.94, cy - r * 0.2, cx + r * 0.5, cy + r * 0.5);
        p.bezierCurveTo(cx + r * 0.26, cy + r * 0.9, cx + r * 0.06, cy + r * 1.04, cx, cy + r * 1.04);
        p.bezierCurveTo(cx - r * 0.06, cy + r * 1.04, cx - r * 0.26, cy + r * 0.9, cx - r * 0.5, cy + r * 0.5);
        p.bezierCurveTo(cx - r * 0.94, cy - r * 0.2, cx - r * 0.74, cy - r * 0.92, cx, cy - r * 0.9);
        p.closePath();
      },
      extra: function (c, cx, cy, r, pal, m, rand, path) {
        var i, n = 0, x, y;
        for (i = 0; i < 90 && n < 24; i++) {
          x = cx + (rand() * 2 - 1) * r * 0.78;
          y = cy + (rand() * 2 - 1) * r * 0.86;
          if (!c.isPointInPath(path, x, y)) continue;
          if (y < cy - r * 0.5) continue;
          c.save();
          c.translate(x, y);
          c.rotate((rand() * 2 - 1) * 0.5);
          c.fillStyle = 'hsla(46,90%,82%,.95)';
          c.beginPath(); c.ellipse(0, 0, r * 0.026, r * 0.05, 0, 0, Math.PI * 2); c.fill();
          c.restore();
          n++;
        }
        c.save();
        c.translate(cx, cy - r * 0.84);
        for (i = -2; i <= 2; i++) {
          c.save();
          c.rotate(i * 0.5);
          c.fillStyle = i % 2 === 0 ? pal.leaf : pal.leafHi;
          c.beginPath(); c.ellipse(0, -r * 0.24, r * 0.1, r * 0.3, 0, 0, Math.PI * 2); c.fill();
          c.restore();
        }
        c.fillStyle = pal.leaf;
        c.beginPath(); c.arc(0, 0, r * 0.08, 0, Math.PI * 2); c.fill();
        c.restore();
      }
    },

    banana: {
      name: '香蕉', kw: ['香蕉', 'banana', '蕉'],
      hue: 45, sat: 78, light: 55,
      draw: function (c, cx, cy, r, pal) {
        c.save();
        c.lineCap = 'round';
        var g = c.createLinearGradient(cx - r * 0.9, cy - r * 0.6, cx + r * 0.9, cy + r * 0.5);
        g.addColorStop(0, hsl(46, 62, 42));
        g.addColorStop(0.3, 'hsl(45,86%,62%)');
        g.addColorStop(0.62, pal.main);
        g.addColorStop(1, hsl(40, 58, 34));
        c.strokeStyle = g;
        c.lineWidth = r * 0.56;
        c.beginPath();
        c.arc(cx, cy - r * 0.4, r * 0.9, 0.22 * Math.PI, 0.78 * Math.PI);
        c.stroke();

        c.strokeStyle = 'rgba(120,78,16,.3)';
        c.lineWidth = r * 0.05;
        c.beginPath();
        c.arc(cx, cy - r * 0.4, r * 0.72, 0.28 * Math.PI, 0.72 * Math.PI);
        c.stroke();

        c.strokeStyle = 'rgba(255,255,255,.3)';
        c.lineWidth = r * 0.08;
        c.beginPath();
        c.arc(cx, cy - r * 0.4, r * 1.03, 0.33 * Math.PI, 0.6 * Math.PI);
        c.stroke();

        [0.22, 0.78].forEach(function (ang) {
          var a = ang * Math.PI;
          var tx = cx + r * 0.9 * Math.cos(a);
          var ty = cy - r * 0.4 + r * 0.9 * Math.sin(a);
          c.fillStyle = 'hsl(34,26%,26%)';
          c.beginPath(); c.arc(tx, ty, r * 0.05, 0, Math.PI * 2); c.fill();
        });
        c.restore();
      }
    },

    watermelon: {
      name: '西瓜', kw: ['西瓜', 'watermelon'],
      hue: 128, sat: 46, light: 34,
      draw: function (c, cx, cy, r, pal, m, rand) {
        if (m.cut) {
          var R = r * 1.24, baseY = cy + r * 0.5, Ry = r * 1.16;
          // 绿皮
          c.fillStyle = 'hsl(122,44%,30%)';
          c.beginPath(); c.ellipse(cx, baseY, R, Ry, 0, Math.PI, Math.PI * 2); c.closePath(); c.fill();
          // 白圈
          c.fillStyle = '#f8f5e8';
          c.beginPath(); c.ellipse(cx, baseY, R * 0.9, Ry * 0.88, 0, Math.PI, Math.PI * 2); c.closePath(); c.fill();
          // 红肉
          var fg = c.createRadialGradient(cx, baseY - Ry * 0.5, r * 0.1, cx, baseY - Ry * 0.4, Ry * 0.9);
          fg.addColorStop(0, 'hsl(2,92%,68%)');
          fg.addColorStop(0.7, 'hsl(356,86%,55%)');
          fg.addColorStop(1, 'hsl(348,76%,46%)');
          c.fillStyle = fg;
          c.beginPath(); c.ellipse(cx, baseY, R * 0.84, Ry * 0.82, 0, Math.PI, Math.PI * 2); c.closePath(); c.fill();
          // 籽
          var seeds = [[-0.52, 0.3], [-0.3, 0.52], [-0.02, 0.34], [0.22, 0.58], [0.46, 0.28], [0.1, 0.14], [-0.36, 0.1]];
          for (var i = 0; i < seeds.length; i++) {
            c.save();
            c.translate(cx + seeds[i][0] * R, baseY - seeds[i][1] * Ry);
            c.rotate(seeds[i][0] * 0.8);
            c.fillStyle = 'rgba(20,14,16,.9)';
            c.beginPath(); c.ellipse(0, 0, r * 0.024, r * 0.046, 0, 0, Math.PI * 2); c.fill();
            c.restore();
          }
          // 底边
          c.strokeStyle = 'rgba(20,60,26,.55)';
          c.lineWidth = r * 0.04;
          c.beginPath(); c.moveTo(cx - R, baseY); c.lineTo(cx + R, baseY); c.stroke();
          return;
        }
        var p = new Path2D();
        p.ellipse(cx, cy, r * 1.02, r * 0.94, 0, 0, Math.PI * 2);
        bodyFill(c, p, cx, cy, r, pal, m.style, rand, {});
        c.save();
        c.clip(p);
        c.strokeStyle = 'rgba(16,62,24,.55)';
        c.lineWidth = r * 0.1;
        for (var k = -3; k <= 3; k++) {
          c.beginPath();
          c.moveTo(cx + k * r * 0.3, cy - r * 0.94);
          c.quadraticCurveTo(cx + k * r * 0.4, cy, cx + k * r * 0.3, cy + r * 0.94);
          c.stroke();
        }
        c.restore();
        spec(c, cx, cy, r, m.style);
      }
    },

    grapes: {
      name: '葡萄', kw: ['葡萄', 'grape', '提子'],
      hue: 276, sat: 48, light: 42,
      draw: function (c, cx, cy, r, pal, m, rand) {
        var pts = [[-0.52, -0.58], [0, -0.66], [0.52, -0.58], [-0.3, -0.28], [0.3, -0.28], [0, -0.18],
          [-0.6, 0.06], [0.6, 0.06], [-0.32, 0.32], [0.32, 0.32], [0, 0.58]];
        for (var i = 0; i < pts.length; i++) {
          var rand2 = rng(m.seed + i * 31);
          sphere(c, cx + pts[i][0] * r, cy + pts[i][1] * r, r * 0.29, palette(m.hue != null ? m.hue : 276, 48, 42), m.style, rand2);
        }
        c.save();
        c.strokeStyle = 'hsl(96,30%,30%)';
        c.lineWidth = r * 0.05;
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(cx, cy - r * 0.62);
        c.quadraticCurveTo(cx + r * 0.08, cy - r * 1.0, cx + r * 0.3, cy - r * 1.06);
        c.stroke();
        c.restore();
        leafShape(c, cx + r * 0.5, cy - r * 0.92, r * 0.32, -0.35, pal);
      }
    },

    orange: {
      name: '橙子', kw: ['橙子', '橙', 'orange', '橘子', '桔子'],
      hue: 30, sat: 88, light: 52,
      draw: function (c, cx, cy, r, pal, m, rand) {
        if (m.cut) {
          var p0 = new Path2D();
          p0.arc(cx, cy, r * 0.98, 0, Math.PI * 2);
          c.fillStyle = '#fbf3e2'; c.fill(p0);
          var p1 = new Path2D();
          p1.arc(cx, cy, r * 0.9, 0, Math.PI * 2);
          var g = c.createRadialGradient(cx - r * 0.3, cy - r * 0.35, r * 0.05, cx, cy, r * 1.1);
          g.addColorStop(0, 'hsl(38,96%,72%)');
          g.addColorStop(0.6, 'hsl(30,88%,57%)');
          g.addColorStop(1, 'hsl(24,80%,44%)');
          c.fillStyle = g; c.fill(p1);
          c.save();
          c.translate(cx, cy);
          c.strokeStyle = 'rgba(255,246,230,.85)';
          c.lineWidth = r * 0.035;
          for (var i = 0; i < 8; i++) {
            c.rotate(Math.PI / 4);
            c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -r * 0.86); c.stroke();
          }
          c.restore();
          var pc = new Path2D(); pc.arc(cx, cy, r * 0.14, 0, Math.PI * 2);
          c.fillStyle = '#fdf8ec'; c.fill(pc);
          return;
        }
        var p = new Path2D();
        p.arc(cx, cy, r * 0.98, 0, Math.PI * 2);
        bodyFill(c, p, cx, cy, r, pal, m.style, rand, { speckle: true });
        c.save();
        c.clip(p);
        for (var j = 0; j < 300; j++) {
          c.fillStyle = 'rgba(180,90,20,.12)';
          c.beginPath();
          c.arc(cx + (rand() * 2 - 1) * r, cy + (rand() * 2 - 1) * r, r * 0.012, 0, Math.PI * 2);
          c.fill();
        }
        c.restore();
        spec(c, cx, cy, r, m.style);
        leafShape(c, cx + r * 0.5, cy - r * 0.92, r * 0.34, -0.7, pal);
        c.strokeStyle = 'hsl(28,30%,28%)';
        c.lineWidth = r * 0.04;
        c.beginPath(); c.moveTo(cx, cy - r * 0.88); c.lineTo(cx + r * 0.05, cy - r * 1.0); c.stroke();
      }
    },

    lemon: {
      name: '柠檬', kw: ['柠檬', 'lemon', '青柠'],
      hue: 52, sat: 92, light: 58,
      path: function (p, cx, cy, r) {
        p.moveTo(cx + r * 1.02, cy);
        p.bezierCurveTo(cx + r * 0.9, cy - r * 0.48, cx + r * 0.5, cy - r * 0.76, cx, cy - r * 0.76);
        p.bezierCurveTo(cx - r * 0.5, cy - r * 0.76, cx - r * 0.9, cy - r * 0.48, cx - r * 1.02, cy);
        p.bezierCurveTo(cx - r * 0.9, cy + r * 0.48, cx - r * 0.5, cy + r * 0.76, cx, cy + r * 0.76);
        p.bezierCurveTo(cx + r * 0.5, cy + r * 0.76, cx + r * 0.9, cy + r * 0.48, cx + r * 1.02, cy);
        p.closePath();
      },
      extra: function (c, cx, cy, r, pal, m, rand) {
        c.save();
        for (var i = 0; i < 46; i++) {
          c.fillStyle = 'rgba(150,120,10,.1)';
          c.beginPath();
          c.arc(cx + (rand() * 2 - 1) * r * 0.9, cy + (rand() * 2 - 1) * r * 0.66, r * 0.012, 0, Math.PI * 2);
          c.fill();
        }
        c.restore();
        leafShape(c, cx + r * 0.3, cy - r * 0.84, r * 0.32, -0.6, pal);
      }
    },

    cherry: {
      name: '樱桃', kw: ['樱桃', 'cherry', '车厘子'],
      hue: 350, sat: 74, light: 42,
      draw: function (c, cx, cy, r, pal, m, rand) {
        sphere(c, cx - r * 0.44, cy + r * 0.3, r * 0.6, pal, m.style, rand);
        sphere(c, cx + r * 0.46, cy + r * 0.4, r * 0.58, palette(m.hue != null ? m.hue : 350, 74, 38), m.style, rand);
        c.save();
        c.strokeStyle = 'hsl(96,28%,26%)';
        c.lineWidth = r * 0.05;
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(cx - r * 0.44, cy - r * 0.24);
        c.quadraticCurveTo(cx - r * 0.2, cy - r * 0.9, cx + r * 0.1, cy - r * 0.95);
        c.stroke();
        c.beginPath();
        c.moveTo(cx + r * 0.46, cy - r * 0.14);
        c.quadraticCurveTo(cx + r * 0.34, cy - r * 0.8, cx + r * 0.1, cy - r * 0.95);
        c.stroke();
        c.restore();
        leafShape(c, cx + r * 0.24, cy - r * 1.0, r * 0.34, -0.4, pal);
      }
    },

    peach: {
      name: '桃子', kw: ['桃子', '桃', 'peach', '水蜜桃'],
      hue: 18, sat: 82, light: 60,
      draw: function (c, cx, cy, r, pal, m, rand) {
        var p = new Path2D();
        p.moveTo(cx, cy - r * 0.8);
        p.bezierCurveTo(cx - r * 0.3, cy - r * 0.96, cx - r * 0.76, cy - r * 1.0, cx - r * 0.9, cy - r * 0.5);
        p.bezierCurveTo(cx - r * 1.02, cy + r * 0.22, cx - r * 0.58, cy + r * 0.94, cx, cy + r * 0.94);
        p.bezierCurveTo(cx + r * 0.58, cy + r * 0.94, cx + r * 1.02, cy + r * 0.22, cx + r * 0.9, cy - r * 0.5);
        p.bezierCurveTo(cx + r * 0.76, cy - r * 1.0, cx + r * 0.3, cy - r * 0.96, cx, cy - r * 0.8);
        p.closePath();
        bodyFill(c, p, cx, cy, r, pal, m.style, rand, {
          grad: function (c2) {
            var g = c2.createLinearGradient(cx - r * 0.7, cy - r * 0.9, cx + r * 0.5, cy + r * 1.0);
            g.addColorStop(0, 'hsl(350,92%,80%)');
            g.addColorStop(0.35, 'hsl(6,90%,70%)');
            g.addColorStop(0.72, 'hsl(22,90%,62%)');
            g.addColorStop(1, 'hsl(34,84%,52%)');
            return g;
          }
        });
        c.save();
        c.strokeStyle = 'rgba(180,70,60,.28)';
        c.lineWidth = r * 0.035;
        c.beginPath();
        c.moveTo(cx, cy - r * 0.78);
        c.quadraticCurveTo(cx - r * 0.12, cy - r * 0.1, cx, cy + r * 0.7);
        c.stroke();
        c.restore();
        spec(c, cx, cy, r, m.style);
        leafShape(c, cx + r * 0.44, cy - r * 0.86, r * 0.36, -0.55, pal);
      }
    },

    pear: {
      name: '梨', kw: ['梨', 'pear', '雪梨', '香梨'],
      hue: 74, sat: 52, light: 54,
      path: function (p, cx, cy, r) {
        p.moveTo(cx, cy - r * 0.98);
        p.bezierCurveTo(cx + r * 0.44, cy - r * 0.92, cx + r * 0.5, cy - r * 0.2, cx + r * 0.84, cy + r * 0.3);
        p.bezierCurveTo(cx + r * 1.04, cy + r * 0.84, cx + r * 0.5, cy + r * 1.06, cx, cy + r * 1.06);
        p.bezierCurveTo(cx - r * 0.5, cy + r * 1.06, cx - r * 1.04, cy + r * 0.84, cx - r * 0.84, cy + r * 0.3);
        p.bezierCurveTo(cx - r * 0.5, cy - r * 0.2, cx - r * 0.44, cy - r * 0.92, cx, cy - r * 0.98);
        p.closePath();
      },
      extra: function (c, cx, cy, r, pal, m, rand, path) {
        var i, x, y;
        for (i = 0; i < 120; i++) {
          x = cx + (rand() * 2 - 1) * r;
          y = cy + (rand() * 2 - 1) * r;
          if (!c.isPointInPath(path, x, y)) continue;
          c.fillStyle = 'rgba(120,110,50,.12)';
          c.beginPath(); c.arc(x, y, r * 0.016, 0, Math.PI * 2); c.fill();
        }
        c.save();
        c.strokeStyle = 'hsl(28,32%,26%)';
        c.lineWidth = r * 0.05;
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(cx, cy - r * 0.92);
        c.quadraticCurveTo(cx - r * 0.02, cy - r * 1.02, cx + r * 0.06, cy - r * 1.08);
        c.stroke();
        c.restore();
        leafShape(c, cx + r * 0.36, cy - r * 1.0, r * 0.3, -0.7, pal);
      }
    },

    kiwi: {
      name: '猕猴桃', kw: ['猕猴桃', '奇异果', 'kiwi'],
      hue: 92, sat: 46, light: 44,
      draw: function (c, cx, cy, r, pal, m, rand) {
        if (m.cut) {
          var p0 = new Path2D();
          p0.arc(cx, cy, r * 0.98, 0, Math.PI * 2);
          c.fillStyle = 'hsl(30,26%,30%)'; c.fill(p0);
          var p1 = new Path2D();
          p1.arc(cx, cy, r * 0.9, 0, Math.PI * 2);
          var g = c.createRadialGradient(cx, cy, r * 0.1, cx, cy, r * 0.92);
          g.addColorStop(0, 'hsl(78,58%,72%)');
          g.addColorStop(0.7, 'hsl(88,52%,52%)');
          g.addColorStop(1, 'hsl(96,46%,40%)');
          c.fillStyle = g; c.fill(p1);
          var pc = new Path2D();
          pc.arc(cx, cy, r * 0.2, 0, Math.PI * 2);
          c.fillStyle = 'hsl(70,60%,90%)'; c.fill(pc);
          c.save();
          c.translate(cx, cy);
          for (var i = 0; i < 16; i++) {
            c.rotate(Math.PI / 8);
            c.fillStyle = 'rgba(24,22,14,.88)';
            c.beginPath(); c.ellipse(0, -r * 0.42, r * 0.026, r * 0.055, 0, 0, Math.PI * 2); c.fill();
          }
          c.restore();
          return;
        }
        var p = new Path2D();
        p.ellipse(cx, cy, r * 0.94, r * 0.98, 0, 0, Math.PI * 2);
        bodyFill(c, p, cx, cy, r, palette(30, 26, 32), m.style, rand, { speckle: true });
        c.save();
        c.clip(p);
        for (var j = 0; j < 160; j++) {
          c.strokeStyle = 'rgba(240,232,214,.18)';
          c.lineWidth = r * 0.012;
          var xx = cx + (rand() * 2 - 1) * r, yy = cy + (rand() * 2 - 1) * r;
          c.beginPath(); c.moveTo(xx, yy); c.lineTo(xx + r * 0.06, yy + r * 0.05); c.stroke();
        }
        c.restore();
        spec(c, cx, cy, r, m.style);
      }
    },

    pineapple: {
      name: '菠萝', kw: ['菠萝', '凤梨', 'pineapple'],
      hue: 42, sat: 84, light: 52,
      draw: function (c, cx, cy, r, pal, m, rand) {
        c.save();
        for (var i = -3; i <= 3; i++) {
          c.save();
          c.translate(cx, cy - r * 0.86);
          c.rotate(i * 0.28);
          c.fillStyle = i % 2 ? pal.leaf : pal.leafHi;
          c.beginPath();
          c.moveTo(-r * 0.1, 0);
          c.quadraticCurveTo(-r * 0.05, -r * 0.6, 0, -r * 0.86 + Math.abs(i) * r * 0.06);
          c.quadraticCurveTo(r * 0.06, -r * 0.5, r * 0.1, 0);
          c.closePath();
          c.fill();
          c.restore();
        }
        c.restore();

        var p = new Path2D();
        p.ellipse(cx, cy + r * 0.1, r * 0.82, r * 0.94, 0, 0, Math.PI * 2);
        bodyFill(c, p, cx, cy + r * 0.1, r, pal, m.style, rand, {});
        c.save();
        c.clip(p);
        c.strokeStyle = 'rgba(110,70,10,.5)';
        c.lineWidth = r * 0.045;
        for (var k = -6; k <= 6; k++) {
          c.beginPath(); c.moveTo(cx + k * r * 0.2 - r, cy - r); c.lineTo(cx + k * r * 0.2 + r, cy + r); c.stroke();
          c.beginPath(); c.moveTo(cx + k * r * 0.2 + r, cy - r); c.lineTo(cx + k * r * 0.2 - r, cy + r); c.stroke();
        }
        c.restore();
        spec(c, cx, cy, r, m.style);
      }
    }
  };

  var FRUIT_KEYS = Object.keys(FRUITS);

  /* ---------------- 提示词解析 ---------------- */
  var COUNT_WORDS = [
    { n: 1, label: '一颗', w: ['一颗', '一个', '一只', '单颗', '单独一颗', '一颗颗'] },
    { n: 2, label: '两颗', w: ['两颗', '两个', '两只', '一对', '一双'] },
    { n: 3, label: '三颗', w: ['三颗', '三个', '三只'] },
    { n: 4, label: '四颗', w: ['四颗', '四个', '四只'] },
    { n: 5, label: '五颗', w: ['五颗', '五个', '五只', '一小把'] },
    { n: 6, label: '六颗', w: ['六颗', '六个', '半打'] },
    { n: 9, label: '一堆', w: ['一堆', '许多', '很多', '满满', '一盘'] },
    { n: 1, label: '一串', w: ['一串', '一挂'], scale: 1.18 }
  ];
  var COLOR_WORDS = [
    { hue: 2, label: '红', w: ['红色', '深红', '火红', '红'] },
    { hue: 26, label: '橙', w: ['橙色', '橘色', '橙'] },
    { hue: 50, label: '黄', w: ['黄色', '金黄', '鹅黄', '黄'] },
    { hue: 118, label: '绿', w: ['绿色', '翠绿', '青绿', '绿'] },
    { hue: 172, label: '青', w: ['青色', '青'] },
    { hue: 210, label: '蓝', w: ['蓝色', '蓝'] },
    { hue: 276, label: '紫', w: ['紫色', '紫'] },
    { hue: 336, label: '粉', w: ['粉色', '粉红', '粉'] },
    { hue: 0, label: '白', w: ['白色', '雪白', '白'], shift: 30 }
  ];
  var STYLE_WORDS = [
    { k: 'real', label: '写实', w: ['写实', '真实', '照片', '摄影', '高清'] },
    { k: 'oil', label: '油画', w: ['油画', '厚涂', '梵高', '印象派'] },
    { k: 'water', label: '水彩', w: ['水彩', '水墨', '晕染', '国画'] },
    { k: 'pixel', label: '像素', w: ['像素', '8位', '像素风', '复古游戏'] },
    { k: 'sketch', label: '素描', w: ['素描', '铅笔', '线稿', '黑白'] }
  ];
  var BG_WORDS = [
    { k: 'white', label: '白底', w: ['白底', '白墙', '白色背景', '纯白'] },
    { k: 'dark', label: '暗色', w: ['黑底', '暗色', '夜景', '深夜', '暗调'] },
    { k: 'wood', label: '木桌', w: ['木桌', '木纹', '桌面', '案板'] },
    { k: 'sky', label: '天空', w: ['天空', '户外', '晴天', '窗边'] }
  ];
  var CUT_WORDS = ['切开', '切半', '半个', '一半', '剖面', '切片', '切开一半'];
  var LEAF_WORDS = ['带叶', '叶子', '有叶', '带枝叶'];
  var SCALE_WORDS = [
    { s: 1.16, w: ['特写', '巨大', '超大', '大颗'] },
    { s: 0.82, w: ['迷你', '小小', '小颗', '袖珍'] }
  ];

  var STYLE_LABEL = { real: '写实', oil: '油画', water: '水彩', pixel: '像素', sketch: '素描' };
  var BG_LABEL = { studio: '影棚光', white: '纯白', dark: '暗色', wood: '木桌', sky: '天空' };

  function parsePrompt(raw) {
    var text = raw.replace(/[，,。;；!！?？、:：]/g, ' ').replace(/\s+/g, ' ').trim();
    var lower = text.toLowerCase();
    var used = [];
    var i;
    for (i = 0; i < text.length; i++) used[i] = false;

    var res = {
      fruit: null, count: 1, countLabel: null, hue: null, lightShift: 0,
      style: null, cut: false, bg: null, scale: 1, leaf: false
    };
    var hits = [];

    function take(word) {
      var pos = lower.indexOf(word);
      if (pos < 0) return false;
      var changed = false;
      while (pos >= 0) {
        for (var j = pos; j < pos + word.length; j++) used[j] = true;
        changed = true;
        pos = lower.indexOf(word, pos + word.length);
      }
      return changed;
    }

    // 主体
    FRUIT_KEYS.forEach(function (k) {
      if (res.fruit) return;
      var f = FRUITS[k];
      for (var j = 0; j < f.kw.length; j++) {
        if (take(f.kw[j].toLowerCase())) { res.fruit = k; hits.push(f.name); break; }
      }
    });

    // 数量
    COUNT_WORDS.forEach(function (c) {
      if (res.countLabel) return;
      for (var j = 0; j < c.w.length; j++) {
        if (take(c.w[j])) { res.count = c.n; res.countLabel = c.label; if (c.scale) res.scale = Math.max(res.scale, c.scale); hits.push('数量 ' + c.label); break; }
      }
    });
    var digit = text.match(/(\d+)\s*[颗个只]/);
    if (digit && !res.countLabel) {
      res.count = clamp(parseInt(digit[1], 10), 1, 9);
      res.countLabel = res.count + ' 个';
      take(digit[0]);
      hits.push('数量 ' + res.count);
    }

    // 颜色
    COLOR_WORDS.forEach(function (c) {
      if (res.hue != null) return;
      for (var j = 0; j < c.w.length; j++) {
        if (take(c.w[j])) { res.hue = c.hue; if (c.shift) res.lightShift = c.shift; hits.push('色调 ' + c.label); break; }
      }
    });
    if (take('深') || take('浓')) res.lightShift = -12;
    if (take('浅') || take('淡')) res.lightShift = 14;

    // 风格
    STYLE_WORDS.forEach(function (s) {
      if (res.style) return;
      for (var j = 0; j < s.w.length; j++) {
        if (take(s.w[j])) { res.style = s.k; hits.push('风格 ' + s.label); break; }
      }
    });

    // 背景
    BG_WORDS.forEach(function (b) {
      if (res.bg) return;
      for (var j = 0; j < b.w.length; j++) {
        if (take(b.w[j])) { res.bg = b.k; hits.push('背景 ' + b.label); break; }
      }
    });

    // 切开
    for (i = 0; i < CUT_WORDS.length; i++) {
      if (take(CUT_WORDS[i])) { res.cut = true; hits.push('剖面'); break; }
    }

    // 叶子
    for (i = 0; i < LEAF_WORDS.length; i++) {
      if (take(LEAF_WORDS[i])) { res.leaf = true; hits.push('带叶'); break; }
    }

    // 大小
    SCALE_WORDS.forEach(function (s) {
      for (var j = 0; j < s.w.length; j++) {
        if (take(s.w[j])) { res.scale = s.s; hits.push(s.s > 1 ? '特写' : '迷你'); break; }
      }
    });

    // 剩余没被解析的词
    var left = [], run = '';
    for (i = 0; i < text.length; i++) {
      if (used[i] || text[i] === ' ') {
        if (run) { left.push(run); run = ''; }
      } else {
        run += text[i];
      }
    }
    if (run) left.push(run);

    var total = 0, hitChars = 0;
    for (i = 0; i < text.length; i++) {
      if (text[i] === ' ') continue;
      total++;
      if (used[i]) hitChars++;
    }

    return { res: res, hits: hits, left: left, coverage: total ? hitChars / total : 0 };
  }

  /* ---------------- 画布 / 场景 ---------------- */
  var cv = document.getElementById('paint');
  if (!cv) return;
  var ctx = cv.getContext('2d');
  var W = cv.width, H = cv.height;

  function backdrop(c, w, h, m) {
    if (m.style === 'sketch') {
      c.fillStyle = '#f4f2ec';
      c.fillRect(0, 0, w, h);
      return;
    }
    var bg = m.bg || 'studio';
    var stops = {
      studio: ['#fdf7ea', '#ecdfc8', '#bfae95'],
      white: ['#ffffff', '#f7f5ef', '#ded9cd'],
      dark: ['#22252d', '#101218', '#05060a'],
      wood: ['#a87445', '#845433', '#4b2d19'],
      sky: ['#e2f1ff', '#c3dcf3', '#8db4d8']
    }[bg] || ['#fdf7ea', '#ecdfc8', '#bfae95'];
    var g = c.createRadialGradient(w * 0.28, h * 0.2, w * 0.05, w * 0.55, h * 0.55, w * 1.1);
    g.addColorStop(0, stops[0]);
    g.addColorStop(0.55, stops[1]);
    g.addColorStop(1, stops[2]);
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);

    if (bg === 'wood') {
      var rand = rng(20261202);
      for (var i = 0; i < 9; i++) {
        c.strokeStyle = 'rgba(60,30,10,' + (0.08 + rand() * 0.12) + ')';
        c.lineWidth = 1 + rand() * 2.5;
        c.beginPath();
        var y = h * (i / 9) + rand() * 8;
        c.moveTo(0, y);
        c.bezierCurveTo(w * 0.3, y + rand() * 10 - 5, w * 0.7, y - rand() * 10 + 5, w, y + rand() * 6 - 3);
        c.stroke();
      }
    }

    var v = c.createRadialGradient(w * 0.5, h * 0.45, w * 0.25, w * 0.5, h * 0.5, w * 0.86);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, bg === 'dark' ? 'rgba(0,0,0,.55)' : 'rgba(40,30,20,.2)');
    c.fillStyle = v;
    c.fillRect(0, 0, w, h);
  }

  function spots(n, w, h) {
    var u = Math.min(w, h), cx = w / 2, cy = h / 2, out = [], i, col, row, cols, rows, r;
    if (n <= 1) return [{ x: cx, y: cy, r: u * 0.32 }];
    if (n === 2) return [{ x: cx - u * 0.22, y: cy, r: u * 0.245 }, { x: cx + u * 0.22, y: cy, r: u * 0.245 }];
    if (n === 3) {
      return [
        { x: cx - u * 0.21, y: cy - u * 0.14, r: u * 0.215 },
        { x: cx + u * 0.21, y: cy - u * 0.14, r: u * 0.215 },
        { x: cx, y: cy + u * 0.2, r: u * 0.235 }
      ];
    }
    cols = n <= 4 ? 2 : 3;
    rows = Math.ceil(n / cols);
    r = u * (cols === 2 ? 0.19 : 0.145);
    for (i = 0; i < n; i++) {
      col = i % cols;
      row = Math.floor(i / cols);
      out.push({
        x: cx + (col - (cols - 1) / 2) * u * (cols === 2 ? 0.43 : 0.29),
        y: cy + (row - (rows - 1) / 2) * u * 0.34,
        r: r
      });
    }
    return out;
  }

  function drawFruit(c, key, x, y, r, m, rand) {
    var f = FRUITS[key] || FRUITS.apple;
    var pal = palette(m.hue != null ? m.hue : f.hue, f.sat, f.light, m.lightShift);
    shadow(c, x, y, r, m);
    if (f.draw) {
      f.draw(c, x, y, r, pal, m, rand);
      return;
    }
    var p = new Path2D();
    f.path(p, x, y, r);
    bodyFill(c, p, x, y, r, pal, m.style, rand, {});
    if (f.extra) f.extra(c, x, y, r, pal, m, rand, p);
    if (m.style === 'sketch') {
      c.save();
      c.strokeStyle = 'rgba(44,44,50,.42)';
      c.lineWidth = Math.max(1, r * 0.018);
      c.stroke(p);
      c.restore();
    }
    spec(c, x, y, r, m.style);
  }

  var layer = null, pixelLayer = null, noiseTile = null, model = null;

  function buildNoiseTile(m) {
    var t = document.createElement('canvas');
    t.width = 220; t.height = 220;
    var g = t.getContext('2d');
    var pal = palette(m.hue != null ? m.hue : FRUITS[m.fruit].hue, FRUITS[m.fruit].sat, FRUITS[m.fruit].light, 0);
    var rand = rng(m.seed ^ 0x5bf03635);
    g.fillStyle = 'hsl(240,6%,9%)';
    g.fillRect(0, 0, 220, 220);
    var cols = [pal.main, pal.dark, pal.hi, 'hsl(240,6%,14%)', 'hsl(40,12%,84%)', pal.deep];
    for (var i = 0; i < 1500; i++) {
      g.fillStyle = cols[Math.floor(rand() * cols.length)];
      g.globalAlpha = 0.5 + rand() * 0.5;
      var s = 2 + rand() * 5;
      g.fillRect(rand() * 220, rand() * 220, s, s);
    }
    g.globalAlpha = 1;
    return t;
  }

  function buildLayer(m) {
    var L = document.createElement('canvas');
    L.width = W; L.height = H;
    var c = L.getContext('2d');
    backdrop(c, W, H, m);

    var sp = spots(m.count, W, H);
    for (var i = 0; i < sp.length; i++) {
      var rand = rng(m.seed + i * 977 + 13);
      var s = sp[i];
      var rr = s.r * m.scale * (1 + (rand() * 0.06 - 0.03));
      c.save();
      c.translate(s.x, s.y);
      c.rotate((rand() * 2 - 1) * 0.1);
      drawFruit(c, m.fruit, 0, 0, rr, m, rand);
      c.restore();
    }

    if (m.style === 'sketch') {
      c.globalCompositeOperation = 'saturation';
      c.fillStyle = 'hsl(0,0%,50%)';
      c.fillRect(0, 0, W, H);
      c.globalCompositeOperation = 'source-over';
      c.fillStyle = 'rgba(244,242,236,.18)';
      c.fillRect(0, 0, W, H);
    }

    layer = L;

    var pw = Math.round(W / 8), ph = Math.round(H / 8);
    var P = document.createElement('canvas');
    P.width = pw; P.height = ph;
    var pc = P.getContext('2d');
    pc.imageSmoothingEnabled = false;
    pc.drawImage(L, 0, 0, pw, ph);
    pixelLayer = P;

    noiseTile = buildNoiseTile(m);
  }

  function drawNoise(c, w, h, alpha, off) {
    if (!noiseTile || alpha <= 0.005) return;
    var pat = c.createPattern(noiseTile, 'repeat');
    c.save();
    c.globalAlpha = alpha;
    c.translate(off % 220, (off * 1.7) % 220);
    c.fillStyle = pat;
    c.fillRect(-220, -220, w + 440, h + 440);
    c.restore();
  }

  function quality() { return clamp(model.steps / 32, 0, 1); }

  function drawFrame(p) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    var q = quality();
    var noiseA = Math.pow(1 - p, 1.7) * 0.94 + Math.pow(1 - q, 2) * 0.3 * p * p;
    drawNoise(ctx, W, H, noiseA, Math.round(p * 70));

    var isPixel = model.style === 'pixel';
    var blur = isPixel ? (1 - p) * 9 : Math.pow(1 - p, 2.4) * 30 + Math.pow(1 - q, 2) * 10;
    var alpha = Math.min(1, 0.04 + Math.pow(p, 0.55) * 1.03);

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.filter = blur > 0.5 ? 'blur(' + blur.toFixed(1) + 'px)' : 'none';
    if (isPixel) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(pixelLayer, 0, 0, W, H);
    } else {
      ctx.drawImage(layer, 0, 0);
    }
    ctx.restore();
    ctx.filter = 'none';
    ctx.imageSmoothingEnabled = true;
  }

  /* ---------------- 界面 ---------------- */
  function el(id) { return document.getElementById(id); }
  var input = el('promptInput');
  var logEl = el('genLog');
  var progressEl = el('progressBar');
  var hudStep = el('hudStep'), hudStepAll = el('hudStepAll');
  var hudHit = el('hudHit'), hudHitAll = el('hudHitAll');
  var hudDex = el('hudDex'), hudDexAll = el('hudDexAll');
  var hudState = el('hudState'), hudSeed = el('hudSeed');
  var paramList = el('paramList'), tokList = el('tokList');
  var dexEl = el('dex'), dexCount = el('dexCount');
  var stepRange = el('stepRange'), stepValue = el('stepValue');
  var styleChips = el('styleChips');
  var btnGen = el('btnGen'), btnSeed = el('btnSeed'), btnReplay = el('btnReplay');

  var DEX_KEY = 'zzl-fruit-dex';
  var dex = [];
  var seedOffset = 0;
  var styleSel = 'real';
  var steps = 16;
  var anim = { raf: 0, t0: 0, dur: 0, p: 0, lastStep: -1 };

  function loadDex() {
    try { dex = JSON.parse(localStorage.getItem(DEX_KEY) || '[]'); } catch (e) { dex = []; }
    if (!Array.isArray(dex)) dex = [];
  }
  function saveDex() {
    try { localStorage.setItem(DEX_KEY, JSON.stringify(dex)); } catch (e) {}
  }

  function buildDex() {
    dexEl.innerHTML = '';
    FRUIT_KEYS.forEach(function (k) {
      var b = document.createElement('button');
      b.className = 'dex-item';
      b.type = 'button';
      b.dataset.fruit = k;
      b.setAttribute('aria-label', FRUITS[k].name);
      var c = document.createElement('canvas');
      c.width = 96; c.height = 96;
      b.appendChild(c);
      var s = document.createElement('span');
      s.textContent = '？？';
      b.appendChild(s);
      dexEl.appendChild(b);
    });
    refreshDex();
  }

  function refreshDex() {
    dexCount.textContent = dex.length + '/' + FRUIT_KEYS.length;
    if (hudDex) hudDex.textContent = String(dex.length).padStart(2, '0');
    if (hudDexAll) hudDexAll.textContent = '/' + FRUIT_KEYS.length;
    dexEl.querySelectorAll('.dex-item').forEach(function (b) {
      var k = b.dataset.fruit;
      var on = dex.indexOf(k) >= 0;
      b.classList.toggle('on', on);
      b.querySelector('span').textContent = on ? FRUITS[k].name : '？？';
      if (on && !b.dataset.painted) {
        paintThumb(b.querySelector('canvas'), k);
        b.dataset.painted = '1';
      }
      if (!on) {
        var c = b.querySelector('canvas');
        var g = c.getContext('2d');
        g.clearRect(0, 0, 96, 96);
        g.fillStyle = 'hsl(240,8%,14%)';
        g.fillRect(0, 0, 96, 96);
        g.fillStyle = 'rgba(255,255,255,.16)';
        g.font = '22px monospace';
        g.textAlign = 'center';
        g.fillText('?', 48, 57);
        delete b.dataset.painted;
      }
    });
  }

  function paintThumb(c, key) {
    c.width = 96; c.height = 96;
    var g = c.getContext('2d');
    var grad = g.createLinearGradient(0, 0, 0, 96);
    grad.addColorStop(0, '#fbf6ea');
    grad.addColorStop(1, '#ddd2bb');
    g.fillStyle = grad;
    g.fillRect(0, 0, 96, 96);
    var m = { fruit: key, hue: null, lightShift: 0, style: 'real', bg: 'studio', cut: false, seed: hash(key) };
    drawFruit(g, key, 48, 50, 27, m, rng(hash(key) + 7));
  }

  function setStyleChips(k) {
    styleSel = k;
    styleChips.querySelectorAll('button').forEach(function (b) {
      var on = b.dataset.style === k;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function stepLabel(n) { return String(n).padStart(2, '0'); }

  function finishRun() {
    var m = model;
    hudState.textContent = '完成';
    progressEl.style.width = '100%';
    hudStep.textContent = stepLabel(m.steps);
    var isNew = dex.indexOf(m.fruit) < 0;
    if (isNew) {
      dex.push(m.fruit);
      saveDex();
      refreshDex();
    }
    logEl.textContent = m.steps + ' 步完成 · 主体「' + FRUITS[m.fruit].name + '」' +
      (isNew ? ' · 图鉴 +1（' + dex.length + '/' + FRUIT_KEYS.length + '）' : ' · 图鉴已有');
  }

  function tick() {
    var now = performance.now();
    var p = clamp((now - anim.t0) / anim.dur, 0, 1);
    anim.p = p;
    drawFrame(p);
    var s = Math.round(p * model.steps);
    if (s !== anim.lastStep) {
      anim.lastStep = s;
      hudStep.textContent = stepLabel(s);
      progressEl.style.width = (p * 100).toFixed(1) + '%';
      if (s > 0 && s < model.steps) logEl.textContent = '去噪 ' + s + '/' + model.steps + ' · 形状正在收敛';
    }
    if (p < 1) {
      anim.raf = requestAnimationFrame(tick);
    } else {
      finishRun();
    }
  }

  function run() {
    cancelAnimationFrame(anim.raf);
    anim.t0 = performance.now();
    anim.dur = 460 + model.steps * 34;
    anim.p = 0;
    anim.lastStep = -1;
    hudState.textContent = '去噪中';
    progressEl.style.width = '0%';
    hudStep.textContent = '00';
    tick();
  }

  function renderParams(parsed, m) {
    var rows = [
      ['主体', FRUITS[m.fruit].name + (parsed.res.fruit ? '' : '（未命中·种子决定）')],
      ['数量', m.count + ' 个' + (parsed.res.countLabel && parsed.res.countLabel.indexOf('串') >= 0 ? '（一串）' : '')],
      ['色调', (parsed.res.hue != null ? m.colorName + ' / ' : '') + '默认'],
      ['风格', STYLE_LABEL[m.style]],
      ['剖面', m.cut ? '是' : '否'],
      ['背景', BG_LABEL[m.bg || 'studio']],
      ['步数', String(m.steps)],
      ['种子', '#' + m.seed.toString(16).toUpperCase().slice(0, 4)]
    ];
    paramList.innerHTML = rows.map(function (r) {
      return '<div class="param-row"><span class="k">' + r[0] + '</span><span class="v">' + r[1] + '</span></div>';
    }).join('');

    var chips = parsed.hits.map(function (h) { return '<span class="tok hit">' + h + '</span>'; });
    if (parsed.left.length) {
      parsed.left.forEach(function (t) { chips.push('<span class="tok">' + t + '</span>'); });
    } else {
      chips.push('<span class="tok">没有多余词</span>');
    }
    tokList.innerHTML = chips.join('');
  }

  function generate() {
    var raw = (input.value || '').trim();
    if (!raw) raw = '一颗苹果';
    var parsed = parsePrompt(raw);
    var f = FRUITS[parsed.res.fruit] || null;

    if (parsed.res.style) setStyleChips(parsed.res.style);

    var seed = hash(raw.toLowerCase() + '#' + seedOffset);
    var m = {
      fruit: parsed.res.fruit,
      count: parsed.res.count,
      hue: parsed.res.hue,
      lightShift: parsed.res.lightShift,
      style: parsed.res.style || styleSel,
      cut: parsed.res.cut,
      bg: parsed.res.bg,
      leaf: parsed.res.leaf,
      scale: parsed.res.scale,
      steps: steps,
      seed: seed,
      colorName: ''
    };
    if (!m.fruit) {
      m.fruit = FRUIT_KEYS[seed % FRUIT_KEYS.length];
    }
    if (parsed.res.hue != null) {
      COLOR_WORDS.forEach(function (c) { if (c.hue === parsed.res.hue) m.colorName = c.label; });
    }
    model = m;
    buildLayer(m);

    hudStepAll.textContent = '/' + m.steps;
    hudSeed.textContent = '#' + seed.toString(16).toUpperCase().slice(0, 4);
    hudHit.textContent = Math.round(parsed.coverage * 100) + '%';
    hudHitAll.textContent = '';
    renderParams(parsed, m);

    logEl.textContent = '解析「' + raw + '」· ' + parsed.hits.length + ' 个参数 · 开始去噪 ' + m.steps + ' 步';
    run();
  }

  /* ---------------- 事件 ---------------- */
  if (styleChips) {
    styleChips.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-style]');
      if (!b) return;
      var k = b.dataset.style;
      var label = k;
      STYLE_WORDS.forEach(function (s) { if (s.k === k) label = s.label; });
      // 让输入框里的风格词跟着按钮走，避免“点了素描但提示词里还写着水彩”
      var raw = input.value;
      var replaced = false;
      STYLE_WORDS.forEach(function (s) {
        s.w.forEach(function (w) {
          if (replaced || raw.indexOf(w) < 0) return;
          raw = raw.split(w).join(label);
          replaced = true;
        });
      });
      if (!replaced && raw.trim()) raw = raw.trim() + ' ' + label;
      input.value = raw;
      setStyleChips(k);
      if (input.value.trim()) generate();
    });
  }
  if (stepRange) {
    stepRange.addEventListener('input', function () {
      steps = parseInt(stepRange.value, 10) || 16;
      stepValue.textContent = String(steps);
      if (input.value.trim()) generate();
    });
  }
  if (btnGen) {
    btnGen.addEventListener('click', function () { generate(); });
  }
  if (btnSeed) {
    btnSeed.addEventListener('click', function () {
      seedOffset += 1;
      generate();
    });
  }
  if (btnReplay) {
    btnReplay.addEventListener('click', function () {
      if (model) run();
    });
  }
  if (input) {
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); generate(); }
    });
  }
  var chipsEl = el('promptChips');
  if (chipsEl) {
    chipsEl.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-prompt]');
      if (!b) return;
      input.value = b.dataset.prompt;
      seedOffset += 1;
      generate();
    });
  }
  if (dexEl) {
    dexEl.addEventListener('click', function (e) {
      var b = e.target.closest('.dex-item');
      if (!b) return;
      var k = b.dataset.fruit;
      if (dex.indexOf(k) < 0) {
        logEl.textContent = '「' + FRUITS[k].name + '」还没收进图鉴，用它的名字生成一次就会解锁';
        return;
      }
      input.value = FRUITS[k].name + (styleSel ? ' ' + STYLE_LABEL[styleSel] : '');
      generate();
    });
  }
  var dexReset = el('dexReset');
  if (dexReset) {
    dexReset.addEventListener('click', function () {
      if (!window.confirm('清空图鉴？本地的收集记录会一起删掉。')) return;
      dex = [];
      saveDex();
      refreshDex();
      logEl.textContent = '图鉴已清空 · 重新开始收集';
    });
  }

  /* ---------------- 启动 ---------------- */
  window.__promptCanvas = { drawFruit: drawFruit, FRUITS: FRUITS, rng: rng, hash: hash, palette: palette,
    drawFrame: drawFrame, getLayer: function () { return layer; }, getModel: function () { return model; } };
  loadDex();
  buildDex();
  setStyleChips('real');
  stepValue.textContent = String(steps);
  input.value = '三颗草莓 油画';
  generate();
})();
