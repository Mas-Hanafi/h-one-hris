import React, { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowUpDown, Check, X, Plus, AlertTriangle, CheckCircle2, ShieldAlert } from 'lucide-react';
import { db } from '../db/dexie';
import { useAuthStore } from '../store/useAuthStore';
import { proposeMutation, reviewMutationRequest } from '../services/hrisService';
import { formatDate, formatIDR, todayYmd } from '../lib/format';
import type { ApprovalStatus, MutationType } from '../types/hris';

const STATUS_LABEL: Record<ApprovalStatus, string> = {
  pending: 'Menunggu',
  approved: 'Disetujui',
  rejected: 'Ditolak',
};

const MUTATION_LABEL: Record<MutationType, string> = {
  promotion: 'Promosi',
  transfer: 'Mutasi Cabang',
  salary_adjustment: 'Penyesuaian Gaji',
  demotion: 'Demosi',
};

export const MutationsPage: React.FC = () => {
  const session = useAuthStore((s) => s.session)!;
  const activeBranchFilter = useAuthStore((s) => s.activeBranchFilter);
  const canPropose = session.role === 'hr_admin' || session.role === 'manager';
  const canApprove = session.role === 'hr_admin';

  const branches = useLiveQuery(() => db.branches.toArray(), []) ?? [];
  const employees = useLiveQuery(() => db.employees.toArray(), []) ?? [];
  const requests = useLiveQuery(() => db.mutationRequests.orderBy('createdAt').reverse().toArray(), []) ?? [];
  const histories = useLiveQuery(() => db.employmentHistories.orderBy('effectiveDate').reverse().toArray(), []) ?? [];

  const empMap = useMemo(() => new Map(employees.map((e) => [e.id, e])), [employees]);

  const selectableEmps = useMemo(
    () =>
      employees.filter((e) => {
        if (e.status === 'exited') return false;
        if (session.role === 'manager') return e.branchId === session.branchId && e.id !== session.employeeId;
        if (activeBranchFilter !== 'all') return e.branchId === activeBranchFilter;
        return true;
      }),
    [employees, session, activeBranchFilter]
  );

  const [empId, setEmpId] = useState('');
  const [mutationType, setMutationType] = useState<MutationType>('promotion');
  const [newBranchId, setNewBranchId] = useState('');
  const [newPosition, setNewPosition] = useState('');
  const [newGrade, setNewGrade] = useState('');
  const [newSalary, setNewSalary] = useState('');
  const [effectiveDate, setEffectiveDate] = useState(todayYmd());
  const [reason, setReason] = useState('');
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const selectedEmployee = useMemo(
    () => selectableEmps.find((x) => x.id === empId) ?? selectableEmps[0] ?? null,
    [selectableEmps, empId]
  );

  useEffect(() => {
    if (!selectedEmployee) return;
    setEmpId(selectedEmployee.id);
    setNewBranchId(selectedEmployee.branchId);
    setNewPosition(selectedEmployee.position);
    setNewGrade(selectedEmployee.grade);
    setNewSalary(String(selectedEmployee.baseSalary));
  }, [selectedEmployee?.id]);

  const visibleRequests = requests.filter((r) => {
    if (session.role === 'employee') return r.employeeId === session.employeeId;
    if (session.role === 'manager') return r.currentBranchId === session.branchId || r.newBranchId === session.branchId;
    if (activeBranchFilter !== 'all') return r.currentBranchId === activeBranchFilter || r.newBranchId === activeBranchFilter;
    return true;
  });

  const visibleHistories = histories.filter((h) => {
    if (session.role === 'employee') return h.employeeId === session.employeeId;
    const emp = empMap.get(h.employeeId);
    if (session.role === 'manager') return emp?.branchId === session.branchId;
    if (activeBranchFilter !== 'all') return emp?.branchId === activeBranchFilter;
    return true;
  });

  const handlePropose = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    if (!selectedEmployee || !newPosition.trim()) return;
    try {
      await proposeMutation({
        employee: selectedEmployee,
        mutationType,
        proposedById: session.employeeId,
        proposedByName: session.fullName,
        proposedByRole: session.role,
        newBranchId: newBranchId || selectedEmployee.branchId,
        newPosition: newPosition.trim(),
        newGrade: newGrade.trim() || selectedEmployee.grade,
        newBaseSalary: Number(newSalary),
        effectiveDate,
        reason: reason.trim() || 'Usulan pengembangan karir berbasis kinerja.',
      });
      setReason('');
      setNotice({
        type: 'ok',
        text: `Usulan ${MUTATION_LABEL[mutationType]} untuk ${selectedEmployee.fullName} berhasil diajukan ke HR Admin.`,
      });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Gagal membuat usulan mutasi.' });
    }
  };

  const handleReview = async (requestId: string, decision: ApprovalStatus) => {
    setNotice(null);
    try {
      await reviewMutationRequest({
        requestId,
        decision,
        approverId: session.employeeId,
        approverName: session.fullName,
        approverRole: session.role,
      });
      setNotice({
        type: 'ok',
        text: `Usulan mutasi/promosi berhasil ${decision === 'approved' ? 'disetujui & diterapkan ke HRIS Core' : 'ditolak'}.`,
      });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Gagal memproses usulan mutasi.' });
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#DC2626]">
          Langkah 6/8 • Mutasi & Promosi (Effective-Dated)
        </div>
        <h2 className="text-xl font-extrabold text-[#7F1D1D]">Usulan Promosi, Mutasi Cabang & Penyesuaian Gaji</h2>
        <p className="text-xs text-[#7C4A3A]">
          Persetujuan HR Admin (anti self-approval) otomatis memperbarui Jabatan, Grade, Cabang, dan Gaji di HRIS Core sambil menyimpan riwayat karir historis.
        </p>
      </div>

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

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {canPropose && (
          <form
            onSubmit={handlePropose}
            className="p-5 rounded-[28px] m3-card space-y-3 self-start"
          >
            <h3 className="font-extrabold text-sm text-[#7F1D1D] flex items-center gap-1.5">
              <Plus className="w-4 h-4 text-[#DC2626]" />
              Buat Usulan Mutasi / Promosi
            </h3>
            <div>
              <label className="text-[11px] font-bold text-[#7C4A3A] block mb-1">Karyawan</label>
              <select
                value={selectedEmployee?.id ?? ''}
                onChange={(e) => setEmpId(e.target.value)}
                className="w-full rounded-full bg-[#FFF7ED] border border-[#FDBA74] px-3.5 py-2 text-xs text-[#2B1210]"
              >
                {selectableEmps.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.fullName} — {e.position} ({e.grade})
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-[11px] font-bold text-[#7C4A3A] block mb-1">Tipe</label>
                <select
                  value={mutationType}
                  onChange={(e) => setMutationType(e.target.value as MutationType)}
                  className="w-full rounded-full bg-[#FFF7ED] border border-[#FDBA74] px-3 py-2 text-xs text-[#2B1210]"
                >
                  <option value="promotion">Promosi</option>
                  <option value="transfer">Mutasi Cabang</option>
                  <option value="salary_adjustment">Penyesuaian Gaji</option>
                  <option value="demotion">Demosi</option>
                </select>
              </div>
              <div>
                <label className="text-[11px] font-bold text-[#7C4A3A] block mb-1">Tanggal Efektif</label>
                <input
                  type="date"
                  value={effectiveDate}
                  onChange={(e) => setEffectiveDate(e.target.value)}
                  className="w-full rounded-full bg-[#FFF7ED] border border-[#FDBA74] px-3 py-2 text-xs text-[#2B1210]"
                />
              </div>
            </div>
            <div>
              <label className="text-[11px] font-bold text-[#7C4A3A] block mb-1">Cabang Tujuan</label>
              <select
                value={newBranchId}
                onChange={(e) => setNewBranchId(e.target.value)}
                className="w-full rounded-full bg-[#FFF7ED] border border-[#FDBA74] px-3.5 py-2 text-xs text-[#2B1210]"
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
                <label className="text-[11px] font-bold text-[#7C4A3A] block mb-1">Jabatan Baru</label>
                <input
                  required
                  value={newPosition}
                  onChange={(e) => setNewPosition(e.target.value)}
                  className="w-full rounded-full bg-[#FFF7ED] border border-[#FDBA74] px-3.5 py-2 text-xs text-[#2B1210]"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-[#7C4A3A] block mb-1">Grade Baru</label>
                <input
                  required
                  value={newGrade}
                  onChange={(e) => setNewGrade(e.target.value)}
                  placeholder="cth: L3 Lead"
                  className="w-full rounded-full bg-[#FFF7ED] border border-[#FDBA74] px-3.5 py-2 text-xs text-[#2B1210]"
                />
              </div>
            </div>
            <div>
              <label className="text-[11px] font-bold text-[#7C4A3A] block mb-1">Gaji Pokok Baru (Rp)</label>
              <input
                type="number"
                min={1000000}
                step={100000}
                required
                value={newSalary}
                onChange={(e) => setNewSalary(e.target.value)}
                className="w-full rounded-full bg-[#FFF7ED] border border-[#FDBA74] px-3.5 py-2 text-xs font-extrabold text-[#7F1D1D] tabular-nums"
              />
            </div>
            <div>
              <label className="text-[11px] font-bold text-[#7C4A3A] block mb-1">Alasan / Justifikasi</label>
              <textarea
                rows={2}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Mis. Skor KPI Grade A & memimpin shift..."
                className="w-full rounded-2xl bg-[#FFF7ED] border border-[#FDBA74] px-3.5 py-2 text-xs text-[#2B1210]"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2.5 rounded-full bg-[#DC2626] text-white text-xs font-extrabold hover:bg-[#B91C1C] cursor-pointer shadow-sm"
            >
              Ajukan ke HR Admin
            </button>
          </form>
        )}

        <div className={`${canPropose ? 'lg:col-span-2' : 'lg:col-span-3'} space-y-4`}>
          <div className="space-y-3">
            {visibleRequests.map((req) => {
              const isOwnRequest = req.employeeId === session.employeeId;
              return (
                <div
                  key={req.id}
                  className="p-4 rounded-3xl m3-card flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <ArrowUpDown className="w-4 h-4 text-[#F97316]" />
                      <span className="font-extrabold text-sm text-[#7F1D1D]">{req.employeeName}</span>
                      <span className="text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full bg-[#FFE4C7] text-[#7F1D1D]">
                        {MUTATION_LABEL[req.mutationType] ?? req.mutationType}
                      </span>
                      <span
                        className={`text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full ${
                          req.status === 'approved'
                            ? 'bg-[#DCFCE7] text-[#15803D]'
                            : req.status === 'rejected'
                            ? 'bg-[#FEE2E2] text-[#991B1B]'
                            : 'bg-[#FFEDD5] text-[#C2410C]'
                        }`}
                      >
                        {STATUS_LABEL[req.status]}
                      </span>
                    </div>
                    <div className="text-xs text-[#2B1210] font-semibold">
                      {req.currentPosition} ({req.currentGrade}) →{' '}
                      <strong className="text-[#DC2626]">
                        {req.newPosition} ({req.newGrade})
                      </strong>{' '}
                      • Efektif {formatDate(req.effectiveDate)}
                    </div>
                    {(session.role === 'hr_admin' || session.employeeId === req.employeeId) && (
                      <div className="text-[11px] text-[#7C4A3A] tabular-nums">
                        Gaji: {formatIDR(req.currentBaseSalary)} → <strong className="text-[#7F1D1D]">{formatIDR(req.newBaseSalary)}</strong>
                      </div>
                    )}
                    <div className="text-[11px] text-[#7C4A3A]">
                      Pengusul: {req.proposedByName} — {req.reason}
                    </div>
                  </div>

                  {canApprove && req.status === 'pending' && (
                    isOwnRequest ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#9A3412] px-3 py-1.5 rounded-full bg-[#FFE4C7] border border-[#FDBA74] shrink-0">
                        <ShieldAlert className="w-3.5 h-3.5" />
                        Butuh persetujuan pihak lain (SoD)
                      </span>
                    ) : (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          onClick={() => void handleReview(req.id, 'approved')}
                          className="inline-flex items-center gap-1 px-4 py-1.5 rounded-full bg-[#15803D] text-white text-xs font-extrabold cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Setujui & Terapkan
                        </button>
                        <button
                          onClick={() => void handleReview(req.id, 'rejected')}
                          className="inline-flex items-center gap-1 px-4 py-1.5 rounded-full bg-[#FEE2E2] text-[#991B1B] text-xs font-bold cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                          Tolak
                        </button>
                      </div>
                    )
                  )}
                </div>
              );
            })}
          </div>

          <div className="p-5 rounded-[28px] m3-card space-y-3">
            <h3 className="font-extrabold text-sm text-[#7F1D1D]">Log Riwayat Karir (Effective-Dated)</h3>
            <div className="space-y-2">
              {visibleHistories.slice(0, 10).map((h) => {
                const emp = empMap.get(h.employeeId);
                return (
                  <div
                    key={h.id}
                    className="flex flex-wrap items-center justify-between gap-2 text-xs py-2 border-b border-[#F7E3D0] last:border-0"
                  >
                    <div>
                      <span className="font-extrabold text-[#2B1210]">{emp?.fullName ?? '-'}</span>
                      <span className="mx-2 text-[#DC2626] font-extrabold uppercase text-[10px]">{h.eventType}</span>
                      <span className="text-[#7C4A3A]">
                        {h.previousPosition ? `${h.previousPosition} → ${h.newPosition}` : h.newPosition}
                      </span>
                    </div>
                    <span className="font-mono text-[11px] text-[#7C4A3A]">{formatDate(h.effectiveDate)}</span>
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
