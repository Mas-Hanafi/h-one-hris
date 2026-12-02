import React, { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useNavigate } from 'react-router-dom';
import { UserPlus, ArrowRight, CheckCircle2, Plus, Sparkles } from 'lucide-react';
import { db } from '../db/dexie';
import { useAuthStore } from '../store/useAuthStore';
import { hireCandidateToOnboarding } from '../services/hrisService';
import { formatIDR, generateId } from '../lib/format';
import type { Candidate, CandidateStage } from '../types/hris';

const STAGES: Array<{ id: CandidateStage; label: string; color: string }> = [
  { id: 'applied', label: 'Applied', color: 'border-[#2C2857]' },
  { id: 'screening', label: 'Screening', color: 'border-[#7C72FF]/50' },
  { id: 'interview', label: 'Interview', color: 'border-[#F59E0B]/50' },
  { id: 'offering', label: 'Offering', color: 'border-[#34D399]/60' },
  { id: 'hired', label: 'Hired → HRIS Core', color: 'border-[#34D399]' },
];

const NEXT_STAGE: Partial<Record<CandidateStage, CandidateStage>> = {
  applied: 'screening',
  screening: 'interview',
  interview: 'offering',
};

export const RecruitmentPage: React.FC = () => {
  const navigate = useNavigate();
  const session = useAuthStore((s) => s.session)!;
  const [showAdd, setShowAdd] = useState(false);
  const [fullName, setFullName] = useState('');
  const [position, setPosition] = useState('Barista');
  const [department, setDepartment] = useState('Bar & Beverage');
  const [expectedSalary, setExpectedSalary] = useState('6000000');
  const [targetBranchId, setTargetBranchId] = useState('br-kmg');
  const [notice, setNotice] = useState<string | null>(null);

  const branches = useLiveQuery(() => db.branches.toArray(), []) ?? [];
  const candidates = useLiveQuery(() => db.candidates.orderBy('createdAt').reverse().toArray(), []) ?? [];

  const handleAddCandidate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) return;
    await db.candidates.put({
      id: generateId(),
      companyId: 'comp-h-one-01',
      targetBranchId,
      fullName: fullName.trim(),
      email: `${fullName.trim().toLowerCase().replace(/\s+/g, '.')}@mail.com`,
      phone: `0812${Math.floor(10000000 + Math.random() * 89999999)}`,
      appliedPosition: position.trim() || 'Staf',
      department: department.trim() || 'Operations',
      expectedSalary: Number(expectedSalary) || 5500000,
      experienceYears: 2,
      source: 'LinkedIn',
      stage: 'applied',
      notes: 'Kandidat baru ditambahkan dari pipeline ATS.',
      createdAt: new Date().toISOString(),
    });
    setFullName('');
    setShowAdd(false);
  };

  const handleAdvance = async (cand: Candidate) => {
    const next = NEXT_STAGE[cand.stage];
    if (!next) return;
    await db.candidates.update(cand.id, { stage: next });
  };

  const handleHire = async (cand: Candidate) => {
    const emp = await hireCandidateToOnboarding({
      candidate: cand,
      actorName: session.fullName,
      actorRole: session.role,
    });
    setNotice(`${emp.fullName} (${emp.employeeCode}) resmi di-Hire & otomatis masuk Langkah 2: Onboarding!`);
    setTimeout(() => setNotice(null), 5000);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#7C72FF]">Langkah 1/8 • Rekrutmen ATS</div>
          <h2 className="text-xl font-extrabold text-white">Pipeline Kandidat → Karyawan Baru</h2>
          <p className="text-xs text-[#9E9BC7]">
            Kandidat di tahap Offering cukup 1-klik <strong>Hire → Onboarding</strong> untuk otomatis membuat profil di HRIS Core.
          </p>
        </div>
        <button
          onClick={() => setShowAdd((v) => !v)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#7C72FF] text-white text-xs font-extrabold hover:bg-[#6A5FF5] self-start cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Tambah Kandidat
        </button>
      </div>

      {notice && (
        <div className="p-3.5 rounded-2xl bg-[#34D399]/15 border border-[#34D399]/40 text-xs text-[#34D399] font-bold flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {notice}
          </span>
          <button
            onClick={() => navigate('/onboarding')}
            className="px-3 py-1 rounded-lg bg-[#34D399] text-[#0D0C1D] font-extrabold text-[11px]"
          >
            Buka Onboarding →
          </button>
        </div>
      )}

      {showAdd && (
        <form
          onSubmit={handleAddCandidate}
          className="p-4 rounded-2xl bg-[#15132B] border border-[#2C2857] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3"
        >
          <input
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Nama kandidat..."
            className="rounded-xl bg-[#0D0C1D] border border-[#2C2857] px-3 py-2 text-xs text-white"
          />
          <input
            value={position}
            onChange={(e) => setPosition(e.target.value)}
            placeholder="Posisi dilamar"
            className="rounded-xl bg-[#0D0C1D] border border-[#2C2857] px-3 py-2 text-xs text-white"
          />
          <input
            type="number"
            value={expectedSalary}
            onChange={(e) => setExpectedSalary(e.target.value)}
            placeholder="Ekspektasi gaji (Rp)"
            className="rounded-xl bg-[#0D0C1D] border border-[#2C2857] px-3 py-2 text-xs text-white tabular-nums"
          />
          <select
            value={targetBranchId}
            onChange={(e) => setTargetBranchId(e.target.value)}
            className="rounded-xl bg-[#0D0C1D] border border-[#2C2857] px-3 py-2 text-xs text-white"
          >
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
          <button
            type="submit"
            className="rounded-xl bg-[#34D399] text-[#0D0C1D] text-xs font-extrabold px-4 py-2 hover:bg-[#2BC089]"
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
              className={`rounded-2xl bg-[#15132B] border-t-2 ${stage.color} border-x border-b border-[#272350] p-3.5 space-y-3`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-white">{stage.label}</span>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-white/10 text-[#C7C4E8] tabular-nums">
                  {list.length}
                </span>
              </div>

              <div className="space-y-2.5">
                {list.length === 0 ? (
                  <div className="py-6 text-center text-[11px] text-[#6D6996]">Kosong</div>
                ) : (
                  list.map((c) => (
                    <div
                      key={c.id}
                      className="p-3 rounded-xl bg-[#1C1938] border border-[#2C2857] space-y-2"
                    >
                      <div>
                        <div className="font-extrabold text-xs text-white">{c.fullName}</div>
                        <div className="text-[11px] text-[#B4AEFF] font-semibold">{c.appliedPosition}</div>
                        <div className="text-[10px] text-[#8C88B8] mt-0.5">
                          {c.experienceYears} thn • {c.source} • {formatIDR(c.expectedSalary)}
                        </div>
                      </div>
                      <p className="text-[10px] text-[#9E9BC7] leading-relaxed">{c.notes}</p>

                      {NEXT_STAGE[c.stage] && (
                        <button
                          onClick={() => void handleAdvance(c)}
                          className="w-full py-1.5 rounded-lg bg-[#0D0C1D] border border-[#2C2857] hover:border-[#7C72FF] text-[11px] font-bold text-[#D7D4F5] flex items-center justify-center gap-1 cursor-pointer"
                        >
                          Lanjut ke {NEXT_STAGE[c.stage]}
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      )}

                      {c.stage === 'offering' && session.role === 'hr_admin' && (
                        <button
                          onClick={() => void handleHire(c)}
                          className="w-full py-2 rounded-lg bg-[#34D399] text-[#0D0C1D] text-[11px] font-extrabold hover:bg-[#2BC089] flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          Hire → Auto-Onboarding
                        </button>
                      )}

                      {c.stage === 'hired' && (
                        <div className="text-[10px] font-bold text-[#34D399] flex items-center gap-1">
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
