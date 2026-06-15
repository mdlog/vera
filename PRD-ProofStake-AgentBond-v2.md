# PRD — ProofStake / AgentBond (v2.0)
### Lapisan Akuntabilitas Ekonomi + Asuransi untuk Agen AI On-Chain di Mantle

**Versi:** 2.0 (reposisi & koreksi klaim — lihat Changelog di §0)
**Tanggal:** 15 Juni 2026
**Penulis:** (Solo Builder)
**Target:** Mantle Turing Test Hackathon 2026 — Fase II "AI Awakening"
**Track utama:** **AI × RWA (Track 3)** · **Sumbu lintas-track:** Blockchain for Good Alliance (transparansi & perlindungan)
**Status:** Draft tereposisi — siap untuk eksekusi slice MVP atau pitch grant

---

## 0. Changelog v1.0 → v2.0 (apa yang berubah & kenapa)

Versi ini adalah hasil review panel (persona juri + analis). Perubahan utama, semuanya untuk **menutup celah yang akan ditembak juri**:

| # | Perubahan | Alasan |
|---|-----------|--------|
| C1 | **Track utama pindah dari Track 6 → Track 3 (AI × RWA).** | Track 6 ("Agentic Wallets & Economy") secara eksplisit terikat pada **Byreal Skills CLI**, yang tidak kita pakai → risiko dianggap *off-brief*. Track 3 ("automated risk management untuk aset seperti USDY/mETH") adalah deskripsi harfiah dari bond + asuransi + slashing. |
| C2 | **"Reputasi terverifikasi" → "reputasi ter-atestasi" (attested).** | Skor diisi oleh attester ter-allowlist via `recordOutcome`, `evidenceHash` tidak diverifikasi on-chain. Kata "verified/trustless" mengundang pertanyaan yang meruntuhkan demo. Jujur = "attested, validasi terdesentralisasi di roadmap". |
| C3 | **Klaim "primitif pertama/baru" dihapus.** | EigenCloud (insured sovereign AI agents + slashing), Nexus Mutual (payout korban dari stake), dan ERC-8004 sendiri (sudah menspesifikasikan bond + slashing + reputasi portabel) menempati niche ini. Reframe: *komposisi* Mantle-native, ERC-8004-keyed, retail-claimable — bukan "pertama". |
| C4 | **Klaim "ERC-8183 sudah diadopsi" diperbaiki.** | ERC-8183 adalah *proposal* Maret 2026 (Virtuals + EF); implementasi live hanya di BNB Chain, **belum di Mantle**. Disebut sebagai "proposal, out-of-scope". |
| C5 | **Lubang solvency asuransi ditutup.** | Tambah: pool **pre-seeded**, **coverage cap per-agen = min(bond, capValue)**, payout tidak boleh melebihi saldo pool. Mencegah janji "terlindungi" yang hanya di atas kertas. |
| C6 | **Lubang sentralisasi klaim diakui & dimitigasi.** | Resolusi klaim diframe jujur sebagai **optimistic-escrow + multisig backstop**, juri terdesentralisasi di roadmap. **Bond dikunci saat `fileClaim` (bukan saat slash)** untuk menutup celah withdraw-cooldown gaming. |
| C7 | **Feature (a) "on-chain AI performance benchmark" TIDAK diklaim.** | Kita mem-benchmark *akuntabilitas* ("siapa yang membayar saat AI gagal"), bukan performa AI. Mengklaim feature (a) mengundang pertanyaan yang menjatuhkan. |
| C8 | **Sudut AI × RWA + momen "agent self-correction" ditambahkan.** | Demo agent mengelola posisi yield **USDY/mETH** nyata; satu momen live di mana agen di-slash lalu *memulihkan* reputasinya → menyentuh feature transparansi/live-stream (c). |

> **Status fakta yang sudah diverifikasi:** ERC-8004 (Identity + Reputation + Validation Registry) **terkonfirmasi live di Mantle mainnet sejak 16 Feb 2026**. Deadline Fase 2 **terkonfirmasi 2026-06-15 15:59 UTC**. Etherspot Prime SDK + Arka Paymaster **terkonfirmasi tersedia di Mantle** (ERC-4337). Alamat registry ERC-8004 di Mantle **belum ditarik** — wajib diverifikasi sebelum kode bergantung padanya, atau di-mock.

---

## 1. Ringkasan Eksekutif

ProofStake (protokol) dengan produk konsumen AgentBond adalah **lapisan akuntabilitas ekonomi untuk agen AI on-chain** — khususnya agen yang mengelola **Real-World Assets (RWA)** di Mantle seperti **USDY (Ondo)** dan **mETH**.

Ekosistem sudah bisa *menerbitkan* identitas agen (ERC-8004, live di Mantle), tetapi belum menjawab pertanyaan paling penting bagi siapa pun yang mendelegasikan modal RWA ke agen otonom: **"Kalau agen ini gagal atau curang mengelola aset saya, siapa yang menanggung kerugiannya, dan bagaimana saya tahu rekam jejaknya nyata?"**

ProofStake menjawabnya dengan tiga mekanisme yang saling terkait:

1. **Bond (jaminan ekonomi)** — Agen mengunci jaminan (MNT/USDC) sebagai *skin in the game*.
2. **Reputasi ter-atestasi & portabel** — Skor on-chain yang berubah hanya karena **atestasi outcome** (dari attester ter-allowlist / adapter Validation Registry ERC-8004), tercatat eksplisit & dapat diaudit. *(Bukan "terverifikasi" — lihat §6.2 untuk model kepercayaan yang jujur.)*
3. **Asuransi & slashing** — Jika agen melanggar/gagal validasi, bond di-slash dan pool asuransi membayar korban **hingga batas coverage yang solvent** (§6.3).

Posisi jujur: **bukan** "primitif pertama", melainkan **komposisi Mantle-native yang men-*keyed* ke ERC-8004 dan membuat proteksi bisa diklaim oleh pengguna ritel** — menggabungkan ide bond/slashing (gaya restaking) + asuransi korban (gaya Nexus Mutual) + identitas agen (ERC-8004) menjadi satu lapisan yang bisa dipanggil aplikasi RWA Mantle.

> **Yang kami klaim:** lapisan akuntabilitas yang membuat benchmark on-chain *layak dipercaya* — benchmark tentang **SIAPA YANG MEMBAYAR saat AI salah**.
> **Yang TIDAK kami klaim:** "benchmark performa AI pertama" (feature a), "reputasi terverifikasi/trustless", atau "primitif baru".

---

## 2. Masalah (Problem Statement)

### 2.1 Konteks
Mantle memposisikan diri sebagai *distribution layer* untuk institusi & TradFi menuju likuiditas on-chain dan **RWA** (mitra: Ondo USDY, Ethena USDe; aset inti: mETH, fBTC, MI4). Identitas agen **ERC-8004** sudah live di Mantle mainnet (sejak 16 Feb 2026; tiga registry: Identity, Reputation, Validation). Rel commerce antar-agen **ERC-8183 masih berupa proposal (Maret 2026, Virtuals + EF), belum hadir di Mantle** → di luar lingkup kita.

Namun identitas saja tidak cukup untuk membangun **kepercayaan ekonomi**, terutama ketika agen mengelola aset bernilai nyata (RWA).

### 2.2 Masalah inti
- **Asimetri informasi.** Vault/treasury/pengguna tidak punya cara objektif menilai apakah suatu agen layak dipercaya mengelola modal RWA. Klaim performa mudah dipalsukan.
- **Tidak ada konsekuensi.** Agen yang rug / eksekusi liar / bohong performa tidak menanggung biaya apa pun.
- **Tidak ada perlindungan korban.** Bila agen gagal/curang, tidak ada mekanisme kompensasi terstruktur — fatal saat yang dikelola adalah RWA bernilai nyata.
- **Reputasi tidak portabel.** Rekam jejak di satu aplikasi tidak terbawa ke aplikasi lain.

### 2.3 Siapa yang merasakan
- **Delegator modal RWA** (ritel, treasury, vault USDY/mETH) yang ingin mempekerjakan agen tapi takut rugi.
- **Operator agen jujur** yang tak punya cara membedakan diri dari agen abal-abal.
- **Aplikasi/protokol RWA** yang ingin meng-onboard agen pihak ketiga tapi butuh jaminan kualitas + jaring pengaman.

---

## 3. Visi & Tujuan Produk

### 3.1 Visi
Menjadi lapisan akuntabilitas default yang dipakai aplikasi RWA agentic di Mantle sebelum mendelegasikan modal nyata ke agen — *"tidak ada modal RWA tanpa bond + reputasi + jaring pengaman."*

### 3.2 Tujuan (konteks hackathon)
| # | Tujuan | Ukuran keberhasilan |
|---|--------|---------------------|
| G1 | Primitif fungsional di Mantle | Kontrak ter-deploy di Mantle **testnet** (mainnet opsional) + alamat publik + jejak event di explorer |
| G2 | Demonstrasi siklus penuh **pada konteks RWA** | Agen mengelola posisi USDY/mETH demo → outcome → reputasi naik/turun → slash → klaim → payout, terekam end-to-end |
| G3 | Selaras rubrik (AI×RWA + transparansi BGA) | Lihat §11 |
| G4 | Model bisnis jelas | Mekanisme fee/premi terdokumentasi & berfungsi di kontrak |
| G5 | **Kejujuran teknis** | Semua klaim di pitch dapat dipertahankan saat ditanya juri (tidak ada "verified/first/AI-benchmark") |

### 3.3 Non-tujuan (MVP)
- Bukan membangun agen trading/yield itu sendiri (kita membangun *lapisan akuntabilitas*).
- Bukan menggantikan ERC-8004 (kita *membaca* & *memperkaya*).
- Bukan resolusi klaim terdesentralisasi penuh (MVP: optimistic-escrow + multisig; jurors di roadmap).
- Bukan integrasi ERC-8183 (masih proposal).
- Bukan audit keamanan produksi.

---

## 4. Persona & Use Case

**P1 — "Maya", Delegator RWA Ritel.** Punya 5.000 USDC, ingin agen mengelolanya ke posisi yield USDY, takut rug. Butuh sinyal kepercayaan + jaring pengaman.

**P2 — "Rendra", Operator Agen RWA.** Membangun agen yield USDY/mETH berkualitas. Ingin membedakan diri agar mendapat lebih banyak modal terdelegasi.

**P3 — "Vault RWA Protocol X", Integrator.** Hanya menerima agen dengan bond ≥ X dan skor ≥ Y. Butuh API on-chain (`isEligible`).

**User stories:** (US1) Rendra mengunci bond agar dipercaya. (US2) Maya cek skor + bond sebelum delegasi. (US3) Outcome ter-atestasi menaikkan skor. (US4) Maya `fileClaim` saat agen gagal & menerima kompensasi **hingga coverage cap**. (US5) Vault X memanggil `isEligible(agentId, minBond, minScore)`.

---

## 5. Solusi & Arsitektur

### 5.1 Gambaran arsitektur

```
┌─────────────────────────────────────────────────────────────┐
│                      LAPISAN APLIKASI                          │
│  Dashboard AgentBond (Next.js)  ·  Demo Agent RWA (skrip)     │
│                                    (kelola posisi USDY/mETH)   │
└───────────────┬──────────────────────────────┬───────────────┘
                │ (wagmi/viem)                  │ (ethers/forge script)
┌───────────────▼──────────────────────────────▼───────────────┐
│                   LAPISAN SMART CONTRACT (Mantle)              │
│  ┌──────────────┐   ┌────────────────┐   ┌─────────────────┐  │
│  │  BondVault   │──▶│ ReputationOracle│──▶│  InsurancePool  │  │
│  │stake/slash/  │   │ (skor atestasi) │   │ pre-seeded +    │  │
│  │lock-on-claim │   │                 │   │ coverage cap    │  │
│  └──────┬───────┘   └────────┬────────┘   └────────┬────────┘  │
│         └──────────┬─────────┴─────────────────────┘           │
│                    ▼                                           │
│         ┌─────────────────────────┐                           │
│         │   ProofStakeRegistry     │ (orchestrator + view)     │
│         └────────────┬─────────────┘                           │
└──────────────────────┼─────────────────────────────────────────┘
                       │ membaca
┌──────────────────────▼─────────────────────────────────────────┐
│  ERC-8004 (Identity + Reputation + Validation Registry)          │
│            — live di Mantle mainnet sejak 16 Feb 2026 —          │
└──────────────────────────────────────────────────────────────────┘
```

### 5.2 Prinsip desain
- **Tidak menduplikasi identitas:** `agentId` dari ERC-8004 Identity Registry sebagai kunci utama.
- **Reputasi berbasis atestasi (bukan klaim "verified"):** skor berubah hanya karena `recordOutcome` dari attester ter-allowlist / adapter Validation Registry. Model kepercayaannya dinyatakan eksplisit (§6.2).
- **Solvency-first:** pool tidak pernah menjanjikan payout melebihi saldo + coverage cap (§6.3).
- **Transparansi radikal:** setiap perubahan bond, skor, slash, klaim memancarkan event auditabel — selaras tema transparansi on-chain Mantle & sumbu BGA.
- **Modular & dapat diintegrasi:** aplikasi RWA lain cukup memanggil view (`isEligible`, `getScore`, `getBond`, `getAgentProfile`).

---

## 6. Spesifikasi Smart Contract (MVP)

> Spesifikasi fungsional tingkat PRD. Solidity ^0.8.24, Foundry, deploy ke Mantle testnet.

### 6.1 `BondVault`
**Tanggung jawab:** menyimpan jaminan agen, mengunci saat klaim, memproses slashing.

| Fungsi | Deskripsi |
|--------|-----------|
| `depositBond(uint256 agentId, uint256 amount)` | Agen mengunci bond. |
| `requestWithdraw(uint256 agentId, uint256 amount)` | Mulai cooldown (mis. 7 hari). |
| `withdrawBond(uint256 agentId)` | Tarik setelah cooldown, **hanya jika tidak ada klaim aktif & bond tidak terkunci**. |
| `lockForClaim(uint256 agentId)` | **Dipanggil `InsurancePool` saat `fileClaim`** → kunci bond agar agen tidak kabur sebelum klaim diputus. (Menutup celah withdraw-cooldown gaming.) |
| `slash(uint256 agentId, uint256 amount, bytes32 reasonHash)` | Hanya `ProofStakeRegistry`. Potong bond → kirim ke `InsurancePool`. Emit `Slashed`. |
| `bondOf(uint256 agentId) → uint256` | View. |

**State:** `bond`, `unlockAt`, `lockedForClaim`. **Event:** `BondDeposited`, `BondWithdrawRequested`, `BondLocked`, `BondWithdrawn`, `Slashed`.

### 6.2 `ReputationOracle`
**Tanggung jawab:** menghitung & menyimpan skor reputasi portabel **ter-atestasi**.

| Fungsi | Deskripsi |
|--------|-----------|
| `recordOutcome(uint256 agentId, bool success, uint256 weight, bytes32 evidenceHash)` | Dipanggil attester ter-allowlist / adapter Validation Registry. Memperbarui skor. |
| `scoreOf(uint256 agentId) → uint256` | View (skala 0–1000). |
| `setAttester(address attester, bool allowed)` | Admin/governance allowlist. |

**Model kepercayaan (dinyatakan jujur):** skor adalah agregat **outcome yang di-*atestasi*** oleh address ter-allowlist; `evidenceHash` adalah pointer bukti off-chain yang **tidak diverifikasi on-chain**. Karena itu ini **reputasi ter-atestasi, bukan "terverifikasi"**. Jalur menuju verifiability nyata (roadmap): ikat outcome ke kondisi on-chain objektif yang bisa direkonstruksi (PnL posisi USDY/mETH, atestasi Validation Registry ERC-8004), sehingga skor bisa dihitung ulang dari data chain mentah.
**Formula MVP:** EMA rasio keberhasilan berbobot, di-decay seiring waktu. *(Untuk slice tersempit, boleh distub jadi +/- sederhana.)*
**Event:** `OutcomeRecorded`, `ScoreUpdated`, `AttesterSet`.

### 6.3 `InsurancePool` (solvency-first)
**Tanggung jawab:** menampung pre-seed + dana slash + premi, membayar klaim sah **dalam batas solvent**.

| Fungsi | Deskripsi |
|--------|-----------|
| `seed(uint256 amount)` | **Pra-pendanaan pool** (sponsor/protokol) agar payout tidak bergantung semata pada bond agen yang gagal. |
| `fundFromSlash(uint256 amount)` | Terima dana dari `BondVault` saat slash. |
| `fileClaim(uint256 agentId, uint256 amount, bytes32 evidenceHash)` | Korban mengajukan klaim → **memicu `BondVault.lockForClaim`**. Masuk antrean. |
| `resolveClaim(uint256 claimId, bool approved)` | **Optimistic-escrow + multisig backstop** (roadmap: jurors terdesentralisasi). Jika disetujui, payout = `min(klaim, coverageCap(agentId), poolBalance)`. |
| `coverageCap(uint256 agentId) → uint256` | **= min(bond, capValue)** — payout per-agen tak boleh melebihi ini. |
| `poolBalance() → uint256` | View. |

**Invariant kunci:** payout ≤ `coverageCap` **dan** payout ≤ `poolBalance` (tidak pernah janji yang tak bisa dibayar). **Event:** `Seeded`, `ClaimFiled`, `ClaimResolved`, `PayoutSent`, `PoolFunded`.

### 6.4 `ProofStakeRegistry` (orchestrator)
| Fungsi | Deskripsi |
|--------|-----------|
| `isEligible(uint256 agentId, uint256 minBond, uint256 minScore) → bool` | View kunci untuk integrator RWA. |
| `getAgentProfile(uint256 agentId) → (bond, score, activeClaims, coverageCap, identityURI)` | Agregasi profil. |
| `triggerSlash(uint256 agentId, uint256 amount, bytes32 reasonHash)` | Otorisasi → `BondVault.slash`. |
| `feeBps()` / `collectFee()` | Fee protokol (§9). |

---

## 7. Alur Pengguna (User Flows)

### 7.1 Onboarding agen RWA (Rendra)
1. Rendra punya `agentId` ERC-8004 → connect wallet.
2. `approve` → `depositBond(agentId, 1000 USDC)`.
3. Profil muncul: badge "Bonded ✅", coverage cap, skor awal netral.
*(AA gasless via Etherspot opsional — bukan jalur kritis; wallet biasa sebagai fallback.)*

### 7.2 Membangun reputasi (konteks RWA)
1. Agen mengelola posisi yield **USDY/mETH** demo.
2. Attester / Validation Registry memanggil `recordOutcome(...)` berdasarkan outcome posisi.
3. Skor diperbarui on-chain; dashboard menampilkan grafik.

### 7.3 Delegasi modal (Maya)
1. Maya cek profil: bond 1.000 USDC, skor 780/1000, coverage cap, 0 klaim aktif.
2. Integrator verifikasi `isEligible(agentId, 500e6, 700)` → `true` → delegasi.

### 7.4 Pelanggaran → slash → klaim (jalur kritis demo)
1. Agen demo bertindak buruk terhadap posisi RWA-nya **secara observabel on-chain** (mis. task yang men-*assert* gagal / atestasi negatif Validation Registry), **bukan tombol yang ditekan off-screen**.
2. `triggerSlash` terpicu dari kondisi itu → bond dipotong → dana masuk `InsurancePool`. Skor turun tajam.
3. Maya `fileClaim(...)` → bond agen **terkunci** otomatis.
4. `resolveClaim(approved=true)` → payout = `min(klaim, coverageCap, poolBalance)` terkirim ke Maya.
5. **Momen live untuk transparansi (feature c):** agen lalu **beradaptasi** — top-up bond + memperoleh `recordOutcome` positif → skor pulih di layar. *"Tonton agen di-slash, lalu memperbaiki reputasinya secara real-time."*
6. Dashboard/explorer menampilkan seluruh jejak event.

---

## 8. Lingkup MVP (Scope)

### 8.1 In-scope (slice yang realistis)
- 4 kontrak (BondVault, ReputationOracle, InsurancePool, ProofStakeRegistry) ter-deploy di **Mantle testnet**.
- Baca `agentId` ERC-8004 (atau mock interface jika alamat registry tak terverifikasi cepat).
- **Satu `forge script`** menjalankan siklus penuh §7.4 end-to-end + emit semua event (ini *adalah* demo).
- Konteks RWA: agen demo mengelola posisi USDY/mETH (boleh disimulasikan).
- (Opsional) dashboard read-only `getAgentProfile`.
- Semua event terlihat di explorer.

### 8.2 Out-of-scope (roadmap — sebutkan di pitch)
- Resolusi klaim terdesentralisasi (jurors/voting) — MVP: optimistic-escrow + multisig.
- Verifiability reputasi penuh (rekonstruksi skor dari PnL on-chain).
- AA gasless penuh, deploy mainnet.
- Integrasi ERC-8183 (masih proposal).
- Premi aktuaria dinamis, tokenomics, audit profesional.

---

## 9. Model Bisnis

| Sumber pendapatan | Mekanisme |
|-------------------|-----------|
| **Premi asuransi** | Agen bayar premi periodik (bps dari bond) untuk menjaga cover aktif. |
| **Protocol fee** | Fee kecil (0,5–1%) dari setiap penyelesaian klaim / slash payout. |
| **Integration fee (roadmap)** | Aplikasi RWA pemakai API kelayakan berlangganan fitur premium (analitik, webhook). |

Framing BGA: **"sistem yang lebih baik, bukan PnL tertinggi"** — kami menjual *kepercayaan & perlindungan* untuk modal RWA, bukan return.

---

## 10. Tech Stack

| Lapisan | Pilihan |
|---------|---------|
| Smart contract | Solidity ^0.8.24, Foundry |
| Jaringan | **Mantle testnet (Sepolia)** → mainnet opsional |
| Account abstraction | Etherspot Prime SDK + Arka Paymaster (**opsional**, bukan jalur kritis) |
| Frontend | Next.js + wagmi + viem + Tailwind (opsional read-only) |
| Identitas agen | ERC-8004 (live di Mantle) — baca atau mock |
| Aset RWA demo | USDY / mETH (simulasi diperbolehkan) |
| Oracle harga (jika perlu) | Pyth / RedStone |

---

## 11. Pemetaan ke Rubrik Juri (tereposisi)

| Kriteria | Bobot | Bagaimana ProofStake memenuhinya |
|----------|-------|----------------------------------|
| Teknis | 15 | 4 kontrak terintegrasi, baca ERC-8004, slashing & escrow benar, **invariant solvency** eksplisit. |
| Kecocokan ekosistem | 10 | Dibangun di atas ERC-8004 (fondasi penyelenggara), aset RWA Mantle (USDY/mETH), melengkapi—bukan menyaingi—agen. |
| Potensi bisnis | 10 | Model fee/premi jelas & berfungsi. |
| Inovasi | 10 | **Komposisi** Mantle-native, ERC-8004-keyed, retail-claimable (bukan klaim "pertama"). |
| User experience | 5 | Dashboard yang menampilkan kepercayaan + coverage secara visual. |
| Track-specific (**AI × RWA**) + sumbu transparansi BGA | 50 | Manajemen risiko otomatis untuk aset RWA, perlindungan korban, auditabilitas penuh — persis deskripsi Track 3 + sumbu BGA. |

> **Yang sengaja TIDAK diklaim:** feature (a) "benchmark performa AI pertama". Kami mengklaim delta jujur: *"lapisan akuntabilitas yang membuat benchmark on-chain layak dipercaya."*

---

## 12. Timeline / Jalur Eksekusi

> Realitas: pada tanggal pembuatan v2 ini repo masih kosong & deadline = hari ini. Bila memilih jalur build, ini urutan jam-demi-jam tersempit:

| Urutan | Fokus | Output |
|------|-------|--------|
| h0 | `forge init`; 4 kontrak tipis (tanpa EMA/decay/cooldown rumit di jalur kritis) | Semua compile |
| h0–1 | Guardrail: `lockForClaim` saat `fileClaim`; pool pre-seed; coverage cap | Lubang solvency & gaming tertutup di layar |
| h1–2 | **Satu `forge script`** siklus penuh §7.4 + emit event | Demo = skrip ini |
| h2–3 | Deploy ke Mantle testnet, jalankan skrip, capture tx hash + jejak event | Beda antara "submission" vs "tidak" |
| h3+ | Video <3 menit (narasi "tanpa ProofStake Maya rugi total; dengan ProofStake terlindungi") + README jujur dgn alamat publik | Submission siap |
| sisa | (opsional) 1 halaman read-only `getAgentProfile` | Jangan blokir submission demi UI |

**Cut-list (jika mepet):** Etherspot AA, deploy mainnet, dashboard multi-page, agen kedua (gabung jadi 1 EOA good→bad), EMA+decay, subgraph, premi dinamis, thread X, tokenomics.

---

## 13. Risiko & Mitigasi

| Risiko | Dampak | Mitigasi |
|--------|--------|----------|
| Repo kosong di deadline | Tidak ada submission | Slice tersempit §12; skrip + explorer = demo; testnet, bukan mainnet. |
| Mismatch "Human vs AI" live-stream | Plafon nilai turun | Momen self-correction §7.4(5) sebagai patch positioning (bukan jalan menang main-track). |
| Integrasi ERC-8004 rumit | Mundur jadwal | Mock interface dulu; baca nyata hanya jika alamat+ABI terkonfirmasi <15 menit. |
| Resolusi klaim disebut sentralistik | Skor turun | Framing jujur: optimistic-escrow + multisig backstop; jurors di roadmap. |
| Dianggap tak orisinal | Inovasi turun | Sitir EigenCloud/Nexus Mutual/ERC-8004 sebagai *"kenapa ini penting"*, bersaing di **API integrator + UX proteksi ritel**. |
| Off-brief Track 6 | Salah alokasi prize | Submit di **Track 3 (AI × RWA)**, bukan Track 6. |

---

## 14. Metrik Sukses (Demo)

- ✅ 4 kontrak ter-deploy dengan alamat publik di Mantle **testnet**.
- ✅ Siklus penuh (stake → outcome → slash → klaim → payout) live, dipicu kondisi observabel (bukan tombol tersembunyi).
- ✅ **Invariant solvency terlihat:** payout ≤ coverage cap & ≤ saldo pool.
- ✅ Semua event transparan & auditabel di explorer.
- ✅ Video <4 menit, satu narasi proteksi RWA.
- ✅ Pitch tidak mengandung klaim "verified / first / AI-performance benchmark".

---

## 15. Lampiran — Pertanyaan Terbuka

1. USDC, MNT, atau keduanya sebagai aset bond? (Rekomendasi: USDC untuk kejelasan nilai.)
2. Aset RWA demo: USDY atau mETH? (Rekomendasi: USDY — narasi proteksi yield paling jelas.)
3. Alamat registry ERC-8004 di Mantle — tarik & verifikasi, atau mock? (Verifikasi <15 menit, else mock.)
4. `capValue` untuk coverage cap — flat atau % bond? (Rekomendasi: `min(bond, flatCap)` untuk MVP.)
5. Tambah satu integrator demo (vault RWA dummy) untuk memperkuat narasi "dipakai aplikasi lain"? (Nice-to-have.)
