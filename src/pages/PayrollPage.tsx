import React, { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Wallet, Play, Download, Printer, ShieldCheck, CheckCircle2, AlertTriangle, FileSpreadsheet } from 'lucide-react';
import { db } from '../db/dexie';
import { useAuthStore } from '../store/useAuthStore';
import { generateAndFinalizePayrollRun } from '../services/hrisService';
import { exportBankTransferCsv, exportTaxBpjsCsv, printPayslipPdf } from '../services/payrollEngine';
import { formatIDR } from '../lib/format';

const INDONESIAN_MONTHS = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

function formatPeriodLabel(ym: string): string {
  const [yr, mo] = ym.split('-').map(Number);
  return `${INDONESIAN_MONTHS[(mo || 1) - 1] ?? 'Bulan'} ${yr}`;
}

export const PayrollPage: React.FC = () => {
  const session = useAuthStore((s) => s.session)!;
  const activeBranchFilter = useAuthStore((s) => s.activeBranchFilter);
  const isHr = session.role === 'hr_admin';

  const company = useLiveQuery(async () => (await db.companies.toArray())[0], []);
  const runs = useLiveQuery(() => db.payrollRuns.orderBy('period').reverse().toArray(), []) ?? [];
  const allItems = useLiveQuery(() => db.payrollItems.toArray(), []) ?? [];

  const [selectedRunId, setSelectedRunId] = useState<string>('');
  const [targetPeriod, setTargetPeriod] = useState<string>('2026-12');
  const [includeThr, setIncludeThr] = useState<boolean>(false);
  const [includeKpiBonus, setIncludeKpiBonus] = useState<boolean>(true);
  const [running, setRunning] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const activeRun = runs.find((r) => r.id === selectedRunId) ?? runs[0];
  const runItems = activeRun
    ? allItems.filter((i) => {
        if (i.payrollRunId !== activeRun.id) return false;
        if (!isHr) return i.employeeId === session.employeeId;
        if (activeBranchFilter !== 'all') return i.branchId === activeBranchFilter;
        return true;
      })
    : [];

  const periodAlreadyRun = runs.some((r) => r.period === targetPeriod);
  const isTargetDecember = targetPeriod.endsWith('-12');

  const handleRunPayroll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (running) return;
    setRunning(true);
    setNotice(null);
    try {
      const label = formatPeriodLabel(targetPeriod);
      const created = await generateAndFinalizePayrollRun({
        period: targetPeriod,
        periodLabel: label,
        includeThr,
        includeKpiBonus,
        actorName: session.fullName,
        actorRole: session.role,
      });
      setSelectedRunId(created.id);
      setNotice({
        type: 'ok',
        text: `Payroll ${created.periodLabel} selesai dihitung & dikunci untuk ${created.employeeCount} karyawan (${
          created.taxMethod === 'PASAL_17_DEC' ? 'Rekonsiliasi Pasal 17 Masa Terakhir' : 'TER PMK 168/2023'
        })!`,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menjalankan payroll.',
      });
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#DC2626]">
            Langkah 7/8 • Payroll Engine Indonesia 2026
          </div>
          <h2 className="text-xl font-extrabold text-[#7F1D1D]">
            {isHr ? 'Penggajian Otomatis (BPJS 2026 + PPh 21 TER / Pasal 17 Des)' : 'Slip Gaji Elektronik Saya'}
          </h2>
          <p className="text-xs text-[#7C4A3A]">
            Plafon BPJS Kes Rp12.000.000 • Plafon JP Rp11.086.300 • TER Jan–Nov (s.d. 34%) & Pasal 17 Desember (PMK 168/2023) • THR Permenaker 6/2016.
          </p>
        </div>

        {isHr && activeRun && runItems.length > 0 && (
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => exportBankTransferCsv(activeRun.periodLabel, runItems)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-[#FFFBF7] border border-[#FDBA74] hover:bg-[#FFE4C7] text-xs font-extrabold text-[#7F1D1D] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#DC2626]" />
              CSV Transfer Bank
            </button>
            <button
              onClick={() => exportTaxBpjsCsv(activeRun.periodLabel, runItems)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-[#FFE4C7] border border-[#F97316] hover:bg-[#FDBA74] text-xs font-extrabold text-[#7F1D1D] cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-[#F97316]" />
              CSV e-Bupot 21 & BPJS
            </button>
          </div>
        )}
      </div>

      {/* Dynamic Payroll Run Panel */}
      {isHr && (
        <form
          onSubmit={handleRunPayroll}
          className="p-5 rounded-[28px] bg-[#FFE4C7]/60 border-2 border-[#FDBA74] flex flex-col lg:flex-row lg:items-center justify-between gap-4"
        >
          <div className="flex flex-wrap items-center gap-4">
            <div>
              <label className="text-[10px] font-extrabold uppercase text-[#7F1D1D] block mb-1">
                Periode Payroll (Bulan & Tahun)
              </label>
              <input
                type="month"
                required
                value={targetPeriod}
                onChange={(e) => setTargetPeriod(e.target.value)}
                className="rounded-full bg-[#FFFBF7] border border-[#FDBA74] px-4 py-2 text-xs font-extrabold text-[#7F1D1D]"
              />
            </div>

            <div className="space-y-1.5 text-xs">
              <label className="flex items-center gap-2 text-[#2B1210] font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeKpiBonus}
                  onChange={(e) => setIncludeKpiBonus(e.target.checked)}
                  className="accent-[#DC2626]"
                />
                <span>Sertakan Bonus KPI belum cair (1x bayar)</span>
              </label>
              <label className="flex items-center gap-2 text-[#2B1210] font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeThr}
                  onChange={(e) => setIncludeThr(e.target.checked)}
                  className="accent-[#DC2626]"
                />
                <span>Hitung THR Keagamaan (Permenaker No. 6/2016)</span>
              </label>
            </div>

            <div className="text-[11px] px-3.5 py-2 rounded-full bg-[#FFFBF7] border border-[#F4D7BC] text-[#7C4A3A]">
              Metode Pajak:{' '}
              <strong className="text-[#DC2626]">
                {isTargetDecember ? 'Masa Terakhir Des (Pasal 17 UU HPP)' : 'TER Bulanan (PP 58/2023)'}
              </strong>
            </div>
          </div>

          <button
            type="submit"
            disabled={running || periodAlreadyRun}
            className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-full bg-[#DC2626] text-white text-xs font-extrabold hover:bg-[#B91C1C] disabled:opacity-50 cursor-pointer shrink-0 whitespace-nowrap shadow-sm"
          >
            <Play className="w-3.5 h-3.5" />
            {running
              ? 'Menghitung...'
              : periodAlreadyRun
              ? `${formatPeriodLabel(targetPeriod)} Sudah Final`
              : `Jalankan Payroll ${formatPeriodLabel(targetPeriod)}`}
          </button>
        </form>
      )}

      {notice && (
        <div
          className={`p-3.5 rounded-2xl text-xs font-bold flex items-center gap-2 ${
            notice.type === 'ok'
              ? 'bg-[#DCFCE7] border border-[#BBF7D0] text-[#15803D]'
              : 'bg-[#FEE2E2] border border-[#FECACA] text-[#991B1B]'
          }`}
        >
          {notice.type === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
          <span>{notice.text}</span>
        </div>
      )}

      {/* Period Selector Pills */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {runs.map((r) => (
          <button
            key={r.id}
            onClick={() => setSelectedRunId(r.id)}
            className={`px-4 py-2 rounded-full text-xs font-extrabold shrink-0 cursor-pointer transition-all whitespace-nowrap ${
              activeRun?.id === r.id
                ? 'bg-[#7F1D1D] text-[#FFF7ED] shadow-sm'
                : 'bg-[#FFFBF7] border border-[#FDBA74] text-[#7F1D1D] hover:bg-[#FFE4C7]'
            }`}
          >
            {r.periodLabel} • {r.taxMethod === 'PASAL_17_DEC' ? 'PASAL 17' : 'TER'}
            {r.includesThr ? ' + THR' : ''}
          </button>
        ))}
      </div>

      {/* HR Summary KPIs */}
      {isHr && activeRun && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="p-4 rounded-3xl bg-[#7F1D1D] text-[#FFF7ED]">
            <div className="text-[11px] text-[#FFE4C7] font-semibold">Total Take Home Pay (THP)</div>
            <div className="text-xl font-extrabold text-[#FDBA74] mt-1.5 tabular-nums">
              {formatIDR(runItems.reduce((s, i) => s + i.takeHomePay, 0))}
            </div>
            <div className="text-[10px] text-[#FFE4C7]/80 mt-1">{runItems.length} karyawan ditampilkan</div>
          </div>
          <div className="p-4 rounded-3xl m3-card">
            <div className="text-[11px] text-[#7C4A3A] font-semibold">
              {activeRun.taxMethod === 'PASAL_17_DEC' ? 'Total PPh 21 (Pasal 17 Des)' : 'Total PPh 21 (TER)'}
            </div>
            <div className="text-xl font-extrabold text-[#DC2626] mt-1.5 tabular-nums">
              {formatIDR(runItems.reduce((s, i) => s + i.pph21Ter, 0))}
            </div>
            <div className="text-[10px] text-[#7C4A3A] mt-1">Siap setor e-Bupot 21 / 1721-A1</div>
          </div>
          <div className="p-4 rounded-3xl m3-card">
            <div className="text-[11px] text-[#7C4A3A] font-semibold">BPJS Ditanggung Perusahaan</div>
            <div className="text-xl font-extrabold text-[#F97316] mt-1.5 tabular-nums">
              {formatIDR(
                runItems.reduce(
                  (s, i) => s + i.bpjsKesCompany + i.bpjsJhtCompany + i.bpjsJpCompany + i.bpjsJkkCompany + i.bpjsJkmCompany,
                  0
                )
              )}
            </div>
            <div className="text-[10px] text-[#7C4A3A] mt-1">Kes 4% + JHT 3.7% + JP 2% + JKK/JKM</div>
          </div>
          <div className="p-4 rounded-3xl m3-card">
            <div className="text-[11px] text-[#7C4A3A] font-semibold">BPJS Potongan Karyawan</div>
            <div className="text-xl font-extrabold text-[#7F1D1D] mt-1.5 tabular-nums">
              {formatIDR(
                runItems.reduce((s, i) => s + i.bpjsKesEmployee + i.bpjsJhtEmployee + i.bpjsJpEmployee, 0)
              )}
            </div>
            <div className="text-[10px] text-[#7C4A3A] mt-1">Kes 1% + JHT 2% + JP 1%</div>
          </div>
        </div>
      )}

      {/* Payroll Breakdown Table */}
      <div className="p-5 sm:p-6 rounded-[28px] m3-card space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-extrabold text-sm text-[#7F1D1D] flex items-center gap-2">
            <Wallet className="w-4 h-4 text-[#DC2626]" />
            Rincian Slip Gaji — {activeRun?.periodLabel ?? '-'}
          </h3>
          <span className="inline-flex items-center gap-1 text-[10px] font-extrabold text-[#15803D] bg-[#DCFCE7] px-3 py-1 rounded-full whitespace-nowrap">
            <ShieldCheck className="w-3.5 h-3.5" />
            Immutable Snapshot
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#F4D7BC] text-[#7C4A3A]">
                <th className="py-2 pr-3">Karyawan</th>
                <th className="py-2 px-3">PTKP / Skema Pajak</th>
                <th className="py-2 px-3 text-right">Gaji + Tunj.</th>
                <th className="py-2 px-3 text-right">Lembur / Bonus / THR</th>
                <th className="py-2 px-3 text-right">BPJS Kary.</th>
                <th className="py-2 px-3 text-right">PPh 21</th>
                <th className="py-2 px-3 text-right">Take Home Pay</th>
                <th className="py-2 pl-3 text-right">Slip</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F7E3D0]">
              {runItems.map((it) => (
                <tr key={it.id} className="hover:bg-[#FFE4C7]/40">
                  <td className="py-3 pr-3">
                    <div className="font-extrabold text-[#2B1210] whitespace-nowrap">{it.employeeName}</div>
                    <div className="text-[10px] text-[#7C4A3A] whitespace-nowrap">{it.position} • {it.bankName}</div>
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    <span className="inline-block px-2.5 py-0.5 rounded-full bg-[#FFE4C7] text-[#7F1D1D] font-mono text-[10px] font-extrabold whitespace-nowrap">
                      {it.taxMethod === 'PASAL_17_DEC'
                        ? `${it.ptkp} • Psl.17 (${it.terRatePct}%)`
                        : `${it.ptkp} • Kat.${it.terCategory} (${it.terRatePct}%)`}
                    </span>
                  </td>
                  <td className="py-3 px-3 text-right tabular-nums whitespace-nowrap text-[#2B1210] font-semibold">
                    {formatIDR(it.baseSalary + it.fixedAllowance)}
                  </td>
                  <td className="py-3 px-3 text-right tabular-nums whitespace-nowrap text-[#15803D] font-bold">
                    {formatIDR(it.overtimePay + it.kpiBonus + (it.thrAmount ?? 0))}
                    {(it.thrAmount ?? 0) > 0 && (
                      <div className="text-[10px] text-[#F97316]">incl. THR {formatIDR(it.thrAmount ?? 0)}</div>
                    )}
                    {it.unpaidLeaveDeduction > 0 && (
                      <div className="text-[10px] text-[#DC2626]">-{formatIDR(it.unpaidLeaveDeduction)} unpaid</div>
                    )}
                  </td>
                  <td className="py-3 px-3 text-right tabular-nums whitespace-nowrap text-[#7C4A3A]">
                    -{formatIDR(it.bpjsKesEmployee + it.bpjsJhtEmployee + it.bpjsJpEmployee)}
                  </td>
                  <td className="py-3 px-3 text-right tabular-nums whitespace-nowrap text-[#C2410C] font-bold">
                    -{formatIDR(it.pph21Ter)}
                  </td>
                  <td className="py-3 px-3 text-right font-extrabold tabular-nums whitespace-nowrap text-[#7F1D1D]">
                    {formatIDR(it.takeHomePay)}
                  </td>
                  <td className="py-3 pl-3 text-right whitespace-nowrap">
                    <button
                      onClick={() =>
                        activeRun &&
                        printPayslipPdf(it, activeRun.periodLabel, company?.name ?? 'PT H One Nusantara')
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#DC2626] text-white text-[11px] font-extrabold hover:bg-[#B91C1C] whitespace-nowrap cursor-pointer"
                    >
                      <Printer className="w-3 h-3 shrink-0" />
                      Slip PDF
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
