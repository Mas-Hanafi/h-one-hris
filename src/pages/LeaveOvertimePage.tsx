import React, { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { CalendarOff, Clock, Check, X, Plus } from 'lucide-react';
import { db } from '../db/dexie';
import { useAuthStore } from '../store/useAuthStore';
import {
  reviewLeaveRequest,
  reviewOvertimeRequest,
  submitLeaveRequest,
  submitOvertimeRequest,
} from '../services/hrisService';
import { formatIDR, todayYmd } from '../lib/format';
import type { LeaveType } from '../types/hris';

export const LeaveOvertimePage: React.FC = () => {
  const session = useAuthStore((s) => s.session)!;
  const [tab, setTab] = useState<'leave' | 'overtime'>('leave');

  // Leave form
  const [leaveType, setLeaveType] = useState<LeaveType>('annual');
  const [startDate, setStartDate] = useState(todayYmd());
  const [days, setDays] = useState('2');
  const [reason, setReason] = useState('');

  // Overtime form
  const [otDate, setOtDate] = useState(todayYmd());
  const [otHours, setOtHours] = useState('2');
  const [otReason, setOtReason] = useState('');

  const employees = useLiveQuery(() => db.employees.toArray(), []) ?? [];
  const leaveRequests = useLiveQuery(() => db.leaveRequests.orderBy('createdAt').reverse().toArray(), []) ?? [];
  const overtimeRequests = useLiveQuery(() => db.overtimeRequests.orderBy('createdAt').reverse().toArray(), []) ?? [];

  const myEmp = employees.find((e) => e.id === session.employeeId);
  const canApprove = session.role === 'hr_admin' || session.role === 'manager';

  const visibleLeaves = leaveRequests.filter((r) => {
    if (session.role === 'employee') return r.employeeId === session.employeeId;
    if (session.role === 'manager') return r.branchId === session.branchId;
    return true;
  });

  const visibleOvertimes = overtimeRequests.filter((r) => {
    if (session.role === 'employee') return r.employeeId === session.employeeId;
    if (session.role === 'manager') return r.branchId === session.branchId;
    return true;
  });

  const handleLeaveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!myEmp || !reason.trim()) return;
    const dCount = Math.max(1, Number(days) || 1);
    const end = new Date(startDate);
    end.setDate(end.getDate() + dCount - 1);
    await submitLeaveRequest({
      employee: myEmp,
      leaveType,
      startDate,
      endDate: end.toISOString().slice(0, 10),
      days: dCount,
      reason: reason.trim(),
    });
    setReason('');
  };

  const handleOvertimeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!myEmp || !otReason.trim()) return;
    await submitOvertimeRequest({
      employee: myEmp,
      date: otDate,
      hours: Math.max(1, Number(otHours) || 1),
      reason: otReason.trim(),
    });
    setOtReason('');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#7C72FF]">
            Langkah 4/8 • Cuti & Lembur
          </div>
          <h2 className="text-xl font-extrabold text-white">Approval Cuti (Saldo Ledger) & Lembur</h2>
          <p className="text-xs text-[#9E9BC7]">
            Persetujuan cuti tahunan otomatis memotong saldo 12 hari; Unpaid Leave & Lembur langsung terbaca oleh Payroll Engine.
          </p>
        </div>

        {myEmp && (
          <div className="px-4 py-2 rounded-2xl bg-[#15132B] border border-[#34D399]/40 text-xs">
            Saldo Cuti Anda: <strong className="text-[#34D399] text-sm tabular-nums">{myEmp.annualLeaveBalance} hari</strong>
          </div>
        )}
      </div>

      {/* Tabs */}
      <div className="flex gap-2">
        <button
          onClick={() => setTab('leave')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-extrabold cursor-pointer ${
            tab === 'leave'
              ? 'bg-[#7C72FF] text-white'
              : 'bg-[#15132B] border border-[#2C2857] text-[#9E9BC7]'
          }`}
        >
          <CalendarOff className="w-3.5 h-3.5" />
          Cuti & Izin ({visibleLeaves.length})
        </button>
        <button
          onClick={() => setTab('overtime')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-extrabold cursor-pointer ${
            tab === 'overtime'
              ? 'bg-[#7C72FF] text-white'
              : 'bg-[#15132B] border border-[#2C2857] text-[#9E9BC7]'
          }`}
        >
          <Clock className="w-3.5 h-3.5" />
          Lembur / Overtime ({visibleOvertimes.length})
        </button>
      </div>

      {tab === 'leave' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Submit Leave Form */}
          <form
            onSubmit={handleLeaveSubmit}
            className="p-5 rounded-2xl bg-[#15132B] border border-[#272350] space-y-3 self-start"
          >
            <h3 className="font-extrabold text-sm text-white flex items-center gap-1.5">
              <Plus className="w-4 h-4 text-[#7C72FF]" />
              Ajukan Cuti / Izin
            </h3>
            <div>
              <label className="text-[11px] font-bold text-[#9E9BC7] block mb-1">Jenis Cuti</label>
              <select
                value={leaveType}
                onChange={(e) => setLeaveType(e.target.value as LeaveType)}
                className="w-full rounded-xl bg-[#0D0C1D] border border-[#2C2857] px-3 py-2 text-xs text-white"
              >
                <option value="annual">Cuti Tahunan (Potong Saldo)</option>
                <option value="sick">Cuti Sakit</option>
                <option value="special">Izin Khusus (Menikah/Keluarga)</option>
                <option value="unpaid">Unpaid Leave (Potong Gaji Payroll)</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-[11px] font-bold text-[#9E9BC7] block mb-1">Mulai Tanggal</label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full rounded-xl bg-[#0D0C1D] border border-[#2C2857] px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-[#9E9BC7] block mb-1">Durasi (Hari)</label>
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={days}
                  onChange={(e) => setDays(e.target.value)}
                  className="w-full rounded-xl bg-[#0D0C1D] border border-[#2C2857] px-3 py-2 text-xs text-white tabular-nums"
                />
              </div>
            </div>
            <div>
              <label className="text-[11px] font-bold text-[#9E9BC7] block mb-1">Alasan</label>
              <textarea
                required
                rows={2}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Contoh: Acara keluarga di luar kota..."
                className="w-full rounded-xl bg-[#0D0C1D] border border-[#2C2857] px-3 py-2 text-xs text-white"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-[#7C72FF] text-white text-xs font-extrabold hover:bg-[#6A5FF5] cursor-pointer"
            >
              Kirim Pengajuan Cuti
            </button>
          </form>

          {/* Leave Requests List */}
          <div className="lg:col-span-2 space-y-3">
            {visibleLeaves.map((req) => (
              <div
                key={req.id}
                className="p-4 rounded-2xl bg-[#15132B] border border-[#272350] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-extrabold text-sm text-white">{req.employeeName}</span>
                    <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-[#7C72FF]/20 text-[#B4AEFF]">
                      {req.leaveType} • {req.days} hari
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
                      {req.status === 'pending' ? 'Menunggu' : req.status}
                    </span>
                  </div>
                  <div className="text-xs text-[#9E9BC7]">
                    {req.startDate} s.d. {req.endDate} — {req.reason}
                  </div>
                </div>

                {canApprove && req.status === 'pending' && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() =>
                        void reviewLeaveRequest({
                          requestId: req.id,
                          decision: 'approved',
                          reviewerName: session.fullName,
                          reviewerRole: session.role,
                        })
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#34D399] text-[#0D0C1D] text-xs font-extrabold cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Approve
                    </button>
                    <button
                      onClick={() =>
                        void reviewLeaveRequest({
                          requestId: req.id,
                          decision: 'rejected',
                          reviewerName: session.fullName,
                          reviewerRole: session.role,
                        })
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#FB7185]/15 text-[#FB7185] border border-[#FB7185]/30 text-xs font-bold cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      Tolak
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'overtime' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <form
            onSubmit={handleOvertimeSubmit}
            className="p-5 rounded-2xl bg-[#15132B] border border-[#272350] space-y-3 self-start"
          >
            <h3 className="font-extrabold text-sm text-white">Ajukan Lembur (UU Cipta Kerja)</h3>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-[11px] font-bold text-[#9E9BC7] block mb-1">Tanggal</label>
                <input
                  type="date"
                  value={otDate}
                  onChange={(e) => setOtDate(e.target.value)}
                  className="w-full rounded-xl bg-[#0D0C1D] border border-[#2C2857] px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-[#9E9BC7] block mb-1">Durasi (Jam)</label>
                <input
                  type="number"
                  min={1}
                  max={8}
                  value={otHours}
                  onChange={(e) => setOtHours(e.target.value)}
                  className="w-full rounded-xl bg-[#0D0C1D] border border-[#2C2857] px-3 py-2 text-xs text-white tabular-nums"
                />
              </div>
            </div>
            <div>
              <label className="text-[11px] font-bold text-[#9E9BC7] block mb-1">Keterangan Pekerjaan</label>
              <input
                required
                value={otReason}
                onChange={(e) => setOtReason(e.target.value)}
                placeholder="Mis. Persiapan event akhir pekan..."
                className="w-full rounded-xl bg-[#0D0C1D] border border-[#2C2857] px-3 py-2 text-xs text-white"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-[#7C72FF] text-white text-xs font-extrabold hover:bg-[#6A5FF5] cursor-pointer"
            >
              Ajukan Lembur
            </button>
          </form>

          <div className="lg:col-span-2 space-y-3">
            {visibleOvertimes.map((ot) => (
              <div
                key={ot.id}
                className="p-4 rounded-2xl bg-[#15132B] border border-[#272350] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-extrabold text-sm text-white">{ot.employeeName}</span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#7C72FF]/20 text-[#B4AEFF]">
                      {ot.hours} jam • Est. {formatIDR(ot.estimatedPay)}
                    </span>
                    <span
                      className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                        ot.status === 'approved'
                          ? 'bg-[#34D399]/15 text-[#34D399]'
                          : ot.status === 'rejected'
                          ? 'bg-[#FB7185]/15 text-[#FB7185]'
                          : 'bg-[#F59E0B]/15 text-[#FBBF24]'
                      }`}
                    >
                      {ot.status}
                    </span>
                  </div>
                  <div className="text-xs text-[#9E9BC7]">
                    {ot.date} — {ot.reason}
                  </div>
                </div>

                {canApprove && ot.status === 'pending' && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() =>
                        void reviewOvertimeRequest({
                          requestId: ot.id,
                          decision: 'approved',
                          reviewerName: session.fullName,
                          reviewerRole: session.role,
                        })
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#34D399] text-[#0D0C1D] text-xs font-extrabold cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Approve
                    </button>
                    <button
                      onClick={() =>
                        void reviewOvertimeRequest({
                          requestId: ot.id,
                          decision: 'rejected',
                          reviewerName: session.fullName,
                          reviewerRole: session.role,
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
        </div>
      )}
    </div>
  );
};
