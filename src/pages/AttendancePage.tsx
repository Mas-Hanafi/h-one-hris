import React, { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Clock,
  MapPin,
  Camera,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  LogOut,
} from 'lucide-react';
import { db } from '../db/dexie';
import { useAuthStore } from '../store/useAuthStore';
import { formatTime, generateId, haversineDistanceMeters, todayYmd } from '../lib/format';
import { syncAttendanceToNeon, uploadSelfieToNeonStorage } from '../lib/neonClient';
import { writeAuditLog } from '../services/hrisService';
import { NeonAttendanceLiveBadge } from '../components/NeonAttendanceLiveBadge';

export const AttendancePage: React.FC = () => {
  const session = useAuthStore((s) => s.session)!;
  const activeBranchFilter = useAuthStore((s) => s.activeBranchFilter);
  const today = todayYmd();

  const [locationMode, setLocationMode] = useState<'gps' | 'sim_in' | 'sim_out'>('sim_in');
  const [pdpAgreed, setPdpAgreed] = useState(false);
  const [pdpInitialized, setPdpInitialized] = useState(false);
  const [selfieDataUrl, setSelfieDataUrl] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const branches = useLiveQuery(() => db.branches.toArray(), []) ?? [];
  const employees = useLiveQuery(() => db.employees.toArray(), []) ?? [];
  const logs = useLiveQuery(() => db.attendanceLogs.orderBy('date').reverse().toArray(), []) ?? [];

  const myEmp = employees.find((e) => e.id === session.employeeId);
  const myBranch = branches.find((b) => b.id === (myEmp?.branchId ?? session.branchId)) ?? branches[0];
  const myTodayLog = logs.find((l) => l.employeeId === session.employeeId && l.date === today);

  useEffect(() => {
    if (myEmp && !pdpInitialized) {
      setPdpAgreed(Boolean(myEmp.pdpConsentAccepted));
      setPdpInitialized(true);
    }
  }, [myEmp, pdpInitialized]);

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraActive(false);
  };

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, []);

  const visibleLogs = logs.filter((l) => {
    if (session.role === 'employee') return l.employeeId === session.employeeId;
    if (session.role === 'manager') return l.branchId === session.branchId;
    if (activeBranchFilter !== 'all') return l.branchId === activeBranchFilter;
    return true;
  });

  const startCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      }, 80);
    } catch {
      setStatusMsg({
        type: 'err',
        text: 'Kamera tidak tersedia / izin ditolak. Anda tetap dapat melakukan Clock-in GPS tanpa kamera.',
      });
    }
  };

  const captureSelfie = () => {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement('canvas');
    canvas.width = 240;
    canvas.height = 240;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(video, 0, 0, 240, 240);
      setSelfieDataUrl(canvas.toDataURL('image/jpeg', 0.75));
    }
    stopCamera();
  };

  const resolveCoords = async (): Promise<{ lat: number; lng: number; simulated: boolean }> => {
    if (!myBranch) return { lat: -6.2607, lng: 106.8135, simulated: true };
    if (locationMode === 'sim_in') {
      return { lat: myBranch.latitude + 0.00012, lng: myBranch.longitude + 0.00009, simulated: true };
    }
    if (locationMode === 'sim_out') {
      return { lat: myBranch.latitude + 0.0038, lng: myBranch.longitude + 0.0021, simulated: true };
    }
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) {
        reject(new Error('Browser tidak mendukung Geolocation API.'));
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude, simulated: false }),
        () => reject(new Error('Izin GPS ditolak browser. Aktifkan lokasi perangkat atau gunakan Mode Uji Simulasi.'))
      );
    });
  };

  const handleClockIn = async () => {
    if (!myEmp || !myBranch || submitting) return;
    if (!pdpAgreed) {
      setStatusMsg({
        type: 'err',
        text: 'Wajib mencentang persetujuan eksplisit UU PDP sebelum melakukan absensi GPS/selfie.',
      });
      return;
    }
    setSubmitting(true);
    try {
      const coords = await resolveCoords();
      const distance = haversineDistanceMeters(
        coords.lat,
        coords.lng,
        myBranch.latitude,
        myBranch.longitude
      );
      const within = distance <= myBranch.geofenceRadiusMeters;
      if (!within) {
        setStatusMsg({
          type: 'err',
          text: `Clock-in DITOLAK oleh Geofencing! Jarak Anda ${distance}m dari ${myBranch.name} (maksimal radius ${myBranch.geofenceRadiusMeters}m).`,
        });
        return;
      }

      const now = new Date();
      const [h, m] = myBranch.workStartTime.split(':').map(Number);
      const scheduled = new Date(now);
      scheduled.setHours(h, m, 0, 0);
      const lateMinutes = Math.max(0, Math.floor((now.getTime() - scheduled.getTime()) / 60000));

      const logId = generateId();
      const capturedSelfie = selfieDataUrl;
      const logRecord = {
        id: logId,
        companyId: myEmp.companyId,
        branchId: myBranch.id,
        employeeId: myEmp.id,
        employeeName: myEmp.fullName,
        date: today,
        clockInAt: now.toISOString(),
        clockOutAt: null,
        clockInLat: coords.lat,
        clockInLng: coords.lng,
        distanceMeters: distance,
        withinGeofence: true,
        isSimulatedLocation: coords.simulated,
        selfieDataUrl: capturedSelfie,
        selfieObjectKey: null as string | null,
        status: (lateMinutes > 0 ? 'late' : 'on_time') as 'late' | 'on_time',
        lateMinutes,
      };

      // Local-first write for instant UI confirmation (<30ms)
      await db.attendanceLogs.put(logRecord);
      await db.employees.update(myEmp.id, { pdpConsentAccepted: true });
      await writeAuditLog({
        companyId: myEmp.companyId,
        actorName: myEmp.fullName,
        actorRole: session.role,
        module: 'Absensi',
        action: coords.simulated ? 'CLOCK_IN_SIMULATED_TEST' : 'CLOCK_IN_GPS',
        targetName: myBranch.name,
        detail: `Clock-in dalam radius (${distance}m / maks ${myBranch.geofenceRadiusMeters}m)${coords.simulated ? ' [MODE UJI SIMULASI]' : ' [GPS ASLI]'}.`,
      });
      setStatusMsg({
        type: 'ok',
        text: `Clock-in berhasil! Jarak ${distance}m di dalam geofence ${myBranch.name}${coords.simulated ? ' (Mode Uji Simulasi).' : '.'}`,
      });

      // Background cloud sync (selfie upload + Postgres sync) without blocking UI
      void (async () => {
        let selfieObjectKey: string | null = null;
        if (capturedSelfie) {
          const uploaded = await uploadSelfieToNeonStorage({
            companyId: myEmp.companyId,
            employeeId: myEmp.id,
            dataUrl: capturedSelfie,
          });
          selfieObjectKey = uploaded?.key ?? null;
          if (selfieObjectKey) {
            await db.attendanceLogs.update(logId, { selfieObjectKey }).catch(() => undefined);
          }
        }
        await syncAttendanceToNeon({ ...logRecord, selfieDataUrl: null, selfieObjectKey });
      })();
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengambil koordinat GPS.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleClockOut = async () => {
    if (!myTodayLog || !myEmp || submitting) return;
    setSubmitting(true);
    try {
      const clockOutIso = new Date().toISOString();
      await db.attendanceLogs.update(myTodayLog.id, { clockOutAt: clockOutIso });
      await writeAuditLog({
        companyId: myEmp.companyId,
        actorName: myEmp.fullName,
        actorRole: session.role,
        module: 'Absensi',
        action: 'CLOCK_OUT_GPS',
        targetName: myBranch?.name ?? '-',
        detail: `Clock-out tercatat pada ${formatTime(clockOutIso)} dan disinkronkan ke Lakebase Postgres.`,
      });
      setStatusMsg({ type: 'ok', text: 'Clock-out berhasil dicatat & disinkronkan ke cloud!' });
      // Background sync to Postgres without blocking UI
      void syncAttendanceToNeon({
        id: myTodayLog.id,
        companyId: myTodayLog.companyId,
        branchId: myTodayLog.branchId,
        employeeId: myTodayLog.employeeId,
        employeeName: myTodayLog.employeeName,
        date: myTodayLog.date,
        clockInAt: myTodayLog.clockInAt,
        clockOutAt: clockOutIso,
        distanceMeters: myTodayLog.distanceMeters,
        withinGeofence: myTodayLog.withinGeofence,
        status: myTodayLog.status,
        lateMinutes: myTodayLog.lateMinutes,
        selfieObjectKey: myTodayLog.selfieObjectKey ?? null,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#DC2626]">
            Langkah 3/8 • Absensi GPS & Selfie
          </div>
          <h2 className="text-xl font-extrabold text-[#7F1D1D]">Clock-In via Aplikasi (Geofencing Haversine)</h2>
          <p className="text-xs text-[#7C4A3A]">
            Validasi koordinat terhadap radius kantor ({myBranch?.geofenceRadiusMeters ?? 120}m), dukungan kamera selfie (Neon Object Storage), dan persetujuan eksplisit UU PDP.
          </p>
        </div>
        <NeonAttendanceLiveBadge />
      </div>

      {/* Clock-In Card */}
      <div className="p-5 sm:p-6 rounded-[28px] m3-card grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs text-[#7C4A3A]">Lokasi Penempatan</div>
              <div className="font-extrabold text-base text-[#7F1D1D] flex items-center gap-1.5 mt-0.5">
                <MapPin className="w-4 h-4 text-[#DC2626]" />
                {myBranch?.name ?? '-'}
              </div>
              <div className="text-[11px] text-[#7C4A3A] font-mono">
                Jam Kerja: {myBranch?.workStartTime}–{myBranch?.workEndTime} • Radius: {myBranch?.geofenceRadiusMeters}m
              </div>
            </div>
            <span className="px-3 py-1 rounded-full bg-[#FFE4C7] text-[#7F1D1D] text-xs font-mono font-extrabold">
              {today}
            </span>
          </div>

          {/* Location Mode Segmented Pill */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-bold text-[#7C4A3A]">
              Sumber Koordinat (Mode Simulasi ditandai di Audit Log):
            </div>
            <div className="grid grid-cols-3 gap-2 p-1 rounded-full bg-[#FFE4C7]/60 border border-[#FDBA74]/60">
              {[
                { id: 'gps', label: 'GPS Asli' },
                { id: 'sim_in', label: 'Uji Dalam' },
                { id: 'sim_out', label: 'Uji Luar' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setLocationMode(m.id as typeof locationMode)}
                  className={`py-2 px-2 rounded-full text-[11px] font-extrabold transition-all cursor-pointer ${
                    locationMode === m.id
                      ? 'bg-[#DC2626] text-white shadow-sm'
                      : 'text-[#7F1D1D] hover:bg-[#FFE4C7]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {/* UU PDP Explicit Opt-In Consent */}
          <label className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-[#FFF7ED] border border-[#F4D7BC] text-[11px] text-[#6B3E2E] cursor-pointer">
            <input
              type="checkbox"
              checked={pdpAgreed}
              onChange={(e) => setPdpAgreed(e.target.checked)}
              className="mt-0.5 accent-[#DC2626]"
            />
            <span>
              <strong className="text-[#7F1D1D] inline-flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-[#15803D]" /> Persetujuan Eksplisit UU PDP (Pasal 20):
              </strong>{' '}
              Saya menyetujui pengambilan koordinat GPS & foto selfie hanya untuk validasi kehadiran perusahaan (retensi otomatis 90 hari).
            </span>
          </label>

          {statusMsg && (
            <div
              className={`p-3 rounded-2xl text-xs font-bold flex items-center gap-2 ${
                statusMsg.type === 'ok'
                  ? 'bg-[#DCFCE7] border border-[#BBF7D0] text-[#15803D]'
                  : 'bg-[#FEE2E2] border border-[#FECACA] text-[#991B1B]'
              }`}
            >
              {statusMsg.type === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
              <span>{statusMsg.text}</span>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            {!myTodayLog ? (
              <button
                disabled={submitting}
                onClick={() => void handleClockIn()}
                className="flex-1 py-3 px-5 rounded-full bg-[#DC2626] text-white text-sm font-extrabold hover:bg-[#B91C1C] disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer shadow-sm"
              >
                <Clock className="w-4 h-4" />
                {submitting ? 'Memproses...' : 'Clock-In Sekarang'}
              </button>
            ) : !myTodayLog.clockOutAt ? (
              <button
                disabled={submitting}
                onClick={() => void handleClockOut()}
                className="flex-1 py-3 px-5 rounded-full bg-[#7F1D1D] text-[#FFF7ED] text-sm font-extrabold hover:bg-[#991B1B] disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                {submitting ? 'Menyimpan...' : `Clock-Out (Masuk ${formatTime(myTodayLog.clockInAt)})`}
              </button>
            ) : (
              <div className="flex-1 py-3 px-5 rounded-full bg-[#DCFCE7] border border-[#BBF7D0] text-[#15803D] text-xs font-extrabold text-center">
                Absensi Hari Ini Selesai ({formatTime(myTodayLog.clockInAt)} – {formatTime(myTodayLog.clockOutAt)})
              </div>
            )}
          </div>
        </div>

        {/* Optional Selfie Panel */}
        <div className="p-5 rounded-3xl bg-[#FFF7ED] border border-[#F4D7BC] flex flex-col items-center justify-center gap-3 text-center">
          {cameraActive ? (
            <>
              <video ref={videoRef} className="w-48 h-48 rounded-3xl object-cover border-2 border-[#DC2626]" muted playsInline />
              <div className="flex gap-2">
                <button
                  onClick={captureSelfie}
                  className="px-5 py-2 rounded-full bg-[#DC2626] text-white text-xs font-extrabold cursor-pointer"
                >
                  Ambil Foto
                </button>
                <button
                  onClick={stopCamera}
                  className="px-4 py-2 rounded-full bg-[#FFE4C7] text-[#7F1D1D] text-xs font-bold cursor-pointer"
                >
                  Batal
                </button>
              </div>
            </>
          ) : selfieDataUrl ? (
            <>
              <img src={selfieDataUrl} alt="Selfie Absensi" className="w-40 h-40 rounded-3xl object-cover border-2 border-[#F97316]" />
              <button
                onClick={() => setSelfieDataUrl(null)}
                className="text-xs font-extrabold text-[#DC2626] hover:underline cursor-pointer"
              >
                Hapus / Foto Ulang
              </button>
            </>
          ) : (
            <>
              <div className="w-14 h-14 rounded-2xl bg-[#FFE4C7] border border-[#FDBA74] flex items-center justify-center text-[#DC2626]">
                <Camera className="w-7 h-7" />
              </div>
              <div className="text-xs font-extrabold text-[#7F1D1D]">Verifikasi Selfie (Opsional)</div>
              <div className="text-[11px] text-[#7C4A3A] max-w-xs">
                Aktifkan kamera depan untuk melampirkan bukti kehadiran pada private bucket Neon Object Storage.
              </div>
              <button
                onClick={() => void startCamera()}
                className="px-5 py-2 rounded-full bg-[#FFE4C7] border border-[#FDBA74] hover:bg-[#FDBA74] text-xs font-extrabold text-[#7F1D1D] cursor-pointer"
              >
                Buka Kamera Selfie
              </button>
            </>
          )}
        </div>
      </div>

      {/* Attendance Log Table */}
      <div className="p-5 sm:p-6 rounded-[28px] m3-card space-y-3 mb-4">
        <h3 className="font-extrabold text-sm text-[#7F1D1D]">Rekap Kehadiran ({visibleLogs.length})</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#F4D7BC] text-[#7C4A3A]">
                <th className="py-2 pr-3">Karyawan</th>
                <th className="py-2 px-3">Tanggal</th>
                <th className="py-2 px-3">Masuk / Pulang</th>
                <th className="py-2 px-3">Jarak Geofence</th>
                <th className="py-2 pl-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F7E3D0]">
              {visibleLogs.map((l) => (
                <tr key={l.id}>
                  <td className="py-2.5 pr-3 font-extrabold text-[#2B1210] flex items-center gap-2">
                    {l.selfieDataUrl && (
                      <img src={l.selfieDataUrl} alt="" className="w-7 h-7 rounded-full object-cover border border-[#F97316]" />
                    )}
                    <span>{l.employeeName}</span>
                  </td>
                  <td className="py-2.5 px-3 font-mono text-[11px] text-[#7C4A3A] whitespace-nowrap">{l.date}</td>
                  <td className="py-2.5 px-3 font-mono text-[11px] text-[#2B1210] whitespace-nowrap">
                    {formatTime(l.clockInAt)} – {formatTime(l.clockOutAt)}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-[11px] tabular-nums whitespace-nowrap">
                    <span className={l.isSimulatedLocation ? 'text-[#C2410C] font-bold' : 'text-[#15803D] font-bold'}>
                      {l.distanceMeters}m {l.isSimulatedLocation ? '(Simulasi Uji)' : '(GPS Asli)'}
                    </span>
                  </td>
                  <td className="py-2.5 pl-3 whitespace-nowrap">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                        l.status === 'on_time'
                          ? 'bg-[#DCFCE7] text-[#15803D]'
                          : 'bg-[#FFE4C7] text-[#C2410C]'
                      }`}
                    >
                      {l.status === 'on_time' ? 'Tepat Waktu' : `Telat ${l.lateMinutes} mnt`}
                    </span>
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
