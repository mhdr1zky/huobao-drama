export function writerBrief(mode) {
  return [
    'Adaptasikan seluruh sumber menjadi drama bahasa Indonesia. Jaga alur sampai akhir, waktu pengungkapan, maksud dan urutan ucapan. Gunakan sapaan sesuai hubungan tokoh. Pertahankan dialog Indonesia yang sudah alami. Terjemahkan sumber asing secara idiomatis.',
    'Mulai setiap adegan dengan ## S01 | INT · Lokasi | Waktu atau EXT. Nomori berurutan. Jelaskan posisi awal, aksi yang terlihat, reaksi dan keadaan akhir. Jaga kesinambungan pakaian, benda, gerak dan arah pandang. Jangan mengarang konflik atau penutup baru.',
    'Tulis satu giliran per baris dalam format Rani: "Aku pulang." atau Rani (O.S.): "Tunggu." Pertahankan penanda narator. Pisahkan aksi, intonasi dan jeda ke paragraf sendiri. Tempatkan [SFX] dan [BGM] di baris tersendiri pada momen perubahan bunyi. Jangan menambah dialog pada adegan hening.',
    mode === 'native'
      ? 'Video dengan audio bawaan. Beri ruang untuk tarikan napas, jeda dan reaksi. Bagi percakapan panjang pada perpindahan giliran secara alami. Jelaskan siapa yang terlihat berbicara dan siapa yang mendengarkan. Pertahankan suasana bunyi antarpotongan.'
      : 'Audio Induk / ElevenLabs. Gunakan nama pembicara yang sama persis di setiap giliran. Isi kutipan hanya dengan kata yang dibaca. Biarkan durasi mengikuti rekaman. Jangan mengarang timestamp atau mengubah rekaman yang dikunci.',
  ].join('\n')
}

// Check the generated draft only. Manual edits and old scripts stay readable.
export function checkWriterDraft(text) {
  let scene = 0, hasBody = false
  for (const [index, raw] of text.split(/\r?\n/).entries()) {
    const line = raw.trim()
    if (!line) continue
    const at = 'Baris ' + (index + 1) + ' — '
    const heading = line.match(/^##\s+S(\d+)\s*\|\s*(?:INT|EXT)\s*·\s*([^|]+)\|\s*([^|]+)$/i)
    if (heading && heading[2].trim() && heading[3].trim()) {
      if (scene && !hasBody) return at + 'Adegan sebelumnya kosong.'
      if (Number(heading[1]) !== scene + 1) return at + 'Periksa urutan nomor adegan mulai S01.'
      scene++
      hasBody = false
      continue
    }
    if (!scene || /^#|^\x60{3}/.test(line)) return at + 'Gunakan judul adegan ## S01 | INT · Lokasi | Waktu atau EXT tanpa pengantar.'
    if (/^\[(SFX|BGM)\]\s*:?\s*$/i.test(line)) return at + 'Lengkapi arahan bunyi.'
    if (/^[\p{L}][\p{L}\p{M}\d .’'-]{0,49}(?:\s*\(O\.S\.\))?[:：]/iu.test(line)) {
      const speech = line.slice(line.search(/[:：]/u) + 1).trim()
      if (!/^(?:"[^"]+"|“[^”]+”)$/u.test(speech) || !speech.slice(1,-1).trim() || /^["“]\s*\(/u.test(speech)) {
        return at + 'Tulis satu giliran Nama: "Ucapan". Pisahkan arahan akting ke paragraf aksi.'
      }
    }
    hasBody = true
  }
  return scene && hasBody ? '' : 'Lengkapi isi adegan terakhir.'
}
