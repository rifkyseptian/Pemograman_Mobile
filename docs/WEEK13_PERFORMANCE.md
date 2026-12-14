# Week 13 — Performance Optimization & Memory Management

Implementasi Week 13 pada Agenda Belajar berfokus pada pengurangan render yang tidak perlu dan pelepasan resource secara benar. Angka performa perlu diukur pada perangkat yang digunakan untuk demo; dokumen ini sengaja tidak mengisi angka contoh sebagai hasil aplikasi.

## Task 01 — Monitor performance

Ukur sebelum dan sesudah optimasi pada perangkat, build, layar, dan dataset yang sama. Gunakan React Native DevTools Profiler untuk melihat render komponen, lalu Android Studio Profiler untuk CPU dan memori pada Android.

| Pengukuran | Sebelum | Sesudah | Kondisi pengukuran |
| --- | --- | --- | --- |
| Waktu sampai dashboard siap | Isi hasil ukur | Isi hasil ukur | Perangkat dan jaringan yang sama |
| Kelancaran scrolling daftar tugas | Catat hasil profiler | Catat hasil profiler | Gunakan daftar dengan jumlah item yang sama |
| CPU saat membuka kalender dan daftar | Catat hasil profiler | Catat hasil profiler | Ulangi alur navigasi yang sama |
| Penggunaan memori setelah navigasi berulang | Catat hasil profiler | Catat hasil profiler | Buka dan tinggalkan layar dengan alur yang sama |

## Task 02 — Optimize application rendering

- Memoisasi hasil perhitungan daftar tugas, jadwal hari ini, penanda kalender, dan 42 tanggal kalender dengan `useMemo`.
- Memindahkan kartu tugas ke komponen `TaskRow` yang menggunakan `React.memo`; callback dan data `FlatList` distabilkan agar perubahan tab atau toast tidak menggambar ulang semua kartu.
- Membatasi batch render `FlatList` dan memakai windowing agar daftar panjang merender item sesuai kebutuhan layar.
- Mengompres foto jadwal pilihan menjadi kualitas 0,85 sebelum OCR untuk mengurangi penggunaan memori gambar sambil tetap menjaga keterbacaan.

## Task 03 — Prevent memory leak

- Request jadwal, kalender, dan tugas memakai `AbortController`; request dibatalkan ketika dependensi berubah atau layar dilepas.
- Timeout request dan listener pembatalan dibersihkan setelah request selesai.
- Timer toast lama dibatalkan saat toast baru tampil dan dibersihkan saat layar dilepas.
- Request cuaca sebelumnya dibatalkan sebelum permintaan baru dan saat layar dilepas.
- Subscription `AppState` dan notifikasi yang sudah ada tetap memiliki cleanup `remove()`.

## Cara demo

1. Catat data baseline pada perangkat sebelum membandingkan perubahan.
2. Buka kalender, berpindah bulan, gulir daftar tugas, lalu kembali ke dashboard.
3. Ulangi navigasi beberapa kali dan amati tren CPU/memori serta render komponen.
4. Isi kolom sebelum/sesudah dengan angka dari profiler yang benar-benar digunakan dan catat tipe perangkat serta kondisi jaringan.
