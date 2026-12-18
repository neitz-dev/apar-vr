/* Logika permainan: konstanta dunia, gerak WASD (room-walk) dan komponen utama `apar-game`. */
(function () {
  'use strict';
  var THREE = AFRAME.THREE, Lib = window.AparLib, clamp = Lib.clamp, lerp = Lib.lerp, rr = Lib.rr, Particles = Lib.Particles;

  // ---------------------------------------------------------------- Konstanta dunia
  var FIRE_BASE = { x: -0.68, y: 1.1, z: -1.3 };        // pangkal api (di dalam kardus di atas meja)
  var EXT_WALL = { x: 1.71, y: 0.45, z: -0.85, rotY: Math.PI / 2 }; // APAR di braket dinding kanan
  var HUD = { x: -0.55, y: 2.22, z: -1.0, w: 2.2, h: 0.66 };        // panel petunjuk
  var PANEL_PX = { w: 1536, h: 461 };
  var BTN_PX = { x: 508, y: 196, w: 520, h: 112 };                  // tombol "Main lagi" di kanvas panel
  var ROOM = { x0: -2.2, x1: 1.8, z0: -1.6, z1: 2.6 };

  var RATE_BASE = 1 / 6;      // api berkurang 1/6 per detik bila kena pangkal -> padam ~6 detik
  var RATE_REGROW = 0.05;     // api membesar lagi selama pangkalnya tidak kena semprotan
  var MISS_DELAY = 0.3;       // meleset selama ini (detik) -> peringatan muncul
  var R_BASE = 0.24;          // radius bidikan yang dihitung "pangkal api" (m)
  var R_TIP = 0.2;            // radius bidikan yang dihitung "ujung api" (m)
  var SPRAY_SPEED = 7.5;

  // ================================================================ 3. JALAN DI DALAM DAPUR
  AFRAME.registerComponent('room-walk', {
    // Mulai mendengarkan tombol keyboard
    init: function () {
      var keys = this.keys = {};
      this.dir = new THREE.Vector3();
      window.addEventListener('keydown', function (e) { keys[e.code] = true; });
      window.addEventListener('keyup', function (e) { keys[e.code] = false; });
      window.addEventListener('blur', function () { for (var k in keys) keys[k] = false; });
    },
    // Tiap frame: geser rig sesuai tombol WASD, dibatasi dinding dan meja
    tick: function (time, delta) {
      var sc = this.el.sceneEl;
      if (sc.is('vr-mode')) return;                       // di VR pemain jalan sendiri
      var k = this.keys;
      var f = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0);
      var s = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0);
      if (!f && !s) return;
      var cam = this.el.querySelector('[camera]');
      if (!cam) return;
      var c3 = cam.getObject3D('camera'); if (!c3) return;
      var d = this.dir; c3.getWorldDirection(d); d.y = 0; // arah pandang kamera, datar
      if (d.lengthSq() < 1e-4) return; d.normalize();
      var dt = Math.min(delta / 1000, 0.05), sp = 1.8 * dt;
      var len = Math.sqrt(f * f + s * s);
      var mx = (d.x * f + (-d.z) * s) / len * sp, mz = (d.z * f + d.x * s) / len * sp;
      var p = this.el.object3D.position;
      // batas ruangan (jarak aman dari dinding) dan meja dapur di sisi belakang
      p.x = clamp(p.x + mx, ROOM.x0 + 0.4, ROOM.x1 - 0.4);
      p.z = clamp(p.z + mz, -0.55, ROOM.z1 - 0.4);
    }
  });

  // ================================================================ 5. PERMAINAN
  var UI_FONT = '"Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

  // Teks petunjuk menurut perangkat masukan yang sedang dipakai
  var TEXT = {
    desktop: { s1: 'Klik APAR di dinding kanan, atau tekan E', s2: 'Bidik bagian bawah api, bukan ujungnya', s3: 'Tahan klik kiri atau tombol Spasi' },
    touch: { s1: 'Ketuk tombol Ambil di layar', s2: 'Putar layar, bidik bagian bawah api', s3: 'Tahan tombol Semprot di layar' },
    vr: { s1: 'Tunjuk APAR, tekan trigger', s2: 'Arahkan nozzle ke bagian bawah api', s3: 'Tahan trigger untuk menyemprot' },
    gaze: { s1: 'Lihat ke APAR, lalu sentuh layar', s2: 'Tatap bagian bawah api, bukan ujungnya', s3: 'Tahan sentuhan layar' }
  };
  var STEPS = ['Ambil APAR', 'Arahkan ke pangkal api', 'Tahan untuk menyemprot'];
  var CHIPS = ['Ambil', 'Bidik', 'Semprot'];
  var BAR_PX = { x: 330, y: 372, w: 1146, h: 48 };                 // bingkai bar kekuatan api di kanvas panel

  AFRAME.registerComponent('apar-game', {
    // Menunggu scene siap lalu menjalankan setup()
    init: function () {
      var self = this, sc = this.el;
      this.ready = false;
      sc.addEventListener('loaded', function () { self.setup(); });
      if (sc.hasLoaded) this.setup();
    },

    // ------------------------------------------------------------ persiapan
    setup: function () {
      if (this.ready) return; this.ready = true;
      var self = this, sc = this.el, $ = function (id) { return document.getElementById(id); };
      this.scene3 = sc.object3D;
      this.rig = $('rig'); this.cam = $('cam'); this.ext = $('ext'); this.nozzle = $('nozzle');
      this.camObj = this.cam.getObject3D('camera');
      this.fireLight = $('fireLight');
      this.reticle = $('reticle'); this.target = $('target'); this.gazeDot = $('gazeDot');
      this.arrow = $('pickArrow'); this.panelEl = $('panel'); this.hintEl = $('hint'); this.barFill = $('barFill'); this.hud = $('hud'); this.hudScale = 1;
      this.actBtn = $('actBtn'); this.againBtn = $('againBtn'); this.toast = $('toast'); this.keysHelp = $('keys'); this.sr = $('srStatus');
      this.canvas = sc.canvas;

      // keadaan permainan
      this.phase = 'pickup';      // pickup -> extinguish -> done
      this.fire = 1;              // kekuatan api 0..1
      this.held = false;
      this.heldBy = null;         // XRInputSource yang memegang (null = kepala / layar datar)
      this.aimBase = false; this.aimTip = false;
      this.missT = 0; this.miss = false; this.hover = false;
      this.sprayMouse = false; this.sprayKey = false; this.sprayBtn = false; this.sprayXR = null;
      this.spraying = false;
      this.emitFlame = 0; this.emitCore = 0; this.emitSmoke = 0; this.emitSpray = 0; this.emitMist = 0;
      this.pointerType = (window.matchMedia && matchMedia('(pointer: coarse)').matches) ? 'touch' : 'mouse';
      this.anim = null;
      this.holder = 'wall';
      this.panelKey = -1; this.uiKey = -1; this.toastOn = false;

      // vektor sementara (dipakai ulang supaya tidak membuat objek baru tiap frame)
      this.tv = new THREE.Vector3(); this.tv2 = new THREE.Vector3(); this.tq = new THREE.Quaternion(); this.tq2 = new THREE.Quaternion();
      this.nozPos = new THREE.Vector3(); this.nozDir = new THREE.Vector3();
      this.aimO = new THREE.Vector3(); this.aimD = new THREE.Vector3();
      this.ptrO = new THREE.Vector3(); this.ptrD = new THREE.Vector3();
      this.fromP = new THREE.Vector3(); this.fromQ = new THREE.Quaternion();
      this.wallQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), EXT_WALL.rotY);
      this.aimDist = 3;

      // bar kekuatan api (mesh terpisah, hanya diubah skalanya) dan tombol "Main lagi" di dunia
      var bw = (BAR_PX.w - 8) / PANEL_PX.w * HUD.w, bh = (BAR_PX.h - 8) / PANEL_PX.h * HUD.h;
      this.barW = bw; this.barCx = ((BAR_PX.x + BAR_PX.w / 2) / PANEL_PX.w - 0.5) * HUD.w;
      this.barFill.setAttribute('geometry', { primitive: 'plane', width: bw, height: bh });
      this.barFill.setAttribute('position', { x: this.barCx, y: (0.5 - (BAR_PX.y + BAR_PX.h / 2) / PANEL_PX.h) * HUD.h, z: 0.004 });
      this.btnUlang = $('btnUlang');
      this.btnUlang.setAttribute('position', { x: ((BTN_PX.x + BTN_PX.w / 2) / PANEL_PX.w - 0.5) * HUD.w, y: (0.5 - (BTN_PX.y + BTN_PX.h / 2) / PANEL_PX.h) * HUD.h, z: 0.01 });
      this.btnUlang.setAttribute('geometry', { primitive: 'plane', width: BTN_PX.w / PANEL_PX.w * HUD.w, height: BTN_PX.h / PANEL_PX.h * HUD.h });
      this.charEls = Array.prototype.slice.call(document.querySelectorAll('.card, .paper')); this.charShown = -1;
      this.buildEffects();
      this.buildRayLines();
      this.buildPanelTextures();
      this.tintReticle();
      this.bindInput();
      this.refreshUI(true);
      sc.addEventListener('enter-vr', function () { self.onEnterVR(); });
      sc.addEventListener('exit-vr', function () { self.onExitVR(); });

      window.APAR = {
        getState: function () { return self.getState(); },
        reset: function () { self.reset(); },
        getFireBase: function () { return { x: FIRE_BASE.x, y: FIRE_BASE.y, z: FIRE_BASE.z }; }
      };
    },

    // Status untuk pengujian (hanya baca)
    getState: function () {
      return { phase: this.phase, fire: this.fire, spraying: this.spraying, held: this.held,
        hitBase: this.held && this.phase === 'extinguish' && this.aimBase, mode: this.mode() };
    },

    // ------------------------------------------------------------ mode masukan
    inXR: function () { return this.el.is('vr-mode') && !!this.el.xrSession; },
    // Mode masukan saat ini: desktop, touch, vr (controller) atau gaze (Cardboard)
    mode: function () {
      if (this.inXR()) {
        var src = this.el.xrSession.inputSources, i;
        for (i = 0; i < src.length; i++) if (src[i].targetRayMode === 'tracked-pointer') return 'vr';
        for (i = 0; i < src.length; i++) if (src[i].targetRayMode === 'gaze') return 'gaze';
        return /OculusBrowser|Quest|Pico|Wolvic|VR/i.test(navigator.userAgent) ? 'vr' : 'gaze';
      }
      return this.pointerType === 'touch' ? 'touch' : 'desktop';
    },

    // ------------------------------------------------------------ efek: api, asap, semprotan
    buildEffects: function () {
      var s = this.scene3;
      this.smoke = new Particles(s, 14, { c0: [0.2, 0.2, 0.22], c1: [0.5, 0.5, 0.52], sway: 0.12, order: 2 });
      this.flameOuter = new Particles(s, 30, { c0: [1.0, 0.72, 0.14], c1: [0.9, 0.14, 0.02], sway: 0.3, fade2: true, order: 3 });
      this.flameCore = new Particles(s, 12, { c0: [1.0, 0.95, 0.65], c1: [1.0, 0.5, 0.1], additive: true, sway: 0.08, order: 4 });
      this.sprayPs = new Particles(s, 90, { c0: [0.96, 0.98, 1], c1: [0.78, 0.9, 1], grav: -1.8, order: 5, ramp: 40, solid: true });
    },
    // garis bidik controller (hanya tampil saat perlu menunjuk) + titik ujung
    buildRayLines: function () {
      var geo = new THREE.BoxGeometry(0.005, 0.005, 1); geo.translate(0, 0, -0.5);
      this.rays = [];
      for (var i = 0; i < 2; i++) {
        var mat = new THREE.MeshBasicMaterial({ color: 0x7fe7ff, transparent: true, opacity: 0.85, depthTest: false });
        var m = new THREE.Mesh(geo, mat); m.visible = false; m.frustumCulled = false; m.renderOrder = 20;
        this.rig.object3D.add(m); this.rays.push(m);
      }
    },

    // ------------------------------------------------------------ panel petunjuk (kanvas)
    buildPanelTextures: function () {
      var cv = this.panelCanvas = document.createElement('canvas'); cv.width = PANEL_PX.w; cv.height = PANEL_PX.h;
      this.panelTex = new THREE.CanvasTexture(cv); this.panelTex.colorSpace = THREE.SRGBColorSpace; this.panelTex.anisotropy = 8;
      var hc = this.hintCanvas = document.createElement('canvas'); hc.width = 1100; hc.height = 170;
      var g = hc.getContext('2d');
      g.fillStyle = '#ffd23f'; rr(g, 4, 4, 1092, 162, 80); g.fill();
      g.strokeStyle = '#7a3b00'; g.lineWidth = 8; rr(g, 4, 4, 1092, 162, 80); g.stroke();
      g.fillStyle = '#3a2000'; g.font = '800 84px ' + UI_FONT; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('Arahkan ke pangkal api!', 550, 90);
      this.hintTex = new THREE.CanvasTexture(hc); this.hintTex.colorSpace = THREE.SRGBColorSpace; this.hintTex.anisotropy = 8;
      var self = this;
      function bind(el, tex) {
        var set = function () { var m = el.getObject3D('mesh'); if (m) { m.material.map = tex; m.material.needsUpdate = true; m.renderOrder = 0; } };
        if (el.getObject3D('mesh')) set(); else el.addEventListener('object3dset', set);
      }
      bind(this.panelEl, this.panelTex); bind(this.hintEl, this.hintTex);
      this.drawPanel();
    },

    // Menggambar seluruh isi panel petunjuk ke kanvas (dipanggil hanya saat status berubah)
    drawPanel: function () {
      var c = this.panelCanvas.getContext('2d'), W = PANEL_PX.w, H = PANEL_PX.h, m = this.mode(), tx = TEXT[m];
      var done = this.phase === 'done', miss = this.miss, active = this.phase === 'pickup' ? 0 : (this.spraying && !miss ? 2 : 1);
      var title = miss ? 'Belum kena pangkal api!' : STEPS[active], sub = miss ? 'Arahkan ke kardus yang terbakar' : tx['s' + (active + 1)];
      var fit = function (str, x, y, maxW) { // tulis teks; kecilkan bila terlalu lebar
        var f = c.font, w = c.measureText(str).width;
        if (w > maxW) c.font = f.replace(/\d+px/, Math.floor((parseInt(f.match(/\d+px/)[0], 10)) * maxW / w) + 'px');
        c.fillText(str, x, y); c.font = f;
      };
      c.clearRect(0, 0, W, H);
      c.fillStyle = 'rgba(22,26,36,.95)'; rr(c, 4, 4, W - 8, H - 8, 44); c.fill();
      c.lineWidth = 7; c.strokeStyle = done ? '#58d68d' : (miss ? '#ff5a4a' : '#ffb347'); rr(c, 4, 4, W - 8, H - 8, 44); c.stroke();
      c.textBaseline = 'middle'; c.textAlign = 'center';
      if (!done) {
        for (var i = 0; i < 3; i++) { // tiga langkah sebagai lencana kecil
          var on = i === active, past = i < active || (i === 0 && this.phase !== 'pickup'), x = 36 + i * 497;
          c.fillStyle = on ? (miss ? '#ff7a66' : '#ffb347') : (past ? 'rgba(88,214,141,.28)' : 'rgba(255,255,255,.1)'); rr(c, x, 24, 470, 70, 35); c.fill();
          c.fillStyle = on ? '#1a1d27' : (past ? '#7ee8a8' : 'rgba(255,255,255,.55)'); c.font = '800 46px ' + UI_FONT;
          c.fillText((past ? '\u2713 ' : (i + 1) + '  ') + CHIPS[i], x + 235, 60);
        }
        c.fillStyle = '#ffffff'; c.font = '800 98px ' + UI_FONT; fit(title, W / 2, 168, W - 80);
        c.fillStyle = '#ffd9a0'; c.font = '600 70px ' + UI_FONT; fit(sub, W / 2, 266, W - 80);
      } else {
        c.fillStyle = '#58d68d'; c.font = '800 104px ' + UI_FONT; c.fillText('Berhasil! Api padam', W / 2, 92);
        var b = BTN_PX;
        c.fillStyle = this.hover ? '#ffc766' : '#f5a623'; rr(c, b.x, b.y, b.w, b.h, 56); c.fill();
        c.strokeStyle = this.hover ? '#fff' : '#a35f00'; c.lineWidth = 7; rr(c, b.x, b.y, b.w, b.h, 56); c.stroke();
        c.fillStyle = '#2b1a05'; c.font = '800 70px ' + UI_FONT; c.fillText('Main lagi', W / 2, b.y + b.h / 2 + 3);
      }
      // bar kekuatan api: hanya bingkainya di sini, isinya mesh terpisah (tidak perlu menggambar ulang tiap frame)
      c.textAlign = 'left'; c.fillStyle = 'rgba(255,255,255,.9)'; c.font = '700 40px ' + UI_FONT;
      c.fillText('Kekuatan api', 44, BAR_PX.y + BAR_PX.h / 2 + 2);
      c.fillStyle = '#0b0d13'; rr(c, BAR_PX.x, BAR_PX.y, BAR_PX.w, BAR_PX.h, 24); c.fill();
      c.strokeStyle = 'rgba(255,255,255,.4)'; c.lineWidth = 4; rr(c, BAR_PX.x, BAR_PX.y, BAR_PX.w, BAR_PX.h, 24); c.stroke();
      this.panelTex.needsUpdate = true;
      this.sr.textContent = done ? 'Berhasil! Api padam' : title + '. ' + sub;
    },

    // Panel dan tombol hanya diperbarui bila statusnya berubah (tidak dikerjakan tiap frame)
    refreshUI: function (force) {
      var m = this.mode(), xr = this.inXR(), modeIdx = m === 'desktop' ? 0 : (m === 'touch' ? 1 : (m === 'vr' ? 2 : 3));
      var phaseIdx = this.phase === 'pickup' ? 0 : (this.phase === 'extinguish' ? 1 : 2);
      var k1 = modeIdx + phaseIdx * 4 + (this.spraying ? 12 : 0) + (this.hover && phaseIdx === 2 ? 24 : 0) + (this.miss ? 384 : 0);
      if (force || k1 !== this.panelKey) { this.panelKey = k1; this.drawPanel(); }
      var k2 = k1 + (xr ? 48 : 0) + (this.held ? 96 : 0) + (this.sprayBtn ? 192 : 0);
      if (!force && k2 === this.uiKey) return;
      this.uiKey = k2;
      var flat = !xr, touch = flat && m === 'touch';
      this.actBtn.style.display = touch && this.phase !== 'done' ? 'block' : 'none';
      this.actBtn.textContent = this.phase === 'pickup' ? 'Ambil' : 'Semprot';
      this.actBtn.className = 'hud-btn' + (this.phase === 'extinguish' ? ' spray' : '') + (this.sprayBtn ? ' on' : '');
      this.againBtn.style.display = flat && this.phase === 'done' ? 'block' : 'none';
      this.keysHelp.style.display = flat && m === 'desktop' ? 'block' : 'none';
      this.reticle.object3D.visible = flat && this.held && this.phase === 'extinguish';
      this.arrow.object3D.visible = this.phase === 'pickup';
    },

    // Siapkan material bidikan (render di atas segalanya)
    tintReticle: function () {
      var mesh = this.reticle.getObject3D('mesh');
      if (!mesh) { var self = this; this.reticle.addEventListener('object3dset', function () { self.tintReticle(); }, { once: true }); return; }
      mesh.renderOrder = 998;
      var d = this.gazeDot.getObject3D('mesh'); if (d) d.renderOrder = 998;
      this.reticleMat = mesh.material;
    },

    // ------------------------------------------------------------ masukan: mouse, sentuh, keyboard, XR
    bindInput: function () {
      var self = this, cv = this.canvas;
      // cegah menu konteks / seleksi teks saat menahan
      window.addEventListener('contextmenu', function (e) { e.preventDefault(); });
      document.addEventListener('selectstart', function (e) { e.preventDefault(); });

      // seret satu jari di layar = menoleh (kita tangani sendiri supaya tetap jalan saat jari lain menahan tombol)
      var look = { id: -1, x: 0, y: 0 };
      cv.addEventListener('pointerdown', function (e) {
        self.pointerType = e.pointerType === 'touch' ? 'touch' : 'mouse';
        self.refreshUI();
        if (e.pointerType !== 'touch' && e.button === 2) { // klik kanan + seret: menoleh tanpa menyemprot
          look.id = e.pointerId; look.x = e.clientX; look.y = e.clientY;
          try { cv.setPointerCapture(e.pointerId); } catch (x) {}
          return;
        }
        self.rayFromScreen(e.clientX, e.clientY);
        if (self.phase === 'done') { if (self.hitButton(self.ptrO, self.ptrD)) self.reset(); return; }
        if (self.phase === 'pickup') { if (self.hitExt(self.ptrO, self.ptrD)) { self.pickUp(null); return; } }
        if (e.pointerType === 'touch') {
          if (look.id < 0) { look.id = e.pointerId; look.x = e.clientX; look.y = e.clientY; }
        } else if (e.button === 0 && self.held && self.phase === 'extinguish') {
          self.sprayMouse = true;
        }
      });
      cv.addEventListener('pointermove', function (e) {
        if (e.pointerId === look.id) {
          var lc = self.cam.components['look-controls'];
          if (lc) {
            var k = e.pointerType === 'touch' ? 2.4 / cv.clientHeight : 0.0022;
            lc.yawObject.rotation.y += (e.clientX - look.x) * k;
            lc.pitchObject.rotation.x = clamp(lc.pitchObject.rotation.x + (e.clientY - look.y) * k, -1.45, 1.45);
          }
          look.x = e.clientX; look.y = e.clientY;
        } else if (e.pointerType !== 'touch') {
          self.pointerType = 'mouse';
          self.rayFromScreen(e.clientX, e.clientY);
          var h = (self.phase === 'pickup' && self.hitExt(self.ptrO, self.ptrD)) || (self.phase === 'done' && self.hitButton(self.ptrO, self.ptrD));
          if (h !== self.hover) { self.hover = h; cv.style.cursor = h ? 'pointer' : ''; self.refreshUI(); }
        }
      });
      var up = function (e) {
        if (e.pointerId === look.id) look.id = -1;
        if (e.pointerType !== 'touch' && e.button === 0) self.sprayMouse = false;
      };
      cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
      window.addEventListener('pointerup', function (e) { if (e.pointerType !== 'touch' && e.button === 0) self.sprayMouse = false; });
      window.addEventListener('blur', function () { self.sprayMouse = self.sprayKey = self.sprayBtn = false; });

      // keyboard
      window.addEventListener('keydown', function (e) {
        if (e.code === 'Space') { e.preventDefault(); if (!e.repeat && self.held && self.phase === 'extinguish') self.sprayKey = true; }
        else if (e.code === 'KeyE' && !e.repeat) { if (self.phase === 'pickup') { self.pointerType = (self.pointerType === 'touch' ? 'touch' : 'mouse'); self.pickUp(null); } }
        else if (e.code === 'KeyR' && !e.repeat) { if (self.phase === 'done') self.reset(); }
      });
      window.addEventListener('keyup', function (e) { if (e.code === 'Space') self.sprayKey = false; });

      // tombol layar (HP)
      var act = this.actBtn;
      act.addEventListener('pointerdown', function (e) {
        e.preventDefault(); self.pointerType = 'touch';
        if (self.phase === 'pickup') self.pickUp(null);
        else if (self.phase === 'extinguish' && self.held) { self.sprayBtn = true; try { act.setPointerCapture(e.pointerId); } catch (x) {} }
        self.refreshUI();
      });
      var actUp = function () { self.sprayBtn = false; self.refreshUI(); };
      act.addEventListener('pointerup', actUp); act.addEventListener('pointercancel', actUp); act.addEventListener('lostpointercapture', actUp);
      act.addEventListener('contextmenu', function (e) { e.preventDefault(); });
      this.againBtn.addEventListener('click', function (e) { e.preventDefault(); self.reset(); });
    },

    // sinar dari titik layar -> ptrO / ptrD (dunia)
    rayFromScreen: function (cx, cy) {
      var r = this.canvas.getBoundingClientRect();
      var nx = ((cx - r.left) / r.width) * 2 - 1, ny = -((cy - r.top) / r.height) * 2 + 1;
      var cam = this.camObj;
      cam.updateMatrixWorld(true);
      this.ptrO.setFromMatrixPosition(cam.matrixWorld);
      this.ptrD.set(nx, ny, 0.5).unproject(cam).sub(this.ptrO).normalize();
      return this.ptrD;
    },

    // ------------------------------------------------------------ XR
    onEnterVR: function () {
      var self = this, ses = this.el.xrSession;
      if (!ses) return;
      this.xrBound = ses;
      this.sprayMouse = this.sprayKey = this.sprayBtn = false;
      ses.addEventListener('selectstart', function (e) { self.onXRSelectStart(e); });
      ses.addEventListener('selectend', function (e) { self.onXRSelectEnd(e); });
      ses.addEventListener('end', function () { self.sprayXR = null; });
      // headset dilepas atau menu sistem dibuka: berhenti menyemprot
      ses.addEventListener('visibilitychange', function () { if (ses.visibilityState !== 'visible') self.sprayXR = null; });
      // controller mati / terputus saat trigger masih ditekan
      ses.addEventListener('inputsourceschange', function (e) { if (e.removed && Array.prototype.indexOf.call(e.removed, self.sprayXR) >= 0 && self.sprayXR.targetRayMode !== 'gaze') self.sprayXR = null; });
      this.refreshUI(true);
    },
    // Keluar VR: hentikan semprotan dan sembunyikan penunjuk
    onExitVR: function () {
      this.sprayXR = null; this.heldBy = null;
      this.rays[0].visible = this.rays[1].visible = false;
      this.gazeDot.object3D.visible = false;
      this.refreshUI(true);
    },
    // Ruang acuan XR (untuk membaca pose dari frame)
    refSpace: function () { return this.el.renderer.xr.getReferenceSpace(); },

    // sinar penunjuk dari sebuah input source XR -> keluaran o, d (dunia). true bila ada pose.
    xrRay: function (src, frame, o, d) {
      var rs = this.refSpace(); if (!frame || !rs) return false;
      var pose = frame.getPose(src.targetRaySpace, rs);
      if (!pose) return false;
      var p = pose.transform.position, q = pose.transform.orientation;
      this.rig.object3D.updateMatrixWorld(true);
      o.set(p.x, p.y, p.z).applyMatrix4(this.rig.object3D.matrixWorld);
      this.tq.set(q.x, q.y, q.z, q.w);
      this.rig.object3D.getWorldQuaternion(this.tq2); this.tq.premultiply(this.tq2);
      d.set(0, 0, -1).applyQuaternion(this.tq);
      return true;
    },

    // Trigger / sentuhan ditekan di sesi XR: ambil APAR, tekan tombol, atau mulai menyemprot
    onXRSelectStart: function (e) {
      var src = e.inputSource;
      if (!this.xrRay(src, e.frame, this.ptrO, this.ptrD)) return;
      if (this.phase === 'done') { if (this.hitButton(this.ptrO, this.ptrD)) this.reset(); return; }
      if (this.phase === 'pickup') { if (this.hitExt(this.ptrO, this.ptrD)) this.pickUp(src); return; }
      if (this.phase === 'extinguish' && this.held) {
        // trigger tangan lain memindahkan APAR ke tangan itu (kecuali tangan pertama sedang menyemprot)
        if (this.sprayXR && this.sprayXR !== src) return;
        if (src.targetRayMode === 'tracked-pointer' && this.heldBy !== src) { this.heldBy = src; this.holderDirty = true; }
        this.sprayXR = src;
      }
    },
    // Trigger dilepas: berhenti menyemprot
    onXRSelectEnd: function (e) { if (this.sprayXR === e.inputSource) this.sprayXR = null; },

    // ------------------------------------------------------------ geometri bidik
    // titik terdekat pada sinar (o,d) ke titik (x,y,z); mengembalikan jarak, t disimpan di this.cpT
    rayPointDist: function (o, d, x, y, z) {
      var vx = x - o.x, vy = y - o.y, vz = z - o.z;
      var t = vx * d.x + vy * d.y + vz * d.z; this.cpT = t;
      if (t < 0) t = 0;
      var dx = o.x + d.x * t - x, dy = o.y + d.y * t - y, dz = o.z + d.z * t - z;
      return Math.sqrt(dx * dx + dy * dy + dz * dz);
    },
    hitExt: function (o, d) { // sinar menyentuh tabung APAR di dinding?
      for (var k = 0; k < 4; k++) if (this.rayPointDist(o, d, EXT_WALL.x, EXT_WALL.y + 0.06 + k * 0.15, EXT_WALL.z) < 0.17 && this.cpT > 0) return true;
      return false;
    },
    hitButton: function (o, d) { // sinar menyentuh tombol "Main lagi" pada panel?
      if (d.z >= -1e-4) return false;
      var t = (HUD.z - o.z) / d.z; if (t < 0) return false;
      var x = o.x + d.x * t - HUD.x, y = o.y + d.y * t - HUD.y;
      var sc = this.hudScale, px = (x / (HUD.w * sc) + 0.5) * PANEL_PX.w, py = (0.5 - y / (HUD.h * sc)) * PANEL_PX.h, b = BTN_PX, m = 24;
      return px > b.x - m && px < b.x + b.w + m && py > b.y - m && py < b.y + b.h + m;
    },

    // ------------------------------------------------------------ aksi permainan
    pickUp: function (src) {
      if (this.phase !== 'pickup') return;
      var o = this.ext.object3D;
      o.updateWorldMatrix(true, false);
      o.getWorldPosition(this.fromP); o.getWorldQuaternion(this.fromQ);
      this.held = true; this.heldBy = src; this.phase = 'extinguish';
      this.anim = { t: 0, dur: 0.38 };
      this.holder = 'anim'; this.scene3.add(o);
      o.position.copy(this.fromP); o.quaternion.copy(this.fromQ);
      this.hover = false; this.canvas.style.cursor = '';
      this.refreshUI(true);
    },

    // Mulai ulang permainan tanpa memuat ulang halaman
    reset: function () {
      this.phase = 'pickup'; this.fire = 1; this.held = false; this.heldBy = null; this.anim = null;
      this.sprayMouse = this.sprayKey = this.sprayBtn = false; this.sprayXR = null; this.spraying = false;
      this.aimBase = this.aimTip = false; this.missT = 0; this.miss = false; this.hover = false;
      var o = this.ext.object3D;
      this.scene3.add(o); this.holder = 'wall';
      o.position.set(EXT_WALL.x, EXT_WALL.y, EXT_WALL.z); o.quaternion.copy(this.wallQ); o.scale.set(1, 1, 1);
      this.smoke.clear(); this.flameOuter.clear(); this.flameCore.clear(); this.sprayPs.clear();
      this.hintEl.object3D.visible = false; this.toast.style.display = 'none'; this.toastOn = false;
      this.refreshUI(true);
    },

    // Layar tegak (HP): sudut pandang dilebarkan dan panel dikecilkan supaya muat di layar; di VR tidak diubah
    fitView: function () {
      var cv = this.canvas, aspect = cv.clientWidth / Math.max(1, cv.clientHeight), key = this.inXR() ? -1 : aspect;
      if (key === this.lastFit) return; this.lastFit = key;
      var cam = this.camObj, sc = 1;
      if (key > 0 && aspect < 1) {
        cam.fov = 85; cam.updateProjectionMatrix();
        sc = clamp(2 * (1.0 + 1.3) * Math.tan(THREE.MathUtils.degToRad(42.5)) * aspect * 0.8 / HUD.w, 0.5, 1); // 2.3 m = jarak pemain ke panel
      } else if (key > 0) { cam.fov = 75; cam.updateProjectionMatrix(); }
      this.hudScale = sc; this.hud.object3D.scale.set(sc, sc, 1);
    },

    // ------------------------------------------------------------ posisi APAR saat dipegang
    updateHolder: function (dt) {
      var o = this.ext.object3D, xr = this.inXR(), frame = this.el.frame, rs = xr ? this.refSpace() : null;
      if (!this.held) return;

      // posisi tujuan
      var desired = xr ? 'rig' : 'cam';
      var aspect = this.el.canvas ? this.el.canvas.clientWidth / Math.max(1, this.el.canvas.clientHeight) : 1.6;
      // tujuan dihitung dalam ruang kamera (datar) atau dalam ruang rig (XR)
      var tp = this.tv, tqq = this.tq;
      if (xr) {
        var okp = false;
        if (this.heldBy) {
          var ins = this.el.xrSession.inputSources, found = false;
          for (var i = 0; i < ins.length; i++) if (ins[i] === this.heldBy) found = true;
          if (!found) { this.heldBy = null; }
        }
        if (frame && rs) {
          if (this.heldBy) {
            var pose = frame.getPose(this.heldBy.targetRaySpace, rs);
            if (pose) {
              tqq.set(pose.transform.orientation.x, pose.transform.orientation.y, pose.transform.orientation.z, pose.transform.orientation.w);
              tp.set(0, -0.5, 0.05).applyQuaternion(tqq).add(this.tv2.set(pose.transform.position.x, pose.transform.position.y, pose.transform.position.z));
              okp = true;
            }
          } else {
            var vp = frame.getViewerPose(rs);
            if (vp) {
              var q = vp.transform.orientation, p = vp.transform.position;
              tqq.set(q.x, q.y, q.z, q.w);
              tp.set(0.25, -0.47, -0.62).applyQuaternion(tqq).add(this.tv2.set(p.x, p.y, p.z));
              this.tq2.setFromAxisAngle(this.tv2.set(0, 1, 0), 0.15); tqq.multiply(this.tq2);
              okp = true;
            }
          }
        }
        if (!okp) return;
      } else {
        var hw = 0.62 * Math.tan(THREE.MathUtils.degToRad(this.camObj.fov / 2)) * aspect; // setengah lebar layar di jarak APAR
        tp.set(Math.min(0.34, hw * 0.55), -0.55, -0.66);
        this.extScale = aspect < 0.8 ? 0.68 : 0.8;
        tqq.setFromAxisAngle(this.tv2.set(0, 1, 0), 0.22);
      }

      if (this.anim) { // animasi terbang dari dinding ke tangan / sisi kanan bawah layar
        var a = this.anim; a.t += dt; var k = Math.min(1, a.t / a.dur); k = 1 - Math.pow(1 - k, 3);
        // tujuan di koordinat dunia
        var par = xr ? this.rig.object3D : this.camObj;
        par.updateWorldMatrix(true, false);
        this.tv2.copy(tp).applyMatrix4(par.matrixWorld);
        par.getWorldQuaternion(this.tq2); this.tq2.multiply(tqq);
        o.position.lerpVectors(this.fromP, this.tv2, k);
        o.quaternion.slerpQuaternions(this.fromQ, this.tq2, k);
        o.scale.setScalar(lerp(1, xr ? 1 : (this.extScale || 0.8), k));
        if (a.t >= a.dur) this.anim = null; else return;
      }
      if (this.holder !== desired || this.holderDirty) {
        (xr ? this.rig.object3D : this.camObj).add(o); this.holder = desired; this.holderDirty = false;
      }
      o.position.copy(tp); o.quaternion.copy(tqq);
      var sc = xr ? (this.heldBy ? 1 : 0.8) : this.extScale; o.scale.set(sc, sc, sc);
    },

    // ------------------------------------------------------------ bidikan & hasil semprotan
    computeAim: function () {
      var o = this.aimO, d = this.aimD, xr = this.inXR();
      var ext = this.ext.object3D;
      ext.updateWorldMatrix(true, true);
      this.nozzle.object3D.getWorldPosition(this.nozPos);
      ext.getWorldQuaternion(this.tq2);
      this.nozDir.set(0, 0, -1).applyQuaternion(this.tq2);
      if (xr && this.heldBy) { o.copy(this.nozPos); d.copy(this.nozDir); }
      else if (xr) {
        // gaze: arah kepala
        var fr = this.el.frame, rs = this.refSpace();
        var vp = fr && rs ? fr.getViewerPose(rs) : null;
        if (vp) { var p = vp.transform.position, q = vp.transform.orientation;
          this.rig.object3D.updateMatrixWorld(true);
          o.set(p.x, p.y, p.z).applyMatrix4(this.rig.object3D.matrixWorld); this.tq.set(q.x, q.y, q.z, q.w); d.set(0, 0, -1).applyQuaternion(this.tq); }
      } else {
        this.camObj.updateMatrixWorld(true);
        o.setFromMatrixPosition(this.camObj.matrixWorld);
        this.camObj.getWorldDirection(d);
      }
      // dekat pangkal api / ujung api?
      var dB = this.rayPointDist(o, d, FIRE_BASE.x, FIRE_BASE.y, FIRE_BASE.z), tB = this.cpT;
      this.aimBase = dB < R_BASE && tB > 0.2 && tB < 7;
      this.aimTip = false;
      if (!this.aimBase && this.fire > 0.02) {
        var sc = Math.max(this.fire, 0.35);
        for (var k = 0; k < 4 && !this.aimTip; k++) {
          var dd = this.rayPointDist(o, d, FIRE_BASE.x, FIRE_BASE.y + 0.25 + k * 0.2 * sc, FIRE_BASE.z);
          if (dd < R_TIP && this.cpT > 0.2 && this.cpT < 7) this.aimTip = true;
        }
      }
      // jarak semprotan: sampai titik bidik (api) atau sampai dinding
      if (dB < 0.6 && tB > 0.3) this.aimDist = tB;
      else {
        var tw = 8;
        if (d.x > 1e-4) tw = Math.min(tw, (ROOM.x1 - o.x) / d.x); else if (d.x < -1e-4) tw = Math.min(tw, (ROOM.x0 - o.x) / d.x);
        if (d.z > 1e-4) tw = Math.min(tw, (ROOM.z1 - o.z) / d.z); else if (d.z < -1e-4) tw = Math.min(tw, (ROOM.z0 - o.z) / d.z);
        this.aimDist = clamp(Math.min(tw, 3.6), 0.8, 3.6);
      }
    },

    // ------------------------------------------------------------ tick utama
    tick: function (time, delta) {
      if (!this.ready) return;
      var dt = Math.min(delta / 1000, 0.05), t = time / 1000;

      // layar datar: posisi kamera dipakai oleh banyak hitungan
      this.fitView();
      this.updateHolder(dt);

      var mode = this.mode();
      this.spraying = this.held && this.phase === 'extinguish' && (this.sprayMouse || this.sprayKey || this.sprayBtn || !!this.sprayXR);

      if (this.held && this.phase === 'extinguish') this.computeAim(); else { this.aimBase = this.aimTip = false; }

      // ----- akibat semprotan pada api
      if (this.phase === 'extinguish') {
        // aturannya satu: pangkal kena semprotan -> api mengecil, selain itu -> api membesar lagi
        if (this.spraying && this.aimBase) this.fire -= dt * RATE_BASE;
        else this.fire = Math.min(1, this.fire + dt * RATE_REGROW);
        if (this.fire <= 0.02) this.finish();
      }
      // menyemprot tapi meleset: panel, peringatan, dan lingkaran sasaran memberi tahu pemain
      this.missT = this.phase === 'extinguish' && this.spraying && !this.aimBase ? this.missT + dt : 0;
      this.miss = this.missT > MISS_DELAY;
      this.target.object3D.visible = this.miss;
      if (this.miss) this.target.object3D.scale.setScalar(1 + 0.12 * Math.sin(t * 7));
      var showHint = this.miss, xrNow = this.inXR();
      var pill = showHint && xrNow;
      if (this.hintEl.object3D.visible !== pill) this.hintEl.object3D.visible = pill;
      var tz = showHint && !xrNow; if (tz !== this.toastOn) { this.toastOn = tz; this.toast.style.display = tz ? 'block' : 'none'; }

      this.updateEffects(dt, t);
      this.updateHud();
      this.updatePointers(mode);
      this.refreshUI(false);
    },

    // Api padam: ganti fase dan keluarkan uap
    finish: function () {
      this.fire = 0; this.phase = 'done'; this.spraying = false;
      this.sprayMouse = this.sprayKey = this.sprayBtn = false; this.sprayXR = null; this.missT = 0; this.miss = false;
      for (var i = 0; i < 10; i++) // letupan uap saat padam
        this.smoke.emit(FIRE_BASE.x + (Math.random() - 0.5) * 0.12, FIRE_BASE.y, FIRE_BASE.z + (Math.random() - 0.5) * 0.12,
          (Math.random() - 0.5) * 0.1, 0.4 + Math.random() * 0.3, 0, 1.4 + Math.random(), 0.12, 0.5, 0.2);
      this.refreshUI(true);
    },

    // Perbarui dan pancarkan partikel api, asap, semprotan; kedipkan lampu api
    updateEffects: function (dt, t) {
      this.flameOuter.update(dt, t); this.flameCore.update(dt, t); this.smoke.update(dt, t); this.sprayPs.update(dt, t);
      this.smoke.preDt = this.flameOuter.preDt = this.flameCore.preDt = this.sprayPs.preDt = dt;
      var s = this.fire, B = FIRE_BASE, done = this.phase === 'done', i;
      // api
      if (s > 0.02) {
        var H = 0.25 + 0.85 * s, fl = 0.85 + 0.15 * Math.sin(t * 13) + 0.1 * Math.sin(t * 29); // tinggi api (m) dan kedipan
        this.emitFlame += dt * 40 * (0.3 + 0.7 * s);
        while (this.emitFlame >= 1) { this.emitFlame--;
          var a = Math.random() * 6.283, r = Math.random() * (0.04 + 0.1 * s), life = 0.5 + Math.random() * 0.3;
          this.flameOuter.emit(B.x + Math.cos(a) * r, B.y - 0.01, B.z + Math.sin(a) * r, (Math.random() - 0.5) * 0.3 * s, H * fl / (life * 0.95) * (0.8 + Math.random() * 0.4), (Math.random() - 0.5) * 0.3 * s,
            life, 0.18 + 0.32 * s, 0.03, 0.9);
        }
        this.emitCore += dt * 26 * (0.3 + 0.7 * s);
        while (this.emitCore >= 1) { this.emitCore--;
          var a2 = Math.random() * 6.283, r2 = Math.random() * 0.05 * s, life2 = 0.32 + Math.random() * 0.2;
          this.flameCore.emit(B.x + Math.cos(a2) * r2, B.y, B.z + Math.sin(a2) * r2, 0, H * 0.75 * fl / life2 * (0.8 + Math.random() * 0.4), 0, life2, 0.16 + 0.2 * s, 0.03, 0.9);
        }
      }
      // asap: gelap saat api besar, tipis dan terang setelah padam
      var sr = done ? 1.6 : 9 * s;
      this.smoke.c0[0] = this.smoke.c0[1] = this.smoke.c0[2] = done ? 0.62 : 0.2;
      this.smoke.c1[0] = this.smoke.c1[1] = this.smoke.c1[2] = done ? 0.82 : 0.5;
      this.emitSmoke += dt * sr;
      while (this.emitSmoke >= 1) { this.emitSmoke--;
        var hs = done ? 0 : 0.1 + 0.15 * s;
        this.smoke.emit(B.x + (Math.random() - 0.5) * 0.1, B.y + hs, B.z + (Math.random() - 0.5) * 0.1,
          (Math.random() - 0.5) * 0.08, 0.22 + Math.random() * 0.12, 0, 1.2 + Math.random() * 0.5, done ? 0.1 : 0.14, done ? 0.4 : 0.5, done ? 0.16 : 0.3);
      }
      // semprotan
      if (this.spraying) {
        var P = this.nozPos, D = this.aimD;
        // arah dari nozzle ke titik bidik
        if (!(this.inXR() && this.heldBy)) { this.tv.copy(this.aimO).addScaledVector(D, this.aimDist).sub(P); } else { this.tv.copy(this.nozDir).multiplyScalar(this.aimDist); }
        var L = this.tv.length() || 1, ux = this.tv.x / L, uy = this.tv.y / L, uz = this.tv.z / L;
        var life3 = clamp(L / SPRAY_SPEED, 0.12, 0.7);
        this.emitSpray += dt * 190;
        while (this.emitSpray >= 1) { this.emitSpray--;
          var sp = SPRAY_SPEED * (0.92 + Math.random() * 0.16), j = 0.07;
          this.sprayPs.emit(P.x, P.y, P.z, (ux + (Math.random() - 0.5) * j * 2) * sp, (uy + (Math.random() - 0.5) * j * 2) * sp, (uz + (Math.random() - 0.5) * j * 2) * sp,
            life3 * (0.9 + Math.random() * 0.2), 0.07, 0.36, 1);
        }
        if (this.aimBase || this.aimTip) { // uap / percikan di pangkal api
          this.emitMist += dt * 18;
          while (this.emitMist >= 1) { this.emitMist--;
            this.sprayPs.emit(B.x + (Math.random() - 0.5) * 0.2, B.y + 0.02, B.z + (Math.random() - 0.5) * 0.2, (Math.random() - 0.5) * 0.3, 0.9 + Math.random() * 0.5, (Math.random() - 0.5) * 0.3,
              0.4 + Math.random() * 0.2, 0.12, 0.34, 0.4);
          }
        }
      }

      // lampu api berkedip
      var fl = this.fireLight.components.light && this.fireLight.components.light.light;
      if (fl) fl.intensity = s > 0.02 ? (0.3 + 1.5 * s) * (0.85 + 0.15 * Math.sin(t * 23) * Math.sin(t * 9.1 + 1) + 0.1 * Math.sin(t * 41)) : 0;
    },

    // Bar api, warna bidikan, dan kardus yang menghitam seiring api
    updateHud: function () {
      var s = this.fire, fill = this.barFill.object3D;
      fill.scale.x = Math.max(0.001, s); fill.position.x = this.barCx - this.barW / 2 * (1 - s);
      var m = this.barFill.getObject3D('mesh');
      if (m) m.material.color.setHSL(0.02 + 0.1 * (1 - s), 0.95, 0.55);
      if (this.reticleMat) { // bidikan datar: hijau di pangkal api, kuning di ujung api
        var c = this.reticleMat.color, live = this.held && this.phase === 'extinguish';
        if (live && this.aimBase) c.setRGB(0.3, 1, 0.45); else if (live && this.aimTip) c.setRGB(1, 0.82, 0.2); else c.setRGB(1, 1, 1);
      }
      var char = 0.18 + 0.82 * (1 - s);
      if (Math.abs(char - this.charShown) > 0.02) { this.charShown = char; this.tintChar(char); }
    },
    // Warna kardus dan kertas: makin gelap bila char mendekati 1
    tintChar: function (ch) {
      var i, v = 1 - 0.78 * ch;
      for (i = 0; i < this.charEls.length; i++) {
        var el = this.charEls[i], mesh = el.getObject3D('mesh');
        if (!mesh) continue;
        var paper = el.classList.contains('paper');
        mesh.material.color.setRGB(paper ? 1 - 0.88 * ch : v, paper ? 1 - 0.9 * ch : v * 0.95, paper ? 1 - 0.9 * ch : v * 0.9);
      }
    },

    // garis bidik controller, titik tatap, sorotan APAR
    updatePointers: function (mode) {
      var xr = this.inXR(), i;
      if (!xr) { this.rays[0].visible = this.rays[1].visible = false; this.gazeDot.object3D.visible = false; this.setGlow(this.hover && this.phase === 'pickup'); return; }
      var ses = this.el.xrSession, frame = this.el.frame, any = false, n = 0;
      var needPoint = this.phase === 'pickup' || this.phase === 'done';
      var o = this.ptrO, d = this.ptrD;
      for (i = 0; i < ses.inputSources.length && n < 2; i++) {
        var src = ses.inputSources[i];
        if (!this.xrRay(src, frame, o, d)) continue;
        var h = (this.phase === 'pickup' && this.hitExt(o, d)) || (this.phase === 'done' && this.hitButton(o, d));
        if (h) any = true;
        if (src.targetRayMode === 'tracked-pointer') {
          var r = this.rays[n++];
          var show = needPoint; // tangan yang memegang APAR tidak menampilkan laser saat menyemprot
          r.visible = show;
          if (show) { r.position.copy(o); this.rig.object3D.worldToLocal(r.position); r.quaternion.setFromUnitVectors(this.tv.set(0, 0, -1), d); r.scale.z = h ? 3 : 1.6; r.material.color.setHex(h ? 0xffd23f : 0x7fe7ff); }
        }
      }
      for (; n < 2; n++) this.rays[n].visible = false;
      if (this.mode() === 'gaze') {
        // titik tatap di dunia: pada sasaran bila ada, jika tidak 2 m di depan
        var vp = frame && this.refSpace() ? frame.getViewerPose(this.refSpace()) : null;
        if (vp) {
          var p = vp.transform.position, q = vp.transform.orientation;
          this.rig.object3D.updateMatrixWorld(true);
          o.set(p.x, p.y, p.z).applyMatrix4(this.rig.object3D.matrixWorld); this.tq.set(q.x, q.y, q.z, q.w); d.set(0, 0, -1).applyQuaternion(this.tq);
          var hh = (this.phase === 'pickup' && this.hitExt(o, d)) || (this.phase === 'done' && this.hitButton(o, d));
          if (hh) any = true;
          var dist = this.phase === 'pickup' ? Math.max(0.5, Math.min(4, this.rayPointDist(o, d, EXT_WALL.x, EXT_WALL.y + 0.3, EXT_WALL.z) && this.cpT)) : (this.phase === 'done' ? Math.max(0.5, (HUD.z - o.z) / Math.min(-0.2, d.z)) : 2.2);
          if (this.phase === 'pickup' && !hh) dist = 2.2;
          var gd = Math.min(dist, 5); this.gazeDot.object3D.position.copy(o).addScaledVector(d, gd); this.gazeDot.object3D.scale.setScalar(Math.max(1, gd / 1.4));
          this.gazeDot.object3D.visible = true;
          var gm = this.gazeDot.getObject3D('mesh'); if (gm) gm.material.color.setHex(hh ? 0xffd23f : 0xffffff);
        }
      } else this.gazeDot.object3D.visible = false;
      if (any !== this.hover) { this.hover = any; this.refreshUI(); }
      this.setGlow(any && this.phase === 'pickup');
    },

    // Sorot tabung APAR saat ditunjuk
    setGlow: function (on) {
      if (this.glowOn === on) return; this.glowOn = on;
      var body = this.ext.querySelector('#extBody'), m = body && body.getObject3D('mesh');
      if (m) { m.material.emissive.setRGB(on ? 0.55 : 0, on ? 0.08 : 0, on ? 0.08 : 0); }
    }
  });
})();
