import type {
  Company,
  Employee,
  OffboardingExitType,
  OvertimeDayType,
  PayrollItem,
  PtkpStatus,
  TerCategory,
} from '../types/hris';
import { csvCell, escapeHtml, formatDate, formatIDR, generateId } from '../lib/format';

/**
 * Indonesian 2026 Payroll & Labor Compliance Engine
 * - PPh 21 TER Jan–Nov (PP No. 58/2023 & PMK 168/2023 — lengkap s.d. tarif 34%)
 * - PPh 21 Masa Pajak Terakhir Desember (PMK 168/2023 Pasal 15 — Tarif Progresif Pasal 17 UU HPP)
 * - THR Keagamaan (Permenaker No. 6/2016)
 * - BPJS Kesehatan: 4% perusahaan / 1% karyawan (Plafon Rp 12.000.000)
 * - BPJS TK JHT: 3.7% perusahaan / 2% karyawan (Tanpa plafon)
 * - BPJS TK JP: 2% perusahaan / 1% karyawan (Plafon Rp 11.086.300 per 1 Maret 2026, SE B/1226/022026)
 * - BPJS TK JKK (0.24%–1.74% sesuai PP 44/2015) & JKM (0.30%): ditanggung perusahaan, objek PPh 21
 * - Lembur & Offboarding (Kompensasi PKWT / Pesangon / UPMK): UU Cipta Kerja & PP No. 35/2021
 */

export const BPJS_KES_CAP_2026 = 12_000_000;
export const BPJS_JP_CAP_2026 = 11_086_300;

export const JKK_RISK_CLASSES = [
  { label: 'Tingkat I — Sangat Rendah (0,24%) — Jasa/Kantor/F&B', rate: 0.0024 },
  { label: 'Tingkat II — Rendah (0,54%) — Ritel/Perdagangan', rate: 0.0054 },
  { label: 'Tingkat III — Sedang (0,89%) — Manufaktur Ringan/Logistik', rate: 0.0089 },
  { label: 'Tingkat IV — Tinggi (1,27%) — Konstruksi/Mesin Berat', rate: 0.0127 },
  { label: 'Tingkat V — Sangat Tinggi (1,74%) — Pertambangan/Migas', rate: 0.0174 },
] as const;

export const PTKP_ANNUAL_IDR: Record<PtkpStatus, number> = {
  'TK/0': 54_000_000,
  'TK/1': 58_500_000,
  'TK/2': 63_000_000,
  'TK/3': 67_500_000,
  'K/0': 58_500_000,
  'K/1': 63_000_000,
  'K/2': 67_500_000,
  'K/3': 72_000_000,
};

export function getTerCategory(ptkp: PtkpStatus): TerCategory {
  if (ptkp === 'TK/0' || ptkp === 'TK/1' || ptkp === 'K/0') return 'A';
  if (ptkp === 'K/3') return 'C';
  return 'B'; // TK/2, TK/3, K/1, K/2
}

// Official PP 58/2023 & PMK 168/2023 TER A brackets [maxMonthlyGross, ratePercent] up to 34%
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
  [157_000_000, 26.0],
  [206_000_000, 27.0],
  [337_000_000, 28.0],
  [454_000_000, 29.0],
  [550_000_000, 30.0],
  [695_000_000, 31.0],
  [910_000_000, 32.0],
  [1_400_000_000, 33.0],
  [Infinity, 34.0],
];

// Official PP 58/2023 TER B brackets up to 34%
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
  [163_000_000, 26.0],
  [211_000_000, 27.0],
  [374_000_000, 28.0],
  [459_000_000, 29.0],
  [555_000_000, 30.0],
  [704_000_000, 31.0],
  [957_000_000, 32.0],
  [1_405_000_000, 33.0],
  [Infinity, 34.0],
];

// Official PP 58/2023 TER C brackets up to 34%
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
  [169_000_000, 26.0],
  [221_000_000, 27.0],
  [390_000_000, 28.0],
  [463_000_000, 29.0],
  [561_000_000, 30.0],
  [709_000_000, 31.0],
  [965_000_000, 32.0],
  [1_419_000_000, 33.0],
  [Infinity, 34.0],
];

export function lookupTerRatePct(category: TerCategory, taxableGross: number): number {
  const table = category === 'A' ? TER_TABLE_A : category === 'B' ? TER_TABLE_B : TER_TABLE_C;
  for (const [maxGross, rate] of table) {
    if (taxableGross <= maxGross) return rate;
  }
  return 34.0;
}

/**
 * Tarif Progresif Pasal 17 ayat (1) huruf a UU PPh jo. UU HPP No. 7/2021
 * PKP dibulatkan ke bawah ribuan penuh (Pasal 17 ayat 4)
 */
export function calculatePasal17AnnualTax(pkpRaw: number): number {
  const pkp = Math.floor(Math.max(0, pkpRaw) / 1000) * 1000;
  if (pkp <= 0) return 0;

  let remaining = pkp;
  let tax = 0;

  const brackets: Array<[number, number]> = [
    [60_000_000, 0.05],
    [190_000_000, 0.15], // 60jt - 250jt
    [250_000_000, 0.25], // 250jt - 500jt
    [4_500_000_000, 0.3], // 500jt - 5M
    [Infinity, 0.35], // > 5M
  ];

  for (const [span, rate] of brackets) {
    if (remaining <= 0) break;
    const chunk = Math.min(remaining, span);
    tax += chunk * rate;
    remaining -= chunk;
  }
  return Math.round(tax);
}

/**
 * PMK 168/2023 Pasal 15 — Masa Pajak Terakhir (Desember)
 * Menghitung PPh 21 setahun dengan Pasal 17 dikurangi PPh 21 yang sudah dipotong Jan–Nov.
 */
export function calculateDecemberPasal17Tax(params: {
  ptkp: PtkpStatus;
  monthsWorkedInYear: number;
  annualGross: number;
  annualEmployeePensionJhtJp: number;
  ytdPph21Withheld: number;
}): { annualTax: number; decemberTax: number } {
  const months = Math.max(1, Math.min(12, params.monthsWorkedInYear));
  const biayaJabatan = Math.min(Math.round(params.annualGross * 0.05), months * 500_000);
  const netIncome = Math.max(0, params.annualGross - biayaJabatan - params.annualEmployeePensionJhtJp);
  const ptkpAmount = PTKP_ANNUAL_IDR[params.ptkp];
  const pkp = Math.max(0, netIncome - ptkpAmount);
  const annualTax = calculatePasal17AnnualTax(pkp);
  const decemberTax = Math.max(0, annualTax - params.ytdPph21Withheld);
  return { annualTax, decemberTax };
}

/**
 * Permenaker No. 6/2016 — THR Keagamaan
 * Masa kerja >= 12 bulan: 1 bulan upah tetap (Gaji Pokok + Tunjangan Tetap)
 * Masa kerja 1..11 bulan: (masa kerja bulan / 12) x 1 bulan upah tetap
 */
export function calculateThrAmount(fixedWage: number, joinDate: string, periodYyyyMm: string): number {
  const [yr, mo] = periodYyyyMm.split('-').map(Number);
  const refDate = new Date(yr, (mo || 12) - 1, 28);
  const jMatch = joinDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const join = jMatch ? new Date(Number(jMatch[1]), Number(jMatch[2]) - 1, Number(jMatch[3])) : new Date(joinDate);
  if (Number.isNaN(join.getTime()) || join > refDate) return 0;

  const months =
    (refDate.getFullYear() - join.getFullYear()) * 12 +
    (refDate.getMonth() - join.getMonth()) +
    (refDate.getDate() >= join.getDate() ? 0 : -1);

  if (months < 1) return 0;
  if (months >= 12) return Math.round(fixedWage);
  return Math.round((months / 12) * fixedWage);
}

/**
 * UU Cipta Kerja & PP No. 35/2021 Pasal 31 — Upah Lembur
 * Upah per jam = 1/173 x (Gaji Pokok + Tunjangan Tetap)
 * - Hari Kerja: jam ke-1 = 1.5x, jam ke-2 dst = 2.0x (batas maks 4 jam/hari, 18 jam/minggu)
 * - Hari Libur / Istirahat Mingguan (5 hari kerja): jam 1–8 = 2.0x, jam 9 = 3.0x, jam 10–12 = 4.0x
 */
export function calculateOvertimePay(
  monthlyFixedWage: number,
  hours: number,
  dayType: OvertimeDayType = 'workday'
): number {
  if (hours <= 0 || monthlyFixedWage <= 0) return 0;
  const hourly = monthlyFixedWage / 173;
  if (dayType === 'holiday') {
    const h1to8 = Math.min(8, hours) * 2.0 * hourly;
    const h9 = Math.min(1, Math.max(0, hours - 8)) * 3.0 * hourly;
    const h10plus = Math.max(0, hours - 9) * 4.0 * hourly;
    return Math.round(h1to8 + h9 + h10plus);
  }
  const firstHour = Math.min(1, hours) * 1.5 * hourly;
  const remainingHours = Math.max(0, hours - 1) * 2.0 * hourly;
  return Math.round(firstHour + remainingHours);
}

/**
 * Hitung hari kerja aktual (Senin–Jumat) dalam bulan berjalan s.d. tanggal terakhir bekerja
 */
export function countWorkingDaysInMonth(lastWorkingDateYmd: string): { workedDays: number; totalMonthWorkDays: number } {
  const m = lastWorkingDateYmd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return { workedDays: 22, totalMonthWorkDays: 22 };
  const year = Number(m[1]);
  const monthIdx = Number(m[2]) - 1;
  const lastDay = Number(m[3]);
  const daysInMonth = new Date(year, monthIdx + 1, 0).getDate();

  let total = 0;
  let worked = 0;
  for (let d = 1; d <= daysInMonth; d++) {
    const dow = new Date(year, monthIdx, d).getDay();
    if (dow !== 0 && dow !== 6) {
      total += 1;
      if (d <= lastDay) worked += 1;
    }
  }
  return { workedDays: Math.max(1, worked), totalMonthWorkDays: Math.max(1, total) };
}

/**
 * PP No. 35/2021 — Perhitungan Final Pay Offboarding
 * - Prorata Gaji (hari kerja aktual)
 * - Penggantian Sisa Cuti Tahunan (Upah Tetap / total hari kerja bulan)
 * - Uang Kompensasi PKWT (Pasal 15–17): (masa kerja bulan / 12) x Upah Tetap
 * - Uang Pesangon & UPMK PHK Efisiensi (Pasal 40 & 43: 0.5x Pesangon + 1x UPMK)
 */
export function calculateOffboardingPay(params: {
  employee: Employee;
  lastWorkingDate: string;
  exitType: OffboardingExitType;
}): {
  proratedFinalSalary: number;
  leaveEncashmentPay: number;
  pkwtCompensationPay: number;
  severancePay: number;
  totalFinalPay: number;
  tenureMonths: number;
} {
  const { employee, lastWorkingDate, exitType } = params;
  const fixedWage = employee.baseSalary + employee.fixedAllowance;
  const { workedDays, totalMonthWorkDays } = countWorkingDaysInMonth(lastWorkingDate);

  const proratedFinalSalary = Math.round((fixedWage * workedDays) / totalMonthWorkDays);
  const leaveEncashmentPay = Math.round((employee.annualLeaveBalance * fixedWage) / 21);

  const jMatch = employee.joinDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const lMatch = lastWorkingDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const joinD = jMatch ? new Date(Number(jMatch[1]), Number(jMatch[2]) - 1, Number(jMatch[3])) : new Date(employee.joinDate);
  const lastD = lMatch ? new Date(Number(lMatch[1]), Number(lMatch[2]) - 1, Number(lMatch[3])) : new Date(lastWorkingDate);
  const tenureMonths = Math.max(
    1,
    (lastD.getFullYear() - joinD.getFullYear()) * 12 + (lastD.getMonth() - joinD.getMonth()) + (lastD.getDate() >= joinD.getDate() ? 1 : 0)
  );
  const tenureYears = Math.floor(tenureMonths / 12);

  let pkwtCompensationPay = 0;
  let severancePay = 0;

  if (exitType === 'pkwt_end' || (employee.employmentType === 'PKWT' && exitType !== 'resign')) {
    pkwtCompensationPay = Math.round((tenureMonths / 12) * fixedWage);
  }

  if (exitType === 'termination_efficiency' && employee.employmentType === 'PKWTT') {
    // PP 35/2021 Pasal 40 ayat (2) Pesangon: 1 bulan per tahun masa kerja (maks 9 bulan)
    const pesangonMonths = Math.min(9, tenureYears + 1);
    // PP 35/2021 Pasal 40 ayat (3) UPMK: 3–6 thn = 2 bln, 6–9 thn = 3 bln, dst.
    const upmkMonths = tenureYears < 3 ? 0 : tenureYears < 6 ? 2 : tenureYears < 9 ? 3 : tenureYears < 12 ? 4 : 5;
    // Pasal 43 (Efisiensi mencegah kerugian): 0.5x Pesangon + 1x UPMK
    severancePay = Math.round((0.5 * pesangonMonths + upmkMonths) * fixedWage);
  }

  const totalFinalPay = proratedFinalSalary + leaveEncashmentPay + pkwtCompensationPay + severancePay;
  return {
    proratedFinalSalary,
    leaveEncashmentPay,
    pkwtCompensationPay,
    severancePay,
    totalFinalPay,
    tenureMonths,
  };
}

export function calculateEmployeePayrollItem(params: {
  payrollRunId: string;
  company: Company;
  employee: Employee;
  period?: string; // YYYY-MM
  overtimeHours: number;
  overtimePayOverride?: number;
  kpiBonus: number;
  thrAmount?: number;
  unpaidLeaveDays: number;
  priorYearItems?: PayrollItem[]; // Existing Jan–Nov items in same year for December Pasal 17 reconciliation
}): PayrollItem {
  const { company, employee, overtimeHours, kpiBonus, unpaidLeaveDays } = params;
  const thrAmount = Math.max(0, Math.round(params.thrAmount ?? 0));
  const fixedWage = employee.baseSalary + employee.fixedAllowance;

  const overtimePay =
    params.overtimePayOverride !== undefined
      ? Math.round(params.overtimePayOverride)
      : calculateOvertimePay(fixedWage, overtimeHours, 'workday');
  const unpaidLeaveDeduction = Math.min(
    fixedWage,
    Math.round((Math.max(0, unpaidLeaveDays) / 21) * fixedWage)
  );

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

  // Taxable gross = cash earnings + THR - unpaid leave + employer BPJS Kes/JKK/JKM (PMK 168/2023)
  const cashEarnings = Math.max(0, fixedWage + overtimePay + kpiBonus + thrAmount - unpaidLeaveDeduction);
  const taxableGross = cashEarnings + bpjsKesCompany + bpjsJkkCompany + bpjsJkmCompany;

  const terCategory = getTerCategory(employee.ptkp);
  const isDecember = Boolean(params.period && params.period.endsWith('-12'));

  let taxMethod: 'TER' | 'PASAL_17_DEC' = 'TER';
  let terRatePct = lookupTerRatePct(terCategory, taxableGross);
  let pph21Ter = Math.round((taxableGross * terRatePct) / 100);

  if (isDecember && params.period) {
    taxMethod = 'PASAL_17_DEC';
    const year = Number(params.period.slice(0, 4));
    const jMatch = employee.joinDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const joinYear = jMatch ? Number(jMatch[1]) : year;
    const joinMonth = jMatch ? Number(jMatch[2]) : 1;
    const monthsWorkedInYear = joinYear < year ? 12 : Math.max(1, 12 - joinMonth + 1);

    const priorItems = params.priorYearItems ?? [];
    const priorMonthsCount = priorItems.length;
    const missingPriorMonths = Math.max(0, monthsWorkedInYear - 1 - priorMonthsCount);

    // Baseline regular monthly gross for months before system started recording
    const baselineMonthlyGross = fixedWage + bpjsKesCompany + bpjsJkkCompany + bpjsJkmCompany;
    const baselineTerRate = lookupTerRatePct(terCategory, baselineMonthlyGross);
    const baselineMonthlyPph21 = Math.round((baselineMonthlyGross * baselineTerRate) / 100);

    const annualGross =
      priorItems.reduce((s, i) => s + i.taxableGross, 0) +
      missingPriorMonths * baselineMonthlyGross +
      taxableGross;

    const annualEmployeePensionJhtJp =
      priorItems.reduce((s, i) => s + i.bpjsJhtEmployee + i.bpjsJpEmployee, 0) +
      missingPriorMonths * (bpjsJhtEmployee + bpjsJpEmployee) +
      (bpjsJhtEmployee + bpjsJpEmployee);

    const ytdPph21Withheld =
      priorItems.reduce((s, i) => s + i.pph21Ter, 0) + missingPriorMonths * baselineMonthlyPph21;

    const { decemberTax } = calculateDecemberPasal17Tax({
      ptkp: employee.ptkp,
      monthsWorkedInYear,
      annualGross,
      annualEmployeePensionJhtJp,
      ytdPph21Withheld,
    });
    pph21Ter = decemberTax;
    terRatePct = taxableGross > 0 ? Number(((decemberTax / taxableGross) * 100).toFixed(2)) : 0;
  }

  const totalEarnings = fixedWage + overtimePay + kpiBonus + thrAmount;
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
    npwp: employee.npwp,
    ptkp: employee.ptkp,
    terCategory,
    terRatePct,
    taxMethod,
    baseSalary: employee.baseSalary,
    fixedAllowance: employee.fixedAllowance,
    overtimeHours,
    overtimePay,
    kpiBonus,
    thrAmount,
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

function downloadCsvFile(filename: string, headers: string[], rows: Array<Array<string | number>>): void {
  const lines = [
    headers.map((h) => csvCell(h)).join(','),
    ...rows.map((r) => r.map((cell) => csvCell(cell)).join(',')),
  ];
  // UTF-8 BOM ensures Indonesian Excel opens characters cleanly
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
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
    it.employeeName,
    it.bankName,
    it.bankAccount,
    it.takeHomePay,
    `Gaji ${periodLabel} - H One HRIS`,
  ]);
  downloadCsvFile(`H-One-Payroll-Transfer-${periodLabel.replace(/\s+/g, '-')}.csv`, headers, rows);
}

/**
 * Rekap Pajak e-Bupot 21 (PMK 168/2023) & Iuran BPJS Kesehatan/TK (SIPP)
 */
export function exportTaxBpjsCsv(periodLabel: string, items: PayrollItem[]): void {
  const headers = [
    'ID Karyawan',
    'Nama Karyawan',
    'NPWP',
    'PTKP',
    'Metode PPh 21',
    'Kategori TER',
    'Tarif Efektif (%)',
    'Penghasilan Bruto Pajak (IDR)',
    'PPh 21 Dipotong (IDR)',
    'BPJS Kes Perusahaan 4%',
    'BPJS Kes Karyawan 1%',
    'BPJS JHT Perusahaan 3.7%',
    'BPJS JHT Karyawan 2%',
    'BPJS JP Perusahaan 2%',
    'BPJS JP Karyawan 1%',
    'BPJS JKK Perusahaan',
    'BPJS JKM Perusahaan 0.3%',
    'Take Home Pay (IDR)',
  ];
  const rows = items.map((it) => [
    it.employeeCode,
    it.employeeName,
    it.npwp || '-',
    it.ptkp,
    it.taxMethod === 'PASAL_17_DEC' ? 'Pasal 17 (Masa Terakhir Des)' : 'TER PMK 168/2023',
    it.terCategory,
    it.terRatePct,
    it.taxableGross,
    it.pph21Ter,
    it.bpjsKesCompany,
    it.bpjsKesEmployee,
    it.bpjsJhtCompany,
    it.bpjsJhtEmployee,
    it.bpjsJpCompany,
    it.bpjsJpEmployee,
    it.bpjsJkkCompany,
    it.bpjsJkmCompany,
    it.takeHomePay,
  ]);
  downloadCsvFile(`H-One-eBupot21-BPJS-${periodLabel.replace(/\s+/g, '-')}.csv`, headers, rows);
}

function openPrintableHtml(html: string): void {
  const win = window.open('', '_blank', 'width=760,height=900');
  if (!win) {
    window.print();
    return;
  }
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
  setTimeout(() => {
    try {
      win.print();
    } catch {
      // Ignore print cancel
    }
  }, 250);
}

export function printPayslipPdf(item: PayrollItem, periodLabel: string, companyName: string): void {
  const taxBadge =
    item.taxMethod === 'PASAL_17_DEC'
      ? `PTKP: ${escapeHtml(item.ptkp)} (Pasal 17 Masa Terakhir • eff. ${escapeHtml(item.terRatePct)}%)`
      : `PTKP: ${escapeHtml(item.ptkp)} (TER Kat. ${escapeHtml(item.terCategory)} • ${escapeHtml(item.terRatePct)}%)`;

  const taxRowLabel =
    item.taxMethod === 'PASAL_17_DEC'
      ? `PPh 21 Masa Terakhir Pasal 17`
      : `PPh 21 TER (${escapeHtml(item.terRatePct)}%)`;

  openPrintableHtml(`<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>Slip Gaji — ${escapeHtml(item.employeeName)} (${escapeHtml(periodLabel)})</title>
  <style>
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #111827; margin: 0; padding: 32px; background: #fff; }
    .box { max-width: 680px; margin: 0 auto; border: 1px solid #FDBA74; border-radius: 24px; padding: 28px; background: #FFFBF7; }
    .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #7F1D1D; padding-bottom: 16px; margin-bottom: 20px; }
    .badge { background: #DC2626; color: #fff; font-size: 11px; font-weight: 700; padding: 4px 12px; border-radius: 999px; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 20px; font-size: 13px; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td { padding: 8px 4px; border-bottom: 1px solid #FFE4C7; }
    th { text-align: left; color: #7C4A3A; font-size: 11px; text-transform: uppercase; }
    .right { text-align: right; font-variant-numeric: tabular-nums; }
    .thp { background: #7F1D1D; color: #FFF7ED; padding: 16px 20px; border-radius: 18px; display: flex; justify-content: space-between; align-items: center; margin-top: 20px; }
    .muted { color: #7C4A3A; font-size: 11px; }
  </style>
</head>
<body>
  <div class="box">
    <div class="header">
      <div>
        <img src="${escapeHtml(window.location.origin)}/logo-hone-dark.png" alt="H ONE" style="height:24px;margin-bottom:6px;" />
        <div style="font-weight:800;font-size:15px;">${escapeHtml(companyName)}</div>
        <div class="muted">SLIP GAJI ELEKTRONIK — RAHASIA (UU PDP)</div>
      </div>
      <div style="text-align:right;">
        <span class="badge">${escapeHtml(periodLabel)}</span>
        <div class="muted" style="margin-top:6px;">${taxBadge}</div>
      </div>
    </div>

    <div class="grid">
      <div>
        <div><strong>Nama:</strong> ${escapeHtml(item.employeeName)}</div>
        <div><strong>ID Karyawan:</strong> ${escapeHtml(item.employeeCode)}</div>
        <div><strong>Jabatan:</strong> ${escapeHtml(item.position)} (${escapeHtml(item.department)})</div>
      </div>
      <div>
        <div><strong>Transfer Bank:</strong> ${escapeHtml(item.bankName)}</div>
        <div><strong>No. Rekening:</strong> ${escapeHtml(item.bankAccount)}</div>
        <div><strong>Penghasilan Bruto Pajak:</strong> ${escapeHtml(formatIDR(item.taxableGross))}</div>
      </div>
    </div>

    <div class="grid">
      <div>
        <table>
          <thead><tr><th>Penerimaan</th><th class="right">Nominal</th></tr></thead>
          <tbody>
            <tr><td>Gaji Pokok</td><td class="right">${escapeHtml(formatIDR(item.baseSalary))}</td></tr>
            <tr><td>Tunjangan Tetap</td><td class="right">${escapeHtml(formatIDR(item.fixedAllowance))}</td></tr>
            <tr><td>Upah Lembur (${escapeHtml(item.overtimeHours)} jam)</td><td class="right">${escapeHtml(formatIDR(item.overtimePay))}</td></tr>
            <tr><td>Bonus Performa KPI</td><td class="right">${escapeHtml(formatIDR(item.kpiBonus))}</td></tr>
            ${(item.thrAmount ?? 0) > 0 ? `<tr><td>THR Keagamaan (Permenaker 6/2016)</td><td class="right">${escapeHtml(formatIDR(item.thrAmount ?? 0))}</td></tr>` : ''}
            <tr><td><strong>Total Penerimaan</strong></td><td class="right"><strong>${escapeHtml(formatIDR(item.totalEarnings))}</strong></td></tr>
          </tbody>
        </table>
      </div>
      <div>
        <table>
          <thead><tr><th>Potongan</th><th class="right">Nominal</th></tr></thead>
          <tbody>
            <tr><td>BPJS Kesehatan (1%)</td><td class="right">${escapeHtml(formatIDR(item.bpjsKesEmployee))}</td></tr>
            <tr><td>BPJS TK JHT (2%)</td><td class="right">${escapeHtml(formatIDR(item.bpjsJhtEmployee))}</td></tr>
            <tr><td>BPJS TK JP (1%)</td><td class="right">${escapeHtml(formatIDR(item.bpjsJpEmployee))}</td></tr>
            <tr><td>${taxRowLabel}</td><td class="right">${escapeHtml(formatIDR(item.pph21Ter))}</td></tr>
            ${item.unpaidLeaveDeduction > 0 ? `<tr><td>Unpaid Leave (${escapeHtml(item.unpaidLeaveDays)} hr)</td><td class="right">${escapeHtml(formatIDR(item.unpaidLeaveDeduction))}</td></tr>` : ''}
            <tr><td><strong>Total Potongan</strong></td><td class="right"><strong>${escapeHtml(formatIDR(item.totalDeductions))}</strong></td></tr>
          </tbody>
        </table>
      </div>
    </div>

    <div class="muted" style="margin-top:8px;">
      Iuran ditanggung Perusahaan: BPJS Kes (4%) ${escapeHtml(formatIDR(item.bpjsKesCompany))} • JHT (3,7%) ${escapeHtml(formatIDR(item.bpjsJhtCompany))} • JP (2%) ${escapeHtml(formatIDR(item.bpjsJpCompany))} • JKK+JKM ${escapeHtml(formatIDR(item.bpjsJkkCompany + item.bpjsJkmCompany))}
    </div>

    <div class="thp">
      <div>
        <div style="font-size:11px;opacity:.75;">TAKE HOME PAY (GAJI BERSIH)</div>
        <div style="font-size:12px;color:#FDBA74;">Ditransfer ke ${escapeHtml(item.bankName)} ${escapeHtml(item.bankAccount)}</div>
      </div>
      <div style="font-size:22px;font-weight:800;">${escapeHtml(formatIDR(item.takeHomePay))}</div>
    </div>

    <div class="muted" style="margin-top:18px;text-align:center;">
      Dokumen ini diterbitkan otomatis oleh H One HRIS pada ${escapeHtml(formatDate(new Date().toISOString()))}.
    </div>
  </div>
</body>
</html>`);
}

export function printContractPdf(emp: Employee, company: Company, branchName: string): void {
  const joinYear = (emp.joinDate || '').slice(0, 4) || String(new Date().getFullYear());
  const pkwtClause =
    emp.employmentType === 'PKWT'
      ? `<li><strong>Ketentuan PKWT (PP No. 35/2021):</strong> Berlaku sampai ${escapeHtml(emp.contractEndDate ? formatDate(emp.contractEndDate) : '12 bulan sejak tanggal mulai kerja')} (maksimal total 5 tahun termasuk perpanjangan) dan berhak atas <strong>Uang Kompensasi PKWT</strong> pada saat berakhirnya masa kontrak sesuai Pasal 15–17 PP 35/2021.</li>`
      : '';

  openPrintableHtml(`<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>Perjanjian Kerja ${escapeHtml(emp.employmentType)} — ${escapeHtml(emp.fullName)}</title>
  <style>
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #111; padding: 36px; line-height: 1.6; max-width: 700px; margin: 0 auto; }
    .top { border-bottom: 2px solid #7F1D1D; padding-bottom: 12px; margin-bottom: 20px; display: flex; justify-content: space-between; align-items: center; }
    h2 { text-align: center; font-size: 16px; text-transform: uppercase; letter-spacing: 0.5px; }
    .sig { display: grid; grid-template-columns: 1fr 1fr; gap: 40px; margin-top: 48px; text-align: center; }
  </style>
</head>
<body>
  <div class="top">
    <img src="${escapeHtml(window.location.origin)}/logo-hone-dark.png" alt="H ONE" style="height:24px;" />
    <div style="text-align:right;font-size:12px;"><strong>${escapeHtml(company.name)}</strong><br/>NPWP: ${escapeHtml(company.npwp)}<br/>${escapeHtml(company.address)}</div>
  </div>
  <h2>PERJANJIAN KERJA (${escapeHtml(emp.employmentType)})<br/><span style="font-size:12px;font-weight:500;">Nomor: HR/${escapeHtml(emp.employeeCode)}/${escapeHtml(joinYear)}</span></h2>
  <p>Pada hari ini, <strong>${escapeHtml(formatDate(emp.joinDate))}</strong>, dibuat perjanjian kerja antara <strong>${escapeHtml(company.name)}</strong> (Pihak Pertama) dan:</p>
  <ul>
    <li><strong>Nama Lengkap:</strong> ${escapeHtml(emp.fullName)} (${escapeHtml(emp.employeeCode)})</li>
    <li><strong>NIK KTP:</strong> ${escapeHtml(emp.nik)}</li>
    <li><strong>Jabatan / Departemen:</strong> ${escapeHtml(emp.position)} — ${escapeHtml(emp.department)}</li>
    <li><strong>Penempatan Cabang:</strong> ${escapeHtml(branchName)}</li>
    <li><strong>Gaji Pokok & Tunjangan Tetap:</strong> ${escapeHtml(formatIDR(emp.baseSalary))} + ${escapeHtml(formatIDR(emp.fixedAllowance))} / bulan</li>
    ${pkwtClause}
    <li><strong>Hak Cuti, THR & Jaminan Sosial:</strong> 12 hari cuti tahunan (UU Cipta Kerja), THR Keagamaan (Permenaker 6/2016), BPJS Kesehatan & BPJS Ketenagakerjaan (JHT, JP, JKK, JKM) sesuai peraturan perundang-undangan RI.</li>
  </ul>
  <p>Pihak Kedua menyetujui pengelolaan data pribadi & absensi GPS/selfie secara eksplisit sesuai <strong>UU No. 27 Tahun 2022 tentang Pelindungan Data Pribadi (UU PDP)</strong> hanya untuk kepentingan administrasi ketenagakerjaan dan penggajian perusahaan.</p>
  <div class="sig">
    <div>Pihak Pertama,<br/><strong>Head of HR — ${escapeHtml(company.name)}</strong><br/><br/><br/><em>[Ditandatangani Digital]</em></div>
    <div>Pihak Kedua,<br/><strong>${escapeHtml(emp.fullName)}</strong><br/><br/><br/><em>[${emp.contractSigned ? 'Ditandatangani Digital' : 'Menunggu Tanda Tangan'}]</em></div>
  </div>
</body>
</html>`);
}

export function printPaklaringPdf(
  emp: Employee,
  company: Company,
  lastWorkingDate: string,
  hrSignatoryName = 'Head of HR & People'
): void {
  openPrintableHtml(`<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>Surat Pengalaman Kerja (Paklaring) — ${escapeHtml(emp.fullName)}</title>
  <style>
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #111; padding: 40px; line-height: 1.7; max-width: 680px; margin: 0 auto; }
    .top { border-bottom: 2px solid #7F1D1D; padding-bottom: 14px; margin-bottom: 24px; display: flex; justify-content: space-between; align-items: center; }
    h2 { text-align: center; text-transform: uppercase; font-size: 17px; margin-bottom: 24px; }
  </style>
</head>
<body>
  <div class="top">
    <img src="${escapeHtml(window.location.origin)}/logo-hone-dark.png" alt="H ONE" style="height:24px;" />
    <div style="text-align:right;font-size:12px;"><strong>${escapeHtml(company.name)}</strong><br/>${escapeHtml(company.address)}</div>
  </div>
  <h2>SURAT KETERANGAN PENGALAMAN KERJA (PAKLARING)</h2>
  <p>Yang bertanda tangan di bawah ini, Manajemen <strong>${escapeHtml(company.name)}</strong>, menerangkan bahwa:</p>
  <ul>
    <li><strong>Nama:</strong> ${escapeHtml(emp.fullName)}</li>
    <li><strong>ID Karyawan:</strong> ${escapeHtml(emp.employeeCode)}</li>
    <li><strong>Jabatan Terakhir:</strong> ${escapeHtml(emp.position)} — ${escapeHtml(emp.department)}</li>
    <li><strong>Masa Kerja:</strong> ${escapeHtml(formatDate(emp.joinDate))} s.d. ${escapeHtml(formatDate(lastWorkingDate))}</li>
  </ul>
  <p>Selama bekerja di perusahaan kami, yang bersangkutan telah menunjukkan dedikasi dan kinerja yang baik. Seluruh kewajiban pengembalian aset dan hak kompensasi akhir sesuai peraturan ketenagakerjaan RI telah diselesaikan sebagaimana mestinya.</p>
  <p style="margin-top:42px;">Jakarta, ${escapeHtml(formatDate(new Date().toISOString()))}<br/><strong>${escapeHtml(hrSignatoryName)}</strong><br/>Human Resources — ${escapeHtml(company.name)}</p>
</body>
</html>`);
}
