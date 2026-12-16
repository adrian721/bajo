import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  ConnectionStatus,
  GroundingRecord,
  STANDAR_OHM,
  evaluatePoint,
  evaluateRodRule,
  formatKendalaDisplay,
  getRecordMetrics,
  getTodayIsoDate,
} from '../types/grounding';

function formatPointCell(val: number | null): string {
  if (val === null || Number.isNaN(val)) return '-';
  return val.toFixed(2);
}

export function exportRecordsToPdf(records: GroundingRecord[], scopeLabel = 'Semua Data'): void {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 14;

  // Report Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text('LAPORAN PENDATAAN LAPANGAN ROD GROUNDING JEMBATAN KABEL 20kV', marginX, 15);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Standar Tahanan Pentanahan: <= ${STANDAR_OHM.toFixed(2)} Ohm  |  Cakupan: ${scopeLabel}  |  Tanggal Cetak: ${getTodayIsoDate()}`,
    marginX,
    20.5,
  );

  // Summary metrics bar
  const totalBentang = records.reduce((sum, r) => sum + (Number(r.bentang) || 0), 0);
  const totalRod = records.reduce((sum, r) => sum + (Number(r.jumlahRod) || 0), 0);
  const connected = records.filter((r) => r.status === ConnectionStatus.CONNECTED).length;
  const disconnected = records.length - connected;
  const compliant = records.filter((r) => getRecordMetrics(r).compliance === 'memenuhi').length;
  const nonCompliant = records.filter((r) => getRecordMetrics(r).compliance === 'melebihi').length;

  doc.setDrawColor(226, 232, 240);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(marginX, 24, pageWidth - marginX * 2, 11, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  const summaryText = `Total Jembatan: ${records.length}   |   Total Bentang: ${totalBentang} cm   |   Total Rod: ${totalRod}   |   Terkoneksi (Finish): ${connected}   |   Tidak Terkoneksi: ${disconnected}   |   Memenuhi (<=5 Ohm): ${compliant}   |   Melebihi (>5 Ohm): ${nonCompliant}`;
  doc.text(summaryText, marginX + 4, 30.8);

  const tableBody = records.map((rec, idx) => {
    const metrics = getRecordMetrics(rec);
    const rodRule = evaluateRodRule(rec);
    const evalText =
      metrics.compliance === 'memenuhi'
        ? 'Memenuhi'
        : metrics.compliance === 'melebihi'
          ? 'Melebihi (>5)'
          : 'Belum Diukur';

    const rodCellText =
      rodRule.applicable && !rodRule.isCompliant
        ? `${rec.jumlahRod} (Wajib ${rodRule.requiredRod})`
        : String(rec.jumlahRod);

    return [
      String(idx + 1),
      rec.kodeJembatan,
      rec.lokasi || '-',
      String(rec.bentang),
      rodCellText,
      rec.status === ConnectionStatus.CONNECTED ? 'Terkoneksi (Finish)' : 'Tidak Terkoneksi',
      formatKendalaDisplay(rec),
      formatPointCell(rec.f1a),
      formatPointCell(rec.f1b),
      formatPointCell(rec.f2a),
      formatPointCell(rec.f2b),
      evalText,
    ];
  });

  autoTable(doc, {
    startY: 38.5,
    margin: { left: marginX, right: marginX, bottom: 26 },
    head: [
      [
        'No',
        'Kode Jembatan',
        'Lokasi / Penyulang',
        'Bentang (cm)',
        'Rod',
        'Status Koneksi',
        'Kendala',
        'F1a (Ohm)',
        'F1b (Ohm)',
        'F2a (Ohm)',
        'F2b (Ohm)',
        'Evaluasi',
      ],
    ],
    body: tableBody,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 7.5,
      cellPadding: 2.2,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
      valign: 'middle',
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.5,
      halign: 'center',
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 9 },
      1: { fontStyle: 'bold', cellWidth: 26 },
      2: { cellWidth: 35 },
      3: { halign: 'right', cellWidth: 18 },
      4: { halign: 'right', cellWidth: 18 },
      5: { cellWidth: 30 },
      6: { cellWidth: 34 },
      7: { halign: 'right', cellWidth: 17 },
      8: { halign: 'right', cellWidth: 17 },
      9: { halign: 'right', cellWidth: 17 },
      10: { halign: 'right', cellWidth: 17 },
      11: { halign: 'center', cellWidth: 25 },
    },
    didParseCell: (data) => {
      if (data.section !== 'body') return;
      const record = records[data.row.index];
      if (!record) return;

      // Color code F1a, F1b, F2a, F2b columns (indices 7..10)
      const pointMap: Record<number, number | null> = {
        7: record.f1a,
        8: record.f1b,
        9: record.f2a,
        10: record.f2b,
      };

      if (data.column.index in pointMap) {
        const val = pointMap[data.column.index];
        const state = evaluatePoint(val);
        if (state === 'memenuhi') {
          data.cell.styles.fillColor = [240, 253, 244];
          data.cell.styles.textColor = [21, 128, 61];
          data.cell.styles.fontStyle = 'bold';
        } else if (state === 'melebihi') {
          data.cell.styles.fillColor = [254, 242, 242];
          data.cell.styles.textColor = [185, 28, 28];
          data.cell.styles.fontStyle = 'bold';
        }
      }

      // Rod column (index 4): highlight if not compliant with 4m/2m rule
      if (data.column.index === 4) {
        const rodRule = evaluateRodRule(record);
        if (rodRule.applicable && !rodRule.isCompliant) {
          data.cell.styles.fillColor = [254, 242, 242];
          data.cell.styles.textColor = [185, 28, 28];
          data.cell.styles.fontStyle = 'bold';
        }
      }

      // Status Koneksi column (index 5)
      if (data.column.index === 5) {
        if (record.status === ConnectionStatus.CONNECTED) {
          data.cell.styles.textColor = [21, 128, 61];
          data.cell.styles.fontStyle = 'bold';
        } else {
          data.cell.styles.textColor = [180, 83, 9];
          data.cell.styles.fontStyle = 'bold';
        }
      }

      // Evaluasi column (index 11)
      if (data.column.index === 11) {
        const { compliance } = getRecordMetrics(record);
        if (compliance === 'memenuhi') {
          data.cell.styles.fillColor = [240, 253, 244];
          data.cell.styles.textColor = [21, 128, 61];
          data.cell.styles.fontStyle = 'bold';
        } else if (compliance === 'melebihi') {
          data.cell.styles.fillColor = [254, 242, 242];
          data.cell.styles.textColor = [185, 28, 28];
          data.cell.styles.fontStyle = 'bold';
        } else {
          data.cell.styles.textColor = [100, 116, 139];
        }
      }
    },
    didDrawPage: (data) => {
      const pageCount = doc.getNumberOfPages();
      const pageSize = doc.internal.pageSize;
      const pageHeight = pageSize.getHeight();
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(
        `Pendataan Rod Grounding Jembatan Kabel 20kV — Halaman ${data.pageNumber} dari ${pageCount}`,
        marginX,
        pageHeight - 8,
      );
    },
  });

  // Add Signature Block after table if room, otherwise new page
  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 150;
  const pageHeight = doc.internal.pageSize.getHeight();
  let signY = finalY + 10;
  if (signY + 26 > pageHeight - 12) {
    doc.addPage();
    signY = 20;
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.text('Dibuat Oleh,', marginX + 10, signY);
  doc.text('Mengetahui / Pengawas Lapangan,', pageWidth - marginX - 65, signY);

  doc.setDrawColor(148, 163, 184);
  doc.line(marginX + 10, signY + 18, marginX + 60, signY + 18);
  doc.line(pageWidth - marginX - 65, signY + 18, pageWidth - marginX - 10, signY + 18);

  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('Petugas Pelaksana Lapangan', marginX + 10, signY + 22);
  doc.text('Supervisor / Pengawas Distribusi 20kV', pageWidth - marginX - 65, signY + 22);

  const filename = `Laporan_Grounding_20kV_${getTodayIsoDate()}.pdf`;
  doc.save(filename);
}
