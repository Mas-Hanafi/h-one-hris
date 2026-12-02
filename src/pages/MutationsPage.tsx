import React, { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowUpDown, Check, X, Plus } from 'lucide-react';
import { db } from '../db/dexie';
import { useAuthStore } from '../store/useAuthStore';
import { proposeMutation, reviewMutationRequest } from '../services/hrisService';
import { formatDate, formatIDR, todayYmd } from '../lib/format';
import type { MutationType } from '../types/hris';

export const MutationsPage: React.FC = () => {
  const session = useAuthStore((s) => s.session)!;
  const canPropose = session.role === 'hr_admin' || session.role === 'manager';
  const canApprove = session.role === 'hr_admin';

  const branches = useLiveQuery(() => db.branches.toArray(), []) ?? [];
  const employees = useLiveQuery(() => db.employees.toArray(), []) ?? [];
  const requests = useLiveQuery(() => db.mutationRequests.orderBy('createdAt').reverse().toArray(), []) ?? [];
  const histories = useLiveQuery(() => db.employmentHistories.orderBy('effectiveDate').reverse().toArray(), []) ?? [];

  const [empId, setEmpId] = useState('');
  const [mutationType, setMutationType] = useState<MutationType>('promotion');
  const [newBranchId, setNewBranchId] = useState('br-kmg');
  const [newPosition, setNewPosition] = useState('Head Barista');
  const [newGrade, setNewGrade] = useState('L3 Lead');
  const [newSalary, setNewSalary] = useState('8500000');
  const [effectiveDate, setEffectiveDate] = useState(todayYmd());
  const [reason, setReason] = useState('');

  const selectableEmps = employees.filter((e) => {
    if (e.status === 'exited') return false;
    if (session.role === 'manager') return e.branchId === session.branchId;
    return true;
  });

  const visibleRequests = requests.filter((r) => {
    if (session.role === 'employee') return r.employeeId === session.employeeId;
    return true;
  });

  const handlePropose = async (e: React.FormEvent) => {
    e.preventDefault();
    const emp = selectableEmps.find((x) => x.id === (empId || selectableEmps[0]?.id));
    if (!emp || !newPosition.trim()) return;
    await proposeMutation({
      employee: emp,
      mutationType,
      proposedByName: session.fullName,
      proposedByRole: session.role,
      newBranchId,
      newPosition: newPosition.trim(),
      newGrade: newGrade.trim() || emp.grade,
      newBaseSalary: Number(newSalary) || emp.baseSalary,
      effectiveDate,
      reason: reason.trim() || 'Usulan pengembangan karir berbasis kinerja.',
    });
    setReason('');
  };

  return (
    <div className="space-y-5">
      <div>
        <div className="text-[10px] font-bold uppercase tracking-wider text-[#7C72FF]">
          Langkah 6/8 • Mutasi & Promosi (Effective-Dated)
        </div>
        <h2 className="text-xl font-extrabold text-white">Usulan Promosi, Mutasi Cabang & Penyesuaian Gaji</h2>
        <p className="text-xs text-[#9E9BC7]">
          Persetujuan HR Admin otomatis memperbarui Jabatan, Cabang, dan Gaji di HRIS Core sambil menyimpan riwayat karir historis tanpa menimpa masa lalu.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {canPropose && (
          <form
            onSubmit={handlePropose}
            className="p-5 rounded-2xl bg-[#15132B] border border-[#272350] space-y-3 self-start"
          >
            <h3 className="font-extrabold text-sm text-white flex items-center gap-1.5">
              <Plus className="w-4 h-4 text-[#7C72FF]" />
              Buat Usulan Mutasi / Promosi
            </h3>
            <div>
              <label className="text-[11px] font-bold text-[#9E9BC7] block mb-1">Karyawan</label>
              <select
                value={empId || selectableEmps[0]?.id || ''}
                onChange={(e) => setEmpId(e.target.value)}
                className="w-full rounded-xl bg-[#0D0C1D] border border-[#2C2857] px-3 py-2 text-xs text-white"
              >
                {selectableEmps.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.fullName} — {e.position}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-[11px] font-bold text-[#9E9BC7] block mb-1">Tipe</label>
                <select
                  value={mutationType}
                  onChange={(e) => setMutationType(e.target.value as MutationType)}
                  className="w-full rounded-xl bg-[#0D0C1D] border border-[#2C2857] px-2.5 py-2 text-xs text-white"
                >
                  <option value="promotion">Promosi</option>
                  <option value="transfer">Mutasi Cabang</option>
                  <option value="salary_adjustment">Penyesuaian Gaji</option>
                </select>
              </div>
              <div>
                <label className="text-[11px] font-bold text-[#9E9BC7] block mb-1">Tanggal Efektif</label>
                <input
                  type="date"
                  value={effectiveDate}
                  onChange={(e) => setEffectiveDate(e.target.value)}
                  className="w-full rounded-xl bg-[#0D0C1D] border border-[#2C2857] px-2.5 py-2 text-xs text-white"
                />
              </div>
            </div>
            <div>
              <label className="text-[11px] font-bold text-[#9E9BC7] block mb-1">Cabang Tujuan</label>
              <select
                value={newBranchId}
                onChange={(e) => setNewBranchId(e.target.value)}
                className="w-full rounded-xl bg-[#0D0C1D] border border-[#2C2857] px-3 py-2 text-xs text-white"
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-[11px] font-bold text-[#9E9BC7] block mb-1">Jabatan Baru</label>
                <input
                  required
                  value={newPosition}
                  onChange={(e) => setNewPosition(e.target.value)}
                  className="w-full rounded-xl bg-[#0D0C1D] border border-[#2C2857] px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-[#9E9BC7] block mb-1">Gaji Pokok Baru</label>
                <input
                  type="number"
                  step={100000}
                  value={newSalary}
                  onChange={(e) => setNewSalary(e.target.value)}
                  className="w-full rounded-xl bg-[#0D0C1D] border border-[#2C2857] px-3 py-2 text-xs font-bold text-white tabular-nums"
                />
              </div>
            </div>
            <div>
              <label className="text-[11px] font-bold text-[#9E9BC7] block mb-1">Alasan / Justifikasi</label>
              <textarea
                rows={2}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Mis. Skor KPI Grade A & memimpin shift..."
                className="w-full rounded-xl bg-[#0D0C1D] border border-[#2C2857] px-3 py-2 text-xs text-white"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-[#7C72FF] text-white text-xs font-extrabold hover:bg-[#6A5FF5] cursor-pointer"
            >
              Ajukan ke HR Admin
            </button>
          </form>
        )}

        <div className={`${canPropose ? 'lg:col-span-2' : 'lg:col-span-3'} space-y-4`}>
          <div className="space-y-3">
            {visibleRequests.map((req) => (
              <div
                key={req.id}
                className="p-4 rounded-2xl bg-[#15132B] border border-[#272350] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <ArrowUpDown className="w-4 h-4 text-[#7C72FF]" />
                    <span className="font-extrabold text-sm text-white">{req.employeeName}</span>
                    <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-[#7C72FF]/20 text-[#B4AEFF]">
                      {req.mutationType}
                    </span>
                    <span
                      className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                        req.status === 'approved'
                          ? 'bg-[#34D399]/15 text-[#34D399]'
                          : req.status === 'rejected'
                          ? 'bg-[#FB7185]/15 text-[#FB7185]'
                          : 'bg-[#F59E0B]/15 text-[#FBBF24]'
                      }`}
                    >
                      {req.status}
                    </span>
                  </div>
                  <div className="text-xs text-[#E2E0FF] font-semibold">
                    {req.currentPosition} → <strong className="text-[#34D399]">{req.newPosition}</strong> • Efektif{' '}
                    {formatDate(req.effectiveDate)}
                  </div>
                  {(session.role === 'hr_admin' || session.employeeId === req.employeeId) && (
                    <div className="text-[11px] text-[#9E9BC7] tabular-nums">
                      Gaji: {formatIDR(req.currentBaseSalary)} → <strong className="text-white">{formatIDR(req.newBaseSalary)}</strong>
                    </div>
                  )}
                  <div className="text-[11px] text-[#8C88B8]">
                    Pengusul: {req.proposedByName} — {req.reason}
                  </div>
                </div>

                {canApprove && req.status === 'pending' && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() =>
                        void reviewMutationRequest({
                          requestId: req.id,
                          decision: 'approved',
                          approverName: session.fullName,
                          approverRole: session.role,
                        })
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#34D399] text-[#0D0C1D] text-xs font-extrabold cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Setujui & Terapkan
                    </button>
                    <button
                      onClick={() =>
                        void reviewMutationRequest({
                          requestId: req.id,
                          decision: 'rejected',
                          approverName: session.fullName,
                          approverRole: session.role,
                        })
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#FB7185]/15 text-[#FB7185] text-xs font-bold cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      Tolak
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Career History Log */}
          <div className="p-5 rounded-2xl bg-[#15132B] border border-[#272350] space-y-3">
            <h3 className="font-extrabold text-sm text-white">Log Riwayat Karir (Effective-Dated)</h3>
            <div className="space-y-2">
              {histories
                .filter((h) => (session.role === 'employee' ? h.employeeId === session.employeeId : true))
                .slice(0, 10)
                .map((h) => {
                  const emp = employees.find((e) => e.id === h.employeeId);
                  return (
                    <div
                      key={h.id}
                      className="flex flex-wrap items-center justify-between gap-2 text-xs py-2 border-b border-[#221E45] last:border-0"
                    >
                      <div>
                        <span className="font-bold text-white">{emp?.fullName ?? '-'}</span>
                        <span className="mx-2 text-[#7C72FF] font-bold uppercase text-[10px]">{h.eventType}</span>
                        <span className="text-[#9E9BC7]">
                          {h.previousPosition ? `${h.previousPosition} → ${h.newPosition}` : h.newPosition}
                        </span>
                      </div>
                      <span className="font-mono text-[11px] text-[#8C88B8]">{formatDate(h.effectiveDate)}</span>
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
