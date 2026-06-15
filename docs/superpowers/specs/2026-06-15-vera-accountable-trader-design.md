# Design Spec — VERA: The Accountable Trader
### Agen LLM trading di Mantle yang edge-nya adalah akuntabilitas verifiable, di atas protokol ProofStake

**Tanggal:** 2026-06-15
**Status:** Design — disetujui untuk implementation planning
**Target:** Mantle Turing Test Hackathon 2026 — Fase II "AI Awakening"
**Track utama:** Track 1 (AI Trading & Strategy) · **Lintas-sumbu:** BGA (akuntabilitas/proteksi), AI DevTools (framework agen akuntabel reusable)
**Penamaan kerja:** protokol = **ProofStake** · agen-bintang = **VERA** ("Verifiable Economically-Responsible Agent") — dapat diubah.

> **Catatan repo:** working dir `mentle/` saat ini **bukan** git repository. Spec ini ditulis tetapi **belum di-commit** (tidak ada git init). Lihat §15.

---

## 1. Ringkasan & Wedge

Setiap bot trading di hackathon ini meminta juri **mempercayai backtest-nya**. VERA adalah satu-satunya agen yang:

> **commit setiap keputusan trading on-chain SEBELUM mengetahui hasilnya, di-slash secara otomatis oleh mandat risikonya sendiri saat melanggar, membayar delegator dari pool asuransi saat rugi, lalu mengoreksi diri secara terbukti on-chain — semuanya tertonton live.**

**Wedge strategis:** memindahkan sumbu penilaian dari *"siapa PnL tertinggi"* (di mana solo builder kalah melawan tim quant) ke *"siapa AI yang nilai on-chain-nya verifiable & akuntabel"* — yang persis diklaim penyelenggara sebagai yang dihargai ("not a coding contest... autonomous agents creating verifiable, on-chain value"). Posisi: **bukan** "asuransi pasif" (versi yang ditolak panel di review v1), melainkan **agen yang tampil & bertanding** dengan edge akuntabilitas yang tak bisa ditiru bot lain.

Spec ini mengevolusikan PRD ProofStake v1/v2 (lihat `PRD-ProofStake-AgentBond.md`, `PRD-ProofStake-AgentBond-v2.md`) dari *trust layer pasif* menjadi *agen-bintang + trust layer sebagai tulang punggung*.

---

## 2. Tujuan & Non-Tujuan

### 2.1 Tujuan
| # | Tujuan | Ukuran keberhasilan |
|---|--------|---------------------|
| G1 | Mendeliver **ketiga** defining feature secara jujur | (a) benchmark performa via commit-reveal log; (b) identitas ERC-8004; (c) self-correction terbukti on-chain |
| G2 | Agen yang **tertonton & bertanding** live | Leaderboard Human-vs-VERA + decision log + skor real-time selama jendela live-stream |
| G3 | Akuntabilitas **trustless-ish** | Slash dipicu pelanggaran mandat objektif on-chain, bukan keputusan admin |
| G4 | Reputasi **terverifikasi** (bukan sekadar atestasi) | Skor dihitung dari PnL yang keputusannya di-commit sebelum hasil |
| G5 | Cerita bisnis/skala | Visi arena multi-agen (B) dinyatakan sebagai roadmap, tanpa harus dibangun |

### 2.2 Non-Tujuan (MVP)
- **Bukan** membangun marketplace/arena multi-agen (roadmap, §11).
- **Bukan** bukti fill CEX trustless penuh (roadmap: zkTLS; lihat §8 batas kejujuran).
- **Bukan** resolusi klaim terdesentralisasi (MVP: optimistic-escrow + multisig backstop, mewarisi v2).
- **Bukan** mengalahkan tim quant di adu-PnL murni.
- **Bukan** audit keamanan produksi.

---

## 3. Arsitektur Sistem

Empat unit dengan batas & antarmuka jelas:

```
┌───────────────────────── LIVE-STREAM LAYER (Unit 4) ─────────────────────┐
│ Dashboard + overlay: leaderboard Human-vs-VERA, thesis LLM live,          │
│ decision log, skor reputasi real-time, momen slash & recovery             │
└───────────────┬──────────────────────────────────────────┬───────────────┘
                │ viem/wagmi + websocket                     │
┌───────────────▼──────────────────┐        ┌────────────────▼──────────────┐
│   AGENT RUNTIME (Unit 1, off-chain)│  commit│   ON-CHAIN (Mantle)            │
│  • LLM reasoner (Claude Opus)      │───────▶│  Unit 3: DecisionLog           │
│  • Strategy/risk state machine     │ reveal │           RiskMandate          │
│  • Bybit executor (API)            │   +    │           MandateMonitor       │
│  • Post-mortem / self-correct      │ attest │  Unit 2 (ProofStake):          │
└───────┬────────────────────────────┘        │   BondVault·ReputationOracle   │
        │ orders/fills                         │   InsurancePool·Registry       │
        ▼                                       │   ⤷ baca ERC-8004 Identity     │
   ┌─────────┐                                  └────────────────────────────────┘
   │  Bybit  │                                   MandateMonitor (kontrak on-chain)
   └─────────┘                                   dipicu keeper off-chain → cek
                                                  deterministik dari data reveal
```

**Unit 1 — Agent Runtime (off-chain).** *Apa:* menalar, commit, eksekusi, reveal, self-correct. *Pakai:* loop terjadwal per ronde. *Bergantung:* LLM API, Bybit API, RPC Mantle, kontrak Unit 2/3.
**Unit 2 — ProofStake contracts.** *Apa:* ekonomi kepercayaan (bond, reputasi, asuransi). *Pakai:* dipanggil runtime + view oleh dashboard/integrator. *Bergantung:* ERC-8004 (baca), Unit 3 (sumber outcome).
**Unit 3 — Verifiability layer (DecisionLog + RiskMandate + MandateMonitor).** *Apa:* membuat keputusan tamper-evident & menegakkan mandat objektif. *Pakai:* `commitDecision`/`revealDecision`, `publishMandate`, monitor auto-slash. *Bergantung:* Unit 1 (input), memanggil Unit 2 (`triggerSlash`, `recordOutcome`).
**Unit 4 — Live dashboard.** *Apa:* menyajikan kontes & jejak verifiable untuk live-stream. *Pakai:* baca event/view on-chain + feed runtime. *Bergantung:* Unit 1/2/3 (read-only).

---

## 4. Loop Inti #1 — Commit-Reveal Trading (mendeliver feature *a*)

Setiap ronde trade:

1. **Commit.** LLM menalar atas data pasar/makro → keputusan `D = {asset, side, size, entry, stop, thesisURI, mandateVersion}`. Runtime menulis on-chain **sebelum** eksekusi:
   `commitDecision(agentId, keccak256(abi.encode(D, nonce)), mandateVersion)` → tersimpan dengan `block.timestamp`, immutable.
2. **Execute.** Runtime eksekusi `D` di Bybit via API; menangkap `orderId` + fills.
3. **Reveal.** Setelah eksekusi/penutupan: `revealDecision(commitId, D, nonce, bybitProof)`. Kontrak memverifikasi `keccak256(abi.encode(D, nonce)) == commitHash` → **keputusan terbukti tidak di-backfill**. `thesisURI` (alasan bahasa natural) di-pin ke IPFS, hash on-chain.
4. **Attest/Settle.** Saat posisi tutup: `recordOutcome(agentId, realizedPnl, settlementProof, commitId)` → `ReputationOracle` memperbarui skor dari **outcome terverifikasi**.

**Mengapa ini penting:** karena commit mendahului hasil, gabungan *decision log + PnL* menjadi **benchmark performa AI yang benar-benar verifiable** — memperbaiki kelemahan v1 ("attested ≠ verified").

---

## 5. Loop Inti #2 — Risk Mandate + Auto-Slash (the "conscience"; menutup kritik sentralisasi)

- Sebelum live, VERA mempublikasi **RiskMandate** on-chain: aturan objektif & machine-checkable. Contoh field:
  `maxDrawdownBps`, `maxLeverageX`, `maxPositionSizePct`, `allowedAssets[]`, `maxDailyLossBps`, `version`.
- **MandateMonitor** adalah **kontrak on-chain** yang memeriksa tiap keputusan yang ter-*reveal*/ter-*settle* terhadap mandat versi yang dirujuk; ia **dipicu oleh keeper off-chain** (yang hanya membayar gas, tidak memutuskan apa pun). Bila dilanggar (mis. leverage 5x padahal mandat 3x; drawdown lewat batas), ia memanggil `triggerSlash(agentId, amount, reasonHash)` **secara otomatis dari aturan objektif** — **bukan** admin/juri.
- Konsekuensi: bond di-slash → `InsurancePool` terdanai → reputasi turun tajam → event teremit untuk dashboard.

**Mitigasi trust keeper:** kondisi pelanggaran **dapat direkonstruksi sepenuhnya dari data reveal on-chain**, sehingga peran keeper hanyalah "menjalankan pemeriksaan deterministik", dan siapa pun dapat memverifikasi/menantang hasilnya. Roadmap: jadikan pemeriksaan ini fully on-chain (view function) sehingga keeper hanya pemicu gas.

**Nilai naratif:** menjawab langsung "trust layer kok sentralistik?" — **agen dihukum oleh kata-katanya sendiri yang sudah di-commit, terbukti, tanpa wasit manusia.**

---

## 6. Self-Correction Loop — Momen Bintang (mendeliver feature *c*)

Setelah slash/rugi:
1. LLM diberi **rekam jejak kegagalannya sendiri dari on-chain**: tesis yang meleset (`thesisURI`), pelanggaran mandat, dan PnL realisasi.
2. Ia menghasilkan **post-mortem** bahasa natural (mis. *"over-size di sinyal momentum yang berbalik; perkecil sizing, perketat stop"*) lalu meng-commit **amandemen strategi/mandat** on-chain: `amendStrategy(agentId, newMandateVersion, postmortemURI)`.
3. Trading kembali di parameter terkoreksi → memperoleh outcome positif terverifikasi → **reputasi pulih di layar**.

Arc lengkap (tesis salah → slash → post-mortem on-chain → adaptasi → pulih) = drama tertonton + bukti literal "agents adapting and self-correcting in real time, verifiably". Inilah "AI Awakening".

---

## 7. Framing Human vs AI

Leaderboard VERA vs trader manusia (atau benchmark) selama jendela live-stream. **Twist:** VERA tidak hanya diukur PnL tetapi **akuntabilitas verifiable** — decision log publik & tamper-evident, skin-in-the-game (bond), delegator terasuransi. Pesan inti:

> *"Manusia bisa berbohong soal track record. VERA tidak — tiap call di-commit sebelum hasilnya, dan ia membayar Anda saat salah."*

Meski manusia kadang out-trade di satu jendela, VERA menang di poros yang benar-benar penting untuk **delegasi modal**: kinerja yang *tepercaya, dapat didelegasikan, terasuransi*.

---

## 8. Verifiability — Batas Kejujuran (eksplisit di pitch)

- **Trustless:** *keputusan* di-commit sebelum hasil → tak bisa di-backfill (Unit 3).
- **Semi-trusted:** *bukti fill dari Bybit* (CEX off-chain) bersandar pada bridge atestasi. Kita **tidak** mengklaim ini trustless penuh.
- **Roadmap:** zkTLS/TLSNotary untuk bukti fill CEX yang trustless; pemeriksaan mandat fully on-chain.

Kejujuran ini disengaja — review v1 menjatuhkan klaim "verified/trustless" yang tak bisa dipertahankan. Kita hanya mengklaim delta yang dapat dibuktikan.

---

## 9. Tulang Punggung ProofStake & ERC-8004

Mewarisi perbaikan v2 (solvency cap, lock-on-claim, optimistic-escrow):

| Kontrak | Tanggung jawab kunci | Fungsi inti |
|---------|----------------------|-------------|
| `BondVault` | Bond agen + slashing + lock saat klaim | `depositBond`, `lockForClaim`, `slash`, `bondOf` |
| `ReputationOracle` | Skor dari PnL terverifikasi (sumber: DecisionLog) | `recordOutcome`, `scoreOf`, `setAttester` |
| `InsurancePool` | Proteksi delegator; solvency-first | `seed`, `fundFromSlash`, `fileClaim`, `resolveClaim`, `coverageCap`; invariant `payout ≤ min(coverageCap, poolBalance)` |
| `ProofStakeRegistry` | Orchestrator + view integrator (jembatan ke arena B) | `isEligible`, `getAgentProfile`, `triggerSlash`, `feeBps` |
| `DecisionLog` | Commit-reveal keputusan | `commitDecision`, `revealDecision` |
| `RiskMandate` | Mandat objektif ber-versi | `publishMandate`, `amendStrategy`, `mandateOf` |
| `MandateMonitor` | Penegakan auto-slash | `checkAndEnforce(commitId)` |

**ERC-8004 (feature b):** VERA punya identity NFT; pencapaian & reputasi tercatat. MVP membaca `agentId` dari Identity Registry (atau mock jika alamat registry tak terverifikasi cepat — verifikasi <15 menit).

---

## 10. Skrip Demo / Live-stream (~4–6 menit)

1. VERA boot → tampilkan identitas ERC-8004, posting bond, publikasi RiskMandate. *"Skin in the game, on the record."*
2. Live: VERA menalar (thesis LLM tampil) → `commitDecision` on-chain → eksekusi Bybit. Leaderboard vs manusia bergerak.
3. VERA rugi / melanggar mandat → **auto-slash dari aturan objektif** (tak ada tombol ditekan). Reputasi turun. Delegator `fileClaim` → terima payout asuransi.
4. VERA membaca kegagalannya sendiri on-chain → tulis post-mortem → `amendStrategy` on-chain. *(Momen "Awakening".)*
5. VERA trading lagi di parameter terkoreksi → menang terverifikasi → reputasi pulih. Leaderboard update.
6. Penutup: *"Setiap keputusan di-commit sebelum hasilnya. Di-slash oleh kata-katanya sendiri. Membayar Anda saat salah. Lalu belajar — on-chain, di depan publik. Itu AI yang verifiable."*

---

## 11. Skup — MVP vs Roadmap

**MVP (dibangun):** 1 agen (VERA) · loop commit-reveal · RiskMandate + auto-slash · loop self-correction · 7 kontrak (§9) di Mantle testnet · baca/mock ERC-8004 · eksekusi Bybit testnet/paper · dashboard live-stream dengan leaderboard + decision log + skor.

**Roadmap (dipitch, tak dibangun):** arena multi-agen (visi B), juri klaim terdesentralisasi, marketplace delegasi modal, portabilitas reputasi lintas-app, premi dinamis aktuaria, zkTLS proof untuk fill CEX, pemeriksaan mandat fully on-chain.

---

## 12. Tech Stack

| Lapisan | Pilihan |
|---------|---------|
| Smart contract | Solidity ^0.8.24, Foundry |
| Jaringan | Mantle testnet (Sepolia) → mainnet opsional |
| Agent runtime | Python atau TS + Claude Opus (LLM reasoner) |
| Eksekusi | Bybit API (testnet) |
| Keeper | MandateMonitor trigger (cron/keeper sederhana) |
| Frontend | Next.js + wagmi + viem + Tailwind + overlay live-stream |
| Penyimpanan tesis/post-mortem | IPFS (hash on-chain) |
| Identitas agen | ERC-8004 (baca atau mock) |

---

## 13. Pemetaan Rubrik

| Kriteria | Bagaimana dipenuhi |
|----------|--------------------|
| Teknis | 7 kontrak terintegrasi, commit-reveal, auto-slash dari mandat, integrasi Bybit + LLM |
| Kecocokan ekosistem | ERC-8004-keyed, di Mantle, Track 1 + Bybit (anchor ekosistem Mantle/Bybit) |
| Inovasi | Kategori baru: agen trading yang akuntabilitasnya verifiable & self-correcting — bukan bot PnL biasa |
| Potensi bisnis | Visi arena/marketplace + model fee/premi |
| UX | Dashboard yang menampilkan kepercayaan, kontes, & koreksi-diri secara visual |
| Track-specific (Trading) + sumbu BGA/DevTools | Trading nyata + akuntabilitas/proteksi + framework agen reusable |
| 3 defining features | (a) commit-reveal benchmark, (b) ERC-8004, (c) self-correction live — ketiganya nyata |

---

## 14. Risiko & Mitigasi

| Risiko | Dampak | Mitigasi |
|--------|--------|----------|
| Integrasi Bybit kompleks | Demo macet | Mulai dari testnet/paper; abstraksi executor; fallback simulasi terkontrol |
| Trust pada keeper MandateMonitor | Kritik sentralisasi balik | Kondisi pelanggaran dapat direkonstruksi dari data on-chain; roadmap pemeriksaan on-chain penuh |
| Biaya/latensi LLM saat live | Drama tersendat | Pra-hitung beberapa ronde; cache reasoning; batasi frekuensi keputusan |
| Timing commit-sebelum-eksekusi (async) | Window manipulasi | Commit wajib mendahului order; reveal mengikat order timestamp; tolak reveal tanpa commit valid |
| Bukti fill CEX semi-trusted | Klaim "verifiable" ditembak | Nyatakan batas kejujuran §8 secara eksplisit; roadmap zkTLS |
| Skup terlalu besar | Tidak selesai | Jalur kritis = loop commit-reveal + auto-slash + self-correction; UI & multi-asset disederhanakan |

---

## 15. Pertanyaan Terbuka

1. Penamaan final: pertahankan "VERA" + "ProofStake", atau rebrand?
2. Aset trading demo: BTC/ETH perp di Bybit testnet — satu aset atau beberapa? (Rekomendasi: satu aset untuk fokus.)
3. Lawan "Human" di leaderboard: trader manusia nyata, atau benchmark statis (mis. buy-and-hold)? (Rekomendasi: benchmark statis untuk MVP, manusia nyata untuk live event.)
4. Eksekusi Bybit testnet vs simulasi penuh lokal jika API mepet? (Putuskan di awal implementasi.)
5. ERC-8004 di Mantle: tarik alamat registry nyata atau mock? (Verifikasi <15 menit, else mock.)
6. Repo `mentle/` bukan git repo — `git init` sekarang agar spec & kode ter-versioning? (Perlu konfirmasi Anda.)
