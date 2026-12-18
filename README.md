# Simulasi APAR VR

Simulasi interaktif **Alat Pemadam Api Ringan (APAR)** berbasis WebXR dengan A-Frame.
Pemain berada di sebuah dapur kecil. Di meja, antara wastafel dan kompor, ada kardus terbuka berisi kertas remuk
yang terbakar: **api kelas A** (bahan padat seperti kertas, kardus, kayu), jenis api yang memang dipadamkan dengan APAR biasa.
Kompor dalam keadaan mati. Tugasnya: ambil APAR di dinding, bidik **pangkal api**, lalu tahan untuk menyemprot sampai api padam.
Kardus makin hangus seiring api mengecil.

Semua grafis dibuat dari bentuk dasar dan tekstur kanvas buatan sendiri. Tidak ada model, gambar, font, atau
file lain dari internet, sehingga bisa dijalankan tanpa koneksi.

## Cara menjalankan

- **Paling mudah:** klik dua kali `index.html` (jalan lewat `file://`).
- **Lewat server lokal** (disarankan untuk uji di HP / Quest, karena WebXR butuh HTTPS atau `localhost`):

  ```
  python3 -m http.server 8000
  ```

  lalu buka `http://localhost:8000`.
- **Online:** https://daviezu.github.io/apar-vr/ (GitHub Pages).

Tombol ikon kacamata VR (kanan bawah) muncul otomatis bila perangkat mendukung WebXR. Bila tidak, permainan
tetap berjalan di layar biasa tanpa pesan galat.

## Kontrol

| Perangkat | Ambil APAR | Semprot | Lihat / bergerak |
|---|---|---|---|
| Desktop | klik kiri pada APAR, atau tekan **E** | tahan klik kiri atau **Spasi** | seret klik kiri untuk menoleh (ikut menyemprot bila APAR dipegang), **seret klik kanan untuk menoleh tanpa menyemprot**, **WASD** / panah untuk jalan |
| HP (layar sentuh) | tombol **Ambil** | tahan tombol **Semprot** | seret satu jari untuk menoleh (boleh sambil menahan tombol) |
| HP + Cardboard | lihat ke APAR, sentuh layar | tahan sentuhan layar | arahkan kepala; titik putih adalah bidikan |
| Meta Quest | arahkan controller ke APAR, tekan **trigger** | tahan **trigger** | berjalan di ruangan; APAR menempel pada tangan yang mengambilnya, trigger tangan lain memindahkannya |

Saat api padam muncul panel **"Berhasil! Api padam"** dengan tombol **Main lagi** (di layar, di panel dinding,
atau tekan **R** di desktop). Game diulang tanpa memuat ulang halaman.

## Aturan permainan

- Hanya semprotan yang mengenai **pangkal api** (bagian bawah, di dalam kardus) yang mengecilkan api. Terus menyemprot
  dengan benar memadamkan api dalam sekitar 6 detik.
- Menyemprot **ujung api** atau tempat lain tidak mengecilkan api. Panel berubah menjadi "Belum kena pangkal api!" dan lingkaran kuning menunjukkan sasaran yang benar.
- Selama pangkalnya tidak kena semprotan, api perlahan membesar lagi (tidak pernah melebihi ukuran awal).
- Tidak ada waktu, nilai kalah, atau suara.

## Kaitan dengan cara memakai APAR yang sebenarnya

Urutan umum APAR adalah PASS: *Pull* (tarik pin), *Aim* (bidik pangkal api), *Squeeze* (tekan tuas), *Sweep* (sapukan).
Simulasi ini melatih **Aim** dan **Squeeze**. Menarik pin dan menyapukan semprotan disederhanakan (tidak perlu dilakukan
pemain) dan hanya ditampilkan di poster dinding. Api yang disimulasikan adalah kelas A (kardus dan kertas), bukan api minyak
atau listrik yang butuh penanganan berbeda. Simulasi ini alat pengenalan, bukan pengganti pelatihan resmi.

## Cara kerja kode (untuk dijelaskan saat pameran)

Tiga file JavaScript biasa (tanpa modul, tanpa build) dimuat berurutan oleh `index.html`, jadi tetap jalan lewat `file://`.

1. **`index.html`** menyusun dapur dari kotak, silinder, dan bidang (`<a-box>`, `<a-cylinder>`, ...), tiga lampu,
   rig pemain (`#rig` berisi kamera `#cam`), kardus yang terbakar (`#box`), tabung APAR (`#ext`), panel petunjuk
   (`#panel`), petunjuk pangkal api (`#hint`) dan tombol "Main lagi" di dunia (`#btnUlang`).
2. **`js/textures.js`**: tekstur digambar dengan `canvas` (lantai, kayu, granit, kardus, tanda APAR, ...) dan komponen
   `tex` yang memasangnya ke material; komponen `tube` membuat selang APAR.
3. **`js/particles.js`**: kelas `Particles`, satu draw call per sistem (api luar, inti api, asap, semprotan), total
   paling banyak 146 partikel, tanpa membuat objek baru tiap frame.
4. **`js/game.js`**: komponen `room-walk` (WASD, dibatasi dinding dan meja) dan `apar-game`, otak permainan.
   Fase: `pickup` -> `extinguish` -> `done`. Tiap frame ia memosisikan APAR (di tangan, atau kanan bawah layar),
   menarik **sinar bidik** (kamera, controller, atau kepala), lalu menghitung jarak sinar ke **pangkal api** dan **ujung api**.
   Dekat pangkal: `fire` berkurang 1/6 per detik. Selain itu: `fire` naik lagi 0,05 per detik
   (paling banyak ke ukuran awal).
5. **Input** disatukan: mouse, sentuh, keyboard, dan `selectstart` / `selectend` dari sesi XR (controller kiri, kanan,
   maupun gaze Cardboard) semuanya hanya menyalakan atau mematikan "sedang menyemprot".
6. **Panel petunjuk** adalah kanvas yang digambar ulang hanya saat statusnya berubah. Bar kekuatan api adalah mesh
   terpisah yang cukup diubah skalanya, jadi murah untuk Quest.

Untuk pengujian ada `window.APAR.getState()`, `window.APAR.reset()`, dan `window.APAR.getFireBase()`.

## Mode VR Box (cadangan untuk HP + kardus VR)

Buka `vrbox.html` (bukan `index.html`). Halaman ini tidak memakai WebXR: layar dibagi dua (mata kiri dan kanan) dan arah
kepala dibaca dari sensor gerak HP, jadi jalan di iPhone (Safari 16 ke atas) maupun Android Chrome.
Ketuk **Mulai VR**, miringkan HP, lalu masukkan ke VR Box. Semua dikendalikan dengan tatapan: tatap APAR sekitar 1,2 detik
untuk mengambil, tatap kardus untuk menyemprot (otomatis, atau tahan sentuhan layar bila opsinya dimatikan), tatap
"Main lagi" sekitar 1,5 detik untuk mengulang. Dua jari mengetuk layar = hadapkan ulang. Tombol "x" di bawah tengah untuk keluar.
Kode ada di `js/vrbox.js`; ia hanya membungkus komponen `apar-game`, tidak mengubah `game.js`. Untuk pengujian ada `window.VRBOX.active` dan `window.VRBOX.auto`.

## Struktur

```
index.html        dunia 3D + antarmuka 2D
vrbox.html        mode VR Box (layar dibagi dua + sensor gerak), memakai js/vrbox.js
js/textures.js    tekstur kanvas, komponen tex dan tube
js/particles.js   sistem partikel
js/game.js        gerak WASD dan logika permainan
vendor/           A-Frame 1.8.0 (aframe-1.8.0.min.js) dan lisensinya
README.md
```

## Kredit

- [A-Frame](https://aframe.io) 1.8.0, lisensi MIT (lihat `vendor/aframe-LICENSE.txt`).
