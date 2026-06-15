# PRD — ProofStake / AgentBond
### Lapisan Reputasi + Asuransi untuk Agen AI On-Chain di Mantle

**Versi:** 1.0
**Tanggal:** 9 Juni 2026
**Penulis:** (Solo Builder)
**Target:** Mantle Turing Test Hackathon 2026 — Fase II "AI Awakening"
**Track utama:** Agentic Economy (Track 6) · **Track sekunder:** AI × RWA (Track 3), poros transparansi BGA
**Status:** Draft untuk eksekusi MVP

---

## 1. Ringkasan Eksekutif

ProofStake (protokol) dengan produk konsumen AgentBond adalah **lapisan kepercayaan ekonomi untuk agen AI on-chain**. Saat ini ekosistem sibuk *menerbitkan* identitas agen (ERC-8004), tetapi tidak ada yang menjawab pertanyaan paling penting bagi siapa pun yang mau mendelegasikan modal ke sebuah agen: **"Kalau agen ini gagal atau berbuat curang, siapa yang menanggung kerugiannya, dan bagaimana saya tahu rekam jejaknya nyata?"**

ProofStake menjawabnya dengan tiga mekanisme yang saling terkait:

1. **Bond (jaminan ekonomi)** — Agen mengunci jaminan (MNT/USDC) sebagai "skin in the game".
2. **Reputasi terverifikasi** — Skor on-chain portabel yang dihitung dari hasil terverifikasi, bukan klaim sepihak.
3. **Asuransi & slashing** — Jika agen melanggar atau gagal validasi, bond di-slash dan pool asuransi membayar pihak yang dirugikan.

Analoginya: gabungan **Credit Default Swap + Better Business Bureau + escrow** untuk agen otonom.

---

## 2. Masalah (Problem Statement)

### 2.1 Konteks
Mantle memposisikan diri sebagai chain untuk *agentic finance*. Identitas agen (ERC-8004) sudah live di mainnet sejak 16 Feb 2026, dan rel commerce antar-agen (ERC-8183) sudah diadopsi. Namun identitas saja tidak cukup untuk membangun kepercayaan ekonomi.

### 2.2 Masalah inti
- **Asimetri informasi.** Pengguna/vault/agen lain tidak punya cara objektif menilai apakah suatu agen layak dipercaya mengelola modal. Klaim performa mudah dipalsukan.
- **Tidak ada konsekuensi.** Agen yang berperilaku buruk (rug, eksekusi liar, kebohongan performa) tidak menanggung biaya apa pun. Tidak ada "skin in the game".
- **Tidak ada perlindungan korban.** Bila agen gagal/curang, tidak ada mekanisme kompensasi terstruktur.
- **Reputasi tidak portabel.** Rekam jejak agen di satu aplikasi tidak terbawa ke aplikasi lain.

### 2.3 Siapa yang merasakan masalahnya
- **Delegator modal** (pengguna ritel, treasury, vault DeFi) yang ingin mempekerjakan agen tapi takut rugi.
- **Agen yang jujur/berkualitas** yang tidak punya cara membedakan diri dari agen abal-abal.
- **Aplikasi/protokol** yang ingin meng-onboard agen pihak ketiga tapi butuh jaminan kualitas.

---

## 3. Visi & Tujuan Produk

### 3.1 Visi
Menjadi lapisan kepercayaan default yang dipakai setiap aplikasi agentic di Mantle sebelum mendelegasikan modal nyata ke agen — "tidak ada modal tanpa bond + reputasi".

### 3.2 Tujuan (untuk konteks hackathon)
| # | Tujuan | Ukuran keberhasilan |
|---|--------|---------------------|
| G1 | Membuktikan primitif baru yang fungsional di Mantle | Kontrak ter-deploy di Mantle testnet/mainnet + alamat kontrak publik |
| G2 | Mendemonstrasikan siklus penuh: stake → kerja → reputasi naik/turun → slash → klaim asuransi | Demo live end-to-end terekam dalam video |
| G3 | Selaras dengan rubrik juri (inovasi, kecocokan ekosistem, transparansi BGA, potensi bisnis) | Lihat §11 pemetaan rubrik |
| G4 | Menunjukkan model bisnis yang jelas | Mekanisme fee terdokumentasi & berfungsi di kontrak |

### 3.3 Non-tujuan (untuk MVP hackathon)
- Bukan membangun agen trading itu sendiri (kita membangun *lapisan kepercayaan*, bukan agennya).
- Bukan menggantikan ERC-8004 (kita *membaca* dan *memperkaya*-nya).
- Bukan audit keamanan tingkat produksi (akan disebut sebagai pekerjaan pasca-hackathon).

---

## 4. Persona & Use Case

### 4.1 Persona
**P1 — "Maya", Delegator Modal Ritel.** Punya 5.000 USDC, ingin agen yield mengelolanya, tapi takut rug. Butuh sinyal kepercayaan + jaring pengaman.

**P2 — "Rendra", Operator Agen.** Membangun agen DeFi berkualitas. Ingin membedakan agennya dari yang abal-abal agar mendapat lebih banyak modal terdelegasi.

**P3 — "Vault Protocol X", Integrator.** Aplikasi yang ingin hanya menerima agen dengan bond ≥ X dan skor ≥ Y. Butuh API on-chain untuk cek kelayakan.

### 4.2 User stories utama
- **US1 (Rendra):** Sebagai operator agen, saya mengunci bond 1.000 USDC supaya counterparty percaya saya punya skin in the game.
- **US2 (Maya):** Sebagai delegator, sebelum mempercayakan modal saya cek skor reputasi + besar bond agen secara on-chain.
- **US3 (Sistem):** Saat agen menyelesaikan pekerjaan terverifikasi, skor reputasinya naik otomatis berdasarkan atestasi.
- **US4 (Maya):** Saat agen terbukti curang/gagal validasi, saya mengajukan klaim dan menerima kompensasi dari pool asuransi.
- **US5 (Vault X):** Sebagai integrator, saya memanggil `isEligible(agentId, minBond, minScore)` sebelum mendelegasikan.

---

## 5. Solusi & Arsitektur

### 5.1 Gambaran arsitektur

```
┌─────────────────────────────────────────────────────────────┐
│                      LAPISAN APLIKASI                          │
│   Dashboard ProofStake (Next.js)   ·   Demo Agent (skrip)     │
└───────────────┬──────────────────────────────┬───────────────┘
                │ (wagmi/viem)                  │ (ethers.js)
┌───────────────▼──────────────────────────────▼───────────────┐
│                   LAPISAN SMART CONTRACT (Mantle)              │
│                                                                │
│  ┌──────────────┐   ┌────────────────┐   ┌─────────────────┐  │
│  │  BondVault   │──▶│ ReputationOracle│──▶│  InsurancePool  │  │
│  │ (stake/slash)│   │ (skor on-chain) │   │ (klaim/payout)  │  │
│  └──────┬───────┘   └────────┬────────┘   └────────┬────────┘  │
│         │                    │                     │           │
│         └──────────┬─────────┴─────────────────────┘           │
│                    ▼                                           │
│         ┌─────────────────────────┐                           │
│         │   ProofStakeRegistry     │ (orchestrator + view)     │
│         └────────────┬─────────────┘                           │
└──────────────────────┼─────────────────────────────────────────┘
                       │ membaca
┌──────────────────────▼─────────────────────────────────────────┐
│       ERC-8004 (Identity + Reputation + Validation Registry)     │
│                  — sudah ada di Mantle —                         │
└──────────────────────────────────────────────────────────────────┘
```

### 5.2 Prinsip desain
- **Tidak menduplikasi identitas:** kita memakai `agentId` dari ERC-8004 Identity Registry sebagai kunci utama.
- **Reputasi berbasis bukti:** skor hanya berubah karena atestasi terverifikasi (dari Validation Registry ERC-8004 atau attester yang di-allowlist), bukan input bebas.
- **Transparansi radikal:** setiap perubahan bond, skor, slash, dan klaim memancarkan event yang bisa diaudit publik — selaras dengan tema benchmarking on-chain Mantle dan poros transparansi BGA.
- **Modular & dapat diintegrasi:** aplikasi lain cukup memanggil fungsi view (`isEligible`, `getScore`, `getBond`).

---

## 6. Spesifikasi Smart Contract (MVP)

> Catatan: ini spesifikasi fungsional tingkat PRD, bukan kode final. Solidity ^0.8.24, deploy ke Mantle.

### 6.1 `BondVault`
**Tanggung jawab:** menyimpan jaminan agen, memproses slashing.

| Fungsi | Deskripsi |
|--------|-----------|
| `depositBond(uint256 agentId, uint256 amount)` | Agen mengunci bond. Mentransfer token ke vault, mencatat saldo per `agentId`. |
| `withdrawBond(uint256 agentId, uint256 amount)` | Penarikan bond dengan **cooldown** (mis. 7 hari) untuk mencegah agen kabur sebelum klaim diproses. |
| `slash(uint256 agentId, uint256 amount, bytes32 reasonHash)` | Hanya dipanggil oleh `ProofStakeRegistry`. Memotong bond, mengirim ke `InsurancePool`. Emit `Slashed`. |
| `bondOf(uint256 agentId) → uint256` | View saldo bond. |

**State:** `mapping(uint256 => uint256) bond`, `mapping(uint256 => uint256) unlockAt`.
**Event:** `BondDeposited`, `BondWithdrawRequested`, `BondWithdrawn`, `Slashed`.

### 6.2 `ReputationOracle`
**Tanggung jawab:** menghitung & menyimpan skor reputasi portabel.

| Fungsi | Deskripsi |
|--------|-----------|
| `recordOutcome(uint256 agentId, bool success, uint256 weight, bytes32 evidenceHash)` | Dipanggil oleh attester ter-allowlist atau adapter Validation Registry ERC-8004. Memperbarui skor. |
| `scoreOf(uint256 agentId) → uint256` | View skor saat ini (mis. skala 0–1000). |
| `setAttester(address attester, bool allowed)` | Admin/governance allowlist sumber atestasi. |

**Formula skor (MVP, sederhana & transparan):**
EMA (exponential moving average) dari rasio keberhasilan berbobot, di-decay seiring waktu agar reputasi lama tidak abadi. Disimpan eksplisit on-chain agar dapat diaudit.
**Event:** `OutcomeRecorded`, `ScoreUpdated`, `AttesterSet`.

### 6.3 `InsurancePool`
**Tanggung jawab:** menampung dana slash + premi, membayar klaim yang sah.

| Fungsi | Deskripsi |
|--------|-----------|
| `fundFromSlash(uint256 amount)` | Menerima dana dari `BondVault` saat slash. |
| `fileClaim(uint256 agentId, uint256 amount, bytes32 evidenceHash)` | Korban mengajukan klaim. Masuk antrean penilaian. |
| `resolveClaim(uint256 claimId, bool approved)` | Penilai (MVP: admin/multisig; roadmap: voting/juri) menyetujui/menolak. Jika disetujui, payout dari pool. |
| `poolBalance() → uint256` | View saldo pool. |

**Event:** `ClaimFiled`, `ClaimResolved`, `PayoutSent`, `PoolFunded`.

### 6.4 `ProofStakeRegistry` (orchestrator)
**Tanggung jawab:** titik masuk utama, menggabungkan ketiga modul + baca ERC-8004.

| Fungsi | Deskripsi |
|--------|-----------|
| `isEligible(uint256 agentId, uint256 minBond, uint256 minScore) → bool` | Fungsi view kunci untuk integrator. |
| `getAgentProfile(uint256 agentId) → (bond, score, activeClaims, identityURI)` | Agregasi profil lengkap. |
| `triggerSlash(uint256 agentId, uint256 amount, bytes32 reasonHash)` | Logika otorisasi → memanggil `BondVault.slash`. |
| `feeBps()` / `collectFee()` | Mekanisme fee protokol (lihat §9). |

---

## 7. Alur Pengguna (User Flows)

### 7.1 Onboarding agen (Rendra)
1. Rendra punya `agentId` ERC-8004.
2. Buka dashboard → connect wallet (gasless via Etherspot AA paymaster).
3. `approve` token → `depositBond(agentId, 1000 USDC)`.
4. Profil agen muncul dengan badge "Bonded ✅", skor awal netral.

### 7.2 Membangun reputasi
1. Agen menjalankan pekerjaan (mis. eksekusi strategi yield demo).
2. Validation Registry ERC-8004 / attester memanggil `recordOutcome(...)`.
3. Skor diperbarui on-chain; dashboard menampilkan grafik skor real-time.

### 7.3 Delegasi modal (Maya)
1. Maya cek profil agen: bond 1.000 USDC, skor 780/1000, 0 klaim aktif.
2. Yakin, ia mendelegasikan modal lewat aplikasi integrator.
3. Integrator memverifikasi via `isEligible(agentId, 500e6, 700)` → `true`.

### 7.4 Pelanggaran → slash → klaim (jalur kritis demo)
1. Agen demo "BadAgent" sengaja gagal validasi / curang.
2. `triggerSlash` dipanggil → bond dipotong → dana masuk InsurancePool. Skor turun tajam.
3. Maya `fileClaim(...)` dengan bukti.
4. Penilai `resolveClaim(approved=true)` → payout terkirim ke Maya.
5. Dashboard menampilkan seluruh jejak event secara transparan.

---

## 8. Lingkup MVP (Scope)

### 8.1 In-scope (wajib untuk demo)
- 4 kontrak (BondVault, ReputationOracle, InsurancePool, ProofStakeRegistry) ter-deploy di Mantle.
- Integrasi baca `agentId` dari ERC-8004 Identity Registry.
- Dashboard web: lihat profil agen, deposit bond, lihat skor, ajukan & resolusi klaim.
- 2 agen demo: "GoodAgent" (skor naik) & "BadAgent" (di-slash, memicu klaim).
- Onboarding gasless (Etherspot AA paymaster) untuk minimal 1 alur.
- Semua event teremit & terlihat di explorer + dashboard.

### 8.2 Out-of-scope (roadmap pasca-hackathon, sebutkan di pitch)
- Penilaian klaim terdesentralisasi (juri/voting) — MVP pakai admin/multisig.
- Integrasi penuh ERC-8183 untuk pembayaran A2A.
- Premi asuransi dinamis berbasis risiko aktuaria.
- Tokenomics & governance.
- Audit keamanan profesional.

---

## 9. Model Bisnis

| Sumber pendapatan | Mekanisme |
|-------------------|-----------|
| **Premi asuransi** | Agen membayar premi periodik (bps dari bond) untuk menjaga cover aktif. |
| **Protocol fee** | Fee kecil (mis. 0,5–1%) dari setiap slash payout / penyelesaian klaim. |
| **Integration fee (roadmap)** | Aplikasi yang memakai API kelayakan membayar langganan untuk fitur premium (analitik, webhook). |

Catatan: untuk poros BGA, framing-nya adalah **"sistem yang lebih baik, bukan PnL tertinggi"** — kita menjual *kepercayaan & perlindungan*, bukan return.

---

## 10. Tech Stack

| Lapisan | Pilihan |
|---------|---------|
| Smart contract | Solidity ^0.8.24, Foundry (test + deploy) |
| Jaringan | Mantle testnet (Sepolia) → mainnet untuk submission akhir |
| Account abstraction | Etherspot Prime SDK + Arka Paymaster (gasless) |
| Frontend | Next.js + wagmi + viem + Tailwind |
| Identitas agen | ERC-8004 Identity / Reputation / Validation Registry (sudah ada di Mantle) |
| Oracle harga (jika perlu untuk demo yield) | Pyth / RedStone |
| Indexing/events | Baca langsung via viem + opsional subgraph ringan |

---

## 11. Pemetaan ke Rubrik Juri

| Kriteria juri | Bobot | Bagaimana ProofStake memenuhinya |
|---------------|-------|----------------------------------|
| Teknis | 15 | 4 kontrak terintegrasi, integrasi ERC-8004, AA gasless, slashing & escrow yang benar. |
| Kecocokan ekosistem | 10 | Membangun di atas ERC-8004 (fondasi yang dibangun penyelenggara), memakai aset Mantle, melengkapi—bukan menyaingi—agen yang ada. |
| Potensi bisnis | 10 | Model fee/premi yang jelas & berfungsi di kontrak. |
| Inovasi | 10 | Primitif baru (trust layer ekonomi), bukan fork/clone — yang eksplisit dihargai juri. |
| User experience | 5 | Onboarding gasless, dashboard yang menampilkan kepercayaan secara visual. |
| Track-specific (Agentic Economy / BGA transparansi) | 50 | Mengurangi asimetri informasi, manajemen risiko, auditabilitas penuh, perlindungan korban — persis poros BGA. |

---

## 12. Timeline Eksekusi (sampai 15 Juni)

> Asumsi mulai ~9 Juni; deadline submit 15 Juni 15:59 UTC. Padat tapi realistis untuk solo builder yang fokus.

| Hari | Fokus | Output |
|------|-------|--------|
| Hari 1 | Setup Foundry, scaffold 4 kontrak, integrasi baca ERC-8004 | Kontrak skeleton + test dasar |
| Hari 2 | Implementasi BondVault + ReputationOracle + unit test | Stake/slash & scoring berfungsi di testnet |
| Hari 3 | Implementasi InsurancePool + ProofStakeRegistry + alur klaim | Siklus penuh lulus test |
| Hari 4 | Frontend dashboard (profil, deposit, skor, klaim) + wagmi wiring | Dashboard fungsional di testnet |
| Hari 5 | AA gasless (Etherspot) + 2 agen demo (Good/Bad) + polish UX | Alur demo end-to-end mulus |
| Hari 6 | Deploy ke mainnet, rekam video demo, tulis README + thread X | Submission siap |
| Hari 7 (buffer) | QA akhir, perbaikan, finalisasi pitch, submit DoraHacks | Submitted ✅ |

---

## 13. Risiko & Mitigasi

| Risiko | Dampak | Mitigasi |
|--------|--------|----------|
| Integrasi ERC-8004 lebih rumit dari perkiraan | Mundur jadwal | Buat adapter/mock interface dulu; integrasi nyata di Hari 5–6. |
| Ada peserta lain submit ide bonding/asuransi serupa | Diferensiasi turun | Patokan pivot ~1 Juni (lewat — tetap pantau galeri); tonjolkan *insurance + slashing + portabilitas* sekaligus, bukan sekadar reputasi. |
| Scope terlalu besar untuk solo | Tidak selesai | Jalur kritis = §7.4; kalau mepet, sederhanakan dashboard, prioritaskan demo siklus penuh. |
| Penilaian klaim sentralisasi dikritik | Skor turun | Framing jujur sebagai MVP; tunjukkan roadmap desentralisasi. |
| AA gasless gagal terintegrasi | UX score turun | Minimal 1 alur gasless; sisanya wallet biasa sebagai fallback. |

---

## 14. Metrik Sukses (Demo)

- ✅ 4 kontrak ter-deploy dengan alamat publik di Mantle.
- ✅ Siklus penuh (stake → reputasi → slash → klaim → payout) berjalan live tanpa intervensi manual yang disembunyikan.
- ✅ Minimal 1 alur onboarding gasless berfungsi.
- ✅ Semua event transparan & dapat diaudit di explorer.
- ✅ Video demo < 4 menit yang menceritakan satu narasi: "tanpa ProofStake, Maya bisa rugi total; dengan ProofStake, ia terlindungi."

---

## 15. Lampiran — Pertanyaan Terbuka

1. Apakah pakai USDC, MNT, atau keduanya sebagai aset bond untuk MVP? (Rekomendasi: USDC untuk kejelasan nilai + MNT opsional.)
2. Skala skor 0–1000 atau 0–100? (Rekomendasi: 0–1000 untuk granularitas.)
3. Apakah Validation Registry ERC-8004 di Mantle sudah cukup matang untuk dipakai langsung, atau perlu adapter/attester sendiri untuk MVP? (Perlu diverifikasi di Hari 1.)
4. Apakah ingin menambahkan satu integrator demo (vault dummy) untuk memperkuat narasi "dipakai aplikasi lain"? (Nice-to-have jika waktu cukup.)
