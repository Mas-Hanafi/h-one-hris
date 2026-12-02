import React, { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useNavigate } from 'react-router-dom';
import { UserPlus, ArrowRight, CheckCircle2, Plus, Sparkles, XCircle, AlertTriangle } from 'lucide-react';
import { db } from '../db/dexie';
import { useAuthStore } from '../store/useAuthStore';
import { hireCandidateToOnboarding, writeAuditLog } from '../services/hrisService';
import { formatIDR, generateId } from '../lib/format';
import type { Candidate, CandidateStage } from '../types/hris';

const STAGES: Array<{ id: CandidateStage; label: string; color: string }> = [
  { id: 'applied', label: 'Applied', color: 'border-t-[#FDBA74]' },
  { id: 'screening', label: 'Screening', color: 'border-t-[#F97316]' },
  { id: 'interview', label: 'Interview', color: 'border-t-[#DC2626]' },
  { id: 'offering', label: 'Offering', color: 'border-t-[#7F1D1D]' },
  { id: 'hired', label: 'Hired → HRIS Core', color: 'border-t-[#16A34A]' },
];

const NEXT_STAGE: Partial<Record<CandidateStage, CandidateStage>> = {
  applied: 'screening',
  screening: 'interview',
  interview: 'offering',
};

export const RecruitmentPage: React.FC = () => {
  const navigate = useNavigate();
  const session = useAuthStore((s) => s.session)!;
  const activeBranchFilter = useAuthStore((s) => s.activeBranchFilter);

  const [showAdd, setShowAdd] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [position, setPosition] = useState('Barista');
  const [department, setDepartment] = useState('Bar & Beverage');
  const [source, setSource] = useState('LinkedIn');
  const [expectedSalary, setExpectedSalary] = useState('6000000');
  const [targetBranchId, setTargetBranchId] = useState(
    session.role === 'manager' ? session.branchId : 'br-kmg'
  );
  const [hiringId, setHiringId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const branches = useLiveQuery(() => db.branches.toArray(), []) ?? [];
  const allCandidates = useLiveQuery(() => db.candidates.orderBy('createdAt').reverse().toArray(), []) ?? [];

  const candidates = allCandidates.filter((c) => {
    if (session.role === 'manager') return c.targetBranchId === session.branchId;
    if (activeBranchFilter !== 'all') return c.targetBranchId === activeBranchFilter;
    return true;
  });

  const handleAddCandidate = async (e: React.FormEvent) => {
    e.preventDefault();
    const salaryNum = Number(expectedSalary);
    if (!fullName.trim()) {
      setNotice({ type: 'err', text: 'Nama lengkap kandidat wajib diisi.' });
      return;
    }
    if (!email.trim() || !email.includes('@')) {
      setNotice({ type: 'err', text: 'Masukkan alamat email kandidat yang valid.' });
      return;
    }
    if (!phone.trim() || phone.replace(/\D/g, '').length < 9) {
      setNotice({ type: 'err', text: 'Nomor HP kandidat minimal 9 digit.' });
      return;
    }
    if (!Number.isFinite(salaryNum) || salaryNum < 1_000_000) {
      setNotice({ type: 'err', text: 'Ekspektasi gaji minimal Rp1.000.000.' });
      return;
    }

    const branchId = session.role === 'manager' ? session.branchId : targetBranchId;
    await db.candidates.put({
      id: generateId(),
      companyId: 'comp-h-one-01',
      targetBranchId: branchId,
      fullName: fullName.trim(),
      email: email.trim().toLowerCase(),
      phone: phone.trim(),
      appliedPosition: position.trim() || 'Staf',
      department: department.trim() || 'Operations',
      expectedSalary: Math.round(salaryNum),
      experienceYears: 2,
      source,
      stage: 'applied',
      notes: 'Kandidat baru ditambahkan dari pipeline ATS.',
      createdAt: new Date().toISOString(),
    });
    await writeAuditLog({
      companyId: 'comp-h-one-01',
      actorName: session.fullName,
      actorRole: session.role,
      module: 'Rekrutmen',
      action: 'ADD_CANDIDATE',
      targetName: fullName.trim(),
      detail: `Menambahkan kandidat ${fullName.trim()} untuk posisi ${position.trim() || 'Staf'} (${source}).`,
    });
    setFullName('');
    setEmail('');
    setPhone('');
    setShowAdd(false);
    setNotice({ type: 'ok', text: 'Kandidat baru berhasil ditambahkan ke pipeline ATS.' });
  };

  const handleAdvance = async (cand: Candidate) => {
    const next = NEXT_STAGE[cand.stage];
    if (!next) return;
    await db.candidates.update(cand.id, { stage: next });
    await writeAuditLog({
      companyId: cand.companyId,
      actorName: session.fullName,
      actorRole: session.role,
      module: 'Rekrutmen',
      action: 'ADVANCE_STAGE',
      targetName: cand.fullName,
      detail: `Memindahkan tahap kandidat ${cand.fullName}: ${cand.stage} → ${next}.`,
    });
  };

  const handleReject = async (cand: Candidate) => {
    await db.candidates.update(cand.id, { stage: 'rejected' });
    await writeAuditLog({
      companyId: cand.companyId,
      actorName: session.fullName,
      actorRole: session.role,
      module: 'Rekrutmen',
      action: 'REJECT_CANDIDATE',
      targetName: cand.fullName,
      detail: `Menolak kandidat ${cand.fullName} pada tahap ${cand.stage}.`,
    });
    setNotice({ type: 'ok', text: `Kandidat ${cand.fullName} ditandai ditolak.` });
  };

  const handleHire = async (cand: Candidate) => {
    if (hiringId) return;
    setHiringId(cand.id);
    try {
      const emp = await hireCandidateToOnboarding({
        candidate: cand,
        actorName: session.fullName,
        actorRole: session.role,
      });
      setNotice({
        type: 'ok',
        text: `${emp.fullName} (${emp.employeeCode}) resmi di-Hire & otomatis masuk Langkah 2: Onboarding!`,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal memproses Hire kandidat.',
      });
    } finally {
      setHiringId(null);
    }
  };

  const rejectedCount = candidates.filter((c) => c.stage === 'rejected').length;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#DC2626]">Langkah 1/8 • Rekrutmen ATS</div>
          <h2 className="text-xl font-extrabold text-[#7F1D1D]">Pipeline Kandidat → Karyawan Baru</h2>
          <p className="text-xs text-[#7C4A3A]">
            Kandidat di tahap Offering cukup 1-klik <strong>Hire → Onboarding</strong> untuk otomatis membuat profil di HRIS Core.
            {rejectedCount > 0 ? ` (${rejectedCount} kandidat ditolak tersimpan di arsip.)` : ''}
          </p>
        </div>
        <button
          onClick={() => setShowAdd((v) => !v)}
          className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-[#DC2626] text-white text-xs font-extrabold hover:bg-[#B91C1C] self-start cursor-pointer shadow-sm"
        >
          <Plus className="w-4 h-4" />
          Tambah Kandidat
        </button>
      </div>

      {notice && (
        <div
          className={`p-3.5 rounded-2xl text-xs font-bold flex flex-wrap items-center justify-between gap-2 ${
            notice.type === 'ok'
              ? 'bg-[#DCFCE7] border border-[#BBF7D0] text-[#15803D]'
              : 'bg-[#FEE2E2] border border-[#FECACA] text-[#991B1B]'
          }`}
        >
          <span className="flex items-center gap-2">
            {notice.type === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
            {notice.text}
          </span>
          {notice.type === 'ok' && notice.text.includes('Onboarding') && (
            <button
              onClick={() => navigate('/onboarding')}
              className="px-3.5 py-1.5 rounded-full bg-[#15803D] text-white font-extrabold text-[11px] cursor-pointer"
            >
              Buka Onboarding →
            </button>
          )}
        </div>
      )}

      {showAdd && (
        <form
          onSubmit={handleAddCandidate}
          className="p-5 rounded-[28px] m3-card grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
        >
          <input
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Nama lengkap kandidat..."
            className="rounded-full bg-[#FFF7ED] border border-[#FDBA74] px-4 py-2 text-xs text-[#2B1210]"
          />
          <input
            required
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email kandidat..."
            className="rounded-full bg-[#FFF7ED] border border-[#FDBA74] px-4 py-2 text-xs text-[#2B1210]"
          />
          <input
            required
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="No. HP (cth: 081100021199)"
            className="rounded-full bg-[#FFF7ED] border border-[#FDBA74] px-4 py-2 text-xs text-[#2B1210]"
          />
          <input
            required
            value={position}
            onChange={(e) => setPosition(e.target.value)}
            placeholder="Posisi dilamar"
            className="rounded-full bg-[#FFF7ED] border border-[#FDBA74] px-4 py-2 text-xs text-[#2B1210]"
          />
          <input
            value={department}
            onChange={(e) => setDepartment(e.target.value)}
            placeholder="Departemen"
            className="rounded-full bg-[#FFF7ED] border border-[#FDBA74] px-4 py-2 text-xs text-[#2B1210]"
          />
          <input
            type="number"
            min={1000000}
            step={100000}
            value={expectedSalary}
            onChange={(e) => setExpectedSalary(e.target.value)}
            placeholder="Ekspektasi gaji (Rp)"
            className="rounded-full bg-[#FFF7ED] border border-[#FDBA74] px-4 py-2 text-xs text-[#2B1210] tabular-nums"
          />
          <div className="grid grid-cols-2 gap-2">
            <select
              value={source}
              onChange={(e) => setSource(e.target.value)}
              className="rounded-full bg-[#FFF7ED] border border-[#FDBA74] px-3 py-2 text-xs text-[#2B1210]"
            >
              <option value="LinkedIn">LinkedIn</option>
              <option value="Glints">Glints</option>
              <option value="JobStreet">JobStreet</option>
              <option value="Referral">Referral</option>
            </select>
            <select
              disabled={session.role === 'manager'}
              value={session.role === 'manager' ? session.branchId : targetBranchId}
              onChange={(e) => setTargetBranchId(e.target.value)}
              className="rounded-full bg-[#FFF7ED] border border-[#FDBA74] px-3 py-2 text-xs text-[#2B1210] disabled:opacity-60"
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.code}
                </option>
              ))}
            </select>
          </div>
          <button
            type="submit"
            className="rounded-full bg-[#F97316] text-white text-xs font-extrabold px-5 py-2 hover:bg-[#EA580C] cursor-pointer"
          >
            Simpan Kandidat
          </button>
        </form>
      )}

      {/* Kanban Columns */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3.5">
        {STAGES.map((stage) => {
          const list = candidates.filter((c) => c.stage === stage.id);
          return (
            <div
              key={stage.id}
              className={`rounded-[26px] m3-card border-t-4 ${stage.color} p-4 space-y-3`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-[#7F1D1D]">{stage.label}</span>
                <span className="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full bg-[#FFE4C7] text-[#7F1D1D] tabular-nums">
                  {list.length}
                </span>
              </div>

              <div className="space-y-2.5">
                {list.length === 0 ? (
                  <div className="py-6 text-center text-[11px] text-[#9A6B5C]">Kosong</div>
                ) : (
                  list.map((c) => (
                    <div
                      key={c.id}
                      className="p-3.5 rounded-2xl bg-[#FFF7ED] border border-[#F4D7BC] space-y-2"
                    >
                      <div>
                        <div className="font-extrabold text-xs text-[#7F1D1D]">{c.fullName}</div>
                        <div className="text-[11px] text-[#DC2626] font-bold">{c.appliedPosition}</div>
                        <div className="text-[10px] text-[#7C4A3A] mt-0.5">
                          {c.experienceYears} thn • {c.source} • {formatIDR(c.expectedSalary)}
                        </div>
                      </div>
                      <p className="text-[10px] text-[#6B3E2E] leading-relaxed">{c.notes}</p>

                      {NEXT_STAGE[c.stage] && (
                        <div className="flex gap-1.5">
                          <button
                            onClick={() => void handleAdvance(c)}
                            className="flex-1 py-1.5 rounded-full bg-[#FFE4C7] hover:bg-[#FDBA74] text-[11px] font-extrabold text-[#7F1D1D] flex items-center justify-center gap-1 cursor-pointer transition-colors"
                          >
                            Ke {NEXT_STAGE[c.stage]}
                            <ArrowRight className="w-3 h-3" />
                          </button>
                          <button
                            onClick={() => void handleReject(c)}
                            title="Tolak Kandidat"
                            className="px-2.5 py-1.5 rounded-full bg-[#FEE2E2] text-[#991B1B] hover:bg-[#FECACA] cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}

                      {c.stage === 'offering' && session.role === 'hr_admin' && (
                        <div className="flex gap-1.5">
                          <button
                            disabled={hiringId === c.id}
                            onClick={() => void handleHire(c)}
                            className="flex-1 py-2 rounded-full bg-[#DC2626] text-white text-[11px] font-extrabold hover:bg-[#B91C1C] disabled:opacity-60 flex items-center justify-center gap-1 cursor-pointer"
                          >
                            <Sparkles className="w-3.5 h-3.5" />
                            {hiringId === c.id ? 'Memproses...' : 'Hire → Onboarding'}
                          </button>
                          <button
                            onClick={() => void handleReject(c)}
                            title="Tolak Kandidat"
                            className="px-2.5 py-1.5 rounded-full bg-[#FEE2E2] text-[#991B1B] hover:bg-[#FECACA] cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}

                      {c.stage === 'hired' && (
                        <div className="text-[10px] font-extrabold text-[#15803D] flex items-center gap-1">
                          <UserPlus className="w-3 h-3" />
                          Masuk HRIS Core
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
