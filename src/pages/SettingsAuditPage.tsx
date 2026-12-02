import React, { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Shield, Building2, RotateCcw, FileCheck2, Cloud } from 'lucide-react';
import { db } from '../db/dexie';
import { seedHrisDatabaseIfEmpty } from '../db/seed';
import { formatDateTime, formatIDR } from '../lib/format';
import {
  checkHrisNeonHealth,
  isNeonHrisConfigured,
  type HrisNeonHealth,
} from '../lib/neonClient';

export const SettingsAuditPage: React.FC = () => {
  const [neonHealth, setNeonHealth] = useState<HrisNeonHealth | null>(null);
  const [checking, setChecking] = useState(false);

  const company = useLiveQuery(async () => (await db.companies.toArray())[0], []);
  const branches = useLiveQuery(() => db.branches.toArray(), []) ?? [];
  const auditLogs = useLiveQuery(() => db.auditLogs.orderBy('createdAt').reverse().toArray(), []) ?? [];

  const handleCheckNeon = async () => {
    if (!isNeonHrisConfigured || checking) return;
    setChecking(true);
    try {
      setNeonHealth(await checkHrisNeonHealth());
    } finally {
      setChecking(false);
    }
  };

  const handleReset = async () => {
    if (!window.confirm('Reset seluruh data demo H One HRIS ke kondisi awal?')) return;
    await db.delete();
    await db.open();
    await seedHrisDatabaseIfEmpty();
    window.location.reload();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-white">Kepatuhan UU PDP, Parameter BPJS 2026 & Audit Log</h2>
          <p className="text-xs text-[#9E9BC7]">
            Konfigurasi parameter regulasi Indonesia, radius geofencing cabang, dan jejak audit setiap aksi HR sensitif.
          </p>
        </div>
        <button
          onClick={() => void handleReset()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#FB7185]/40 text-[#FB7185] text-xs font-bold hover:bg-[#FB7185]/10 self-start cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reset Data Demo
        </button>
      </div>

      {/* Neon Cloud Backend Health Card */}
      {isNeonHrisConfigured && (
        <div className="p-5 rounded-2xl bg-[#15132B] border border-[#7C72FF]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-extrabold text-sm text-white flex items-center gap-2">
              <Cloud className="w-4 h-4 text-[#7C72FF]" />
              Koneksi Neon Cloud Backend (5 Layanan)
            </h3>
            <p className="text-xs text-[#9E9BC7] mt-0.5">
              Lakebase Postgres • Neon Functions (`hrisapi`) • Object Storage (`documents`) • AI Gateway • Realtime
            </p>
            {neonHealth && (
              <div className="mt-2.5 flex flex-wrap gap-1.5 text-[11px] font-bold">
                <span className="px-2.5 py-0.5 rounded-full bg-[#34D399]/15 text-[#34D399]">
                  Postgres: {neonHealth.postgres.database} ({neonHealth.branch})
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-[#34D399]/15 text-[#34D399]">
                  Storage: {neonHealth.services.objectStorage ? 'Aktif' : 'Off'}
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-[#34D399]/15 text-[#34D399]">
                  AI Gateway: {neonHealth.services.aiGateway ? 'Aktif' : 'Off'}
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-[#34D399]/15 text-[#34D399]">
                  Realtime: {neonHealth.services.realtime ? 'Aktif' : 'Off'}
                </span>
              </div>
            )}
          </div>
          <button
            onClick={() => void handleCheckNeon()}
            disabled={checking}
            className="px-4 py-2 rounded-xl bg-[#7C72FF] text-white text-xs font-extrabold hover:bg-[#6A5FF5] shrink-0 self-start sm:self-auto cursor-pointer"
          >
            {checking ? 'Memeriksa...' : 'Tes Koneksi Neon'}
          </button>
        </div>
      )}

      {/* Company & BPJS 2026 Config */}
      {company && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="p-5 rounded-2xl bg-[#15132B] border border-[#272350] space-y-3">
            <h3 className="font-extrabold text-sm text-white flex items-center gap-2">
              <FileCheck2 className="w-4 h-4 text-[#34D399]" />
              Parameter Regulasi Payroll Indonesia 2026
            </h3>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="p-3 rounded-xl bg-[#0D0C1D] border border-[#2C2857]">
                <div className="text-[10px] text-[#8C88B8]">Plafon BPJS Kesehatan</div>
                <div className="font-extrabold text-[#34D399] tabular-nums mt-1">{formatIDR(company.bpjsKesCap)}</div>
              </div>
              <div className="p-3 rounded-xl bg-[#0D0C1D] border border-[#2C2857]">
                <div className="text-[10px] text-[#8C88B8]">Plafon BPJS JP (Mar 2026)</div>
                <div className="font-extrabold text-[#34D399] tabular-nums mt-1">{formatIDR(company.bpjsJpCap)}</div>
              </div>
              <div className="p-3 rounded-xl bg-[#0D0C1D] border border-[#2C2857]">
                <div className="text-[10px] text-[#8C88B8]">Tarif JKK Perusahaan</div>
                <div className="font-extrabold text-white tabular-nums mt-1">{(company.jkkRate * 100).toFixed(2)}%</div>
              </div>
              <div className="p-3 rounded-xl bg-[#0D0C1D] border border-[#2C2857]">
                <div className="text-[10px] text-[#8C88B8]">Metode PPh 21</div>
                <div className="font-extrabold text-[#B4AEFF] mt-1">TER PMK 168/2023</div>
              </div>
            </div>
          </div>

          <div className="p-5 rounded-2xl bg-[#15132B] border border-[#272350] space-y-3">
            <h3 className="font-extrabold text-sm text-white flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[#7C72FF]" />
              Lokasi Cabang & Radius Geofencing (H One Suite)
            </h3>
            <div className="space-y-2">
              {branches.map((b) => (
                <div
                  key={b.id}
                  className="p-3 rounded-xl bg-[#0D0C1D] border border-[#2C2857] flex items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="font-bold text-white">{b.name}</div>
                    <div className="text-[10px] font-mono text-[#8C88B8]">
                      ({b.latitude}, {b.longitude}) • {b.workStartTime}–{b.workEndTime}
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-[#34D399]/15 text-[#34D399] font-bold text-[10px] tabular-nums">
                    Radius {b.geofenceRadiusMeters}m
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Audit Trail UU PDP */}
      <div className="p-5 rounded-2xl bg-[#15132B] border border-[#272350] space-y-3">
        <h3 className="font-extrabold text-sm text-white flex items-center gap-2">
          <Shield className="w-4 h-4 text-[#7C72FF]" />
          Audit Trail UU PDP ({auditLogs.length} aktivitas tercatat)
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#272350] text-[#8C88B8]">
                <th className="py-2 pr-3">Waktu</th>
                <th className="py-2 px-3">Aktor</th>
                <th className="py-2 px-3">Modul / Aksi</th>
                <th className="py-2 px-3">Subjek</th>
                <th className="py-2 pl-3">Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#221E45]">
              {auditLogs.slice(0, 30).map((log) => (
                <tr key={log.id}>
                  <td className="py-2.5 pr-3 font-mono text-[11px] whitespace-nowrap text-[#8C88B8]">
                    {formatDateTime(log.createdAt)}
                  </td>
                  <td className="py-2.5 px-3 font-bold text-white">{log.actorName}</td>
                  <td className="py-2.5 px-3">
                    <span className="px-2 py-0.5 rounded-full bg-[#7C72FF]/20 text-[#B4AEFF] text-[10px] font-bold">
                      {log.module}: {log.action}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 font-semibold text-[#34D399]">{log.targetName}</td>
                  <td className="py-2.5 pl-3 text-[#9E9BC7]">{log.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
