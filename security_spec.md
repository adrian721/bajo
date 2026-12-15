# Security Specification — Grounding 20kV

## 1. Data Invariants
1. Every document in `/inspections/{inspectionId}` must belong to a verified signed-in user (`ownerId == request.auth.uid`).
2. `ownerId` and `createdAt` are immutable after creation; `createdAt` and `updatedAt` must match `request.time`.
3. `kodeJembatan` must be 1–40 chars; `bentang` > 0 and <= 5000; `jumlahRod` integer 1–200.
4. If `status == 'terkoneksi'`, both `kendala` and `kendalaLainnya` must be empty strings.
5. If `status == 'tidak_terkoneksi'`, `kendala` must be one of `Material`, `Kupingan`, `Pipa belum ready`, `Lainnya`, and `kendalaLainnya` is required when `kendala == 'Lainnya'`.
6. Resistance values (`f1a`, `f1b`, `f2a`, `f2b`) must each be `null` or a number in `[0, 9999]`.
7. Document IDs must match `^[a-zA-Z0-9_-]+$` and be <= 128 chars.
8. List queries are strictly enforced on `resource.data.ownerId == request.auth.uid`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. Unauthenticated read/write to `/inspections/rec-1`.
2. Signed-in user with `email_verified: false` creating an inspection.
3. Identity spoofing: user A creating `/inspections/rec-1` with `ownerId: "user-B"`.
4. Shadow/ghost field injection: adding `isApproved: true` to payload.
5. ID poisoning: creating `/inspections/bad$id` or 200-char ID.
6. Resource exhaustion: `catatan` > 300 chars or `lokasi` > 160 chars.
7. Invalid state invariant: `status: "terkoneksi"` with `kendala: "Material"`.
8. Missing custom kendala: `status: "tidak_terkoneksi"`, `kendala: "Lainnya"`, `kendalaLainnya: ""`.
9. Out-of-range resistance: `f1a: -5` or `f1a: "5.0"` (string instead of number).
10. Timestamp spoofing: `createdAt` set to client date instead of `request.time`.
11. Cross-user read/update/delete: user B reading or modifying user A's inspection.
12. Blanket list scraping: querying `/inspections` without `where('ownerId', '==', uid)`.
