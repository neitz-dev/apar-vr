/* Mode VR Box: layar dibagi dua (mata kiri dan kanan) + sensor gerak HP. Tanpa WebXR, jadi jalan di iOS Safari dan Android Chrome.
   File ini tidak mengubah game.js. Ia hanya membungkus beberapa metode pada komponen `apar-game` yang sedang berjalan. */
(function () {
  'use strict';
  var THREE = AFRAME.THREE;

  // ---------------------------------------------------------------- Pengaturan
  var EYE_SEP = 0.064;        // jarak antar mata (m)
  var FOV = 90;               // sudut pandang vertikal tiap mata (derajat)
  var FOCUS = 100;            // jarak bidang tanpa paralaks: besar = bingkai sejajar seperti di VR sungguhan
  var DWELL_PICK = 1.2;       // detik menatap APAR sampai terambil
  var DWELL_AGAIN = 1.5;      // detik menatap tombol "Main lagi"
  var RETICLE_Z = 2;          // jarak titik bidik dari mata (m): cukup jauh supaya nyaman, cukup dekat supaya menyatu
  var R_BASE = 0.24;          // sama dengan game.js: radius tatapan yang dihitung "pangkal api" (m)
  var RING_STEPS = 48;        // jumlah ruas cincin kemajuan
  var HELD = { x: 0.3, y: -0.5, z: -0.74, yaw: 0.3, s: 0.68 };   // posisi APAR di tangan, relatif kamera (kanan bawah)
  var HUD_SCALE = 1.15;       // panel petunjuk sedikit dibesarkan agar terbaca di setengah layar

  var $ = function (id) { return document.getElementById(id); };
  var sc, game, cam, camObj, renderer, fireBase;
  var active = false, autoOn = true, portrait = false, suspended = false;
  var touchHold = false, needCenter = false;
  var yawOff = 0, dragYaw = 0, dragPitch = 0;

  // sensor gerak
  var sensor = { alpha: 0, beta: 0, gamma: 0, has: false, denied: false, listening: false };

  // objek sementara (dipakai ulang supaya tidak membuat objek baru tiap frame)
  var Y_AXIS = new THREE.Vector3(0, 1, 0), Z_AXIS = new THREE.Vector3(0, 0, 1);
  var Q_FLIP = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5));   // kamera HP melihat keluar dari punggung HP
  var euler = new THREE.Euler(), qDev = new THREE.Quaternion(), qTmp = new THREE.Quaternion(), qA = new THREE.Quaternion(), qB = new THREE.Quaternion();
  var vA = new THREE.Vector3(), vB = new THREE.Vector3(), vTp = new THREE.Vector3();
  var headO = new THREE.Vector3(), headD = new THREE.Vector3();    // sinar tatapan (dunia)
  var size = new THREE.Vector2();
  var stereo = new THREE.StereoCamera();
  stereo.eyeSep = EYE_SEP;

  // bidikan di tengah layar
  var reticle, dot, track, prog, progGeo, dwell = 0, dwellTarget = false;
  // sentuhan
  var pts = {}, nPts = 0;
  // pesan sensor, wake lock
  var noDataTimer = 0, msgKind = '', wakeLock = null, savedDpr = 1;

  // Status untuk pengujian (hanya baca)
  Object.defineProperty(window, 'VRBOX', { value: Object.defineProperties({}, {
    active: { get: function () { return active; }, enumerable: true },
    auto: { get: function () { return autoOn; }, enumerable: true }
  }) });

  // ================================================================ Sensor gerak -> arah kepala
  // Rumus baku (W3C): rotasi perangkat dari alpha, beta, gamma, lalu kamera dihadapkan keluar dari punggung HP
  // dan diputar mengikuti sudut layar. Dari quaternion langsung (tanpa sudut Euler lagi), jadi tidak ada gimbal lock.
  function screenAngle() {
    var a = window.screen && screen.orientation && typeof screen.orientation.angle === 'number' ? screen.orientation.angle : (window.orientation || 0);
    return ((a % 360) + 360) % 360;
  }
  function deviceQuat(out) {
    var D = Math.PI / 180;
    euler.set(sensor.beta * D, sensor.alpha * D, -sensor.gamma * D, 'YXZ');
    out.setFromEuler(euler);
    out.multiply(Q_FLIP);
    out.multiply(qTmp.setFromAxisAngle(Z_AXIS, -screenAngle() * D));
    return out;
  }
  // Arah pandang (yaw) dari quaternion; bila menatap lurus ke atas / bawah dipakai arah atas layar
  function headingOf(q) {
    vA.set(0, 0, -1).applyQuaternion(q);
    if (Math.abs(vA.y) < 0.9) return Math.atan2(-vA.x, -vA.z);
    vB.set(0, 1, 0).applyQuaternion(q);
    return vA.y < 0 ? Math.atan2(-vB.x, -vB.z) : Math.atan2(vB.x, vB.z);
  }
  // Hadapkan api lurus ke depan: yaw sekarang dijadikan nol
  function recenter() {
    dragYaw = 0; dragPitch = 0;
    if (sensor.has) yawOff = -headingOf(deviceQuat(qDev));
    needCenter = false;
  }
  // Pasang arah kepala ke kamera
  function updateHead() {
    var q = cam.object3D.quaternion;
    if (sensor.has) {
      if (needCenter) recenter();
      q.setFromAxisAngle(Y_AXIS, yawOff).multiply(deviceQuat(qDev));
    } else {
      euler.set(dragPitch, dragYaw, 0, 'YXZ'); q.setFromEuler(euler);   // cadangan: geser layar
    }
  }
  function onOrientation(e) {
    if (e.alpha === null && e.beta === null && e.gamma === null) return;   // PC tanpa sensor mengirim nilai kosong
    sensor.alpha = e.alpha || 0; sensor.beta = e.beta || 0; sensor.gamma = e.gamma || 0;
    if (!sensor.has) { sensor.has = true; needCenter = true; if (msgKind) hideMsg(); }
  }

  // ================================================================ Titik bidik + cincin kemajuan (digambar di dunia 3D)
  function buildReticle() {
    var mat = function (color, op) { return new THREE.MeshBasicMaterial({ color: color, transparent: true, opacity: op, depthTest: false, depthWrite: false, side: THREE.DoubleSide }); };
    var k = RETICLE_Z;   // ukuran dalam meter = sudut x jarak
    reticle = new THREE.Group(); reticle.position.set(0, 0, -RETICLE_Z); reticle.visible = false;
    dot = new THREE.Mesh(new THREE.RingGeometry(0.015 * k, 0.023 * k, 32), mat(0xffffff, 0.95));
    track = new THREE.Mesh(new THREE.RingGeometry(0.036 * k, 0.047 * k, 48), mat(0xffffff, 0.28));
    progGeo = new THREE.RingGeometry(0.036 * k, 0.047 * k, RING_STEPS, 1, 0, Math.PI * 2);
    prog = new THREE.Mesh(progGeo, mat(0xffd23f, 1));
    prog.rotation.z = -Math.PI / 2; prog.scale.x = -1;       // mulai dari atas, searah jarum jam
    var parts = [dot, track, prog];
    for (var i = 0; i < parts.length; i++) { parts[i].renderOrder = 999 + i; parts[i].frustumCulled = false; reticle.add(parts[i]); }
    camObj.add(reticle);
  }
  function setProgress(p) {
    var n = Math.round(Math.max(0, Math.min(1, p)) * RING_STEPS);
    progGeo.setDrawRange(0, n * 6);
    prog.visible = n > 0; track.visible = n > 0 || dwellTarget;
  }

  // ================================================================ Dua mata: bungkus renderer.render
  function installRender() {
    var orig = renderer.render;
    renderer.render = function (scene, camera) {
      if (!active || camera !== camObj) return orig.call(renderer, scene, camera);
      if (portrait) return;                                  // HP tegak: tidak perlu menggambar
      renderer.getSize(size);
      var w = size.x, h = size.y, half = Math.floor(w / 2);
      stereo.aspect = (half / h) / camera.aspect;             // tiap mata = setengah lebar layar
      camera.updateMatrixWorld(true);
      stereo.update(camera);
      renderer.setScissorTest(true);
      renderer.setViewport(0, 0, half, h); renderer.setScissor(0, 0, half, h);
      orig.call(renderer, scene, stereo.cameraL);             // mata kiri
      renderer.setViewport(w - half, 0, half, h); renderer.setScissor(w - half, 0, half, h);
      scene.matrixWorldAutoUpdate = false;                    // isi dunia tidak berubah di antara dua mata
      orig.call(renderer, scene, stereo.cameraR);             // mata kanan
      scene.matrixWorldAutoUpdate = true;
      renderer.setScissorTest(false); renderer.setViewport(0, 0, w, h);
    };
  }

  // ================================================================ Bungkus metode game.js
  function installGameHooks() {
    var origTick = game.tick, origFit = game.fitView, origHolder = game.updateHolder, origDraw = game.drawPanel;

    // Tiap frame: arah kepala, tatapan (pungut, semprot, main lagi), lalu logika game, lalu sembunyikan yang tidak dipakai
    game.tick = function (time, delta) {
      if (!active) return origTick.call(game, time, delta);
      var dt = Math.min(delta / 1000, 0.05);
      updateHead();
      lookLogic(dt);
      origTick.call(game, time, delta);
      game.reticle.object3D.visible = false;                  // bidikan milik game.js diganti bidikan 3D kita
    };
    game.fitView = function () { if (!active) origFit.call(game); };   // sudut pandang diatur di sini, bukan oleh game.js

    // APAR di tangan: kanan bawah, terlihat di kedua mata dan tidak menutupi api
    game.updateHolder = function (dt) {
      if (!active) return origHolder.call(game, dt);
      if (!game.held) return;
      var o = game.ext.object3D;
      vTp.set(HELD.x, HELD.y, HELD.z); qA.setFromAxisAngle(Y_AXIS, HELD.yaw);
      if (game.anim) {                                         // terbang dari dinding ke tangan
        var a = game.anim; a.t += dt;
        var k = 1 - Math.pow(1 - Math.min(1, a.t / a.dur), 3);
        camObj.updateWorldMatrix(true, false);
        vA.copy(vTp).applyMatrix4(camObj.matrixWorld);
        camObj.getWorldQuaternion(qB); qB.multiply(qA);
        o.position.lerpVectors(game.fromP, vA, k);
        o.quaternion.slerpQuaternions(game.fromQ, qB, k);
        o.scale.setScalar(1 + (HELD.s - 1) * k);
        if (a.t >= a.dur) game.anim = null; else return;
      }
      if (game.holder !== 'cam') { camObj.add(o); game.holder = 'cam'; }
      o.position.copy(vTp); o.quaternion.copy(qA); o.scale.setScalar(HELD.s);
    };

    // Panel petunjuk: kata-kata untuk tatapan (tanpa kunci / mouse). Bagian atas dan bar api tetap buatan game.js.
    game.drawPanel = function () {
      origDraw.call(game);
      if (!active || game.phase === 'done') return;
      var c = game.panelCanvas.getContext('2d'), W = game.panelCanvas.width, t = panelText();
      c.fillStyle = 'rgba(22,26,36,.95)';
      c.clearRect(24, 100, W - 48, 236); c.fillRect(24, 100, W - 48, 236);
      c.textBaseline = 'middle'; c.textAlign = 'center';
      c.fillStyle = '#ffffff'; fitText(c, t[0], W / 2, 164, W - 80, '800 116px');
      c.fillStyle = '#ffd9a0'; fitText(c, t[1], W / 2, 272, W - 80, '600 82px');
      game.panelTex.needsUpdate = true;
      game.sr.textContent = t[0] + '. ' + t[1];
    };
  }
  function fitText(c, str, x, y, maxW, spec) {   // tulis teks; kecilkan huruf bila terlalu lebar
    var px = parseInt(spec.match(/\d+px/)[0], 10);
    c.font = spec + ' "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
    var w = c.measureText(str).width;
    if (w > maxW) c.font = c.font.replace(/\d+px/, Math.floor(px * maxW / w) + 'px');
    c.fillText(str, x, y);
  }
  function panelText() {
    if (game.miss) return ['Belum kena pangkal api!', 'Tatap kardus yang terbakar'];
    if (game.phase === 'pickup') return ['Ambil APAR', 'Tatap APAR di dinding kanan'];
    if (game.spraying) return ['Menyemprot!', 'Terus tatap kardusnya'];
    return ['Arahkan ke pangkal api', autoOn ? 'Tatap kardus, bukan ujung api' : 'Tatap kardus, tahan layar'];
  }

  // ================================================================ Logika tatapan (dijalankan sebelum tick game.js)
  function lookLogic(dt) {
    var g = game, hit = false;
    cam.object3D.updateWorldMatrix(true, false);
    camObj.updateWorldMatrix(true, false);
    headO.setFromMatrixPosition(camObj.matrixWorld);
    camObj.getWorldDirection(headD);

    if (portrait || suspended) {                             // HP tegak atau halaman tidak aktif: semua berhenti
      g.sprayBtn = g.sprayKey = false; dwell = 0; dwellTarget = false; g.hover = false; setProgress(0);
      return;
    }
    var live = g.held && g.phase === 'extinguish', base = false;
    if (g.phase === 'pickup' && !g.held) {
      hit = g.hitExt(headO, headD);
      dwell = hit ? dwell + dt / DWELL_PICK : Math.max(0, dwell - dt * 2);
      if (dwell >= 1) { dwell = 0; g.pickUp(null); hit = false; }
    } else if (g.phase === 'done') {
      hit = g.hitButton(headO, headD);
      dwell = hit ? dwell + dt / DWELL_AGAIN : Math.max(0, dwell - dt * 2);
      if (dwell >= 1) { dwell = 0; hit = false; g.reset(); }
    } else dwell = 0;
    dwellTarget = hit; g.hover = hit;

    if (live) {   // semprot: tahan sentuhan, atau otomatis saat menatap pangkal api
      base = lookingAtBase();
      g.sprayBtn = touchHold;
      g.sprayKey = autoOn && base;
    } else { g.sprayBtn = false; g.sprayKey = false; }

    // warna titik bidik: hijau di pangkal api, kuning saat menatap sasaran
    var col = dot.material.color;
    if (live && base) col.setRGB(0.3, 1, 0.45); else if (hit) col.setRGB(1, 0.82, 0.2); else col.setRGB(1, 1, 1);
    setProgress(dwell);
  }
  function lookingAtBase() {
    var d = game.rayPointDist(headO, headD, fireBase.x, fireBase.y, fireBase.z);
    return d < R_BASE && game.cpT > 0.2 && game.cpT < 7;
  }

  // ================================================================ Sentuhan di layar
  function onDown(e) {
    if (!active || (e.target.closest && e.target.closest('button'))) return;
    e.preventDefault();
    if (suspended && !document.hidden) resume();   // jaga-jaga bila event focus tidak datang
    try { $('vbLayer').setPointerCapture(e.pointerId); } catch (x) {}
    for (var k in pts) pts[k].tap = false;           // ada jari lain: bukan ketukan tunggal
    pts[e.pointerId] = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: false, tap: nPts === 0 }; nPts++;
    if (nPts === 2) { recenter(); touchHold = false; return; }       // dua jari: hadapkan ulang
    if (nPts !== 1 || portrait || suspended) return;
    if (game.phase === 'extinguish' && game.held) touchHold = true;  // tahan: semprot
  }
  function onMove(e) {
    var p = pts[e.pointerId];
    if (!p || nPts !== 1 || sensor.has) return;                      // geser untuk menoleh hanya bila sensor tidak ada
    if (!p.moved && Math.abs(e.clientX - p.sx) + Math.abs(e.clientY - p.sy) > 10) { p.moved = true; touchHold = false; }
    if (!p.moved) return;
    var k = 2.4 / Math.max(1, window.innerHeight);
    dragYaw += (e.clientX - p.x) * k;
    dragPitch = Math.max(-1.45, Math.min(1.45, dragPitch + (e.clientY - p.y) * k));
    p.x = e.clientX; p.y = e.clientY;
  }
  function onUp(e) {
    var p = pts[e.pointerId];
    if (!p) return;
    delete pts[e.pointerId]; nPts = Math.max(0, nPts - 1);
    if (nPts === 0) touchHold = false;
    // ketukan (jari tidak bergeser): ambil APAR di mana saja, atau "Main lagi" bila sedang menatap tombolnya
    if (e.type === 'pointerup' && p.tap && !p.moved && active && !portrait && !suspended) {
      if (game.phase === 'pickup') game.pickUp(null);
      else if (game.phase === 'done' && game.hitButton(headO, headD)) game.reset();
    }
  }

  // ================================================================ Mulai dan keluar
  function start() {
    // 1. izin sensor (iOS): harus dipanggil langsung di dalam sentuhan ini
    var perm = null;
    try {
      if (window.DeviceOrientationEvent && typeof DeviceOrientationEvent.requestPermission === 'function') perm = DeviceOrientationEvent.requestPermission();
    } catch (e) { perm = Promise.reject(e); }
    // 2. layar penuh, kunci lanskap, layar tetap menyala: semuanya opsional, gagal pun tidak masalah
    tryFullscreen(); tryLock(); keepAwake();

    autoOn = $('vbAuto').checked;
    game.reset();
    sensor.denied = false; needCenter = true;   // sensor.has tetap: nilai terakhir dipakai untuk menghadapkan ulang saat mulai lagi
    yawOff = 0; dragYaw = dragPitch = 0; touchHold = false; suspended = false;
    nPts = 0; pts = {}; dwell = 0; hideMsg();
    if (!sensor.listening) { sensor.listening = true; window.addEventListener('deviceorientation', onOrientation); }

    savedDpr = renderer.getPixelRatio();
    if (savedDpr > 2) renderer.setPixelRatio(2);             // jaga beban GPU di layar padat piksel
    camObj.fov = FOV; camObj.focus = FOCUS; camObj.updateProjectionMatrix();
    game.hudScale = HUD_SCALE; game.hud.object3D.scale.set(HUD_SCALE, HUD_SCALE, 1);
    active = true;
    $('vbStart').hidden = true; $('vbLayer').hidden = false;
    checkPortrait();
    reticle.visible = true; setProgress(0);
    game.refreshUI(true);

    clearTimeout(noDataTimer);
    if (perm) {
      perm.then(function (r) { if (r === 'denied') denied(); else armNoDataTimer(); }, denied);   // selain 'denied', biar data sensor yang menentukan
    } else armNoDataTimer();
  }
  function armNoDataTimer() {   // 2 detik tanpa data sensor: beri tahu pemain
    clearTimeout(noDataTimer);
    noDataTimer = setTimeout(function () {
      if (active && !sensor.has && !sensor.denied) showMsg('nodata', 'Sensor gerak tidak terbaca',
        'HP ini tidak mengirim data sensor. Pastikan browser boleh memakai sensor gerak (Pengaturan situs > Sensor gerak), lalu muat ulang halaman. Sementara itu, geser satu jari di layar untuk menoleh.');
    }, 2000);
  }
  function denied() {
    sensor.denied = true;
    if (active) showMsg('denied', 'Izin sensor ditolak',
      'Tanpa izin, layar tidak ikut menoleh saat HP digerakkan. Tutup tab ini, buka lagi, lalu pilih Izinkan. Di iPhone bisa juga lewat Pengaturan > Safari > Gerakan & Orientasi. Sementara itu, geser satu jari di layar untuk menoleh.');
  }
  function showMsg(kind, title, text) {
    msgKind = kind; $('vbMsgT').textContent = title; $('vbMsgP').textContent = text; $('vbMsg').hidden = false;
  }
  function hideMsg() { msgKind = ''; $('vbMsg').hidden = true; }

  function stop() {
    if (!active) return;
    active = false; touchHold = false; clearTimeout(noDataTimer); hideMsg();
    game.sprayBtn = game.sprayKey = false; game.hover = false;
    nPts = 0; pts = {}; dwell = 0; reticle.visible = false;
    cam.object3D.quaternion.identity();
    if (renderer.getPixelRatio() !== savedDpr) renderer.setPixelRatio(savedDpr);
    camObj.focus = 10;
    game.lastFit = undefined;                               // game.fitView mengatur ulang sudut pandang dan panel
    renderer.setScissorTest(false);
    $('vbLayer').hidden = true; $('vbStart').hidden = false;
    releaseDevice();
    game.refreshUI(true);
  }

  // ---------------------------------------------------------------- Fitur perangkat (semua opsional)
  function tryFullscreen() {
    try {
      var el = document.documentElement, f = el.requestFullscreen || el.webkitRequestFullscreen;
      if (f && !document.fullscreenElement && !document.webkitFullscreenElement) {
        var r = f.call(el); if (r && r.catch) r.catch(function () {});
      }
    } catch (e) {}
  }
  function tryLock() {
    try {
      if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(function () {});
    } catch (e) {}
  }
  function keepAwake() {
    try {
      if (navigator.wakeLock && navigator.wakeLock.request) navigator.wakeLock.request('screen').then(function (l) { wakeLock = l; }, function () {});
    } catch (e) {}
  }
  function releaseDevice() {
    try { if (wakeLock) wakeLock.release().catch(function () {}); } catch (e) {}
    wakeLock = null;
    try { if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); } catch (e) {}
    try {
      if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(function () {});
      else if (document.webkitFullscreenElement && document.webkitExitFullscreen) document.webkitExitFullscreen();
    } catch (e) {}
  }

  // HP tegak: tampilkan "Miringkan HP"
  function checkPortrait() {
    var p = window.innerWidth < window.innerHeight;
    if (p !== portrait || $('vbLayer').classList.contains('portrait') !== p) {
      portrait = p; $('vbLayer').classList.toggle('portrait', p);
      if (p) touchHold = false;
    }
  }
  // Halaman disembunyikan: berhenti menyemprot
  function suspend() { suspended = true; touchHold = false; if (game) { game.sprayBtn = game.sprayKey = false; } }
  function resume() {
    suspended = false;
    if (active && !wakeLock) keepAwake();
  }

  // ================================================================ Persiapan setelah scene siap
  function setup() {
    sc = document.querySelector('a-scene');
    game = sc.components['apar-game'];
    game.setup();                                            // aman dipanggil dua kali
    cam = $('cam'); camObj = game.camObj; renderer = sc.renderer;
    fireBase = window.APAR.getFireBase();                   // pangkal api (sekali saja, bukan tiap frame)
    buildReticle(); installRender(); installGameHooks();

    var layer = $('vbLayer');
    layer.addEventListener('pointerdown', onDown);
    layer.addEventListener('pointermove', onMove);
    layer.addEventListener('pointerup', onUp);
    layer.addEventListener('pointercancel', onUp);
    layer.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    $('vbGo').addEventListener('click', start);
    $('vbExit').addEventListener('click', stop);
    $('vbMsgOk').addEventListener('click', hideMsg);
    window.addEventListener('resize', checkPortrait);
    window.addEventListener('orientationchange', checkPortrait);
    // kehilangan fokus (misalnya karena dialog izin) hanya melepas sentuhan; permainan baru berhenti bila halaman disembunyikan
    window.addEventListener('blur', function () { touchHold = false; });
    document.addEventListener('visibilitychange', function () { if (document.hidden) suspend(); else resume(); });
    // pemeriksaan ringan berkala (iPhone mengubah tinggi layar saat bilah alat muncul)
    setInterval(function () { if (active) checkPortrait(); }, 250);
    game.refreshUI(true);
  }
  function boot() {
    sc = document.querySelector('a-scene');
    if (sc.hasLoaded) setup(); else sc.addEventListener('loaded', setup);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
