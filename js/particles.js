/* Sistem partikel (api, asap, semprotan): satu draw call per sistem, partikel didaur ulang tanpa membuat objek baru. */
(function () {
  'use strict';
  var THREE = AFRAME.THREE, lerp = window.AparLib.lerp;

  // ================================================================ 4. SISTEM PARTIKEL
  // Satu draw call per sistem: kotak (quad) yang selalu menghadap kamera (billboard),
  // posisi / ukuran / warna tiap partikel disimpan di atribut instance.
  var particleTex = {};
  function getParticleTexture(solid) { // bulatan lembut; "solid" = bagian tengahnya lebih padat (untuk semprotan)
    var key = solid ? 's' : 'n';
    if (particleTex[key]) return particleTex[key];
    var cv = document.createElement('canvas'); cv.width = cv.height = 64;
    var c = cv.getContext('2d'), g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    if (solid) { g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.55, 'rgba(255,255,255,.95)'); g.addColorStop(0.85, 'rgba(255,255,255,.35)'); g.addColorStop(1, 'rgba(255,255,255,0)'); }
    else { g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,.75)'); g.addColorStop(0.7, 'rgba(255,255,255,.2)'); g.addColorStop(1, 'rgba(255,255,255,0)'); }
    c.fillStyle = g; c.fillRect(0, 0, 64, 64);
    particleTex[key] = new THREE.CanvasTexture(cv);
    return particleTex[key];
  }

  var VERT = [
    'attribute vec3 aOffset; attribute float aSize; attribute float aAlpha; attribute vec3 aColor;',
    'varying vec2 vUv; varying float vA; varying vec3 vC;',
    'void main() {',
    '  vUv = uv; vA = aAlpha; vC = aColor;',
    '  vec4 mv = modelViewMatrix * vec4(aOffset, 1.0);',
    '  mv.xy += position.xy * aSize;',
    '  gl_Position = projectionMatrix * mv;',
    '}'
  ].join('\n');
  var FRAG = [
    'uniform sampler2D map; varying vec2 vUv; varying float vA; varying vec3 vC;',
    'void main() { gl_FragColor = vec4(vC, vA * texture2D(map, vUv).a); }'
  ].join('\n');

  // Membuat satu sistem partikel dengan kapasitas max
  function Particles(scene, max, opt) {
    this.max = max; this.n = 0;
    this.grav = opt.grav || 0; this.drag = opt.drag || 1; this.sway = opt.sway || 0; this.fade2 = !!opt.fade2; this.ramp = opt.ramp || 10;
    this.c0 = new Float32Array(opt.c0); this.c1 = new Float32Array(opt.c1);
    var F = function (n) { return new Float32Array(n); };
    this.px = F(max); this.py = F(max); this.pz = F(max); this.vx = F(max); this.vy = F(max); this.vz = F(max);
    this.age = F(max); this.life = F(max); this.s0 = F(max); this.s1 = F(max); this.a0 = F(max); this.ph = F(max);
    var geo = new THREE.InstancedBufferGeometry();
    geo.copy(new THREE.PlaneGeometry(1, 1));
    this.aOffset = new THREE.InstancedBufferAttribute(F(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.aSize = new THREE.InstancedBufferAttribute(F(max), 1).setUsage(THREE.DynamicDrawUsage);
    this.aAlpha = new THREE.InstancedBufferAttribute(F(max), 1).setUsage(THREE.DynamicDrawUsage);
    this.aColor = new THREE.InstancedBufferAttribute(F(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aOffset', this.aOffset); geo.setAttribute('aSize', this.aSize);
    geo.setAttribute('aAlpha', this.aAlpha); geo.setAttribute('aColor', this.aColor);
    geo.instanceCount = 0;
    var mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: getParticleTexture(opt.solid) } }, vertexShader: VERT, fragmentShader: FRAG,
      transparent: true, depthWrite: false, blending: opt.additive ? THREE.AdditiveBlending : THREE.NormalBlending
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = opt.order || 1; this.mesh.visible = false;
    scene.add(this.mesh);
  }
  // Lahirkan satu partikel (diabaikan bila penuh)
  Particles.prototype.emit = function (x, y, z, vx, vy, vz, life, s0, s1, a0) {
    if (this.n >= this.max) return;
    var i = this.n++;
    this.px[i] = x; this.py[i] = y; this.pz[i] = z; this.vx[i] = vx; this.vy[i] = vy; this.vz[i] = vz;
    this.age[i] = 0; this.life[i] = life; this.s0[i] = s0; this.s1[i] = s1; this.a0[i] = a0; this.ph[i] = Math.random() * 6.283;
    if (this.preDt) { // sebar waktu lahir di dalam frame supaya aliran tetap rapat walau fps rendah
      var u = Math.random() * this.preDt;
      this.px[i] += vx * u; this.py[i] += vy * u; this.pz[i] += vz * u; this.age[i] = u;
    }
    this.write(i); this.flush();
  };
  // Matikan semua partikel
  Particles.prototype.clear = function () { this.n = 0; this.mesh.geometry.instanceCount = 0; this.mesh.visible = false; };
  // tulis data partikel ke-i ke atribut GPU
  Particles.prototype.write = function (i) {
    var t = this.age[i] / this.life[i], o = i * 3, c0 = this.c0, c1 = this.c1, col = this.aColor.array, off = this.aOffset.array;
    off[o] = this.px[i]; off[o + 1] = this.py[i]; off[o + 2] = this.pz[i];
    this.aSize.array[i] = lerp(this.s0[i], this.s1[i], t);
    var f = 1 - t; if (this.fade2) f *= f;
    this.aAlpha.array[i] = this.a0[i] * f * Math.min(1, t * this.ramp);
    col[o] = lerp(c0[0], c1[0], t); col[o + 1] = lerp(c0[1], c1[1], t); col[o + 2] = lerp(c0[2], c1[2], t);
  };
  // Kirim jumlah partikel dan atribut ke GPU
  Particles.prototype.flush = function () {
    this.mesh.geometry.instanceCount = this.n; this.mesh.visible = this.n > 0;
    this.aOffset.needsUpdate = this.aSize.needsUpdate = this.aAlpha.needsUpdate = this.aColor.needsUpdate = true;
  };
  // geser semua partikel yang hidup (dipanggil sebelum emit di frame yang sama)
  Particles.prototype.update = function (dt, time) {
    var i = 0;
    while (i < this.n) {
      this.age[i] += dt;
      if (this.age[i] >= this.life[i]) { // partikel mati: timpa dengan partikel terakhir
        var l = --this.n;
        this.px[i] = this.px[l]; this.py[i] = this.py[l]; this.pz[i] = this.pz[l];
        this.vx[i] = this.vx[l]; this.vy[i] = this.vy[l]; this.vz[i] = this.vz[l];
        this.age[i] = this.age[l]; this.life[i] = this.life[l]; this.s0[i] = this.s0[l]; this.s1[i] = this.s1[l];
        this.a0[i] = this.a0[l]; this.ph[i] = this.ph[l];
        continue;
      }
      this.vy[i] += this.grav * dt;
      if (this.drag !== 1) { var d = Math.pow(this.drag, dt * 60); this.vx[i] *= d; this.vy[i] *= d; this.vz[i] *= d; }
      var sw = this.sway ? Math.sin(time * 7 + this.ph[i]) * this.sway * dt : 0;
      this.px[i] += this.vx[i] * dt + sw; this.py[i] += this.vy[i] * dt; this.pz[i] += this.vz[i] * dt + sw * 0.6;
      this.write(i);
      i++;
    }
    this.flush();
  };

  window.AparLib.Particles = Particles;
})();
