# RupaKlaster

Laboratorium K-means visual untuk data CSV dua fitur numerik. Ditujukan kepada mahasiswa yang ingin mempelajari bagaimana pilihan jumlah klaster dan skala fitur memengaruhi pengelompokan, tanpa memasang pustaka machine learning atau mengirim dataset ke server.

Dibuat untuk proyek harian 13 Desember 2026. Aplikasi TypeScript ini berjalan sepenuhnya di browser, termasuk parsing CSV, penghitungan centroid, grafik Canvas, dan ekspor hasil.

## Cara mencoba

1. Ekstrak arsip jika mengunduh ZIP.
2. Buka `index.html` di Chrome atau Edge versi modern. JavaScript hasil build sudah disertakan di folder `web/`; Node.js tidak diperlukan untuk penggunaan biasa.
3. Klik **Muat contoh** untuk menjalankan contoh langsung, atau pilih **Buka CSV** maupun tempel data ke kolom **Isi CSV**.
4. Atur jumlah klaster (k) dan skala fitur, lalu klik **Jalankan K-means**.
5. Gunakan **Sorot** untuk menyorot satu klaster pada grafik dan memfilter daftar anggota. Buka **Jejak iterasi** untuk melihat WCSS per putaran. Pilih **Unduh semua CSV** untuk menyimpan hasil lengkap, termasuk anggota di luar klaster yang disorot.

![Hasil contoh sintetis 18 titik, tiga centroid dengan label, serta tabel jejak iterasi](docs/hasil.webp)

## Fitur

- Impor CSV UTF-8 atau masukkan data langsung. Validasi format, ID, rentang angka, dan batas data sebelum penghitungan.
- Pengelompokan K-means dua fitur, dengan k dari 1 sampai 8 dan pilihan skala asli atau Z-score.
- Grafik sebaran, identitas dan posisi centroid, jumlah anggota, tabel jarak, serta rekaman iterasi (WCSS, perubahan anggota, dan klaster kosong yang diisi kembali).
- Sorot klaster, ekspor CSV lengkap, dan pemulihan dataset beserta pengaturan valid yang terakhir berhasil dihitung melalui penyimpanan browser.

## Format dan contoh

```csv
id,x,y
a,0,0
b,2,0
c,10,10
d,12,10
```

Dengan k = 2 dan skala asli, hasil contoh ini:

| Klaster | Anggota | Centroid x | Centroid y | ID seed awal |
| --- | --- | ---: | ---: | --- |
| C1 | a, b | 1 | 0 | a |
| C2 | c, d | 11 | 10 | d |

Jarak masing-masing anggota ke centroid adalah 1 dan WCSS total adalah 4. Contoh bawaan yang lebih besar tersedia pula di `examples/contoh.csv`: 18 titik sintetis, tiga kelompok berisi enam titik, konvergen setelah dua putaran pada skala Z-score, dengan WCSS sekitar 0,957. Nilai itu bukan hasil survei, data kampus, atau evaluasi lapangan.

CSV wajib memiliki tiga kolom `id,x,y`, dipisahkan koma, angka menggunakan titik desimal. Nama kolom tidak peka huruf besar-kecil. ID peka huruf besar-kecil, dirapikan dan dinormalisasi Unicode NFC; ID harus unik, 1–60 unit UTF-16, dan tidak mengandung karakter kontrol atau format tak terlihat. Kutip CSV ganda, BOM, LF dan CRLF didukung. Ukuran masukan dibatasi 256 KiB dan 300 data. Angka harus nol atau bernilai absolut antara 10⁻⁹ dan 10⁹, serta berhingga. Notasi eksponen didukung.

## Pendalaman teknis

**Jaminan deterministik:** untuk dataset ber-ID unik dan nilai numerik yang sama, k dan skala yang sama, menukar urutan baris tidak mengubah hasil pengelompokan, seed, penomoran klaster, centroid, jejak iterasi, maupun byte CSV ekspor dalam runtime yang diuji. Jaminan ini dibuktikan lewat tes algoritme dan ekspor ulang pada browser.

Tahapan:

1. Parser mengurutkan data berdasarkan ID (urutan string JavaScript, bukan locale).
2. Opsional, skala kedua fitur menggunakan Z-score dengan rata-rata dan simpangan baku populasi. Fitur konstan dipetakan ke 0.
3. Seed pertama memakai ID terkecil. Seed selanjutnya memilih titik unik yang memaksimalkan jarak minimum ke seed yang sudah terpilih; jika seri, pilih ID terkecil.
4. Setiap putaran mengalokasikan anggota ke centroid terdekat memakai jarak Euclidean. Jika jarak seri, pertahankan klaster sebelumnya bila sama dekat; jika tidak, pilih indeks klaster terkecil.
5. Jika sebuah klaster kosong, pindahkan titik terjauh dari centroid klaster sumber yang masih memiliki lebih dari satu anggota, dengan urutan ID sebagai pemutus seri. Hitung ulang centroid dan WCSS.
6. Berhenti saat keanggotaan tidak berubah lagi, atau setelah 120 putaran. Jika batas tercapai, beri label hasil sementara pada layar dan CSV, bukan status konvergen.

WCSS (*within-cluster sum of squares*) adalah jumlah kuadrat jarak semua titik ke centroid masing-masing, dihitung dalam skala yang dipilih. WCSS dari skala berbeda bukan perbandingan langsung. Grafik dan centroid tabel memakai koordinat asal agar mudah ditafsirkan; pada rentang sempit di sekitar angka besar, grafik menggunakan selisih dari acuan yang dicantumkan. Tampilan angka dibulatkan; arahkan penunjuk ke sel numerik untuk nilai lengkap, atau gunakan CSV. Jarak dalam tabel dan CSV tetap menggunakan skala penghitungan terpilih. Rujukan konsep: [dokumentasi K-means scikit-learn](https://scikit-learn.org/stable/modules/clustering.html#k-means) dan [StandardScaler](https://scikit-learn.org/stable/modules/generated/sklearn.preprocessing.StandardScaler.html). Aplikasi mengimplementasikan algoritme sendiri, bukan memakai scikit-learn.

## Penanganan kegagalan dan batasan

- k tidak boleh melebihi jumlah titik yang berbeda setelah penskalaan. Koordinat yang sama dengan ID berbeda tetap boleh menjadi beberapa anggota.
- Impor yang tidak valid tidak mengganti teks atau hasil yang sudah ada. Mengubah teks/pengaturan dengan sengaja menyembunyikan hasil lama dan menonaktifkan ekspor sampai penghitungan berhasil. Percobaan gagal tidak menimpa dataset valid yang tersimpan. Jika penyimpanan browser ditolak, penghitungan dan ekspor tetap tersedia.
- Data disimpan lokal melalui `localStorage`. Pada URL `file:`, cakupan dan masa simpan dapat berbeda menurut browser dan lokasi berkas; memindahkan file atau membersihkan data browser dapat menghapus akses ke sesi terakhir. Simpan CSV untuk membawa hasil ke komputer lain. Gunakan data yang tidak sensitif bila komputer dipakai bersama.
- Ekspor memiliki header `id,x,y,klaster,jarak,skala,status`, UTF-8 dengan BOM, dan pemisah koma. ID yang menyerupai formula spreadsheet diawali apostrof saat ekspor; ini dapat mengubah representasi ID. Nilai numerik tetap diekspor sebagai angka (dengan kutip CSV).
- K-means dengan inisialisasi deterministik tetap merupakan heuristik, bukan jaminan optimum global, rekomendasi k terbaik, atau bukti bahwa klaster punya makna dunia nyata. Titik dengan koordinat sama dapat bertumpuk pada grafik; semua ID tetap ada dalam tabel dan CSV. Perhitungan memakai bilangan floating-point; determinisme lintas mesin/versi runtime tidak diuji.
- Aplikasi tidak memiliki server, akun, telemetri, atau dependensi jaringan pada runtime. Pemasangan paket untuk membangun dan menjalankan ulang pengujian memerlukan akses paket; hasil build JavaScript disertakan agar penggunaan sehari-hari tidak memerlukan paket tersebut.

## Struktur proyek

| Berkas | Tanggung jawab |
| --- | --- |
| `src/core.ts` | Parser dan validasi CSV, normalisasi, seed, pengelompokan, serta ekspor |
| `src/plot.ts` | Grafik Canvas, sumbu, pemilihan posisi label, dan sorotan |
| `src/app.ts` | Kontrol DOM, pemulihan sesi, impor, tampilan hasil, dan unduhan |
| `index.html`, `style.css` | Struktur dan tampilan responsif |
| `web/*.js` | Kompilasi TypeScript yang siap dijalankan |
| `examples/`, `docs/` | CSV sintetis dan screenshot |
| `tests/` | Tes algoritme Node.js dan alur Chromium Playwright |

## Membangun dan menguji

Node.js 20 atau versi LTS yang lebih baru disarankan untuk reproduksi build/tes. TypeScript dipatok melalui `package-lock.json`. Untuk menyiapkan ulang kode JavaScript dan menjalankan tes mesin:

```sh
npm ci
npm run build
npm test
```

Tes integrasi antarmuka bersifat opsional bagi pengguna; memerlukan Python dan Chromium dari Playwright.

```sh
python -m pip install -r requirements-test.txt
python -m playwright install chromium
python -B tests/browser.py
```

Variabel `RUPAKLASTER_CHROMIUM` dapat menunjuk executable Chromium alternatif. `RUPAKLASTER_SHOTS` dapat menunjuk direktori keluaran screenshot.

Pada 13 Desember 2026, build TypeScript 5.9.3 berhasil; **12 tes mesin Node.js dan 5 tes integrasi Chromium di Linux lulus**. Pengujian mencakup centroid dan WCSS yang diketahui, urutan baris serta ekspor identik, ID ganda, rentang angka, fitur konstan, klaster kosong, batas iterasi, impor valid/rusak, kegagalan penyimpanan, pemulihan sesi, offset sumbu, dan tampilan lebar 390/320 piksel. Mode browser offline aktif; tidak ada permintaan HTTP(S) atau page error selama tes. Screenshot aktual juga diperiksa pada tampilan desktop 1366 × 768 dan ponsel simulasi. Pengujian ini tidak mencakup perangkat ponsel fisik atau browser Windows.

- [Screenshot ponsel dengan C2 disorot](docs/ponsel.webp)
- [Screenshot ketika k tidak valid](docs/gagal.webp)
