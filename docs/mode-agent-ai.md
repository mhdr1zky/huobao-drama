# Mode Agent AI

Dengan Mode Agent AI, Codex, Antigravity, atau klien MCP lokal lain mengerjakan naskah, storyboard, dan aset dari chat. Huobao menyimpan hasil langsung ke proyek. Akun, model, dan kuota yang dipakai mengikuti klien agent. Kolom API key teks dan gambar di Huobao tidak diperlukan.

## Sambungkan klien

1. Jalankan Huobao di komputer yang sama dengan klien agent. Buka **Pengaturan → AI → Mode Agent AI**, lalu pilih **Aktifkan Mode Agent AI**.
2. Tambahkan server lokal `huobao` dengan transport **STDIO**.
   - **Codex Desktop atau CLI** — pilih **Salin konfigurasi Codex**. Tambahkan blok tersebut ke `config.toml` Codex. Jika entri `[mcp_servers.huobao]` sudah ada, perbarui entri itu. Di Desktop, command, args dan environment yang sama juga dapat diatur melalui **Settings → MCP servers**. Muat ulang server dan buka chat baru. [Dokumentasi Codex](https://learn.chatgpt.com/docs/extend/mcp?surface=cli)
   - **Antigravity Desktop** — pilih **Salin konfigurasi Antigravity**. Di Antigravity, buka **Customizations → Installed → MCP Servers**. Gunakan **Copy Config File Path** untuk membuka konfigurasi dan gabungkan entri `huobao` ke dalam `mcpServers`. Muat ulang server dan buka chat. [Dokumentasi Antigravity](https://antigravity.google/docs/mcp/)
   - **Klien lain** — gunakan `command`, `args`, dan `env` dari konfigurasi Antigravity pada server STDIO lokal klien tersebut.
3. Klik **Salin prompt uji** dan tempel ke chat. Agent memanggil `get_usage_guide` dan `list_projects`. Klik **Muat ulang** di Pengaturan untuk melihat waktu permintaan MCP terakhir.

Konfigurasi yang disalin menunjuk ke launcher dan berkas koneksi lokal yang dikelola Huobao. Biarkan Huobao berjalan saat agent mengerjakan tugas. Mode ini ditujukan untuk Huobao Desktop atau instalasi Huobao lokal dari repo. Akses server melalui LAN atau klien cloud memerlukan jalur koneksi yang berbeda.

## Mulai langsung dari chat

Sebut nama proyek dan nomor episode. Agent dapat mencari ID yang tepat melalui `list_projects` dan `list_episodes`. Contoh:

> Gunakan MCP Huobao. Di proyek “Judul Proyek”, episode 3, periksa naskah dan shot yang ada. Rewrite naskah dari sumber, lengkapi data karakter, adegan dan properti, buat storyboard, lalu buat serta pasang gambar untuk karakter dan properti yang belum punya referensi. Simpan hasilnya ke Huobao, periksa apa yang masih tertunda, dan beri saya ID tugasnya.

Agent memakai `start_work` untuk membuat tugas, membaca konteks episode, lalu menyimpan hasil dengan `save_script`, `save_assets`, dan `save_storyboard`. Untuk storyboard yang sudah ada, agent bisa melengkapi prompt lewat `update_shot_prompts`. Minta agent memakai `inspect_episode` untuk menemukan prompt, gambar, dan keyframe yang kosong serta melihat status dan error render terakhir. Permintaan untuk menimpa pekerjaan lama perlu persetujuan di chat.

Untuk gambar, agent memanggil `get_asset_brief`, membuat gambar menggunakan alat klien, menyalin file PNG, JPEG, atau WebP ke folder tugas yang dikembalikan, lalu memakai `attach_asset_image`. Huobao menampilkan hasil pada aset yang benar. Klien dengan kemampuan teks saja bisa menyimpan brief gambar sebagai pekerjaan tertunda.

Buka kembali episode atau klik **Muat ulang** untuk melihat hasil yang disimpan dari chat. Pembuatan video dan audio tetap mengikuti konfigurasi pipeline terkait.

## Pindah agent

Sebelum berpindah, minta agent menyimpan keputusan dan langkah berikutnya lewat `checkpoint_work`. Di klien lain yang sudah tersambung, tempel:

> Gunakan MCP Huobao dan panggil get_work untuk tugas **ID-TUGAS**. Periksa naskah, storyboard, aset dan catatan terakhir, lalu lanjutkan pekerjaan yang tersisa. Verifikasi hasil yang tersimpan dan perbarui catatan tugas.

Jika ID tidak diketahui, minta agent mencari tugas dengan `list_work` pada episode tersebut. Data episode, riwayat penulisan, dan catatan tugas tersedia bagi klien yang terhubung ke instalasi Huobao yang sama. Untuk kembali ke provider langsung, buka Pengaturan lalu pilih **Pakai Mode API**.
