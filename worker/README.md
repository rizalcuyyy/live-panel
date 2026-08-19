# Cloudflare Worker

Worker ditempatkan di depan Cloudflare Tunnel.

Target arsitektur:

```text
Browser
  ↓
Cloudflare Worker
  ↓
Authentication
  ↓
Cloudflare Tunnel
  ↓
http://127.0.0.1:3000
```

Gunakan Cloudflare Secrets untuk:

```text
PANEL_PASSWORD
SESSION_SECRET
UPSTREAM_API_TOKEN
```

Jangan memasukkan secret ke `worker/index.js`.

Worker pada repository ini adalah skeleton integrasi. Authentication session produksi perlu dikonfigurasi sesuai domain, kebutuhan cookie, dan kebijakan Cloudflare akun yang digunakan.
