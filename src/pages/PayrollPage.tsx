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
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#7C72FF]">
            Langkah 7/8 • Payroll Engine Indonesia 2026
          </div>
          <h2 className="text-xl font-extrabold text-white">
            {isHr ? 'Penggajian Otomatis (BPJS 2026 + PPh 21 TER / Pasal 17 Des)' : 'Slip Gaji Elektronik Saya'}
          </h2>
          <p className="text-xs text-[#9E9BC7]">
            Plafon BPJS Kes Rp12.000.000 • Plafon JP Rp11.086.300 • TER Jan–Nov (s.d. 34%) & Pasal 17 Desember (PMK 168/2023) • THR Permenaker 6/2016.
          </p>
        </div>

        {isHr && activeRun && runItems.length > 0 && (
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => exportBankTransferCsv(activeRun.periodLabel, runItems)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#15132B] border border-[#2C2857] hover:border-[#7C72FF] text-xs font-bold text-white cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#7C72FF]" />
              CSV Transfer Bank
            </button>
            <button
              onClick={() => exportTaxBpjsCsv(activeRun.periodLabel, runItems)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#15132B] border border-[#34D399]/40 hover:border-[#34D399] text-xs font-bold text-[#34D399] cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              CSV e-Bupot 21 & BPJS
            </button>
          </div>
        )}
      </div>

      {/* Dynamic Payroll Run Panel (HR Admin) */}
      {isHr && (
        <form
          onSubmit={handleRunPayroll}
          className="p-4 rounded-2xl bg-[#15132B] border border-[#7C72FF]/40 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
        >
          <div className="flex flex-wrap items-center gap-4">
            <div>
              <label className="text-[10px] font-bold uppercase text-[#9E9BC7] block mb-1">
                Periode Payroll (Bulan & Tahun)
              </label>
              <input
                type="month"
                required
                value={targetPeriod}
                onChange={(e) => setTargetPeriod(e.target.value)}
                className="rounded-xl bg-[#0D0C1D] border border-[#2C2857] px-3 py-2 text-xs font-bold text-white"
              />
            </div>

            <div className="space-y-1.5 text-xs">
              <label className="flex items-center gap-2 text-[#D7D4F5] cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeKpiBonus}
                  onChange={(e) => setIncludeKpiBonus(e.target.checked)}
                  className="accent-[#34D399]"
                />
                <span>Sertakan Bonus KPI belum cair (1x bayar)</span>
              </label>
              <label className="flex items-center gap-2 text-[#D7D4F5] cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeThr}
                  onChange={(e) => setIncludeThr(e.target.checked)}
                  className="accent-[#34D399]"
                />
                <span>Hitung THR Keagamaan (Permenaker No. 6/2016)</span>
              </label>
            </div>

            <div className="text-[11px] px-3 py-1.5 rounded-xl bg-[#0D0C1D] border border-[#2C2857] text-[#B4AEFF]">
              Metode Pajak:{' '}
              <strong className="text-[#34D399]">
                {isTargetDecember ? 'Masa Terakhir Des (Pasal 17 UU HPP)' : 'TER Bulanan (PP 58/2023)'}
              </strong>
            </div>
          </div>

          <button
            type="submit"
            disabled={running || periodAlreadyRun}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#34D399] text-[#0D0C1D] text-xs font-extrabold hover:bg-[#2BC089] disabled:opacity-50 cursor-pointer shrink-0 whitespace-nowrap"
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
              ? 'bg-[#34D399]/15 border border-[#34D399]/40 text-[#34D399]'
              : 'bg-[#FB7185]/15 border border-[#FB7185]/40 text-[#FB7185]'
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
            className={`px-4 py-2 rounded-xl text-xs font-extrabold shrink-0 cursor-pointer transition-all whitespace-nowrap ${
              activeRun?.id === r.id
                ? 'bg-[#7C72FF] text-white'
                : 'bg-[#15132B] border border-[#2C2857] text-[#9E9BC7]'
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
          <div className="p-4 rounded-2xl bg-[#15132B] border border-[#272350]">
            <div className="text-[11px] text-[#9E9BC7] font-semibold">Total Take Home Pay (THP)</div>
            <div className="text-xl font-extrabold text-[#34D399] mt-1.5 tabular-nums">
              {formatIDR(runItems.reduce((s, i) => s + i.takeHomePay, 0))}
            </div>
            <div className="text-[10px] text-[#8C88B8] mt-1">{runItems.length} karyawan ditampilkan</div>
          </div>
          <div className="p-4 rounded-2xl bg-[#15132B] border border-[#272350]">
            <div className="text-[11px] text-[#9E9BC7] font-semibold">
              {activeRun.taxMethod === 'PASAL_17_DEC' ? 'Total PPh 21 (Pasal 17 Des)' : 'Total PPh 21 (TER)'}
            </div>
            <div className="text-xl font-extrabold text-[#FBBF24] mt-1.5 tabular-nums">
              {formatIDR(runItems.reduce((s, i) => s + i.pph21Ter, 0))}
            </div>
            <div className="text-[10px] text-[#8C88B8] mt-1">Siap setor e-Bupot 21 / 1721-A1</div>
          </div>
          <div className="p-4 rounded-2xl bg-[#15132B] border border-[#272350]">
            <div className="text-[11px] text-[#9E9BC7] font-semibold">BPJS Ditanggung Perusahaan</div>
            <div className="text-xl font-extrabold text-[#B4AEFF] mt-1.5 tabular-nums">
              {formatIDR(
                runItems.reduce(
                  (s, i) => s + i.bpjsKesCompany + i.bpjsJhtCompany + i.bpjsJpCompany + i.bpjsJkkCompany + i.bpjsJkmCompany,
                  0
                )
              )}
            </div>
            <div className="text-[10px] text-[#8C88B8] mt-1">Kes 4% + JHT 3.7% + JP 2% + JKK/JKM</div>
          </div>
          <div className="p-4 rounded-2xl bg-[#15132B] border border-[#272350]">
            <div className="text-[11px] text-[#9E9BC7] font-semibold">BPJS Potongan Karyawan</div>
            <div className="text-xl font-extrabold text-white mt-1.5 tabular-nums">
              {formatIDR(
                runItems.reduce((s, i) => s + i.bpjsKesEmployee + i.bpjsJhtEmployee + i.bpjsJpEmployee, 0)
              )}
            </div>
            <div className="text-[10px] text-[#8C88B8] mt-1">Kes 1% + JHT 2% + JP 1%</div>
          </div>
        </div>
      )}

      {/* Payroll Breakdown Table */}
      <div className="p-5 rounded-2xl bg-[#15132B] border border-[#272350] space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-extrabold text-sm text-white flex items-center gap-2">
            <Wallet className="w-4 h-4 text-[#7C72FF]" />
            Rincian Slip Gaji — {activeRun?.periodLabel ?? '-'}
          </h3>
          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#34D399] whitespace-nowrap">
            <ShieldCheck className="w-3.5 h-3.5" />
            Immutable Snapshot
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#272350] text-[#8C88B8]">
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
            <tbody className="divide-y divide-[#221E45]">
              {runItems.map((it) => (
                <tr key={it.id} className="hover:bg-[#1C1938]/60">
                  <td className="py-3 pr-3">
                    <div className="font-bold text-white whitespace-nowrap">{it.employeeName}</div>
                    <div className="text-[10px] text-[#8C88B8] whitespace-nowrap">{it.position} • {it.bankName}</div>
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    <span className="inline-block px-2 py-0.5 rounded-full bg-[#7C72FF]/20 text-[#B4AEFF] font-mono text-[10px] font-bold whitespace-nowrap">
                      {it.taxMethod === 'PASAL_17_DEC'
                        ? `${it.ptkp} • Psl.17 (${it.terRatePct}%)`
                        : `${it.ptkp} • Kat.${it.terCategory} (${it.terRatePct}%)`}
                    </span>
                  </td>
                  <td className="py-3 px-3 text-right tabular-nums whitespace-nowrap">
                    {formatIDR(it.baseSalary + it.fixedAllowance)}
                  </td>
                  <td className="py-3 px-3 text-right tabular-nums whitespace-nowrap text-[#34D399]">
                    {formatIDR(it.overtimePay + it.kpiBonus + (it.thrAmount ?? 0))}
                    {(it.thrAmount ?? 0) > 0 && (
                      <div className="text-[10px] text-[#B4AEFF]">incl. THR {formatIDR(it.thrAmount ?? 0)}</div>
                    )}
                    {it.unpaidLeaveDeduction > 0 && (
                      <div className="text-[10px] text-[#FB7185]">-{formatIDR(it.unpaidLeaveDeduction)} unpaid</div>
                    )}
                  </td>
                  <td className="py-3 px-3 text-right tabular-nums whitespace-nowrap text-[#9E9BC7]">
                    -{formatIDR(it.bpjsKesEmployee + it.bpjsJhtEmployee + it.bpjsJpEmployee)}
                  </td>
                  <td className="py-3 px-3 text-right tabular-nums whitespace-nowrap text-[#FBBF24]">
                    -{formatIDR(it.pph21Ter)}
                  </td>
                  <td className="py-3 px-3 text-right font-extrabold tabular-nums whitespace-nowrap text-[#34D399]">
                    {formatIDR(it.takeHomePay)}
                  </td>
                  <td className="py-3 pl-3 text-right whitespace-nowrap">
                    <button
                      onClick={() =>
                        activeRun &&
                        printPayslipPdf(it, activeRun.periodLabel, company?.name ?? 'H One Group')
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#7C72FF] text-white text-[11px] font-bold hover:bg-[#6A5FF5] whitespace-nowrap cursor-pointer"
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
