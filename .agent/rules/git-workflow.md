---
trigger: always_on
---

# Git Workflow & Branching Rules

Aturan ini **selalu aktif** pada setiap sesi dan setiap perubahan fitur/konfigurasi di proyek ini.

## 1. Branching Strategy (Dilarang Push Langsung ke `main`)

- Setelah *initial setup*, **DILARANG KERAS** melakukan commit atau push langsung ke branch `main`.
- Setiap pengerjaan fitur, modul, atau tahap baru **WAJIB** membuat dan berpindah ke branch baru dengan format:
  - Fitur / tahap baru: `feat/<nama-fitur-singkat-kebab-case>`
    - Contoh: `feat/whatsapp-webhook`, `feat/ai-agent-gemini`, `feat/dashboard-catalog`
  - Perbaikan bug: `fix/<nama-bug-singkat-kebab-case>`
    - Contoh: `fix/redis-debounce-race`, `fix/stock-decrement-error`

## 2. Keamanan Sebelum Commit

- Pastikan file sensitif dan build artifacts (`.env`, `.env.local`, `.env.*.local`, credential, API key, `node_modules/`, `.next/`, `dist/`, `*.log`) selalu tercantum di `.gitignore` dan **TIDAK PERNAH** ikut ter-commit.
- Wajib jalankan `git status` sebelum `git add` untuk memverifikasi daftar file yang akan di-stage.

## 3. Standar Pesan Commit (Conventional Commits)

Gunakan format Conventional Commits yang singkat, jelas, dan deskriptif:

- `feat(<scope>): <deskripsi singkat>` — penambahan fitur/modul baru
- `fix(<scope>): <deskripsi singkat>` — perbaikan bug
- `chore(<scope>): <deskripsi singkat>` — konfigurasi, tooling, atau dokumentasi
- `test(<scope>): <deskripsi singkat>` — penambahan/perbaikan pengujian

Contoh:
- `feat(api): add whatsapp webhook endpoint with redis debouncing`
- `feat(web): add product catalog table and csv import`
- `fix(db): prevent negative stock on concurrent order creation`

## 4. Auto Commit & Push Setelah Verifikasi

Setiap kali menyelesaikan satu tahap/perubahan **DAN** seluruh verifikasi (`typecheck`, `test`, dll.) lulus tanpa error, langsung jalankan:

1. Cek `git status` (pastikan tidak ada file sensitif).
2. `git add .` (atau stage file terkait secara eksplisit).
3. `git commit -m "<pesan-commit-conventional>"`
4. `git push -u origin <nama-branch-aktif>`

## 5. Laporan Akhir Setelah Push

Setiap kali selesai push, wajib melaporkan kepada user:
- Nama branch yang di-push.
- Ringkasan commit (hash & pesan commit).
- Status kesiapan branch untuk di-merge / dibuatkan Pull Request ke `main`.
