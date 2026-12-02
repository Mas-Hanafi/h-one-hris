import React, { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Wallet, Play, Download, Printer, ShieldCheck, CheckCircle2 } from 'lucide-react';
import { db } from '../db/dexie';
import { useAuthStore } from '../store/useAuthStore';
import { generateAndFinalizePayrollRun } from '../services/hrisService';
import { exportBankTransferCsv, printPayslipPdf } from '../services/payrollEngine';
import { formatIDR } from '../lib/format';

export const PayrollPage: React.FC = () => {
  const session = useAuthStore((s) => s.session)!;
  const isHr = session.role === 'hr_admin';

  const company = useLiveQuery(async () => (await db.companies.toArray())[0], []);
  const runs = useLiveQuery(() => db.payrollRuns.orderBy('period').reverse().toArray(), []) ?? [];
  const allItems = useLiveQuery(() => db.payrollItems.toArray(), []) ?? [];

  const [selectedRunId, setSelectedRunId] = useState<string>('');
  const [running, setRunning] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const activeRun = runs.find((r) => r.id === selectedRunId) ?? runs[0];
  const runItems = activeRun
    ? allItems.filter(
        (i) =>
          i.payrollRunId === activeRun.id &&
          (isHr ? true : i.employeeId === session.employeeId)
      )
    : [];

  const hasDec2026 = runs.some((r) => r.period === '2026-12');

  const handleRunDecPayroll = async () => {
    if (running) return;
    setRunning(true);
    try {
      const created = await generateAndFinalizePayrollRun({
        period: '2026-12',
        periodLabel: 'Desember 2026',
        actorName: session.fullName,
        actorRole: session.role,
      });
      setSelectedRunId(created.id);
      setNotice(`Payroll ${created.periodLabel} selesai dihitung & dikunci untuk ${created.employeeCount} karyawan!`);
      setTimeout(() => setNotice(null), 4500);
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
            {isHr ? 'Penggajian Otomatis (BPJS 2026 + PPh 21 TER)' : 'Slip Gaji Elektronik Saya'}
          </h2>
          <p className="text-xs text-[#9E9BC7]">
            Plafon BPJS Kes Rp12.000.000 • Plafon JP Rp11.086.300 • PPh 21 TER PMK 168/2023 • Lembur & Unpaid Leave otomatis.
          </p>
        </div>

        {isHr && (
          <div className="flex flex-wrap gap-2">
            {!hasDec2026 && (
              <button
                onClick={() => void handleRunDecPayroll()}
                disabled={running}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#34D399] text-[#0D0C1D] text-xs font-extrabold hover:bg-[#2BC089] cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                {running ? 'Menghitung...' : 'Jalankan Payroll Desember 2026'}
              </button>
            )}
            {activeRun && runItems.length > 0 && (
              <button
                onClick={() => exportBankTransferCsv(activeRun.periodLabel, runItems)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#15132B] border border-[#2C2857] hover:border-[#7C72FF] text-xs font-bold text-white cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-[#7C72FF]" />
                Export CSV Transfer Bank
              </button>
            )}
          </div>
        )}
      </div>

      {notice && (
        <div className="p-3.5 rounded-2xl bg-[#34D399]/15 border border-[#34D399]/40 text-xs text-[#34D399] font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Period Selector Pills */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {runs.map((r) => (
          <button
            key={r.id}
            onClick={() => setSelectedRunId(r.id)}
            className={`px-4 py-2 rounded-xl text-xs font-extrabold shrink-0 cursor-pointer transition-all ${
              activeRun?.id === r.id
                ? 'bg-[#7C72FF] text-white'
                : 'bg-[#15132B] border border-[#2C2857] text-[#9E9BC7]'
            }`}
          >
            {r.periodLabel} • {r.status.toUpperCase()}
          </button>
        ))}
      </div>

      {/* HR Summary KPIs */}
      {isHr && activeRun && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="p-4 rounded-2xl bg-[#15132B] border border-[#272350]">
            <div className="text-[11px] text-[#9E9BC7] font-semibold">Total Take Home Pay (THP)</div>
            <div className="text-xl font-extrabold text-[#34D399] mt-1.5 tabular-nums">
              {formatIDR(activeRun.totalTakeHomePay)}
            </div>
            <div className="text-[10px] text-[#8C88B8] mt-1">{activeRun.employeeCount} karyawan</div>
          </div>
          <div className="p-4 rounded-2xl bg-[#15132B] border border-[#272350]">
            <div className="text-[11px] text-[#9E9BC7] font-semibold">Total PPh 21 TER</div>
            <div className="text-xl font-extrabold text-[#FBBF24] mt-1.5 tabular-nums">
              {formatIDR(activeRun.totalPph21)}
            </div>
            <div className="text-[10px] text-[#8C88B8] mt-1">Siap setor e-Bupot 21</div>
          </div>
          <div className="p-4 rounded-2xl bg-[#15132B] border border-[#272350]">
            <div className="text-[11px] text-[#9E9BC7] font-semibold">BPJS Ditanggung Perusahaan</div>
            <div className="text-xl font-extrabold text-[#B4AEFF] mt-1.5 tabular-nums">
              {formatIDR(activeRun.totalBpjsCompany)}
            </div>
            <div className="text-[10px] text-[#8C88B8] mt-1">Kes 4% + JHT 3.7% + JP 2% + JKK/JKM</div>
          </div>
          <div className="p-4 rounded-2xl bg-[#15132B] border border-[#272350]">
            <div className="text-[11px] text-[#9E9BC7] font-semibold">BPJS Potongan Karyawan</div>
            <div className="text-xl font-extrabold text-white mt-1.5 tabular-nums">
              {formatIDR(activeRun.totalBpjsEmployee)}
            </div>
            <div className="text-[10px] text-[#8C88B8] mt-1">Kes 1% + JHT 2% + JP 1%</div>
          </div>
        </div>
      )}

      {/* Payroll Breakdown Table */}
      <div className="p-5 rounded-2xl bg-[#15132B] border border-[#272350] space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-extrabold text-sm text-white flex items-center gap-2">
            <Wallet className="w-4 h-4 text-[#7C72FF]" />
            Rincian Slip Gaji — {activeRun?.periodLabel ?? '-'}
          </h3>
          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#34D399]">
            <ShieldCheck className="w-3.5 h-3.5" />
            Immutable Snapshot
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#272350] text-[#8C88B8]">
                <th className="py-2 pr-3">Karyawan</th>
                <th className="py-2 px-3">PTKP / TER</th>
                <th className="py-2 px-3 text-right">Gaji + Tunj.</th>
                <th className="py-2 px-3 text-right">Lembur + Bonus</th>
                <th className="py-2 px-3 text-right">BPJS Kary.</th>
                <th className="py-2 px-3 text-right">PPh 21 TER</th>
                <th className="py-2 px-3 text-right">Take Home Pay</th>
                <th className="py-2 pl-3 text-right">Slip</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#221E45]">
              {runItems.map((it) => (
                <tr key={it.id} className="hover:bg-[#1C1938]/60">
                  <td className="py-3 pr-3">
                    <div className="font-bold text-white">{it.employeeName}</div>
                    <div className="text-[10px] text-[#8C88B8]">{it.position} • {it.bankName}</div>
                  </td>
                  <td className="py-3 px-3">
                    <span className="px-2 py-0.5 rounded-full bg-[#7C72FF]/20 text-[#B4AEFF] font-mono text-[10px] font-bold">
                      {it.ptkp} • Kat.{it.terCategory} ({it.terRatePct}%)
                    </span>
                  </td>
                  <td className="py-3 px-3 text-right tabular-nums whitespace-nowrap">
                    {formatIDR(it.baseSalary + it.fixedAllowance)}
                  </td>
                  <td className="py-3 px-3 text-right tabular-nums whitespace-nowrap text-[#34D399]">
                    {formatIDR(it.overtimePay + it.kpiBonus)}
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
