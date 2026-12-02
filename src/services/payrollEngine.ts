import type { Company, Employee, PayrollItem, PtkpStatus, TerCategory } from '../types/hris';
import { formatDate, formatIDR, generateId } from '../lib/format';

/**
 * Indonesian 2026 Payroll Engine
 * - PPh 21 TER (PP No. 58/2023 & PMK 168/2023)
 * - BPJS Kesehatan: 4% company / 1% employee (Cap Rp 12.000.000)
 * - BPJS TK JHT: 3.7% company / 2% employee (No cap)
 * - BPJS TK JP: 2% company / 1% employee (Cap Rp 11.086.300 effective March 2026)
 * - BPJS TK JKK (0.24%) & JKM (0.30%): company-paid, added to taxable gross
 */

export const BPJS_KES_CAP_2026 = 12_000_000;
export const BPJS_JP_CAP_2026 = 11_086_300;

export function getTerCategory(ptkp: PtkpStatus): TerCategory {
  if (ptkp === 'TK/0' || ptkp === 'TK/1' || ptkp === 'K/0') return 'A';
  if (ptkp === 'K/3') return 'C';
  return 'B'; // TK/2, TK/3, K/1, K/2
}

// Official PMK 168/2023 TER brackets [maxMonthlyGross, ratePercent]
const TER_TABLE_A: Array<[number, number]> = [
  [5_400_000, 0],
  [5_650_000, 0.25],
  [5_950_000, 0.5],
  [6_300_000, 0.75],
  [6_750_000, 1.0],
  [7_500_000, 1.25],
  [8_550_000, 1.5],
  [9_650_000, 1.75],
  [10_050_000, 2.0],
  [10_350_000, 2.25],
  [10_700_000, 2.5],
  [11_050_000, 3.0],
  [11_600_000, 3.5],
  [12_500_000, 4.0],
  [13_750_000, 5.0],
  [15_100_000, 6.0],
  [16_950_000, 7.0],
  [19_750_000, 8.0],
  [24_150_000, 9.0],
  [26_450_000, 10.0],
  [28_000_000, 11.0],
  [30_050_000, 12.0],
  [32_400_000, 13.0],
  [35_400_000, 14.0],
  [39_100_000, 15.0],
  [43_850_000, 16.0],
  [47_800_000, 17.0],
  [51_400_000, 18.0],
  [56_300_000, 19.0],
  [62_200_000, 20.0],
  [68_600_000, 21.0],
  [77_500_000, 22.0],
  [89_000_000, 23.0],
  [103_000_000, 24.0],
  [125_000_000, 25.0],
  [Infinity, 26.0],
];

const TER_TABLE_B: Array<[number, number]> = [
  [6_200_000, 0],
  [6_500_000, 0.25],
  [6_850_000, 0.5],
  [7_300_000, 0.75],
  [9_200_000, 1.0],
  [10_750_000, 1.5],
  [11_250_000, 2.0],
  [11_600_000, 2.5],
  [12_600_000, 3.0],
  [13_600_000, 4.0],
  [14_950_000, 5.0],
  [16_400_000, 6.0],
  [18_450_000, 7.0],
  [21_850_000, 8.0],
  [26_000_000, 9.0],
  [27_700_000, 10.0],
  [29_350_000, 11.0],
  [31_450_000, 12.0],
  [33_950_000, 13.0],
  [37_100_000, 14.0],
  [41_100_000, 15.0],
  [45_800_000, 16.0],
  [49_500_000, 17.0],
  [53_800_000, 18.0],
  [58_500_000, 19.0],
  [64_000_000, 20.0],
  [71_000_000, 21.0],
  [80_000_000, 22.0],
  [93_000_000, 23.0],
  [109_000_000, 24.0],
  [129_000_000, 25.0],
  [Infinity, 26.0],
];

const TER_TABLE_C: Array<[number, number]> = [
  [6_600_000, 0],
  [6_950_000, 0.25],
  [7_350_000, 0.5],
  [7_800_000, 0.75],
  [8_850_000, 1.0],
  [9_800_000, 1.25],
  [10_950_000, 1.5],
  [11_200_000, 1.75],
  [12_050_000, 2.0],
  [12_950_000, 3.0],
  [14_150_000, 4.0],
  [15_550_000, 5.0],
  [17_050_000, 6.0],
  [19_500_000, 7.0],
  [22_700_000, 8.0],
  [26_600_000, 9.0],
  [28_100_000, 10.0],
  [30_100_000, 11.0],
  [32_600_000, 12.0],
  [35_400_000, 13.0],
  [38_900_000, 14.0],
  [43_000_000, 15.0],
  [47_400_000, 16.0],
  [51_200_000, 17.0],
  [55_800_000, 18.0],
  [60_400_000, 19.0],
  [66_700_000, 20.0],
  [74_500_000, 21.0],
  [83_200_000, 22.0],
  [95_600_000, 23.0],
  [110_400_000, 24.0],
  [134_000_000, 25.0],
  [Infinity, 26.0],
];

export function lookupTerRatePct(category: TerCategory, taxableGross: number): number {
  const table = category === 'A' ? TER_TABLE_A : category === 'B' ? TER_TABLE_B : TER_TABLE_C;
  for (const [maxGross, rate] of table) {
    if (taxableGross <= maxGross) return rate;
  }
  return 26.0;
}

/**
 * UU Cipta Kerja Overtime Pay (PP 35/2021):
 * Hourly wage = (Base + Fixed Allowance) / 173
 * Hour 1 = 1.5x, Hours 2+ = 2.0x
 */
export function calculateOvertimePay(monthlyFixedWage: number, hours: number): number {
  if (hours <= 0 || monthlyFixedWage <= 0) return 0;
  const hourly = monthlyFixedWage / 173;
  const firstHour = Math.min(1, hours) * 1.5 * hourly;
  const remainingHours = Math.max(0, hours - 1) * 2.0 * hourly;
  return Math.round(firstHour + remainingHours);
}

export function calculateEmployeePayrollItem(params: {
  payrollRunId: string;
  company: Company;
  employee: Employee;
  overtimeHours: number;
  kpiBonus: number;
  unpaidLeaveDays: number;
}): PayrollItem {
  const { company, employee, overtimeHours, kpiBonus, unpaidLeaveDays } = params;
  const fixedWage = employee.baseSalary + employee.fixedAllowance;

  const overtimePay = calculateOvertimePay(fixedWage, overtimeHours);
  const unpaidLeaveDeduction = Math.round((unpaidLeaveDays / 22) * employee.baseSalary);

  // BPJS bases with 2026 caps
  const bpjsKesBase = Math.min(fixedWage, company.bpjsKesCap || BPJS_KES_CAP_2026);
  const bpjsJpBase = Math.min(fixedWage, company.bpjsJpCap || BPJS_JP_CAP_2026);

  const bpjsActive = employee.bpjsRegistered;
  const bpjsKesCompany = bpjsActive ? Math.round(bpjsKesBase * 0.04) : 0;
  const bpjsKesEmployee = bpjsActive ? Math.round(bpjsKesBase * 0.01) : 0;
  const bpjsJhtCompany = bpjsActive ? Math.round(fixedWage * 0.037) : 0;
  const bpjsJhtEmployee = bpjsActive ? Math.round(fixedWage * 0.02) : 0;
  const bpjsJpCompany = bpjsActive ? Math.round(bpjsJpBase * 0.02) : 0;
  const bpjsJpEmployee = bpjsActive ? Math.round(bpjsJpBase * 0.01) : 0;
  const bpjsJkkCompany = bpjsActive ? Math.round(fixedWage * (company.jkkRate || 0.0024)) : 0;
  const bpjsJkmCompany = bpjsActive ? Math.round(fixedWage * 0.003) : 0;

  // Taxable gross for PPh 21 TER = cash earnings - unpaid leave + company BPJS Kes/JKK/JKM
  const cashEarnings = Math.max(0, fixedWage + overtimePay + kpiBonus - unpaidLeaveDeduction);
  const taxableGross = cashEarnings + bpjsKesCompany + bpjsJkkCompany + bpjsJkmCompany;

  const terCategory = getTerCategory(employee.ptkp);
  const terRatePct = lookupTerRatePct(terCategory, taxableGross);
  const pph21Ter = Math.round((taxableGross * terRatePct) / 100);

  const totalEarnings = fixedWage + overtimePay + kpiBonus;
  const totalDeductions =
    unpaidLeaveDeduction + bpjsKesEmployee + bpjsJhtEmployee + bpjsJpEmployee + pph21Ter;
  const takeHomePay = Math.max(0, totalEarnings - totalDeductions);

  return {
    id: generateId(),
    payrollRunId: params.payrollRunId,
    companyId: company.id,
    branchId: employee.branchId,
    employeeId: employee.id,
    employeeCode: employee.employeeCode,
    employeeName: employee.fullName,
    department: employee.department,
    position: employee.position,
    bankName: employee.bankName,
    bankAccount: employee.bankAccount,
    ptkp: employee.ptkp,
    terCategory,
    terRatePct,
    baseSalary: employee.baseSalary,
    fixedAllowance: employee.fixedAllowance,
    overtimeHours,
    overtimePay,
    kpiBonus,
    unpaidLeaveDays,
    unpaidLeaveDeduction,
    bpjsKesCompany,
    bpjsJhtCompany,
    bpjsJpCompany,
    bpjsJkkCompany,
    bpjsJkmCompany,
    bpjsKesEmployee,
    bpjsJhtEmployee,
    bpjsJpEmployee,
    taxableGross,
    pph21Ter,
    totalEarnings,
    totalDeductions,
    takeHomePay,
  };
}

export function exportBankTransferCsv(periodLabel: string, items: PayrollItem[]): void {
  const headers = [
    'Employee Code',
    'Nama Penerima',
    'Bank',
    'No Rekening',
    'Nominal Transfer (IDR)',
    'Keterangan',
  ];
  const rows = items.map((it) => [
    it.employeeCode,
    `"${it.employeeName}"`,
    it.bankName,
    `'${it.bankAccount}`,
    String(it.takeHomePay),
    `"Gaji ${periodLabel} - H One HRIS"`,
  ]);
  const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `H-One-Payroll-Transfer-${periodLabel.replace(/\s+/g, '-')}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function printPayslipPdf(item: PayrollItem, periodLabel: string, companyName: string): void {
  const win = window.open('', '_blank', 'width=760,height=900');
  if (!win) {
    window.print();
    return;
  }
  win.document.write(`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Slip Gaji — ${item.employeeName} (${periodLabel})</title>
  <style>
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #111827; margin: 0; padding: 32px; background: #fff; }
    .box { max-width: 680px; margin: 0 auto; border: 1px solid #E5E7EB; border-radius: 12px; padding: 28px; }
    .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #0D0C1D; padding-bottom: 16px; margin-bottom: 20px; }
    .badge { background: #7C72FF; color: #fff; font-size: 11px; font-weight: 700; padding: 4px 10px; border-radius: 999px; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 20px; font-size: 13px; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td { padding: 8px 4px; border-bottom: 1px solid #F3F4F6; }
    th { text-align: left; color: #6B7280; font-size: 11px; text-transform: uppercase; }
    .right { text-align: right; font-variant-numeric: tabular-nums; }
    .thp { background: #0D0C1D; color: #fff; padding: 16px 20px; border-radius: 10px; display: flex; justify-content: space-between; align-items: center; margin-top: 20px; }
    .muted { color: #6B7280; font-size: 11px; }
  </style>
</head>
<body>
  <div class="box">
    <div class="header">
      <div>
        <img src="${window.location.origin}/logo-hone-dark.png" alt="H ONE" style="height:24px;margin-bottom:6px;" />
        <div style="font-weight:800;font-size:15px;">${companyName}</div>
        <div class="muted">SLIP GAJI ELEKTRONIK — RAHASIA</div>
      </div>
      <div style="text-align:right;">
        <span class="badge">${periodLabel}</span>
        <div class="muted" style="margin-top:6px;">PTKP: ${item.ptkp} (TER Kat. ${item.terCategory} • ${item.terRatePct}%)</div>
      </div>
    </div>

    <div class="grid">
      <div>
        <div><strong>Nama:</strong> ${item.employeeName}</div>
        <div><strong>ID Karyawan:</strong> ${item.employeeCode}</div>
        <div><strong>Jabatan:</strong> ${item.position} (${item.department})</div>
      </div>
      <div>
        <div><strong>Transfer Bank:</strong> ${item.bankName}</div>
        <div><strong>No. Rekening:</strong> ${item.bankAccount}</div>
        <div><strong>Penghasilan Bruto Pajak:</strong> ${formatIDR(item.taxableGross)}</div>
      </div>
    </div>

    <div class="grid">
      <div>
        <table>
          <thead><tr><th>Penerimaan</th><th class="right">Nominal</th></tr></thead>
          <tbody>
            <tr><td>Gaji Pokok</td><td class="right">${formatIDR(item.baseSalary)}</td></tr>
            <tr><td>Tunjangan Tetap</td><td class="right">${formatIDR(item.fixedAllowance)}</td></tr>
            <tr><td>Upah Lembur (${item.overtimeHours} jam)</td><td class="right">${formatIDR(item.overtimePay)}</td></tr>
            <tr><td>Bonus Performa KPI</td><td class="right">${formatIDR(item.kpiBonus)}</td></tr>
            <tr><td><strong>Total Penerimaan</strong></td><td class="right"><strong>${formatIDR(item.totalEarnings)}</strong></td></tr>
          </tbody>
        </table>
      </div>
      <div>
        <table>
          <thead><tr><th>Potongan</th><th class="right">Nominal</th></tr></thead>
          <tbody>
            <tr><td>BPJS Kesehatan (1%)</td><td class="right">${formatIDR(item.bpjsKesEmployee)}</td></tr>
            <tr><td>BPJS TK JHT (2%)</td><td class="right">${formatIDR(item.bpjsJhtEmployee)}</td></tr>
            <tr><td>BPJS TK JP (1%)</td><td class="right">${formatIDR(item.bpjsJpEmployee)}</td></tr>
            <tr><td>PPh 21 TER (${item.terRatePct}%)</td><td class="right">${formatIDR(item.pph21Ter)}</td></tr>
            ${item.unpaidLeaveDeduction > 0 ? `<tr><td>Unpaid Leave (${item.unpaidLeaveDays} hr)</td><td class="right">${formatIDR(item.unpaidLeaveDeduction)}</td></tr>` : ''}
            <tr><td><strong>Total Potongan</strong></td><td class="right"><strong>${formatIDR(item.totalDeductions)}</strong></td></tr>
          </tbody>
        </table>
      </div>
    </div>

    <div class="muted" style="margin-top:8px;">
      Iuran ditanggung Perusahaan: BPJS Kes (4%) ${formatIDR(item.bpjsKesCompany)} • JHT (3,7%) ${formatIDR(item.bpjsJhtCompany)} • JP (2%) ${formatIDR(item.bpjsJpCompany)} • JKK+JKM ${formatIDR(item.bpjsJkkCompany + item.bpjsJkmCompany)}
    </div>

    <div class="thp">
      <div>
        <div style="font-size:11px;opacity:.75;">TAKE HOME PAY (GAJI BERSIH)</div>
        <div style="font-size:12px;color:#34D399;">Ditransfer ke ${item.bankName} ${item.bankAccount}</div>
      </div>
      <div style="font-size:22px;font-weight:800;">${formatIDR(item.takeHomePay)}</div>
    </div>

    <div class="muted" style="margin-top:18px;text-align:center;">
      Dokumen ini diterbitkan otomatis oleh H One HRIS pada ${formatDate(new Date().toISOString())}.
    </div>
  </div>
  <script>window.onload = () => window.print();</script>
</body>
</html>`);
  win.document.close();
}

export function printContractPdf(emp: Employee, company: Company, branchName: string): void {
  const win = window.open('', '_blank', 'width=760,height=900');
  if (!win) return;
  win.document.write(`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Perjanjian Kerja ${emp.employmentType} — ${emp.fullName}</title>
  <style>
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #111; padding: 36px; line-height: 1.6; max-width: 700px; margin: 0 auto; }
    .top { border-bottom: 2px solid #0D0C1D; padding-bottom: 12px; margin-bottom: 20px; display: flex; justify-content: space-between; align-items: center; }
    h2 { text-align: center; font-size: 16px; text-transform: uppercase; letter-spacing: 0.5px; }
    .sig { display: grid; grid-template-columns: 1fr 1fr; gap: 40px; margin-top: 48px; text-align: center; }
  </style>
</head>
<body>
  <div class="top">
    <img src="${window.location.origin}/logo-hone-dark.png" alt="H ONE" style="height:24px;" />
    <div style="text-align:right;font-size:12px;"><strong>${company.name}</strong><br/>${company.address}</div>
  </div>
  <h2>PERJANJIAN KERJA (${emp.employmentType})<br/><span style="font-size:12px;font-weight:500;">Nomor: HR/${emp.employeeCode}/2026</span></h2>
  <p>Pada hari ini, <strong>${formatDate(emp.joinDate)}</strong>, dibuat perjanjian kerja antara <strong>${company.name}</strong> (Pihak Pertama) dan:</p>
  <ul>
    <li><strong>Nama Lengkap:</strong> ${emp.fullName} (${emp.employeeCode})</li>
    <li><strong>Jabatan / Departemen:</strong> ${emp.position} — ${emp.department}</li>
    <li><strong>Penempatan Cabang:</strong> ${branchName}</li>
    <li><strong>Gaji Pokok & Tunjangan Tetap:</strong> ${formatIDR(emp.baseSalary)} + ${formatIDR(emp.fixedAllowance)} / bulan</li>
    <li><strong>Hak Cuti Tahunan & Jaminan Sosial:</strong> 12 hari cuti tahunan, BPJS Kesehatan & BPJS Ketenagakerjaan (JHT, JP, JKK, JKM) sesuai peraturan perundang-undangan RI.</li>
  </ul>
  <p>Pihak Kedua menyetujui pengelolaan data pribadi & absensi GPS/selfie sesuai ketentuan <strong>UU Pelindungan Data Pribadi (UU PDP)</strong> hanya untuk kepentingan administrasi HR dan penggajian perusahaan.</p>
  <div class="sig">
    <div>Pihak Pertama,<br/><strong>Head of HR — ${company.name}</strong><br/><br/><br/><em>[Ditandatangani Digital]</em></div>
    <div>Pihak Kedua,<br/><strong>${emp.fullName}</strong><br/><br/><br/><em>[${emp.contractSigned ? 'Ditandatangani Digital' : 'Menunggu Tanda Tangan'}]</em></div>
  </div>
  <script>window.onload = () => window.print();</script>
</body>
</html>`);
  win.document.close();
}

export function printPaklaringPdf(
  emp: Employee,
  company: Company,
  lastWorkingDate: string
): void {
  const win = window.open('', '_blank', 'width=760,height=850');
  if (!win) return;
  win.document.write(`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Surat Pengalaman Kerja (Paklaring) — ${emp.fullName}</title>
  <style>
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #111; padding: 40px; line-height: 1.7; max-width: 680px; margin: 0 auto; }
    .top { border-bottom: 2px solid #0D0C1D; padding-bottom: 14px; margin-bottom: 24px; display: flex; justify-content: space-between; align-items: center; }
    h2 { text-align: center; text-transform: uppercase; font-size: 17px; margin-bottom: 24px; }
  </style>
</head>
<body>
  <div class="top">
    <img src="${window.location.origin}/logo-hone-dark.png" alt="H ONE" style="height:24px;" />
    <div style="text-align:right;font-size:12px;"><strong>${company.name}</strong><br/>${company.address}</div>
  </div>
  <h2>SURAT KETERANGAN PENGALAMAN KERJA (PAKLARING)</h2>
  <p>Yang bertanda tangan di bawah ini, Manajemen <strong>${company.name}</strong>, menerangkan bahwa:</p>
  <ul>
    <li><strong>Nama:</strong> ${emp.fullName}</li>
    <li><strong>ID Karyawan:</strong> ${emp.employeeCode}</li>
    <li><strong>Jabatan Terakhir:</strong> ${emp.position} — ${emp.department}</li>
    <li><strong>Masa Kerja:</strong> ${formatDate(emp.joinDate)} s.d. ${formatDate(lastWorkingDate)}</li>
  </ul>
  <p>Selama bekerja di perusahaan kami, yang bersangkutan telah menunjukkan dedikasi dan kinerja yang baik. Seluruh kewajiban pengembalian aset dan hak kompensasi akhir telah diselesaikan sebagaimana mestinya.</p>
  <p style="margin-top:42px;">Jakarta, ${formatDate(new Date().toISOString())}<br/><strong>Rina Wijaya</strong><br/>Head of HR — ${company.name}</p>
  <script>window.onload = () => window.print();</script>
</body>
</html>`);
  win.document.close();
}
