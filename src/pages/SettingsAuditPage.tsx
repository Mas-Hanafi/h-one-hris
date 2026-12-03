import React, { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Shield,
  Building2,
  RotateCcw,
  FileCheck2,
  Cloud,
  Download,
  Save,
  CheckCircle2,
  AlertTriangle,
  Trash2,
} from 'lucide-react';
import { db } from '../db/dexie';
import { seedHrisDatabaseIfEmpty } from '../db/seed';
import { useAuthStore } from '../store/useAuthStore';
import { clearCloudWorkspaceSnapshot } from '../services/cloudSync';
import { writeAuditLog } from '../services/hrisService';
import { JKK_RISK_CLASSES } from '../services/payrollEngine';
import { csvCell, formatDateTime, formatIDR } from '../lib/format';
import {
  checkHrisNeonHealth,
  isNeonHrisConfigured,
  type HrisNeonHealth,
} from '../lib/neonClient';

export const SettingsAuditPage: React.FC = () => {
  const session = useAuthStore((s) => s.session)!;
  const [neonHealth, setNeonHealth] = useState<HrisNeonHealth | null>(null);
  const [neonErr, setNeonErr] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  const [jkkRate, setJkkRate] = useState<string>('0.0024');
  const [bpjsKesCap, setBpjsKesCap] = useState<string>('12000000');
  const [bpjsJpCap, setBpjsJpCap] = useState<string>('11086300');
  const [companyNpwp, setCompanyNpwp] = useState<string>('');
  const [selectedPdpEmpId, setSelectedPdpEmpId] = useState<string>('');
  const [moduleFilter, setModuleFilter] = useState<string>('all');
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const company = useLiveQuery(async () => (await db.companies.toArray())[0], []);
  const branches = useLiveQuery(() => db.branches.toArray(), []) ?? [];
  const employees = useLiveQuery(() => db.employees.toArray(), []) ?? [];
  const auditLogs = useLiveQuery(() => db.auditLogs.orderBy('createdAt').reverse().toArray(), []) ?? [];

  useEffect(() => {
    if (!company) return;
    setJkkRate(String(company.jkkRate));
    setBpjsKesCap(String(company.bpjsKesCap));
    setBpjsJpCap(String(company.bpjsJpCap));
    setCompanyNpwp(company.npwp);
  }, [company?.id]);

  const handleCheckNeon = async () => {
    if (!isNeonHrisConfigured || checking) return;
    setChecking(true);
    setNeonErr(null);
    try {
      setNeonHealth(await checkHrisNeonHealth());
    } catch (err) {
      setNeonErr(err instanceof Error ? err.message : 'Gagal menghubungi Neon Functions API.');
    } finally {
      setChecking(false);
    }
  };

  const handleSaveCompanyParams = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!company) return;
    const kesCap = Math.max(1_000_000, Math.round(Number(bpjsKesCap) || 12_000_000));
    const jpCap = Math.max(1_000_000, Math.round(Number(bpjsJpCap) || 11_086_300));
    const jkk = Number(jkkRate) || 0.0024;
    await db.companies.update(company.id, {
      npwp: companyNpwp.trim() || company.npwp,
      jkkRate: jkk,
      bpjsKesCap: kesCap,
      bpjsJpCap: jpCap,
    });
    await writeAuditLog({
      companyId: company.id,
      actorName: session.fullName,
      actorRole: session.role,
      module: 'Pengaturan',
      action: 'UPDATE_PAYROLL_PARAMS',
      targetName: company.name,
      detail: `Memperbarui parameter BPJS 2026: JKK ${(jkk * 100).toFixed(2)}%, Plafon Kes ${formatIDR(kesCap)}, Plafon JP ${formatIDR(jpCap)}.`,
    });
    setNotice({ type: 'ok', text: 'Parameter regulasi BPJS & pajak berhasil disimpan dan dicatat ke Audit Log.' });
  };

  const handleUpdateBranchRadius = async (branchId: string, branchName: string, nextRadius: number) => {
    if (!company) return;
    const clamped = Math.max(30, Math.min(2000, Math.round(nextRadius)));
    await db.branches.update(branchId, { geofenceRadiusMeters: clamped });
    await writeAuditLog({
      companyId: company.id,
      actorName: session.fullName,
      actorRole: session.role,
      module: 'Pengaturan',
      action: 'UPDATE_GEOFENCE_RADIUS',
      targetName: branchName,
      detail: `Mengubah radius geofencing cabang ${branchName} menjadi ${clamped}m.`,
    });
    setNotice({ type: 'ok', text: `Radius geofencing ${branchName} diperbarui ke ${clamped}m.` });
  };

  const handleExportSubjectPii = async () => {
    const emp = employees.find((e) => e.id === (selectedPdpEmpId || employees[0]?.id));
    if (!emp || !company) return;
    const [att, leaves, kpis, payslips, history] = await Promise.all([
      db.attendanceLogs.where('employeeId').equals(emp.id).toArray(),
      db.leaveRequests.where('employeeId').equals(emp.id).toArray(),
      db.kpiReviews.where('employeeId').equals(emp.id).toArray(),
      db.payrollItems.where('employeeId').equals(emp.id).toArray(),
      db.employmentHistories.where('employeeId').equals(emp.id).toArray(),
    ]);
    const bundle = {
      exportedAt: new Date().toISOString(),
      legalBasis: 'UU No. 27 Tahun 2022 tentang Pelindungan Data Pribadi (Hak Akses & Portabilitas Subjek Data)',
      company: company.name,
      employee: emp,
      attendanceCount: att.length,
      leaveRequests: leaves,
      kpiReviews: kpis,
      payrollHistory: payslips,
      careerHistory: history,
    };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `UU-PDP-Data-Subjek-${emp.employeeCode}.json`;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);

    await writeAuditLog({
      companyId: company.id,
      actorName: session.fullName,
      actorRole: session.role,
      module: 'UU PDP',
      action: 'EXPORT_DATA_SUBJECT_PORTABILITY',
      targetName: emp.fullName,
      detail: `Ekspor salinan data pribadi (JSON) sesuai hak subjek data UU PDP Pasal 13.`,
    });
    setNotice({ type: 'ok', text: `Salinan data pribadi ${emp.fullName} (UU PDP) berhasil diunduh.` });
  };

  const handlePurgeExpiredSelfies = async () => {
    if (!company) return;
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - 90);
    const cutoffYmd = cutoff.toISOString().slice(0, 10);
    const logs = await db.attendanceLogs.toArray();
    let purged = 0;
    for (const log of logs) {
      if (log.selfieDataUrl && log.date < cutoffYmd) {
        await db.attendanceLogs.update(log.id, { selfieDataUrl: null });
        purged += 1;
      }
    }
    await writeAuditLog({
      companyId: company.id,
      actorName: session.fullName,
      actorRole: session.role,
      module: 'UU PDP',
      action: 'PURGE_EXPIRED_BIOMETRICS',
      targetName: 'Selfie Absensi > 90 Hari',
      detail: `Pembersihan retensi selfie lokal > 90 hari selesai (${purged} foto dibersihkan).`,
    });
    setNotice({
      type: 'ok',
      text: `Kebijakan retensi 90 hari dijalankan: ${purged} selfie kadaluarsa dibersihkan.`,
    });
  };

  const handleExportAuditCsv = () => {
    const headers = ['Waktu', 'Aktor', 'Peran', 'Modul', 'Aksi', 'Subjek', 'Detail'];
    const lines = [
      headers.map(csvCell).join(','),
      ...filteredLogs.map((l) =>
        [l.createdAt, l.actorName, l.actorRole, l.module, l.action, l.targetName, l.detail].map(csvCell).join(',')
      ),
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `H-One-HRIS-Audit-Log-${new Date().toISOString().slice(0, 10)}.csv`;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleReset = async () => {
    if (!window.confirm('Reset seluruh data demo H One HRIS (lokal & cloud snapshot) ke kondisi awal?')) return;
    await clearCloudWorkspaceSnapshot().catch(() => undefined);
    await db.delete();
    await db.open();
    await seedHrisDatabaseIfEmpty();
    window.location.reload();
  };

  const modules = Array.from(new Set(auditLogs.map((l) => l.module)));
  const filteredLogs = moduleFilter === 'all' ? auditLogs : auditLogs.filter((l) => l.module === moduleFilter);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-[#7F1D1D]">Kepatuhan UU PDP, Parameter BPJS 2026 & Audit Log</h2>
          <p className="text-xs text-[#7C4A3A]">
            Konfigurasi parameter regulasi Indonesia, radius geofencing cabang, hak subjek data UU PDP, dan jejak audit setiap aksi HR sensitif.
          </p>
        </div>
        <button
          onClick={() => void handleReset()}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#FEE2E2] border border-[#FECACA] text-[#991B1B] text-xs font-extrabold hover:bg-[#FECACA] self-start cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reset Data Demo
        </button>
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

      {/* Neon Cloud Backend Health Card */}
      {isNeonHrisConfigured && (
        <div className="p-5 rounded-[28px] bg-[#FFE4C7]/65 border border-[#FDBA74] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-extrabold text-sm text-[#7F1D1D] flex items-center gap-2">
              <Cloud className="w-4 h-4 text-[#DC2626]" />
              Koneksi Neon Cloud Backend (5 Layanan)
            </h3>
            <p className="text-xs text-[#7C4A3A] mt-0.5">
              Lakebase Postgres • Neon Functions (hrisapi) • Object Storage (documents) • AI Gateway • Realtime
            </p>
            {neonHealth && (
              <div className="mt-2.5 flex flex-wrap gap-1.5 text-[11px] font-extrabold">
                <span className="px-3 py-0.5 rounded-full bg-[#DCFCE7] text-[#15803D]">
                  Postgres: {neonHealth.postgres.database} ({neonHealth.branch})
                </span>
                <span className="px-3 py-0.5 rounded-full bg-[#DCFCE7] text-[#15803D]">
                  Storage: {neonHealth.services.objectStorage ? 'Aktif' : 'Off'}
                </span>
                <span className="px-3 py-0.5 rounded-full bg-[#DCFCE7] text-[#15803D]">
                  AI Gateway: {neonHealth.services.aiGateway ? 'Aktif' : 'Off'}
                </span>
                <span className="px-3 py-0.5 rounded-full bg-[#DCFCE7] text-[#15803D]">
                  Realtime: {neonHealth.services.realtime ? 'Aktif' : 'Off'}
                </span>
              </div>
            )}
            {neonErr && (
              <div className="mt-2 text-xs font-bold text-[#DC2626] flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>{neonErr}</span>
              </div>
            )}
          </div>
          <button
            onClick={() => void handleCheckNeon()}
            disabled={checking}
            className="px-5 py-2.5 rounded-full bg-[#DC2626] text-white text-xs font-extrabold hover:bg-[#B91C1C] shrink-0 self-start sm:self-auto cursor-pointer shadow-sm"
          >
            {checking ? 'Memeriksa...' : 'Tes Koneksi Neon'}
          </button>
        </div>
      )}

      {/* Editable Company & BPJS 2026 Config + Branch Geofencing */}
      {company && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <form
            onSubmit={handleSaveCompanyParams}
            className="p-5 rounded-[28px] m3-card space-y-3"
          >
            <h3 className="font-extrabold text-sm text-[#7F1D1D] flex items-center gap-2">
              <FileCheck2 className="w-4 h-4 text-[#DC2626]" />
              Parameter Regulasi Payroll Indonesia 2026 (Editable)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <div>
                <label className="text-[10px] font-bold text-[#7C4A3A] block mb-1">NPWP Perusahaan</label>
                <input
                  value={companyNpwp}
                  onChange={(e) => setCompanyNpwp(e.target.value)}
                  className="w-full rounded-full bg-[#FFF7ED] border border-[#FDBA74] px-3.5 py-2 text-[#2B1210] font-mono"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold text-[#7C4A3A] block mb-1">Kelas Risiko JKK (PP 44/2015)</label>
                <select
                  value={jkkRate}
                  onChange={(e) => setJkkRate(e.target.value)}
                  className="w-full rounded-full bg-[#FFF7ED] border border-[#FDBA74] px-3 py-2 text-[#2B1210]"
                >
                  {JKK_RISK_CLASSES.map((c) => (
                    <option key={c.rate} value={String(c.rate)}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[10px] font-bold text-[#7C4A3A] block mb-1">Plafon BPJS Kesehatan (Rp)</label>
                <input
                  type="number"
                  min={1000000}
                  step={100000}
                  value={bpjsKesCap}
                  onChange={(e) => setBpjsKesCap(e.target.value)}
                  className="w-full rounded-full bg-[#FFF7ED] border border-[#FDBA74] px-3.5 py-2 text-[#7F1D1D] font-extrabold tabular-nums"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold text-[#7C4A3A] block mb-1">Plafon BPJS JP Mar 2026 (Rp)</label>
                <input
                  type="number"
                  min={1000000}
                  step={10000}
                  value={bpjsJpCap}
                  onChange={(e) => setBpjsJpCap(e.target.value)}
                  className="w-full rounded-full bg-[#FFF7ED] border border-[#FDBA74] px-3.5 py-2 text-[#7F1D1D] font-extrabold tabular-nums"
                />
              </div>
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-[#DC2626] text-white text-xs font-extrabold hover:bg-[#B91C1C] cursor-pointer shadow-sm"
            >
              <Save className="w-3.5 h-3.5" />
              Simpan Parameter Regulasi
            </button>
          </form>

          <div className="p-5 rounded-[28px] m3-card space-y-3">
            <h3 className="font-extrabold text-sm text-[#7F1D1D] flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[#F97316]" />
              Lokasi Cabang & Radius Geofencing (H One Suite)
            </h3>
            <div className="space-y-2">
              {branches.map((b) => (
                <div
                  key={b.id}
                  className="p-3 rounded-2xl bg-[#FFF7ED] border border-[#F4D7BC] flex items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="font-extrabold text-[#7F1D1D]">{b.name}</div>
                    <div className="text-[10px] font-mono text-[#7C4A3A]">
                      ({b.latitude}, {b.longitude}) • {b.workStartTime}–{b.workEndTime}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <select
                      aria-label={`Radius ${b.name}`}
                      value={b.geofenceRadiusMeters}
                      onChange={(e) => void handleUpdateBranchRadius(b.id, b.name, Number(e.target.value))}
                      className="rounded-full bg-[#FFE4C7] border border-[#FDBA74] text-[#7F1D1D] font-extrabold text-[11px] px-3 py-1"
                    >
                      {[50, 100, 120, 150, 200, 300, 500].map((r) => (
                        <option key={r} value={r}>
                          Radius {r}m
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* UU PDP Data Subject Rights Panel */}
      <div className="p-5 rounded-[28px] m3-card border-2 border-[#FDBA74] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <h3 className="font-extrabold text-sm text-[#7F1D1D] flex items-center gap-2">
            <Shield className="w-4 h-4 text-[#DC2626]" />
            Hak Subjek Data & Retensi UU PDP (UU No. 27 Tahun 2022)
          </h3>
          <p className="text-xs text-[#7C4A3A]">
            Ekspor salinan data pribadi karyawan (Pasal 13 Portabilitas Data) dan bersihkan foto selfie absensi melewati batas retensi 90 hari.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedPdpEmpId || employees[0]?.id || ''}
            onChange={(e) => setSelectedPdpEmpId(e.target.value)}
            className="rounded-full bg-[#FFF7ED] border border-[#FDBA74] px-3.5 py-2 text-xs text-[#2B1210]"
          >
            {employees.map((e) => (
              <option key={e.id} value={e.id}>
                {e.fullName} ({e.employeeCode})
              </option>
            ))}
          </select>
          <button
            onClick={() => void handleExportSubjectPii()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#7F1D1D] text-[#FFF7ED] text-xs font-extrabold hover:bg-[#991B1B] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Ekspor PII (JSON)
          </button>
          <button
            onClick={() => void handlePurgeExpiredSelfies()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#FFE4C7] border border-[#F97316] text-[#9A3412] text-xs font-extrabold hover:bg-[#FDBA74] cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Purge Selfie &gt;90 Hr
          </button>
        </div>
      </div>

      {/* Audit Trail UU PDP */}
      <div className="p-5 sm:p-6 rounded-[28px] m3-card space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h3 className="font-extrabold text-sm text-[#7F1D1D] flex items-center gap-2">
            <Shield className="w-4 h-4 text-[#F97316]" />
            Audit Trail UU PDP ({filteredLogs.length} aktivitas tercatat)
          </h3>
          <div className="flex items-center gap-2">
            <select
              value={moduleFilter}
              onChange={(e) => setModuleFilter(e.target.value)}
              className="rounded-full bg-[#FFF7ED] border border-[#FDBA74] px-3.5 py-1.5 text-xs text-[#2B1210]"
            >
              <option value="all">Semua Modul</option>
              {modules.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
            <button
              onClick={handleExportAuditCsv}
              className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full bg-[#FFE4C7] hover:bg-[#FDBA74] text-xs font-extrabold text-[#7F1D1D] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#DC2626]" />
              Export CSV
            </button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#F4D7BC] text-[#7C4A3A]">
                <th className="py-2 pr-3">Waktu</th>
                <th className="py-2 px-3">Aktor</th>
                <th className="py-2 px-3">Modul / Aksi</th>
                <th className="py-2 px-3">Subjek</th>
                <th className="py-2 pl-3">Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F7E3D0]">
              {filteredLogs.slice(0, 40).map((log) => (
                <tr key={log.id}>
                  <td className="py-2.5 pr-3 font-mono text-[11px] whitespace-nowrap text-[#7C4A3A]">
                    {formatDateTime(log.createdAt)}
                  </td>
                  <td className="py-2.5 px-3 font-extrabold text-[#2B1210] whitespace-nowrap">{log.actorName}</td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <span className="px-2.5 py-0.5 rounded-full bg-[#FFE4C7] text-[#7F1D1D] text-[10px] font-extrabold">
                      {log.module}: {log.action}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 font-extrabold text-[#DC2626] whitespace-nowrap">{log.targetName}</td>
                  <td className="py-2.5 pl-3 text-[#6B3E2E]">{log.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
