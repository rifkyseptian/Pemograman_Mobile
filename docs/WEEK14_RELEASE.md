# Week 14 — Production Readiness & Release Engineering

Week 14 menyiapkan Agenda Belajar untuk pemeriksaan akhir dan build rilis. Konfigurasi ini belum membuat file APK/AAB karena URL API produksi, project EAS, kredensial signing, dan pengujian perangkat harus disediakan saat rilis.

## Perubahan pada project

- `eas.json` menyediakan environment `development`, build APK `preview` untuk instalasi internal, dan build AAB `production`.
- `app.json` mempunyai package Android dan bundle identifier iOS yang stabil, serta nomor build awal.
- API hanya menginisialisasi akun contoh pada development dan menghapus dua ID demo yang sudah dikenal jika ditemukan pada data production.
- API production menerima request web hanya dari origin yang terdaftar pada `API_CORS_ORIGINS`; request native tanpa header `Origin` tetap dapat digunakan.
- `services/apiConfig.ts` sudah mewajibkan `EXPO_PUBLIC_API_URL` HTTPS pada bundle production.
- `.env`, file data API, dan kredensial signing tetap dikecualikan dari Git.

## Konfigurasi EAS sebelum build

1. Jalankan `npx eas-cli login` dan `npx eas-cli init` dari direktori project. Simpan `projectId` yang EAS tambahkan ke konfigurasi Expo; ID ini juga diperlukan untuk push notification.
2. Atur `EXPO_PUBLIC_API_URL` untuk environment EAS `development`, `preview`, dan `production`. URL harus mengarah ke API yang benar dan memakai HTTPS untuk preview/production. Nilai `EXPO_PUBLIC_` tertanam di aplikasi, jadi jangan isi dengan rahasia.
3. Siapkan server API production dengan `NODE_ENV=production`, `JWT_SECRET` acak yang kuat, dan sertifikat TLS melalui `API_TLS_KEY_PATH` serta `API_TLS_CERT_PATH`. Jika web app dirilis, isi `API_CORS_ORIGINS` dengan daftar origin web production yang tepat.
4. Periksa kembali package/bundle ID sebelum distribusi. Setelah aplikasi diterbitkan, jangan menggantinya tanpa rencana migrasi listing aplikasi.

Contoh pengaturan environment melalui EAS CLI (ganti URL contoh dengan endpoint milik deployment):

```powershell
npx eas-cli env:create --name EXPO_PUBLIC_API_URL --value https://api.example.com/api --environment preview --visibility plaintext
npx eas-cli env:create --name EXPO_PUBLIC_API_URL --value https://api.example.com/api --environment production --visibility plaintext
```

## Membuat artefak Android

```powershell
npx eas-cli build --platform android --profile preview
npx eas-cli build --platform android --profile production
```

Profil `preview` menghasilkan APK yang dapat dipasang untuk uji internal. Profil `production` menghasilkan AAB untuk jalur distribusi Android. Build iOS memerlukan Apple Developer signing dan belum dikonfigurasi sebagai target rilis pada panduan ini.

## Checklist bukti sebelum menyatakan siap rilis

- [ ] Login, ganti peran, jadwal, tugas, scan jadwal, cuaca, dan notifikasi berjalan pada build kandidat.
- [ ] Loading, kosong, berhasil, error, dan coba lagi diperiksa termasuk saat API offline/timeout.
- [ ] UI web dan perangkat diperiksa pada layar sempit, ukuran teks, ruang sentuh, safe area, dan navigasi.
- [ ] API production menggunakan HTTPS, rahasia server tidak masuk repository, dan akun contoh tidak aktif.
- [ ] Jika API diakses dari web, origin production yang diizinkan sudah ditetapkan.
- [ ] Izin kamera, galeri, lokasi, serta notifikasi diperiksa sesuai fitur yang digunakan.
- [ ] APK preview dipasang dan alur utama dicoba pada perangkat Android target.
- [ ] AAB production dibangun setelah endpoint serta signing dikonfigurasi.
- [ ] Catat hasil, bukti tangkapan layar, perangkat/platform, dan bug yang ditemukan.

Checklist ini perlu diisi berdasarkan pengujian nyata. Status project saja tidak membuktikan build atau skenario sudah berhasil.
