"use client";
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { SHOP, getDashboardStats, getBills, getBackupData, restoreBackup, checkpointDb, type TobaccoBill, type BackupData } from "@/lib/db";
import Link from "next/link";

type Stats = {
  customers: number; todaySale: number; todayBills: number; udhar: number;
  totalBora: number; totalWazan: number;
  todayCash: number; todayUdhar: number;
  monthCash: number; monthUdhar: number;
  yearCash: number; yearUdhar: number;
};

export default function Dashboard() {
  const [s, setS] = useState<Stats>({ customers: 0, todaySale: 0, todayBills: 0, udhar: 0, totalBora: 0, totalWazan: 0, todayCash: 0, todayUdhar: 0, monthCash: 0, monthUdhar: 0, yearCash: 0, yearUdhar: 0 });
  const [recent, setRecent] = useState<TobaccoBill[]>([]);
  const [backupMsg, setBackupMsg] = useState("");
  const [lastBackup, setLastBackup] = useState("");
  const [backupBusy, setBackupBusy] = useState(false);
  const [driveBusy, setDriveBusy] = useState(false);
  const [pendingJsonBackup, setPendingJsonBackup] = useState(false);
  const [pendingDriveBackup, setPendingDriveBackup] = useState(false);
  const [pendingRestore, setPendingRestore] = useState<{ data: BackupData; fileName: string } | null>(null);
  const [restoring, setRestoring] = useState(false);

  const todayLabel = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });

  async function load() {
    const stats = await getDashboardStats();
    setS(stats);
    setRecent(await getBills(10));
  }
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    try { setLastBackup(localStorage.getItem("sikandar-tobacco-last-backup") || ""); } catch {}
    void load();
  }, []);

  function markBackupDone(label: string) {
    const now = new Date().toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
    setLastBackup(now);
    try { localStorage.setItem("sikandar-tobacco-last-backup", now); } catch {}
    setBackupMsg(`✅ ${label}`);
    setTimeout(() => setBackupMsg(""), 5000);
  }

  async function makeBackupJson(): Promise<string> {
    await checkpointDb();
    const data = await getBackupData();
    const backup = { app: "Sikandar Tobacco Commission Agent", version: 1, exportedAt: new Date().toISOString(), ...data };
    return JSON.stringify(backup, null, 2);
  }

  // ✅ JSON BACKUP — Popup → Save Dialog
  async function doJsonBackup() {
    if (backupBusy) return;
    setBackupBusy(true);
    setPendingJsonBackup(false);
    try {
      const json = await makeBackupJson();
      const path = await invoke<string>("export_csv", {
        filename: `sikandar-tobacco-backup-${new Date().toISOString().slice(0, 10)}.json`,
        content: json,
      });
      markBackupDone(`JSON Backup save ho gaya — ${path}`);
      alert(`✅ JSON Backup save ho gaya:\n${path}`);
    } catch (e) {
      if (String(e) === "Cancelled") return;
      alert("Backup failed: " + String(e));
    } finally { setBackupBusy(false); }
  }

  // ✅ DRIVE BACKUP — Popup → Save Dialog → G:\My Drive\Sikandar Backup
  async function doDriveBackup() {
    if (driveBusy) return;
    setDriveBusy(true);
    setPendingDriveBackup(false);
    try {
      const json = await makeBackupJson();
      const path = await invoke<string>("export_csv", {
        filename: `sikandar-tobacco-backup-${new Date().toISOString().slice(0, 10)}.json`,
        content: json,
      });
      markBackupDone(`Drive Backup save ho gaya — ${path}`);
      alert(`✅ Drive Backup save ho gaya:\n${path}\n\nDrive for Desktop isko khud Google Drive pe upload kar dega — 1 min me green tick aa jayega.`);
    } catch (e) {
      if (String(e) === "Cancelled") return;
      alert("Drive Backup fail: " + String(e));
    } finally { setDriveBusy(false); }
  }

  async function handleRestore(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const data = JSON.parse(await file.text()) as BackupData;
      setPendingRestore({ data, fileName: file.name });
    } catch (err) { alert("Restore failed: File sahi JSON nahi hai — " + String(err)); }
  }

  async function doConfirmRestore() {
    if (!pendingRestore || restoring) return;
    setRestoring(true);
    try {
      const res = await restoreBackup(pendingRestore.data);
      setPendingRestore(null);
      alert(`✅ Restore ho gaya!\nBills nayi aayi: ${res.bCount}\nKhata nayi aayi: ${res.kCount}, Duplicate skip: ${res.skippedKhata}\n\nBaqaya Khata se dobara calculate kar diya hai.`);
      window.location.reload();
    } catch (err) { alert("Restore failed: " + String(err)); }
    finally { setRestoring(false); }
  }

  const card = "bg-white p-5 rounded-2xl border shadow-sm";
  const cards = [
    { label: "Today Sale — Grand Total", value: `Rs ${s.todaySale.toLocaleString()}`, sub: `${s.todayBills} bills aaj`, icon: "💰", color: "text-emerald-600 bg-emerald-50" },
    { label: "Today Cash", value: `Rs ${s.todayCash.toLocaleString()}`, sub: "Cash + Advance — aaj ka cash", icon: "💵", color: "text-emerald-600 bg-emerald-50" },
    { label: "Today Udhar", value: `Rs ${s.todayUdhar.toLocaleString()}`, sub: "Sirf Baqi Udhar — aaj ka udhar", icon: "📒", color: "text-blue-600 bg-blue-50" },
    { label: "Month Cash", value: `Rs ${s.monthCash.toLocaleString()}`, sub: "Is mahinay ka cash", icon: "💵", color: "text-emerald-600 bg-emerald-50" },
    { label: "Month Udhar", value: `Rs ${s.monthUdhar.toLocaleString()}`, sub: "Is mahinay ka baqi udhar", icon: "📒", color: "text-blue-600 bg-blue-50" },
    { label: "Year Cash", value: `Rs ${s.yearCash.toLocaleString()}`, sub: "Is saal ka cash", icon: "💵", color: "text-emerald-600 bg-emerald-50" },
    { label: "Year Udhar", value: `Rs ${s.yearUdhar.toLocaleString()}`, sub: "Is saal ka baqi udhar", icon: "📒", color: "text-blue-600 bg-blue-50" },
    { label: "Total Lena Hai — Khata", value: `Rs ${s.udhar.toLocaleString()}`, sub: "Sab customers ka Baqaya", icon: "📒", color: "text-red-600 bg-red-50" },
    { label: "Total Customers", value: `${s.customers}`, sub: "Zameendar / Vyapari", icon: "👥", color: "text-slate-700 bg-slate-100" },
    { label: "Total Bora", value: `${s.totalBora.toLocaleString()}`, sub: "Sab bills ka total Bora", icon: "📦", color: "text-amber-600 bg-amber-50" },
    { label: "Total Wazan", value: `${s.totalWazan.toLocaleString()} KG`, sub: "Sab bills ka total Wazan", icon: "⚖️", color: "text-purple-600 bg-purple-50" },
    { label: "Month Sale — Cash + Udhar", value: `Rs ${(s.monthCash + s.monthUdhar).toLocaleString()}`, sub: "Cash + Udhar = Month Total", icon: "📅", color: "text-indigo-600 bg-indigo-50" },
  ];

  return (
    <div className="p-7">
      <div className="flex justify-between items-end">
        <div>
          <h2 className="text-3xl font-black tracking-tight">Dashboard</h2>
          <p className="text-slate-500 mt-1">{SHOP.name} • {SHOP.address} — {SHOP.owner} • {todayLabel}</p>
          <p className="text-slate-500 text-xs">{SHOP.phone} | {SHOP.phone2}</p>
        </div>
        <Link href="/dashboard/bills" className="bg-blue-600 hover:bg-blue-700 text-white px-5 py-3 rounded-xl font-bold">+ New Bill →</Link>
      </div>

      <div className="grid grid-cols-3 gap-4 mt-6">
        {cards.map((c) => (
          <div key={c.label} className={card}>
            <div className="flex justify-between"><p className="text-slate-500 text-sm font-medium">{c.label}</p><span className={`w-9 h-9 rounded-xl flex items-center justify-center ${c.color}`}>{c.icon}</span></div>
            <p className="text-3xl font-black mt-2 tracking-tight">{c.value}</p>
            <p className="text-slate-400 text-xs mt-1">{c.sub}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-4 mt-4">
        <Link href="/dashboard/sales" className="bg-blue-600 hover:bg-blue-700 text-white p-7 rounded-2xl flex items-center gap-4"><span className="text-5xl">🧾</span><span><span className="block text-2xl font-black">Naya Bill Banao</span><span className="text-blue-100 text-sm">Zameendar Lines + Kharcha + Print</span></span></Link>
        <Link href="/dashboard/customers" className="bg-slate-900 hover:bg-slate-800 text-white p-7 rounded-2xl flex items-center gap-4"><span className="text-5xl">📒</span><span><span className="block text-2xl font-black">Khata — Lena Hai</span><span className="text-slate-400 text-sm">Wusool • Aur Udhar • Baqaya</span></span></Link>
      </div>
      <div className="grid grid-cols-2 gap-4 mt-4">
        <Link href="/dashboard/history" className="bg-amber-500 hover:bg-amber-600 text-white p-7 rounded-2xl flex items-center gap-4"><span className="text-5xl">📜</span><span><span className="block text-2xl font-black">Bill History</span><span className="text-amber-100 text-sm">Purane bills • Print • Delete</span></span></Link>
        <Link href="/dashboard/cash-udhar" className="bg-emerald-600 hover:bg-emerald-700 text-white p-7 rounded-2xl flex items-center gap-4"><span className="text-5xl">💸</span><span><span className="block text-2xl font-black">Cash Udhar</span><span className="text-emerald-100 text-sm">Kisi ko cash diya hua</span></span></Link>
      </div>

      <div className="bg-slate-900 text-white p-5 rounded-2xl mt-4 flex justify-between items-center gap-4 flex-wrap">
        <div>
          <h3 className="font-black text-lg">💾 Data Backup — Safe Rakho</h3>
          <p className="text-slate-400 text-sm mt-1">Har hafte Backup le lo — PC kharab ho to bhi data wapis aa jayega</p>
          <p className="text-emerald-400 text-xs font-bold mt-1">Backup me: Customers + Bills + Bill Items + Khata — Sab kuch {lastBackup ? `• Last Backup: ${lastBackup}` : ""}</p>
          {backupMsg && <p className="text-emerald-400 font-bold text-sm mt-1">{backupMsg}</p>}
        </div>
        <div className="flex gap-2 shrink-0 flex-wrap">
          <button onClick={() => setPendingJsonBackup(true)} disabled={backupBusy} className="bg-blue-600 px-5 py-3 rounded-xl font-bold text-sm disabled:opacity-50">{backupBusy ? "⏳..." : "📄 JSON Backup"}</button>
          <button onClick={() => setPendingDriveBackup(true)} disabled={driveBusy} className="bg-emerald-600 px-5 py-3 rounded-xl font-bold text-sm disabled:opacity-50">{driveBusy ? "⏳ Saving..." : "☁️ Drive Backup"}</button>
          <label className="bg-yellow-400 text-black px-5 py-3 rounded-xl font-bold text-sm cursor-pointer">♻️ Restore Backup
            <input type="file" accept=".json" className="hidden" onChange={handleRestore} />
          </label>
        </div>
      </div>

      <div className="bg-white rounded-2xl border p-5 mt-4">
        <div className="flex justify-between items-center"><h3 className="font-black text-lg">Recent Bills — Aaj / Aakhri</h3><Link href="/dashboard/history" className="text-blue-600 font-bold text-sm">Sab dekho →</Link></div>
        <div className="space-y-2 mt-3">
          {recent.map((b) => (
            <Link key={b.id} href="/dashboard/history" className="flex justify-between items-center border rounded-xl px-3 py-2 hover:bg-slate-50">
              <div><p className="font-bold text-sm">Bill #{b.bill_no} — {b.bill_to}</p><p className="text-xs text-slate-500">{new Date(b.created_at).toLocaleDateString("en-GB")} • {b.payment_type} • Cash Rs {Number(b.cash).toLocaleString()} • Baqi Rs {Number(b.baqi).toLocaleString()}</p></div>
              <b className="text-sm">Rs {Number(b.grand_total).toLocaleString()}</b>
            </Link>
          ))}
          {recent.length === 0 && <p className="text-slate-400 py-4 text-sm">Abhi koi bill nahi — Naya Bill banao</p>}
        </div>
      </div>

      {pendingJsonBackup && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white rounded-2xl p-6 max-w-sm w-full mx-4">
            <p className="text-4xl text-center">💾</p>
            <p className="font-black text-center mt-2 text-lg text-slate-900">JSON Backup lena hai?</p>
            <p className="text-slate-500 text-sm text-center mt-1">Customers + Bills + Bill Items + Khata — Sab kuch save hoga.<br />Phir Save Dialog khulega — jahan marzi save kar lo.</p>
            <div className="flex gap-2 mt-4">
              <button onClick={() => setPendingJsonBackup(false)} disabled={backupBusy} className="flex-1 bg-slate-100 py-3 rounded-xl font-bold text-slate-900">❌ Cancel</button>
              <button onClick={() => void doJsonBackup()} disabled={backupBusy} className="flex-1 bg-blue-600 text-white py-3 rounded-xl font-bold">{backupBusy ? "Saving..." : "✅ Haan, Save Karo"}</button>
            </div>
          </div>
        </div>
      )}

      {pendingDriveBackup && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white rounded-2xl p-6 max-w-sm w-full mx-4">
            <p className="text-4xl text-center">☁️</p>
            <p className="font-black text-center mt-2 text-lg text-slate-900">Drive Backup lena hai?</p>
            <p className="text-slate-500 text-sm text-center mt-1">Yehi Backup Google Drive pe jayega.<br />Save Dialog me <b>G:\My Drive\Sikandar Backup</b> select karo.<br />Drive app khud upload kar dega.</p>
            <div className="flex gap-2 mt-4">
              <button onClick={() => setPendingDriveBackup(false)} disabled={driveBusy} className="flex-1 bg-slate-100 py-3 rounded-xl font-bold text-slate-900">❌ Cancel</button>
              <button onClick={() => void doDriveBackup()} disabled={driveBusy} className="flex-1 bg-emerald-600 text-white py-3 rounded-xl font-bold">{driveBusy ? "Saving..." : "✅ Haan, Drive pe Save Karo"}</button>
            </div>
          </div>
        </div>
      )}

      {pendingRestore && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white rounded-2xl p-6 max-w-sm w-full mx-4">
            <p className="text-4xl text-center">♻️</p>
            <p className="font-black text-center mt-2 text-lg">Restore karna hai?</p>
            <p className="text-slate-500 text-sm text-center mt-1">File: {pendingRestore.fileName}<br />Backup ka data merge hoga. Jo pehle se hai wo dobara nahi aayega.<br />Pehle aaj ka Backup le lo — phir Restore karo.</p>
            <div className="flex gap-2 mt-4">
              <button onClick={() => setPendingRestore(null)} disabled={restoring} className="flex-1 bg-slate-100 py-3 rounded-xl font-bold">❌ Cancel</button>
              <button onClick={() => void doConfirmRestore()} disabled={restoring} className="flex-1 bg-yellow-400 text-black py-3 rounded-xl font-bold">{restoring ? "Restoring..." : "✅ Restore Karo"}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}