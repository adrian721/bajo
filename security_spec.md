# Security Specification — Grounding 20kV (RBAC, Per-User Passwords & Akses Otomatis)

## 1. Data Invariants
1. `/inspections/{inspectionId}` dapat diakses otomatis tanpa login Google namun tervalidasi ketat oleh skema dan batas panjang field.
2. Pembaruan `/inspections/{inspectionId}` dipisah menjadi aksi eksplisit:
   - `isFullInspectionUpdate()` (Admin: edit semua kolom)
   - `isQuickMeasurementUpdate()` (Admin: edit nilai ukur F1a–F2b)
   - `isWorkerFieldUpdate()` (Pekerja: hanya mengubah `jumlahRod`, `status`, `kendala`, `kendalaLainnya`, `updatedAt`)
   - `isBulkRodResetUpdate()` (Admin: reset rod)
3. `ownerId` dan `createdAt` bersifat immutable setelah dokumen dibuat; `createdAt` dan `updatedAt` wajib bernilai `request.time`.
4. `/users/{userId}` menyimpan profil pengguna dengan skema ketat: `nama` (1–80), `jabatan` (0–80), `role` (`admin` | `pekerja` | `user` untuk Pengawas), `aktif` (bool), `passwordHash` (hex PBKDF2-SHA256 64 char atau kosong), `passwordSalt` (hex 32 char atau kosong), `createdAt`, `updatedAt`. Password plaintext tidak pernah disimpan.
5. Query `list` dibatasi (`<= 500` untuk `inspections`, `<= 200` untuk `users`).
6. Global catch-all default-deny tetap aktif untuk koleksi lain.
