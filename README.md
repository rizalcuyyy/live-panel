# HozinKing Live Panel

HozinKing Live Panel adalah panel web ringan untuk mengelola proses live streaming YouTube yang berjalan di VPS menggunakan FFmpeg.

Ponsel atau browser hanya berfungsi sebagai pengendali. Setelah stream dimulai, proses FFmpeg berjalan di VPS sehingga browser dapat ditutup dan ponsel dapat dimatikan tanpa menghentikan proses streaming.

## Fitur utama

- Login password.
- Session cookie `HttpOnly`, `Secure`, dan `SameSite=Strict`.
- Dashboard responsif.
- Video dari file lokal VPS atau URL.
- Audio dari file lokal VPS atau URL.
- Kombinasi sumber bebas:
  - file + file;
  - file + URL;
  - URL + file;
  - URL + URL.
- Dukungan sumber URL HTTP/HTTPS.
- Deteksi format dasar MP4, MKV, WebM, M3U8, MPD, dan stream audio.
- Allowlist hostname untuk sumber URL.
- Penolakan localhost dan alamat IP privat/reserved.
- Pemeriksaan redirect URL.
- Tidak menerima perintah shell FFmpeg mentah.
- Auto-restart FFmpeg.
- Batas jumlah stream.
- Backup dan restore pengaturan JSON.
- Sistem update dan rollback dasar.
- Installer, uninstaller, dan systemd service.
- Cocok ditempatkan di belakang Cloudflare Tunnel.

## Arsitektur

```text
Browser / HP
      │
      ▼
live.hozinking.my.id
      │
      ▼
Cloudflare
      │
      │ Cloudflare Tunnel
      ▼
VPS
      │
      ├── Node.js + Fastify
      │       │
      │       └── Web Panel + API
      │
      └── FFmpeg
              │
              ▼
         YouTube Live RTMP
```

Cloudflare digunakan untuk jalur panel/API. RTMP dari FFmpeg ke YouTube tetap langsung dari VPS.

## Sumber Video dan Audio

### Video file

Contoh:

```text
video.mp4
```

File harus berada di dalam direktori `MEDIA_DIR`.

### Video URL

Contoh:

```text
https://example.com/video.mp4
https://example.com/live/index.m3u8
```

### Audio file

Contoh:

```text
music.mp3
```

### Audio URL

Contoh radio stream:

```text
https://stream.zeno.fm/example
```

### Kombinasi

| Video | Audio | Status |
|---|---|---|
| File | File | Didukung |
| File | URL | Didukung |
| URL | File | Didukung |
| URL | URL | Didukung |

## Keamanan URL

Input URL tidak langsung diteruskan ke FFmpeg.

Server melakukan:

1. Memastikan skema `http` atau `https`.
2. Memeriksa hostname.
3. Memastikan hostname berada pada allowlist.
4. Menolak localhost.
5. Menolak alamat IPv4 privat/reserved.
6. Menolak alamat IPv6 lokal/reserved yang dikenali.
7. Memeriksa redirect dengan pembatasan jumlah hop.
8. Mengizinkan hanya port HTTP/HTTPS.
9. Membatasi panjang URL.

Hal ini dibuat untuk mengurangi risiko SSRF.

### Allowlist

Tambahkan hostname yang memang ingin digunakan ke:

```env
ALLOWED_SOURCE_HOSTS=stream.zeno.fm,example.com
```

Jangan menggunakan allowlist kosong jika panel dapat menerima URL dari pengguna lain.

## Format URL

Sistem mencoba mengenali:

- `.mp4`
- `.mkv`
- `.webm`
- `.m3u8`
- `.mpd`
- URL radio/audio yang tidak memiliki ekstensi

Jika format tidak dapat ditentukan, FFmpeg tetap menerima URL sebagai input HTTP/HTTPS setelah validasi keamanan.

## Instalasi

```bash
sudo bash scripts/install.sh
```

Installer akan memasang:

- FFmpeg;
- Node.js 22 jika belum tersedia;
- dependency Node.js;
- systemd service;
- direktori data dan media.

Setelah instalasi:

```bash
sudo systemctl status hozinking-live-panel
```

Log:

```bash
journalctl -u hozinking-live-panel -f
```

## Konfigurasi

Edit:

```bash
sudo nano /opt/hozinking-live-panel/.env
```

Contoh:

```env
PANEL_PASSWORD=PASSWORD_PANJANG
MAX_STREAMS=30
ALLOWED_SOURCE_HOSTS=stream.zeno.fm
VIDEO_BITRATE=500k
AUDIO_BITRATE=128k
FPS=30
GOP=60
PRESET=veryfast
```

## Cloudflare Tunnel

Node.js disarankan hanya listen pada:

```text
127.0.0.1:3000
```

Cloudflare Tunnel kemudian diarahkan ke:

```text
http://127.0.0.1:3000
```

Sehingga:

```text
https://live.hozinking.my.id
        ↓
Cloudflare
        ↓
Cloudflare Tunnel
        ↓
127.0.0.1:3000
```

Port 3000 tidak perlu dibuka ke internet.

## Autentikasi

Password panel tidak boleh disimpan dalam source code.

Session menggunakan cookie:

```text
HttpOnly
Secure
SameSite=Strict
```

Dashboard dan API dilindungi oleh autentikasi server-side.

Menyembunyikan dashboard menggunakan JavaScript saja bukan mekanisme keamanan.

## Backup pengaturan

Pengaturan dapat diekspor menjadi JSON dan diimpor kembali.

Credential sensitif tidak dimasukkan ke backup, termasuk:

- password;
- session cookie;
- YouTube Stream Key;
- Cloudflare token;
- secret internal.

## Update

Rilis menggunakan GitHub Releases.

Alur yang disarankan:

```text
Cek versi
   ↓
Download release
   ↓
Verifikasi SHA-256
   ↓
Backup konfigurasi
   ↓
Staging
   ↓
Install
   ↓
Health check
   ↓
Berhasil / rollback
```

Jangan menggunakan `git pull` secara membabi buta pada server produksi.

## Uninstall

```bash
sudo bash scripts/uninstall.sh
```

Uninstaller menghentikan service dan meminta konfirmasi sebelum menghapus data serta media.

## Kapasitas

Node.js dan panel relatif ringan.

Beban utama berasal dari FFmpeg, terutama ketika melakukan encoding `libx264`.

Jumlah stream yang dapat dijalankan bergantung pada:

- CPU;
- RAM;
- bitrate;
- resolusi;
- FPS;
- codec;
- bandwidth;
- jumlah proses FFmpeg.

`MAX_STREAMS=30` hanya merupakan batas aplikasi dan bukan jaminan VPS mampu melakukan 30 encoding sekaligus.

## Keamanan produksi

Jangan commit:

```text
.env
YouTube Stream Key
PANEL_PASSWORD
Cloudflare Tunnel token
SSH private key
session data
video produksi
```

GitHub hanya menyimpan source code dan release.

## Catatan penggunaan URL

URL sumber harus benar-benar merupakan sumber yang boleh digunakan.

Jangan gunakan panel untuk mengakses:

```text
localhost
127.0.0.1
10.0.0.0/8
172.16.0.0/12
192.168.0.0/16
169.254.0.0/16
```

atau endpoint internal lainnya.

## Lisensi

Tambahkan lisensi yang sesuai sebelum repository dipublikasikan. MIT, Apache-2.0, dan GPL memiliki konsekuensi berbeda. Pilih salah satunya dan sertakan file `LICENSE` di repository.
