import React, { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { BarChart3, Award, Plus, CheckCircle2, AlertTriangle } from 'lucide-react';
import { db } from '../db/dexie';
import { useAuthStore } from '../store/useAuthStore';
import { saveKpiReview } from '../services/hrisService';
import { formatIDR } from '../lib/format';

export const KpiPage: React.FC = () => {
  const session = useAuthStore((s) => s.session)!;
  const activeBranchFilter = useAuthStore((s) => s.activeBranchFilter);
  const canEvaluate = session.role === 'hr_admin' || session.role === 'manager';

  const employees = useLiveQuery(() => db.employees.toArray(), []) ?? [];
  const reviews = useLiveQuery(() => db.kpiReviews.orderBy('createdAt').reverse().toArray(), []) ?? [];

  // SoD: neither HR Admin nor Manager can evaluate themselves
  const evaluableEmps = employees.filter((e) => {
    if (e.status === 'exited' || e.id === session.employeeId) return false;
    if (session.role === 'manager') return e.branchId === session.branchId;
    if (activeBranchFilter !== 'all') return e.branchId === activeBranchFilter;
    return true;
  });

  const visibleReviews = reviews.filter((r) => {
    if (session.role === 'employee') return r.employeeId === session.employeeId;
    if (session.role === 'manager') return r.branchId === session.branchId;
    if (activeBranchFilter !== 'all') return r.branchId === activeBranchFilter;
    return true;
  });

  const [targetEmpId, setTargetEmpId] = useState('');
  const [period, setPeriod] = useState('Q4 2026');
  const [score1, setScore1] = useState(88);
  const [score2, setScore2] = useState(85);
  const [score3, setScore3] = useState(90);
  const [bonus, setBonus] = useState('500000');
  const [feedback, setFeedback] = useState('');
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const previewFinal = Math.round(score1 * 0.4 + score2 * 0.3 + score3 * 0.3);
  const previewGrade = previewFinal >= 88 ? 'A' : previewFinal >= 75 ? 'B' : previewFinal >= 60 ? 'C' : 'D';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    const emp = evaluableEmps.find((x) => x.id === (targetEmpId || evaluableEmps[0]?.id));
    if (!emp) return;
    try {
      const saved = await saveKpiReview({
        employee: emp,
        period,
        reviewerId: session.employeeId,
        reviewerName: session.fullName,
        reviewerRole: session.role,
        criteria: [
          { id: 'c1', title: 'Pencapaian Target Operasional / SLA', weightPct: 40, target: '≥ 95%', actualScore: score1 },
          { id: 'c2', title: 'Kualitas Kerja & Minim Kesalahan', weightPct: 30, target: 'Zero critical error', actualScore: score2 },
          { id: 'c3', title: 'Kedisiplinan, Inisiatif & Kolaborasi', weightPct: 30, target: 'Aktif & tepat waktu', actualScore: score3 },
        ],
        recommendedBonus: Math.max(0, Number(bonus) || 0),
        feedback: feedback.trim() || 'Kinerja baik pada periode berjalan.',
      });
      setFeedback('');
      setNotice({
        type: 'ok',
        text: `Penilaian KPI ${saved.employeeName} (${saved.period}) selesai: Skor ${saved.finalScore} (Grade ${saved.grade}).`,
      });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Gagal menyimpan penilaian KPI.' });
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <div className="text-[10px] font-bold uppercase tracking-wider text-[#7C72FF]">
          Langkah 5/8 • KPI & Penilaian Atasan
        </div>
        <h2 className="text-xl font-extrabold text-white">Evaluasi Kinerja Berbobot → Skor HRIS Core & Bonus</h2>
        <p className="text-xs text-[#9E9BC7]">
          Skor KPI otomatis memperbarui profil HRIS Core, menjadi dasar usulan promosi (Langkah 6), dan meneruskan rekomendasi bonus satu kali bayar ke Payroll (Langkah 7).
        </p>
      </div>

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

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {canEvaluate && (
          <form
            onSubmit={handleSubmit}
            className="p-5 rounded-2xl bg-[#15132B] border border-[#272350] space-y-4 self-start"
          >
            <h3 className="font-extrabold text-sm text-white flex items-center gap-1.5">
              <Plus className="w-4 h-4 text-[#7C72FF]" />
              Input Penilaian KPI
            </h3>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-[11px] font-bold text-[#9E9BC7] block mb-1">Karyawan</label>
                <select
                  value={targetEmpId || evaluableEmps[0]?.id || ''}
                  onChange={(e) => setTargetEmpId(e.target.value)}
                  className="w-full rounded-xl bg-[#0D0C1D] border border-[#2C2857] px-2.5 py-2 text-xs text-white"
                >
                  {evaluableEmps.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.fullName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[11px] font-bold text-[#9E9BC7] block mb-1">Periode</label>
                <input
                  required
                  value={period}
                  onChange={(e) => setPeriod(e.target.value)}
                  className="w-full rounded-xl bg-[#0D0C1D] border border-[#2C2857] px-3 py-2 text-xs text-white"
                />
              </div>
            </div>

            <div className="space-y-3 text-xs">
              {[
                { label: 'Target Operasional (40%)', val: score1, set: setScore1 },
                { label: 'Kualitas & Akurasi (30%)', val: score2, set: setScore2 },
                { label: 'Disiplin & Tim (30%)', val: score3, set: setScore3 },
              ].map((row) => (
                <div key={row.label} className="space-y-1">
                  <div className="flex justify-between">
                    <span className="text-[#B8B5DC]">{row.label}</span>
                    <strong className="text-[#34D399] tabular-nums">{row.val}/100</strong>
                  </div>
                  <input
                    type="range"
                    min={40}
                    max={100}
                    value={row.val}
                    onChange={(e) => row.set(Number(e.target.value))}
                    className="w-full accent-[#7C72FF]"
                  />
                </div>
              ))}
            </div>

            <div className="p-3 rounded-xl bg-[#0D0C1D] border border-[#7C72FF]/40 flex items-center justify-between text-xs">
              <span className="text-[#9E9BC7]">Estimasi Skor Akhir</span>
              <span className="font-extrabold text-[#34D399] text-sm tabular-nums">
                {previewFinal} • Grade {previewGrade}
              </span>
            </div>

            <div>
              <label className="text-[11px] font-bold text-[#9E9BC7] block mb-1">Rekomendasi Bonus KPI (Rp)</label>
              <input
                type="number"
                min={0}
                step={50000}
                value={bonus}
                onChange={(e) => setBonus(e.target.value)}
                className="w-full rounded-xl bg-[#0D0C1D] border border-[#2C2857] px-3 py-2 text-xs font-bold text-white tabular-nums"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-[#9E9BC7] block mb-1">Catatan Atasan</label>
              <textarea
                rows={2}
                value={feedback}
                onChange={(e) => setFeedback(e.target.value)}
                placeholder="Kekuatan & area pengembangan..."
                className="w-full rounded-xl bg-[#0D0C1D] border border-[#2C2857] px-3 py-2 text-xs text-white"
              />
            </div>

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-[#7C72FF] text-white text-xs font-extrabold hover:bg-[#6A5FF5] cursor-pointer"
            >
              Finalisasi Skor KPI
            </button>
          </form>
        )}

        {/* KPI Cards List */}
        <div className={`${canEvaluate ? 'lg:col-span-2' : 'lg:col-span-3'} space-y-3`}>
          {visibleReviews.map((r) => (
            <div key={r.id} className="p-5 rounded-2xl bg-[#15132B] border border-[#272350] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-extrabold text-base text-white flex items-center gap-2">
                    <BarChart3 className="w-4 h-4 text-[#7C72FF]" />
                    {r.employeeName}
                  </div>
                  <div className="text-xs text-[#9E9BC7]">
                    Periode {r.period} • Penilai: {r.reviewerName}
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-3 py-1 rounded-full bg-[#34D399]/15 text-[#34D399] font-extrabold text-xs tabular-nums flex items-center gap-1">
                    <Award className="w-3.5 h-3.5" />
                    Skor {r.finalScore} (Grade {r.grade})
                  </span>
                  {r.recommendedBonus > 0 && (
                    <span className="px-2.5 py-1 rounded-full bg-[#7C72FF]/20 text-[#B4AEFF] font-bold text-xs tabular-nums">
                      Bonus {formatIDR(r.recommendedBonus)} {r.bonusPaidRunId ? '(Dibayar)' : '(Belum Cair)'}
                    </span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {r.criteria.map((c) => (
                  <div key={c.id} className="p-3 rounded-xl bg-[#0D0C1D] border border-[#2C2857] text-xs">
                    <div className="text-[11px] text-[#9E9BC7]">{c.title}</div>
                    <div className="flex items-baseline justify-between mt-1.5">
                      <span className="text-[10px] text-[#7C72FF] font-bold">Bobot {c.weightPct}%</span>
                      <span className="font-extrabold text-white tabular-nums">{c.actualScore}</span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="text-xs text-[#B8B5DC] italic border-t border-[#221E45] pt-2.5">
                "{r.feedback}"
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
