/* Tekstur prosedural (digambar dengan canvas, tanpa gambar dari luar) dan komponen A-Frame `tex` & `tube`.
 * Berbagi fungsi bantu lewat objek global AparLib. */
(function () {
  'use strict';
  var THREE = AFRAME.THREE;
  var AparLib = window.AparLib = {};
  AparLib.clamp = function (v, a, b) { return v < a ? a : (v > b ? b : v); };
  AparLib.lerp = function (a, b, t) { return a + (b - a) * t; };

  // ================================================================ 1. TEKSTUR PROSEDURAL
  var seed = 12345;
  // Bilangan acak berulang-tetap (agar tekstur selalu sama)
  function rnd() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }

  function rr(c, x, y, w, h, r) { // persegi panjang bersudut bulat
    c.beginPath();
    c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r);
    c.lineTo(x + w, y + h - r); c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    c.lineTo(x + r, y + h); c.quadraticCurveTo(x, y + h, x, y + h - r);
    c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y); c.closePath();
  }
  // Taburan bintik halus supaya permukaan tidak terlalu rata
  function speckle(c, w, h, n, alpha, dark) {
    for (var i = 0; i < n; i++) {
      c.fillStyle = (rnd() < 0.5 ? 'rgba(0,0,0,' : 'rgba(255,255,255,') + (alpha * rnd()) + ')';
      if (dark === false) c.fillStyle = 'rgba(255,255,255,' + alpha * rnd() + ')';
      c.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 3, 1 + rnd() * 3);
    }
  }
  function flame(c, cx, cy, s, color) { // gambar api sederhana
    c.fillStyle = color; c.beginPath();
    c.moveTo(cx, cy - s);
    c.bezierCurveTo(cx + s * 0.9, cy - s * 0.3, cx + s * 0.8, cy + s * 0.9, cx, cy + s * 0.9);
    c.bezierCurveTo(cx - s * 0.8, cy + s * 0.9, cx - s * 0.9, cy - s * 0.1, cx - s * 0.2, cy - s * 0.5);
    c.bezierCurveTo(cx - s * 0.2, cy - s * 0.2, cx + s * 0.05, cy - s * 0.4, cx, cy - s);
    c.fill();
  }

  // Setiap jenis tekstur: [lebar, tinggi, fungsi gambar(ctx, w, h, tint)]
  var TEXTURES = {
    floor: [512, 512, function (c, w, h) {
      var cols = ['#ecdcbc', '#cf9a68'], t = 256;
      for (var r = 0; r < 2; r++) for (var q = 0; q < 2; q++) {
        var g = c.createLinearGradient(q * t, r * t, q * t + t, r * t + t);
        var base = cols[(r + q) % 2];
        g.addColorStop(0, base); g.addColorStop(1, (r + q) % 2 ? '#c48c5b' : '#e3d1ad');
        c.fillStyle = g; c.fillRect(q * t, r * t, t, t);
      }
      speckle(c, w, h, 900, 0.05);
      c.strokeStyle = '#b9a688'; c.lineWidth = 6;
      for (var i = 0; i <= 2; i++) { c.beginPath(); c.moveTo(i * t, 0); c.lineTo(i * t, h); c.stroke(); c.beginPath(); c.moveTo(0, i * t); c.lineTo(w, i * t); c.stroke(); }
    }],
    plaster: [256, 256, function (c, w, h, tint) {
      c.fillStyle = tint || '#f1e3c4'; c.fillRect(0, 0, w, h); speckle(c, w, h, 700, 0.035);
    }],
    subway: [512, 512, function (c, w, h) {
      c.fillStyle = '#dfe7e3'; c.fillRect(0, 0, w, h);
      var tw = 128, th = 64;
      for (var r = 0; r < 8; r++) for (var q = -1; q < 5; q++) {
        var x = q * tw + (r % 2 ? tw / 2 : 0), y = r * th;
        var g = c.createLinearGradient(x, y, x, y + th);
        g.addColorStop(0, '#b6dad3'); g.addColorStop(1, '#8fc2ba');
        c.fillStyle = g; rr(c, x + 3, y + 3, tw - 6, th - 6, 6); c.fill();
        c.fillStyle = 'rgba(255,255,255,.45)'; c.fillRect(x + 8, y + 5, tw - 16, 3);
      }
    }],
    cabinet: [256, 384, function (c, w, h, tint) {
      var base = tint || '#b07a4a';
      c.fillStyle = base; c.fillRect(0, 0, w, h);
      for (var i = 0; i < 70; i++) { c.strokeStyle = 'rgba(60,30,10,' + (0.03 + 0.05 * rnd()) + ')'; c.lineWidth = 1 + rnd() * 2;
        c.beginPath(); var x = rnd() * w; c.moveTo(x, 0); c.bezierCurveTo(x + 6, h * 0.3, x - 6, h * 0.7, x + 2, h); c.stroke(); }
      c.strokeStyle = 'rgba(40,20,5,.55)'; c.lineWidth = 7; c.strokeRect(3, 3, w - 6, h - 6);
      c.fillStyle = 'rgba(255,255,255,.08)'; rr(c, 26, 28, w - 52, h - 56, 6); c.fill();
      c.strokeStyle = 'rgba(40,20,5,.5)'; c.lineWidth = 4; rr(c, 26, 28, w - 52, h - 56, 6); c.stroke();
      c.strokeStyle = 'rgba(255,230,190,.35)'; c.lineWidth = 2; rr(c, 30, 32, w - 60, h - 64, 4); c.stroke();
      c.fillStyle = '#e0c068'; rr(c, w - 56, 52, 12, 70, 6); c.fill();
      c.fillStyle = 'rgba(0,0,0,.25)'; c.fillRect(w - 44, 56, 3, 64);
    }],
    wood: [256, 256, function (c, w, h, tint) {
      c.fillStyle = tint || '#a8693a'; c.fillRect(0, 0, w, h);
      for (var i = 0; i < 60; i++) { c.strokeStyle = 'rgba(50,25,8,' + (0.04 + 0.08 * rnd()) + ')'; c.lineWidth = 1 + rnd() * 2.5;
        c.beginPath(); var y = rnd() * h; c.moveTo(0, y); c.bezierCurveTo(w * 0.3, y + 6, w * 0.7, y - 6, w, y + 2); c.stroke(); }
    }],
    stone: [256, 256, function (c, w, h) {
      c.fillStyle = '#ebe7dd'; c.fillRect(0, 0, w, h);
      speckle(c, w, h, 2200, 0.16);
      for (var i = 0; i < 6; i++) { c.strokeStyle = 'rgba(150,140,125,.12)'; c.lineWidth = 2; c.beginPath(); c.moveTo(rnd() * w, 0); c.bezierCurveTo(rnd() * w, h * 0.3, rnd() * w, h * 0.6, rnd() * w, h); c.stroke(); }
    }],
    oven: [400, 600, function (c, w, h) {
      var g = c.createLinearGradient(0, 0, w, 0);
      g.addColorStop(0, '#aeb4bb'); g.addColorStop(0.5, '#d9dde1'); g.addColorStop(1, '#aab0b7');
      c.fillStyle = g; c.fillRect(0, 0, w, h);
      for (var i = 0; i < 160; i++) { c.fillStyle = 'rgba(255,255,255,' + 0.05 * rnd() + ')'; c.fillRect(0, rnd() * h, w, 1); }
      c.fillStyle = '#25282e'; rr(c, 22, 20, w - 44, 88, 10); c.fill();
      for (var k = 0; k < 4; k++) {
        var cx = 70 + k * 87; c.fillStyle = '#0f1013'; c.beginPath(); c.arc(cx, 64, 28, 0, 7); c.fill();
        c.fillStyle = '#4b4f58'; c.beginPath(); c.arc(cx, 64, 22, 0, 7); c.fill();
        c.strokeStyle = '#fff'; c.lineWidth = 3; c.beginPath(); c.moveTo(cx, 64); c.lineTo(cx + 6, 46); c.stroke();
      }
      c.strokeStyle = 'rgba(0,0,0,.35)'; c.lineWidth = 3; rr(c, 22, 140, w - 44, h - 190, 12); c.stroke();
      var gl = c.createLinearGradient(0, 190, w, 520); gl.addColorStop(0, '#2b3038'); gl.addColorStop(0.5, '#101216'); gl.addColorStop(1, '#262a31');
      c.fillStyle = gl; rr(c, 52, 200, w - 104, h - 300, 16); c.fill();
      c.fillStyle = 'rgba(255,255,255,.07)'; c.beginPath(); c.moveTo(80, 210); c.lineTo(170, 210); c.lineTo(90, 480); c.lineTo(70, 480); c.fill();
      c.fillStyle = 'rgba(0,0,0,.25)'; c.fillRect(22, h - 40, w - 44, 4);
    }],
    sky: [512, 512, function (c, w, h) {
      var g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#79c4f2'); g.addColorStop(0.7, '#d4efff'); g.addColorStop(1, '#fff3d6');
      c.fillStyle = g; c.fillRect(0, 0, w, h);
      var sun = c.createRadialGradient(380, 130, 5, 380, 130, 140); sun.addColorStop(0, 'rgba(255,250,210,1)'); sun.addColorStop(1, 'rgba(255,250,210,0)');
      c.fillStyle = sun; c.fillRect(0, 0, w, h);
      c.fillStyle = 'rgba(255,255,255,.9)';
      [[120, 120, 60], [190, 110, 44], [90, 150, 40], [330, 220, 50], [390, 205, 36]].forEach(function (p) { c.beginPath(); c.ellipse(p[0], p[1], p[2], p[2] * 0.5, 0, 0, 7); c.fill(); });
      c.fillStyle = '#9fcf8c'; c.beginPath(); c.moveTo(0, 360); c.bezierCurveTo(120, 300, 240, 340, 330, 310); c.bezierCurveTo(420, 290, 480, 330, 512, 320); c.lineTo(512, h); c.lineTo(0, h); c.fill();
      c.fillStyle = '#6fae62'; c.beginPath(); c.moveTo(0, 420); c.bezierCurveTo(140, 380, 300, 440, 512, 390); c.lineTo(512, h); c.lineTo(0, h); c.fill();
      c.fillStyle = '#3f7d46';
      [[60, 400], [150, 415], [440, 405], [330, 430]].forEach(function (p) { c.beginPath(); c.arc(p[0], p[1] - 24, 28, 0, 7); c.fill(); c.fillStyle = '#6b4a2b'; c.fillRect(p[0] - 4, p[1] - 6, 8, 34); c.fillStyle = '#3f7d46'; });
    }],
    cardboard: [256, 256, function (c, w, h) { // kardus: coklat muda, garis bergelombang, selotip
      c.fillStyle = '#c4935c'; c.fillRect(0, 0, w, h);
      for (var i = 0; i < h; i += 6) { c.fillStyle = 'rgba(90,50,15,' + (0.06 + 0.06 * (i % 12 ? 1 : 0)) + ')'; c.fillRect(0, i, w, 2); }
      speckle(c, w, h, 900, 0.1);
      c.fillStyle = 'rgba(235,215,170,.8)'; c.fillRect(0, 100, w, 34);
      c.fillStyle = 'rgba(60,35,10,.55)'; c.font = '700 26px "Segoe UI", Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText('\u2191  \u2191', w / 2, 200);
    }],
    paper: [256, 256, function (c, w, h) { // kertas remuk: putih kusam dengan lipatan
      c.fillStyle = '#e9e4d6'; c.fillRect(0, 0, w, h);
      for (var i = 0; i < 90; i++) { c.strokeStyle = 'rgba(70,60,45,' + (0.08 + 0.2 * rnd()) + ')'; c.lineWidth = 1 + rnd() * 2;
        c.beginPath(); c.moveTo(rnd() * w, rnd() * h); c.lineTo(rnd() * w, rnd() * h); c.stroke(); }
    }],
    rug: [512, 320, function (c, w, h) {
      c.fillStyle = '#b6483a'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#f2e4c4'; c.fillRect(14, 14, w - 28, h - 28);
      c.fillStyle = '#3d8f8a'; c.fillRect(30, 30, w - 60, h - 60);
      c.fillStyle = '#e8b04a'; c.fillRect(46, 46, w - 92, h - 92);
      c.fillStyle = '#b6483a';
      for (var i = 0; i < 9; i++) { c.save(); c.translate(70 + i * 46, h / 2); c.rotate(Math.PI / 4); c.fillRect(-14, -14, 28, 28); c.restore(); }
      c.fillStyle = '#f2e4c4'; for (var j = 0; j < 9; j++) { c.beginPath(); c.arc(70 + j * 46, h / 2, 6, 0, 7); c.fill(); }
      speckle(c, w, h, 1500, 0.07);
    }],
    poster: [512, 340, function (c, w, h) {
      c.fillStyle = '#fbf6e8'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#cc1230'; c.fillRect(0, 0, w, 70);
      c.fillStyle = '#fff'; c.font = '800 44px "Segoe UI", Roboto, Arial, sans-serif'; c.textBaseline = 'middle'; c.textAlign = 'center';
      c.fillText('SIAGA API', w / 2, 36);
      flame(c, 120, 190, 70, '#f08a24'); flame(c, 120, 205, 38, '#ffd23f');
      c.fillStyle = '#2b2b30'; c.textAlign = 'left'; c.font = '700 29px "Segoe UI", Roboto, Arial, sans-serif';
      c.fillText('1. Tarik pin', 215, 125); c.fillText('2. Bidik pangkal api', 215, 177); c.fillText('3. Tekan tuas', 215, 229); c.fillText('4. Sapukan', 215, 281);
    }],
    sign: [256, 256, function (c, w, h) {
      c.fillStyle = '#cc1230'; rr(c, 0, 0, w, h, 24); c.fill();
      c.strokeStyle = '#fff'; c.lineWidth = 8; rr(c, 14, 14, w - 28, h - 28, 14); c.stroke();
      // siluet tabung pemadam
      c.fillStyle = '#fff'; rr(c, 100, 76, 56, 82, 22); c.fill();
      c.fillRect(120, 58, 16, 22); c.fillRect(104, 52, 50, 10);
      c.strokeStyle = '#fff'; c.lineWidth = 8; c.beginPath(); c.moveTo(134, 66); c.bezierCurveTo(176, 64, 178, 94, 186, 104); c.stroke();
      c.fillStyle = '#fff'; c.beginPath(); c.moveTo(178, 100); c.lineTo(198, 104); c.lineTo(184, 120); c.fill();
      c.fillStyle = '#fff'; c.font = '800 62px "Segoe UI", Roboto, Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText('APAR', w / 2, 200);
    }],
    label: [256, 256, function (c, w, h) {
      c.fillStyle = '#f7f3ea'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#1c1c1f'; c.fillRect(0, 0, w, 36); c.fillRect(0, h - 26, w, 26);
      flame(c, w / 2, 112, 40, '#cc1230'); flame(c, w / 2, 126, 20, '#f2a431');
      c.fillStyle = '#1c1c1f'; c.font = '800 58px "Segoe UI", Roboto, Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText('APAR', w / 2, 190);
    }],
    gauge: [128, 128, function (c, w, h) {
      c.fillStyle = '#f8f8f4'; c.beginPath(); c.arc(64, 64, 62, 0, 7); c.fill();
      c.lineWidth = 14; c.strokeStyle = '#d33a2a'; c.beginPath(); c.arc(64, 64, 44, Math.PI * 0.75, Math.PI * 1.0); c.stroke();
      c.strokeStyle = '#2fa24c'; c.beginPath(); c.arc(64, 64, 44, Math.PI * 1.0, Math.PI * 1.85); c.stroke();
      c.strokeStyle = '#d33a2a'; c.beginPath(); c.arc(64, 64, 44, Math.PI * 1.85, Math.PI * 2.25); c.stroke();
      c.strokeStyle = '#111'; c.lineWidth = 5; c.beginPath(); c.moveTo(64, 64); c.lineTo(64 + 38 * Math.cos(-1.1), 64 + 38 * Math.sin(-1.1)); c.stroke();
      c.fillStyle = '#111'; c.beginPath(); c.arc(64, 64, 7, 0, 7); c.fill();
    }]
  };

  var texCache = {};
  // Ambil tekstur (dibuat sekali lalu disimpan)
  function getTexture(kind, tint) {
    var key = kind + '|' + (tint || '');
    if (texCache[key]) return texCache[key];
    var def = TEXTURES[kind];
    if (!def) return null;
    var cv = document.createElement('canvas'); cv.width = def[0]; cv.height = def[1];
    seed = 12345; def[2](cv.getContext('2d'), def[0], def[1], tint);
    var t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    texCache[key] = t;
    return t;
  }

  // Komponen tex: pasang tekstur prosedural ke material sebuah entity.
  AFRAME.registerComponent('tex', {
    schema: { kind: { type: 'string' }, tint: { type: 'string', default: '' }, repeat: { type: 'vec2', default: { x: 1, y: 1 } } },
    // Pasang tekstur begitu mesh tersedia
    init: function () {
      var self = this;
      this.apply = function () {
        var mesh = self.el.getObject3D('mesh');
        if (!mesh || !mesh.material) return;
        var base = getTexture(self.data.kind, self.data.tint);
        if (!base) return;
        var t = base.clone(); t.needsUpdate = true; // clone: tiap entity boleh punya repeat sendiri
        t.repeat.set(self.data.repeat.x, self.data.repeat.y);
        mesh.material.map = t; mesh.material.needsUpdate = true;
      };
      this.el.addEventListener('object3dset', function (e) { if (e.detail.type === 'mesh') self.apply(); });
      this.apply();
    }
  });

  // Komponen tube: selang dari kurva Catmull-Rom.
  AFRAME.registerComponent('tube', {
    schema: { points: { type: 'string' }, radius: { default: 0.01 }, color: { default: '#111' } },
    // Bentuk selang dari titik-titik kurva
    init: function () {
      var pts = this.data.points.split(',').map(function (s) { var a = s.trim().split(/\s+/).map(Number); return new THREE.Vector3(a[0], a[1], a[2]); });
      var curve = new THREE.CatmullRomCurve3(pts);
      var geo = new THREE.TubeGeometry(curve, 14, this.data.radius, 8, false);
      var mat = new THREE.MeshStandardMaterial({ color: this.data.color, roughness: 0.5, metalness: 0.2 });
      this.el.setObject3D('mesh', new THREE.Mesh(geo, mat));
    }
  });

  AparLib.rr = rr;
})();
