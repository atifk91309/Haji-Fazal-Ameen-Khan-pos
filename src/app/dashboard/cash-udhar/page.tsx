"use client";
import { useEffect, useMemo, useState } from "react";
import {
  SHOP, getCustomersWithBaqaya, getKhataWithBaqaya,
  addCashUdhar, addMoreCashUdhar, addKhataPayment,
  deleteKhataEntry, updateKhataEntry, updateCustomer,
  type Customer, type KhataEntry,
} from "@/lib/db";
import { openUrl } from "@tauri-apps/plugin-opener";
import { invoke } from "@tauri-apps/api/core";

type Period = "today" | "week" | "month" | "year" | "all";
type KhataRow = KhataEntry & { baqaya_after: number };
type CashCust = Customer & { given: number; wusool: number; baqi: number; entries: KhataRow[] };

function fmtDT(d: string): string {
  const dt = new Date(d);
  if (isNaN(dt.getTime())) return d;
  return dt.toLocaleString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: true });
}
function waNumber(phone?: string): string {
  let p = (phone || "").replace(/\D/g, "");
  if (!p) return "";
  if (p.startsWith("0")) p = "92" + p.slice(1);
  return p;
}
function isCashEntry(note?: string): boolean {
  const n = (note || "").toLowerCase();
  return n.includes("cash udhar") || n.includes("aur cash") || n.includes("cash diya");
}

// ✅ Khata / History wale page jaisa — bina xlsx ke
function excelPhone(p?: string) { return (p || "").replace(/\D/g, ""); }
function excelDate(d?: string) { return (d || "").slice(0, 10); }
function cleanReason(s: string) { return (s || "").replace(/[^\x00-\x7F]/g, "").replace(/\s+/g, " ").trim(); }

async function downloadExcel(filename: string, rows: Record<string, string | number>[]) {
  if (rows.length === 0) return alert("Export ke liye koi data nahi hai");
  const headers = Object.keys(rows[0]);
  const widths: Record<string, number> = {
    "Naam": 200, "Phone": 140, "CNIC": 150, "Date": 115,
    "Type": 140, "Tafseel": 320, "Amount": 120,
    "Total Diya": 130, "Total Wusool": 130, "Cash Baqi": 130,
  };
  const esc = (v: string | number) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const cols = headers.map((h) => `<col width="${widths[h] || 120}">`).join("");
  const head = headers.map((h) => `<th style="background:#0f172a;color:#fff;font-weight:bold;padding:6px;border:1px solid #999;text-align:left;">${esc(h)}</th>`).join("");
  const body = rows.map((r) => `<tr>${headers.map((h) => {
    const isText = h === "Phone" || h === "CNIC" || h === "Date";
    return `<td style="padding:6px;border:1px solid #ccc;${isText ? "mso-number-format:\\@;" : ""}">${esc(r[h])}</td>`;
  }).join("")}</tr>`).join("");
  const html = `<html><head><meta charset="utf-8"></head><body><table><colgroup>${cols}</colgroup><tr>${head}</tr>${body}</table></body></html>`;
  try {
    const path = await invoke<string>("export_csv", { filename: `${filename}-${new Date().toISOString().slice(0, 10)}.xls`, content: html });
    alert(`✅ Excel save ho gayi:\n${path}\nAb kholo — sab columns poore dikhenge`);
  } catch (e) {
    if (String(e) === "Cancelled") return;
    alert("Fail: " + String(e));
  }
}

export default function CashUdharPage() {
  const [list, setList] = useState<CashCust[]>([]);
  const [period, setPeriod] = useState<Period>("all");
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState<number | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [cnic, setCnic] = useState("");
  const [address, setAddress] = useState("");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [date, setDate] = useState("");
  const [saving, setSaving] = useState(false);

  const [pay, setPay] = useState<Record<number, string>>({});
  const [paying, setPaying] = useState<number | null>(null);
  const [moreAmt, setMoreAmt] = useState<Record<number, string>>({});
  const [moreNote, setMoreNote] = useState<Record<number, string>>({});
  const [addingMore, setAddingMore] = useState<number | null>(null);

  const [editingId, setEditingId] = useState<number | null>(null);
  const [editAmount, setEditAmount] = useState("");
  const [editNote, setEditNote] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<KhataEntry | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [pendingWusool, setPendingWusool] = useState<{ c: CashCust; amt: number } | null>(null);

  const [editingCust, setEditingCust] = useState<number | null>(null);
  const [editName, setEditName] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editCnic, setEditCnic] = useState("");
  const [editAddress, setEditAddress] = useState("");
  const [savingCustEdit, setSavingCustEdit] = useState(false);
  const [exporting, setExporting] = useState(false);

  async function load() {
    const custs = await getCustomersWithBaqaya();
    const full: CashCust[] = [];
    for (const c of custs) {
      const kh = await getKhataWithBaqaya(c.id);
      const entries = kh.filter((k) => isCashEntry(k.note));
      if (entries.length === 0) continue;
      const given = entries.filter((k) => k.type === "udhar").reduce((a, k) => a + k.amount, 0);
      const wusool = entries.filter((k) => k.type === "paid").reduce((a, k) => a + k.amount, 0);
      full.push({ ...c, given, wusool, baqi: Math.max(0, given - wusool), entries });
    }
    setList(full);
  }
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); }, []);

  const q = search.trim().toLowerCase();
  const filtered = !q ? list : list.filter((c) => c.name.toLowerCase().includes(q) || (c.phone || "").includes(q) || (c.cnic || "").includes(q));

  const { today, weekAgo, monthPrefix, yearPrefix } = useMemo(() => {
    const now = new Date();
    const p = (n: number) => String(n).padStart(2, "0");
    const t = `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
    const w = new Date(); w.setDate(w.getDate() - 6);
    const wt = `${w.getFullYear()}-${p(w.getMonth() + 1)}-${p(w.getDate())}`;
    return { today: t, weekAgo: wt, monthPrefix: t.slice(0, 7), yearPrefix: t.slice(0, 4) };
  }, []);
  const inPeriod = (created: string) => {
    const d = (created || "").slice(0, 10);
    if (period === "today") return d === today;
    if (period === "week") return d >= weekAgo && d <= today;
    if (period === "month") return d.startsWith(monthPrefix);
    if (period === "year") return d.startsWith(yearPrefix);
    return true;
  };

  const allEntries = list.flatMap((c) => c.entries);
  const periodGiven = allEntries.filter((k) => k.type === "udhar" && inPeriod(k.created_at)).reduce((a, k) => a + k.amount, 0);
  const periodWusool = allEntries.filter((k) => k.type === "paid" && inPeriod(k.created_at)).reduce((a, k) => a + k.amount, 0);
  const totalBaqi = list.reduce((a, c) => a + c.baqi, 0);

  async function doSave() {
    if (saving) return;
    if (!name.trim()) return alert("Naam likho");
    if (!amount || Number(amount) <= 0) return alert("Kitna Cash diya?");
    if (!confirm(`${name} ko Rs ${Number(amount).toLocaleString()} cash udhar dena hai?`)) return;
    setSaving(true);
    try {
      await addCashUdhar(name, phone, Number(amount), note || "Cash Udhar diya", date || undefined);
      alert(`✅ ${name} ko Rs ${amount} cash udhar de diya`);
      setName(""); setPhone(""); setCnic(""); setAddress(""); setAmount(""); setNote(""); setDate(""); setShowForm(false);
      void load();
    } catch (e) { alert("Fail: " + String(e)); }
    finally { setSaving(false); }
  }

  async function doAddMore(c: CashCust) {
    if (addingMore !== null) return;
    const amt = Number(moreAmt[c.id] || 0);
    if (!amt || amt <= 0) return alert("Rakam likho");
    const nt = (moreNote[c.id] || "").trim() || "Aur Cash diya";
    setAddingMore(c.id);
    try {
      await addMoreCashUdhar(c.id, amt, nt);
      setMoreAmt((m) => ({ ...m, [c.id]: "" })); setMoreNote((m) => ({ ...m, [c.id]: "" }));
      alert(`✅ ${c.name} ko aur Rs ${amt.toLocaleString()} de diya — Baqi Rs ${(c.baqi + amt).toLocaleString()}`);
      void load();
    } catch (e) { alert("Fail: " + String(e)); }
    finally { setAddingMore(null); }
  }

  function askWusool(c: CashCust) {
    if (paying !== null) return;
    const amt = Number(pay[c.id] || 0);
    if (!amt || amt <= 0) return alert("Wusool amount likho");
    if (amt > c.baqi) return alert(`Cash Baqi sirf Rs ${c.baqi.toLocaleString()} hai`);
    setPendingWusool({ c, amt });
  }
  async function doWusool() {
    if (!pendingWusool || paying !== null) return;
    const { c, amt } = pendingWusool;
    setPaying(c.id);
    try {
      await addKhataPayment(c.id, amt, "Cash Udhar Wusool");
      setPendingWusool(null); setPay((m) => ({ ...m, [c.id]: "" }));
      alert(`✅ Rs ${amt.toLocaleString()} Cash Wusool — Baqi Rs ${(c.baqi - amt).toLocaleString()}`);
      void load();
    } catch (e) { alert("Wusool fail: " + String(e)); }
    finally { setPaying(null); }
  }

  async function doSaveEdit(id: number) {
    if (savingEdit) return;
    if (!editAmount || Number(editAmount) <= 0) return alert("Sahi amount likho");
    setSavingEdit(true);
    try { await updateKhataEntry(id, Number(editAmount), editNote); setEditingId(null); alert("✅ Edit ho gaya"); void load(); }
    catch (e) { alert("Fail: " + String(e)); }
    finally { setSavingEdit(false); }
  }
  async function doDeleteEntry() {
    if (!pendingDelete || deleting) return;
    setDeleting(true);
    try { await deleteKhataEntry(pendingDelete.id); setPendingDelete(null); alert("✅ Entry delete ho gayi"); void load(); }
    catch (e) { alert("Fail: " + String(e)); }
    finally { setDeleting(false); }
  }

  function startCustEdit(c: CashCust) {
    setEditingCust(c.id); setEditName(c.name); setEditPhone(c.phone || ""); setEditCnic(c.cnic || ""); setEditAddress(c.address || "");
  }
  async function doSaveCustEdit(id: number) {
    if (savingCustEdit) return;
    if (!editName.trim()) return alert("Naam likho");
    setSavingCustEdit(true);
    try { await updateCustomer(id, { name: editName, phone: editPhone, cnic: editCnic, address: editAddress }); setEditingCust(null); alert("✅ Edit ho gaya"); void load(); }
    catch (e) { alert("Fail: " + String(e)); }
    finally { setSavingCustEdit(false); }
  }

  // ✅ EXCEL — Khata / History wale pattern pe — export_csv + Save Dialog
  async function exportExcel() {
    if (exporting) return;
    setExporting(true);
    try {
      const rows: Record<string, string | number>[] = [];
      for (const c of filtered) {
        for (const k of c.entries.filter((e) => inPeriod(e.created_at))) {
          rows.push({
            "Naam": c.name,
            "Phone": excelPhone(c.phone),
            "CNIC": excelPhone(c.cnic),
            "Date": excelDate(k.created_at),
            "Type": k.type === "udhar" ? "Cash Diya" : "Cash Wusool",
            "Tafseel": cleanReason(k.note || ""),
            "Amount": Number(k.amount || 0),
            "Total Diya": Number(c.given || 0),
            "Total Wusool": Number(c.wusool || 0),
            "Cash Baqi": Number(c.baqi || 0),
          });
        }
      }
      rows.push({ "Naam": "TOTAL", "Phone": "", "CNIC": "", "Date": "", "Type": "", "Tafseel": `${filtered.length} customers`, "Amount": "", "Total Diya": Number(filtered.reduce((s, c) => s + c.given, 0)), "Total Wusool": Number(filtered.reduce((s, c) => s + c.wusool, 0)), "Cash Baqi": Number(filtered.reduce((s, c) => s + c.baqi, 0)) });
      await downloadExcel("Cash-Udhar", rows);
    } finally { setExporting(false); }
  }

  async function shareWhatsApp(c: CashCust) {
    const num = waNumber(c.phone);
    if (!num) return alert("Phone nahi hai");
    const msg = `Assalam-o-Alaikum ${c.name} — ${SHOP.name}\n💸 Cash Udhar Hisab:\n\nTotal Diya: Rs ${c.given.toLocaleString()}\nTotal Wusool: Rs ${c.wusool.toLocaleString()}\n*Cash Baqi: Rs ${c.baqi.toLocaleString()}*\n\nShukriya — ${SHOP.owner} (${SHOP.phone})`;
    try { await openUrl(`https://wa.me/${num}?text=${encodeURIComponent(msg)}`); }
    catch (e) { alert("WhatsApp nahi khula: " + String(e)); }
  }

  const pill = (active: boolean) => `px-4 py-2 rounded-full text-sm font-bold ${active ? "bg-slate-900 text-white" : "bg-slate-100"}`;
  const input = "w-full bg-white border px-3 py-2.5 rounded-xl outline-none text-sm";

  return (
    <div className="p-6 max-w-4xl mx-auto w-full">
      <div className="flex justify-between items-start gap-2">
        <div><h1 className="text-2xl font-black">💸 Cash Udhar - Cash Diya</h1><p className="text-xs text-slate-500 mt-1">{SHOP.name} • Sirf Cash Udhar — Bill / Khata se alag</p></div>
        <button onClick={() => void exportExcel()} disabled={exporting} className="bg-emerald-600 text-white px-4 py-2.5 rounded-xl font-bold text-sm shrink-0 disabled:opacity-50">{exporting ? "⏳ Saving..." : "📥 Excel"}</button>
      </div>

      <div className="grid grid-cols-3 gap-2 mt-4">
        <div className="bg-white border rounded-2xl p-4"><p className="text-xs text-slate-500">Is Period Me Diya</p><p className="font-black text-red-600">Rs {periodGiven.toLocaleString()}</p></div>
        <div className="bg-white border rounded-2xl p-4"><p className="text-xs text-slate-500">Is Period Me Wusool</p><p className="font-black text-emerald-600">Rs {periodWusool.toLocaleString()}</p></div>
        <div className="bg-white border rounded-2xl p-4"><p className="text-xs text-slate-500">Total Cash Baqi</p><p className="font-black text-blue-600">Rs {totalBaqi.toLocaleString()}</p></div>
      </div>

      <div className="flex gap-2 flex-wrap mt-4">
        <button onClick={() => setPeriod("today")} className={pill(period === "today")}>📅 Aaj</button>
        <button onClick={() => setPeriod("week")} className={pill(period === "week")}>📅 Is Haftay</button>
        <button onClick={() => setPeriod("month")} className={pill(period === "month")}>📅 Is Mahinay</button>
        <button onClick={() => setPeriod("year")} className={pill(period === "year")}>📅 Is Saal</button>
        <button onClick={() => setPeriod("all")} className={pill(period === "all")}>📒 Sab</button>
      </div>

      <button onClick={() => setShowForm(!showForm)} className="w-full bg-emerald-600 text-white py-3 rounded-xl font-black mt-3 text-sm">{showForm ? "✕ Band Karo" : "➕ Naya Cash Udhar Do"}</button>
      {showForm && (
        <div className="bg-emerald-50 border border-emerald-200 p-3 rounded-xl mt-2 space-y-2">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="👤 Naam — e.g. Ali Shewa" className={input} />
          <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="📞 Phone" className={input} />
          <input value={cnic} onChange={(e) => setCnic(e.target.value)} placeholder="🪪 CNIC" className={input} />
          <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="🏠 Address" className={input} />
          {name.trim() && list.filter((c) => c.name.toLowerCase().includes(name.trim().toLowerCase())).slice(0, 3).map((c) => (<p key={c.id} className="text-xs bg-yellow-100 px-2 py-1.5 rounded font-bold">⚠️ Pehle se hai: {c.name} — Cash Baqi Rs {c.baqi.toLocaleString()}</p>))}
          <label className="block text-xs font-bold text-slate-600">📅 Cash kab diya?</label>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={input} />
          <input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="💰 Kitna Cash diya? e.g. 10000" className={input} />
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="📝 Note — e.g. Cash diya, kal wapis karega" className={input} />
          <button onClick={() => void doSave()} disabled={saving} className="w-full bg-slate-900 text-white py-3 rounded-lg font-black text-sm disabled:opacity-50">{saving ? "Saving..." : "✅ Save Cash Udhar"}</button>
        </div>
      )}

      <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="🔍 Search naam / phone / CNIC..." className="w-full bg-white border px-4 py-3 rounded-xl mt-3 outline-none text-sm" />

      <div className="space-y-3 mt-3">
        {filtered.map((c) => {
          const periodEntries = c.entries.filter((k) => inPeriod(k.created_at));
          return (
            <div key={c.id} className="bg-white rounded-2xl border overflow-hidden">
              <div onClick={() => setExpanded(expanded === c.id ? null : c.id)} className="w-full px-5 py-4 flex justify-between items-start text-left cursor-pointer hover:bg-slate-50">
                <div>
                  <p className="font-black text-sm">{c.name} <span className="text-slate-400 text-xs">#{c.id}</span></p>
                  <p className="text-[11px] text-slate-500">{c.phone || "No Phone"}{c.cnic ? ` • CNIC ${c.cnic}` : ""}</p>
                  {c.address && <p className="text-[11px] text-slate-500">🏠 {c.address}</p>}
                  <p className="text-xs mt-1"><span className="text-blue-500 font-bold">Cash Baqi Rs {c.baqi.toLocaleString()}</span> <span className="text-slate-500">Diya Rs {c.given.toLocaleString()} • Wusool Rs {c.wusool.toLocaleString()}</span></p>
                </div>
                <div className="flex gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
                  <button onClick={() => startCustEdit(c)} className="bg-white border px-3 py-2 rounded-full text-xs font-bold">✏️ Edit</button>
                  <span className={`px-4 py-2 rounded-full text-xs font-bold ${c.baqi <= 0 ? "bg-emerald-100 text-emerald-700" : "bg-blue-600 text-white"}`}>{c.baqi <= 0 ? "✅ Clear" : "Cash Wusool"}</span>
                </div>
              </div>

              {expanded === c.id && (
                <div className="px-5 pb-4 border-t pt-3">
                  {editingCust === c.id && (
                    <div className="bg-slate-50 border rounded-xl p-3 mb-3 space-y-2">
                      <p className="font-black text-sm">✏️ Naam / Phone Edit — Baqi same rahega</p>
                      <input value={editName} onChange={(e) => setEditName(e.target.value)} placeholder="Naam" className="w-full bg-white border px-3 py-2.5 rounded-xl text-sm" />
                      <input value={editPhone} onChange={(e) => setEditPhone(e.target.value)} placeholder="Phone" className="w-full bg-white border px-3 py-2.5 rounded-xl text-sm" />
                      <input value={editCnic} onChange={(e) => setEditCnic(e.target.value)} placeholder="CNIC" className="w-full bg-white border px-3 py-2.5 rounded-xl text-sm" />
                      <input value={editAddress} onChange={(e) => setEditAddress(e.target.value)} placeholder="Address" className="w-full bg-white border px-3 py-2.5 rounded-xl text-sm" />
                      <div className="flex gap-2"><button onClick={() => setEditingCust(null)} className="flex-1 bg-white border py-2.5 rounded-xl font-bold text-sm">Cancel</button><button onClick={() => void doSaveCustEdit(c.id)} disabled={savingCustEdit} className="flex-1 bg-blue-600 text-white py-2.5 rounded-xl font-bold text-sm">{savingCustEdit ? "..." : "✅ Save"}</button></div>
                    </div>
                  )}

                  <p className="font-black text-sm">💸 Cash History — {c.name}</p>
                  <div className="space-y-1 mt-2">
                    {periodEntries.map((k) => (
                      <div key={k.id}>
                        <div className={`flex justify-between text-sm rounded-lg px-3 py-2 ${k.type === "udhar" ? "bg-red-50" : "bg-emerald-50"}`}>
                          <span className="font-bold">{k.type === "udhar" ? "💸 Cash Diya: " : "💰 Cash Wusool: "}Rs {k.amount.toLocaleString()} <span className="text-[11px] text-slate-600">• {k.note}</span></span>
                          <span className="text-xs text-slate-500 shrink-0 ml-2 text-right">{fmtDT(k.created_at)}
                            <span className="flex gap-1 mt-1 justify-end"><button onClick={() => { setEditingId(k.id); setEditAmount(String(k.amount)); setEditNote(k.note || ""); }} className="bg-white border px-2 py-0.5 rounded text-[10px] font-bold">✏️</button><button onClick={() => setPendingDelete(k)} className="bg-white border text-red-600 px-2 py-0.5 rounded text-[10px] font-bold">🗑️</button></span>
                          </span>
                        </div>
                        {editingId === k.id && (<div className="flex gap-1 mt-1 bg-white border rounded-lg p-2"><input type="number" value={editAmount} onChange={(e) => setEditAmount(e.target.value)} className="w-24 bg-slate-50 border px-2 py-1.5 rounded text-xs" /><input value={editNote} onChange={(e) => setEditNote(e.target.value)} placeholder="Note" className="flex-1 bg-slate-50 border px-2 py-1.5 rounded text-xs" /><button onClick={() => void doSaveEdit(k.id)} disabled={savingEdit} className="bg-blue-600 text-white px-3 py-1.5 rounded text-xs font-bold">Save</button><button onClick={() => setEditingId(null)} className="bg-white border px-2 py-1.5 rounded text-xs">Cancel</button></div>)}
                      </div>
                    ))}
                    {periodEntries.length === 0 && <p className="text-slate-400 text-sm">Is period me koi entry nahi — Sab dabao</p>}
                  </div>

                  <div className="bg-amber-50 border rounded-xl p-3 mt-4">
                    <p className="font-black text-sm">➕ Aur Cash Diya — {c.name} ko dobara dena hai?</p>
                    <input value={moreNote[c.id] || ""} onChange={(e) => setMoreNote((m) => ({ ...m, [c.id]: e.target.value }))} placeholder="📝 Note — e.g. Dobara cash diya" className="w-full bg-white border px-3 py-2.5 rounded-xl text-sm mt-2" />
                    <div className="flex gap-2 mt-2">
                      <input type="number" placeholder="e.g. 50000" value={moreAmt[c.id] || ""} onChange={(e) => setMoreAmt((m) => ({ ...m, [c.id]: e.target.value }))} className="flex-1 bg-white border px-3 py-2.5 rounded-xl text-sm" />
                      <button onClick={() => void doAddMore(c)} disabled={addingMore === c.id} className="bg-emerald-600 text-white px-5 py-2.5 rounded-xl font-bold text-sm disabled:opacity-50">{addingMore === c.id ? "Saving..." : "➕ Aur Diya"}</button>
                    </div>
                  </div>

                  {c.baqi > 0 && (
                    <div className="flex gap-2 mt-4">
                      <input className="flex-1 bg-slate-50 border px-3 py-2.5 rounded-xl text-sm" placeholder={`Cash Wusool — Baqi Rs ${c.baqi.toLocaleString()}`} type="number" value={pay[c.id] || ""} onChange={(e) => setPay((m) => ({ ...m, [c.id]: e.target.value }))} />
                      <button onClick={() => askWusool(c)} disabled={paying === c.id} className="bg-emerald-600 text-white px-5 py-2.5 rounded-xl font-bold text-sm disabled:opacity-50">{paying === c.id ? "Saving..." : "💰 Wusool"}</button>
                      <button onClick={() => void shareWhatsApp(c)} disabled={!waNumber(c.phone)} className="bg-emerald-600 text-white px-4 py-2.5 rounded-xl font-bold text-sm disabled:opacity-50">💬 WhatsApp</button>
                    </div>
                  )}
                  <div className="flex justify-between text-sm mt-3"><span className="font-bold">Diya: Rs {c.given.toLocaleString()}</span><span className="font-bold">Wusool: Rs {c.wusool.toLocaleString()}</span><span className="font-bold text-blue-500">Baqi: Rs {c.baqi.toLocaleString()}</span></div>
                </div>
              )}
            </div>
          );
        })}
        {filtered.length === 0 && (<div className="bg-white rounded-2xl border p-10 text-center"><p className="text-4xl">💸</p><p className="font-bold mt-2">Koi Cash Udhar nahi mila</p><p className="text-slate-500 text-sm">Upar se naya Cash Udhar do.</p></div>)}
      </div>

      {pendingWusool && (<div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50"><div className="bg-white rounded-2xl p-6 max-w-sm w-full mx-4"><p className="text-4xl text-center">💰</p><p className="font-black text-center mt-2 text-lg">{pendingWusool.c.name} se Rs {pendingWusool.amt.toLocaleString()} Wusool?</p><p className="text-slate-500 text-sm text-center mt-1">Baqi Rs {(pendingWusool.c.baqi - pendingWusool.amt).toLocaleString()} reh jayega</p><div className="flex gap-2 mt-4"><button onClick={() => setPendingWusool(null)} disabled={paying !== null} className="flex-1 bg-slate-100 py-3 rounded-xl font-bold">Cancel</button><button onClick={() => void doWusool()} disabled={paying !== null} className="flex-1 bg-emerald-600 text-white py-3 rounded-xl font-bold">{paying !== null ? "Saving..." : "✅ Wusool Karo"}</button></div></div></div>)}
      {pendingDelete && (<div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50"><div className="bg-white rounded-2xl p-6 max-w-sm w-full mx-4"><p className="font-black text-center text-lg">Entry delete karni hai?</p><p className="text-slate-500 text-sm text-center mt-1">Rs {pendingDelete.amount} • {pendingDelete.note}</p><div className="flex gap-2 mt-4"><button onClick={() => setPendingDelete(null)} disabled={deleting} className="flex-1 bg-slate-100 py-3 rounded-xl font-bold">Cancel</button><button onClick={() => void doDeleteEntry()} disabled={deleting} className="flex-1 bg-red-600 text-white py-3 rounded-xl font-bold">{deleting ? "Deleting..." : "🗑️ Delete"}</button></div></div></div>)}
    </div>
  );
}