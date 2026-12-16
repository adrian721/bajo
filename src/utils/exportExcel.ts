import * as XLSX from 'xlsx';
import {
  ConnectionStatus,
  GroundingRecord,
  IssueCategory,
  KENDALA_OPTIONS,
  STANDAR_OHM,
  evaluateRodRule,
  formatKendalaDisplay,
  getRecordMetrics,
  getTodayIsoDate,
} from '../types/grounding';

function complianceLabel(state: 'memenuhi' | 'melebihi' | 'belum_diukur'): string {
  if (state === 'memenuhi') return `Memenuhi (<= ${STANDAR_OHM} Ohm)`;
  if (state === 'melebihi') return `Melebihi (> ${STANDAR_OHM} Ohm)`;
  return 'Belum Diukur';
}

export function exportRecordsToExcel(records: GroundingRecord[], scopeLabel = 'Semua Data'): void {
  const rows = records.map((rec, index) => {
    const metrics = getRecordMetrics(rec);
    const rodRule = evaluateRodRule(rec);
    const rodRuleText = !rodRule.applicable
      ? rodRule.ruleLabel
      : rodRule.isCompliant
        ? `Sesuai (${rodRule.requiredRod} Rod)`
        : `Tidak Sesuai (Wajib ${rodRule.requiredRod} Rod)`;
    return {
      No: index + 1,
      'Kode Jembatan': rec.kodeJembatan,
      'Lokasi / Penyulang': rec.lokasi || '-',
      'Tanggal Ukur': rec.tanggalUkur || '-',
      'Bentang (cm)': rec.bentang,
      'Jumlah Rod': rec.jumlahRod,
      'Aturan Rod': rodRuleText,
      'Status Koneksi':
        rec.status === ConnectionStatus.CONNECTED
          ? 'Terkoneksi (Finish)'
          : 'Tidak Terkoneksi',
      Kendala: formatKendalaDisplay(rec),
      'F1a (Ohm)': rec.f1a !== null ? Number(rec.f1a.toFixed(2)) : '',
      'F1b (Ohm)': rec.f1b !== null ? Number(rec.f1b.toFixed(2)) : '',
      'F2a (Ohm)': rec.f2a !== null ? Number(rec.f2a.toFixed(2)) : '',
      'F2b (Ohm)': rec.f2b !== null ? Number(rec.f2b.toFixed(2)) : '',
      'Maksimum (Ohm)': metrics.maxOhm !== null ? Number(metrics.maxOhm.toFixed(2)) : '',
      'Rata-rata (Ohm)': metrics.avgOhm !== null ? Number(metrics.avgOhm.toFixed(2)) : '',
      'Evaluasi Standar': complianceLabel(metrics.compliance),
      Catatan: rec.catatan || '-',
    };
  });

  const worksheet = XLSX.utils.json_to_sheet(rows);
  worksheet['!cols'] = [
    { wch: 5 },
    { wch: 16 },
    { wch: 28 },
    { wch: 13 },
    { wch: 12 },
    { wch: 12 },
    { wch: 24 },
    { wch: 20 },
    { wch: 24 },
    { wch: 11 },
    { wch: 11 },
    { wch: 11 },
    { wch: 11 },
    { wch: 15 },
    { wch: 15 },
    { wch: 22 },
    { wch: 32 },
  ];

  // Build Summary Sheet
  const totalBentang = records.reduce((sum, r) => sum + (Number(r.bentang) || 0), 0);
  const totalRod = records.reduce((sum, r) => sum + (Number(r.jumlahRod) || 0), 0);
  const connectedCount = records.filter((r) => r.status === ConnectionStatus.CONNECTED).length;
  const disconnectedCount = records.length - connectedCount;

  let memenuhiCount = 0;
  let melebihiCount = 0;
  let belumDiukurCount = 0;
  records.forEach((r) => {
    const { compliance } = getRecordMetrics(r);
    if (compliance === 'memenuhi') memenuhiCount += 1;
    else if (compliance === 'melebihi') melebihiCount += 1;
    else belumDiukurCount += 1;
  });

  const summaryRows: Array<Record<string, string | number>> = [
    { Keterangan: 'Laporan', Nilai: 'Pendataan Lapangan Rod Grounding Jembatan Kabel 20kV' },
    { Keterangan: 'Cakupan Data', Nilai: scopeLabel },
    { Keterangan: 'Tanggal Ekspor', Nilai: getTodayIsoDate() },
    { Keterangan: 'Standar Tahanan Pentanahan', Nilai: `<= ${STANDAR_OHM.toFixed(2)} Ohm` },
    { Keterangan: '', Nilai: '' },
    { Keterangan: 'Total Jembatan Kabel', Nilai: records.length },
    { Keterangan: 'Total Panjang Bentang (cm)', Nilai: totalBentang },
    { Keterangan: 'Total Jumlah Rod', Nilai: totalRod },
    { Keterangan: 'Terkoneksi (Finish)', Nilai: connectedCount },
    { Keterangan: 'Tidak Terkoneksi', Nilai: disconnectedCount },
    { Keterangan: '', Nilai: '' },
    { Keterangan: 'Evaluasi <= 5 Ohm (Memenuhi)', Nilai: memenuhiCount },
    { Keterangan: 'Evaluasi > 5 Ohm (Melebihi)', Nilai: melebihiCount },
    { Keterangan: 'Belum Diukur', Nilai: belumDiukurCount },
    { Keterangan: '', Nilai: '' },
    { Keterangan: 'Rincian Kendala Tidak Terkoneksi', Nilai: 'Jumlah Jembatan' },
  ];

  KENDALA_OPTIONS.forEach((opt: IssueCategory) => {
    const count = records.filter(
      (r) => r.status === ConnectionStatus.DISCONNECTED && r.kendala === opt,
    ).length;
    summaryRows.push({ Keterangan: `- ${opt}`, Nilai: count });
  });

  const summarySheet = XLSX.utils.json_to_sheet(summaryRows);
  summarySheet['!cols'] = [{ wch: 36 }, { wch: 48 }];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Data Grounding 20kV');
  XLSX.utils.book_append_sheet(workbook, summarySheet, 'Ringkasan & Kendala');

  const filename = `Laporan_Grounding_20kV_${getTodayIsoDate()}.xlsx`;
  XLSX.writeFile(workbook, filename);
}
