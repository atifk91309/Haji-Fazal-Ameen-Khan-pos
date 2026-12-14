"use client";
import { useEffect, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { invoke } from "@tauri-apps/api/core";
import {
  SHOP, getCustomersWithBaqaya, getKhataWithBaqaya,
  addKhataPayment, addNewUdharKhata, addMoreUdharToCustomer,
  updateCustomer, deleteCustomerKhata, deleteKhataEntry, updateKhataEntry,
  type Customer, type KhataEntry,
} from "@/lib/db";

type KhataRow = KhataEntry & { baqaya_after: number };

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
function isBillEntry(note?: string): boolean {
  const n = (note || "").trim();
  return n.startsWith("Bill #") || n.startsWith("Advance - Bill") || n.startsWith("Wapsi");
}

// ✅ Cash Udhar wale page jaisa — bina xlsx ke
function excelPhone(p?: string) { return (p || "").replace(/\D/g, ""); }
function excelDate(d?: string) { return (d || "").slice(0, 10); }
function cleanReason(s: string) { return (s || "").replace(/[^\x00-\x7F]/g, "").replace(/\s+/g, " ").trim(); }

async function downloadExcel(filename: string, rows: Record<string, string | number>[]) {
  if (rows.length === 0) return alert("Export ke liye koi data nahi hai");
  const headers = Object.keys(rows[0]);
  const widths: Record<string, number> = {
    "Naam": 200, "Phone": 140, "CNIC": 150, "Date": 115,
    "Type": 140, "Tafseel": 320, "Amount": 120, "Baqi After": 120,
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

export default function CustomersPage() {
  const [list, setList] = useState<Customer[]>([]);
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState<number | null>(null);
  const [khataRows, setKhataRows] = useState<Record<number, KhataRow[]>>({});

  const [showNew, setShowNew] = useState(false);
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newCnic, setNewCnic] = useState("");
  const [newAddress, setNewAddress] = useState("");
  const [newAmount, setNewAmount] = useState("");
  const [newNote, setNewNote] = useState("");
  const [newDate, setNewDate] = useState("");
  const [savingNew, setSavingNew] = useState(false);

  const [editingCust, setEditingCust] = useState<number | null>(null);
  const [editName, setEditName] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editCnic, setEditCnic] = useState("");
  const [editAddress, setEditAddress] = useState("");
  const [savingEditCust, setSavingEditCust] = useState(false);

  const [pay, setPay] = useState<Record<number, string>>({});
  const [payNote, setPayNote] = useState<Record<number, string>>({});
  const [paying, setPaying] = useState<number | null>(null);

  const [moreCust, setMoreCust] = useState<number | null>(null);
  const [moreAmount, setMoreAmount] = useState("");
  const [moreNote, setMoreNote] = useState("");
  const [moreDate, setMoreDate] = useState("");
  const [savingMore, setSavingMore] = useState(false);

  const [editingId, setEditingId] = useState<number | null>(null);
  const [editAmount, setEditAmount] = useState("");
  const [editNote, setEditNote] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [pendingDeleteEntry, setPendingDeleteEntry] = useState<KhataEntry | null>(null);
  const [pendingDeleteCust, setPendingDeleteCust] = useState<Customer | null>(null);
  const [printing, setPrinting] = useState(false);
  const [exporting, setExporting] = useState(false);

  async function load() {
    const rows = await getCustomersWithBaqaya();
    setList(rows);
  }
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); }, []);

  async function loadKhata(id: number) {
    const rows = await getKhataWithBaqaya(id);
    setKhataRows((p) => ({ ...p, [id]: rows }));
  }
  function toggleExpand(c: Customer) {
    if (expanded === c.id) { setExpanded(null); return; }
    setExpanded(c.id);
    void loadKhata(c.id);
  }

  const totalUdhar = list.reduce((s, c) => s + (c.total_udhar || 0), 0);
  const pendingCount = list.filter((c) => (c.total_udhar || 0) > 0).length;
  const q = search.trim().toLowerCase();
  const filtered = !q ? list : list.filter((c) => c.name.toLowerCase().includes(q) || (c.phone || "").includes(q) || (c.cnic || "").includes(q));

  async function doAddNew() {
    if (savingNew) return;
    if (!newName.trim()) return alert("Naam likho");
    if (!newAmount || Number(newAmount) <= 0) return alert("Udhar ki rakam likho");
    setSavingNew(true);
    try {
      await addNewUdharKhata(newName, newPhone, Number(newAmount), newNote || "Naya Udhar Khata", newDate || undefined);
      alert(`✅ ${newName} ka Rs ${newAmount} Khata ban gaya`);
      setNewName(""); setNewPhone(""); setNewCnic(""); setNewAddress(""); setNewAmount(""); setNewNote(""); setNewDate(""); setShowNew(false);
      void load();
    } catch (e) { alert("Fail: " + String(e)); }
    finally { setSavingNew(false); }
  }

  function startCustEdit(c: Customer) {
    setEditingCust(c.id); setEditName(c.name); setEditPhone(c.phone || ""); setEditCnic(c.cnic || ""); setEditAddress(c.address || "");
  }
  async function doSaveCustEdit(id: number) {
    if (savingEditCust) return;
    if (!editName.trim()) return alert("Naam likho");
    setSavingEditCust(true);
    try {
      await updateCustomer(id, { name: editName, phone: editPhone, cnic: editCnic, address: editAddress });
      setEditingCust(null); alert("✅ Edit ho gaya"); void load();
    } catch (e) { alert("Fail: " + String(e)); }
    finally { setSavingEditCust(false); }
  }

  async function doWusool(c: Customer) {
    if (paying !== null) return;
    const amt = Number(pay[c.id] || 0);
    const note = (payNote[c.id] || "").trim();
    if (!amt || amt <= 0) return alert("Wusool amount likho");
    if (amt > (c.total_udhar || 0)) return alert(`Baqi sirf Rs ${(c.total_udhar || 0).toLocaleString()} hai`);
    if (!confirm(`Rs ${amt.toLocaleString()} Wusool karna hai?\nReason: ${note || "Wusool"}\nBaqi Rs ${((c.total_udhar || 0) - amt).toLocaleString()} reh jayega`)) return;
    setPaying(c.id);
    try {
      const baqi = await addKhataPayment(c.id, amt, note || "Wusool - Payment Received");
      alert(`✅ Wusool ho gaya — Baqi Rs ${baqi.toLocaleString()}`);
      setPay((p) => ({ ...p, [c.id]: "" }));
      setPayNote((p) => ({ ...p, [c.id]: "" }));
      void load(); void loadKhata(c.id);
    } catch (e) { alert("Wusool fail: " + String(e)); }
    finally { setPaying(null); }
  }

  async function doMoreUdhar(c: Customer) {
    if (savingMore) return;
    if (!moreAmount || Number(moreAmount) <= 0) return alert("Rakam likho");
    if (!moreNote.trim()) return alert("Note likho — e.g. Tambaku diya");
    setSavingMore(true);
    try {
      await addMoreUdharToCustomer(c.id, Number(moreAmount), moreNote, moreDate || undefined);
      alert(`✅ ${c.name} ko Rs ${moreAmount} aur Udhar ho gaya`);
      setMoreCust(null); setMoreAmount(""); setMoreNote(""); setMoreDate("");
      void load(); void loadKhata(c.id);
    } catch (e) { alert("Fail: " + String(e)); }
    finally { setSavingMore(false); }
  }

  function startEdit(e: KhataEntry) {
    if (isBillEntry(e.note)) return alert("🔒 Ye Bill / Wapsi wali entry hai — is ko Bill se hi theek karo.");
    setEditingId(e.id); setEditAmount(String(e.amount)); setEditNote(e.note || "");
  }
  async function doSaveEdit(id: number, custId: number) {
    if (savingEdit) return;
    if (!editAmount || Number(editAmount) <= 0) return alert("Sahi amount likho");
    setSavingEdit(true);
    try { await updateKhataEntry(id, Number(editAmount), editNote); setEditingId(null); alert("✅ Edit ho gaya — Baqi auto theek ho gaya"); void load(); void loadKhata(custId); }
    catch (e) { alert("Fail: " + String(e)); }
    finally { setSavingEdit(false); }
  }
  async function doDeleteEntry(e: KhataEntry) {
    if (isBillEntry(e.note)) return alert("🔒 Ye Bill / Wapsi wali entry hai — delete nahi hogi.");
    try { await deleteKhataEntry(e.id); setPendingDeleteEntry(null); alert("✅ Entry delete ho gayi"); void load(); void loadKhata(e.customer_id); }
    catch (err) { alert("Fail: " + String(err)); }
  }
  async function doDeleteCustomer(c: Customer) {
    try { await deleteCustomerKhata(c.id); setPendingDeleteCust(null); alert(`✅ ${c.name} ka Khata delete ho gaya`); void load(); }
    catch (err) { alert("Delete failed: " + String(err)); }
  }

  // ✅ EXCEL — Cash Udhar wale pattern pe — export_csv + Save Dialog
  async function exportExcel() {
    if (exporting) return;
    setExporting(true);
    try {
      const rows: Record<string, string | number>[] = [];
      for (const c of filtered) {
        const kh = khataRows[c.id] || await getKhataWithBaqaya(c.id);
        if (kh.length === 0) {
          rows.push({ "Naam": c.name, "Phone": excelPhone(c.phone), "CNIC": excelPhone(c.cnic), "Date": "", "Type": "", "Tafseel": "No entries", "Amount": 0, "Baqi After": Number(c.total_udhar || 0) });
          continue;
        }
        for (const k of kh) {
          rows.push({
            "Naam": c.name,
            "Phone": excelPhone(c.phone),
            "CNIC": excelPhone(c.cnic),
            "Date": excelDate(k.created_at),
            "Type": k.type === "udhar" ? "Udhar (Naam)" : k.note?.startsWith("Wapsi") ? "Wapsi" : "Wusool (Jama)",
            "Tafseel": cleanReason(k.note || ""),
            "Amount": Number(k.amount || 0),
            "Baqi After": Number(k.baqaya_after || 0),
          });
        }
      }
      rows.push({ "Naam": "TOTAL", "Phone": "", "CNIC": "", "Date": "", "Type": "", "Tafseel": `${filtered.length} customers`, "Amount": "", "Baqi After": Number(filtered.reduce((s, c) => s + (c.total_udhar || 0), 0)) });
      await downloadExcel("Khata", rows);
    } finally { setExporting(false); }
  }

  async function shareWhatsApp(c: Customer) {
    const num = waNumber(c.phone);
    if (!num) return alert("Is customer ka Phone nahi hai");
    const kh = khataRows[c.id] || await getKhataWithBaqaya(c.id);
    const last5 = kh.slice(-5).map((k) => `${k.type === "udhar" ? "Udhar" : "Wusool"} Rs ${k.amount.toLocaleString()} - ${k.note}`).join("\n");
    const msg = `Assalam-o-Alaikum ${c.name} — ${SHOP.name}\n📒 Aapka Khata:\n\n${last5 || "Koi entry nahi"}\n\n*Baqi Udhar: Rs ${(c.total_udhar || 0).toLocaleString()}*\n\nShukriya — ${SHOP.owner} (${SHOP.phone})`;
    try { await openUrl(`https://wa.me/${num}?text=${encodeURIComponent(msg)}`); }
    catch (e) { alert("WhatsApp nahi khula: " + String(e)); }
  }

  async function printCustomer(c: Customer) {
    if (printing) return;
    setPrinting(true);
    const kh = khataRows[c.id] || await getKhataWithBaqaya(c.id);
    const rowsHtml = kh.map((k) => `<tr><td style="border:2px solid #000;padding:3px 4px;">${new Date(k.created_at).toLocaleDateString("en-GB")}</td><td style="border:2px solid #000;padding:3px 4px;">${k.type === "udhar" ? "UDHAR - " : "WUSOOL - "}${k.note || ""}</td><td style="border:2px solid #000;padding:3px 4px;text-align:right;">${Number(k.amount).toFixed(2)}</td><td style="border:2px solid #000;padding:3px 4px;text-align:right;">${Number(k.baqaya_after).toFixed(2)}</td></tr>`).join("");
    const html = `<html><head><meta charset="utf-8"><title>Khata #${c.id}</title><style>@page{size:80mm auto;margin:0}*{margin:0;padding:0;box-sizing:border-box}body{font-family:Arial;width:72mm;margin:0 auto;font-size:13px;font-weight:900}h1{font-size:20px;text-align:center}.center{text-align:center;line-height:1.4;margin-top:3px}table{width:100%;border-collapse:collapse;border:2px solid #000;margin-top:6px}th,td{border:2px solid #000;padding:3px 4px}</style></head><body><h1>${SHOP.name}</h1><p class="center">${SHOP.address}<br/>${SHOP.owner}: ${SHOP.phone} | ${SHOP.phone2}<br/>KHATA SLIP<br/>Customer: ${c.name.toUpperCase()} (#${c.id})<br/>Phone: ${c.phone || "-"}${c.cnic ? `<br/>CNIC: ${c.cnic}` : ""}${c.address ? `<br/>Address: ${c.address}` : ""}<br/>Date: ${new Date().toLocaleDateString("en-GB")}</p><p style="margin-top:6px;font-size:14px">Total Baqaya: Rs ${(c.total_udhar || 0).toFixed(2)}</p><table><tr><th>Date</th><th style="text-align:left">Tafseel</th><th>Amount</th><th>Baqaya</th></tr>${rowsHtml || `<tr><td colspan="4" style="text-align:center">Koi entry nahi</td></tr>`}</table><p style="text-align:center;margin-top:10px">THANK YOU</p></body></html>`;
    const old = document.getElementById("print-frame"); if (old) old.remove();
    const iframe = document.createElement("iframe"); iframe.id = "print-frame"; iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;"; iframe.srcdoc = html; document.body.appendChild(iframe);
    iframe.onload = () => { setTimeout(() => { try { iframe.contentWindow?.focus(); iframe.contentWindow?.print(); } catch {} setTimeout(() => { iframe.remove(); setPrinting(false); }, 1200); }, 400); };
    setTimeout(() => { if (document.getElementById("print-frame")) { iframe.remove(); setPrinting(false); } }, 5000);
  }

  return (
    <div className="p-6 max-w-4xl mx-auto w-full">
      <div className="bg-white rounded-2xl border px-5 py-4 flex justify-between items-center">
        <div><h1 className="font-black">📒 {SHOP.name} - Khata - Lena Hai</h1><p className="text-xs text-slate-500 mt-0.5">{pendingCount} pending • Total {list.length} customers</p></div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="font-black text-blue-500">Rs {totalUdhar.toLocaleString()}</span>
          <button onClick={() => void exportExcel()} disabled={exporting} className="bg-emerald-600 text-white px-4 py-2.5 rounded-xl font-bold text-sm disabled:opacity-50">{exporting ? "⏳ Saving..." : "📥 Excel"}</button>
        </div>
      </div>

      <input className="w-full bg-white border px-4 py-3 rounded-xl mt-3 outline-none text-sm" placeholder="🔍 Search naam / phone / CNIC..." value={search} onChange={(e) => setSearch(e.target.value)} />
      <button onClick={() => setShowNew(!showNew)} className="w-full bg-amber-500 text-white py-3 rounded-xl font-black mt-3 text-sm">{showNew ? "✕ Band Karo" : "➕ Naya Udhar Khata Add Karo"}</button>

      {showNew && (
        <div className="bg-amber-50 border border-amber-200 p-3 rounded-xl mt-2 space-y-2">
          <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="👤 Naam — e.g. Ismail Maiyar" className="w-full bg-white px-3 py-2.5 rounded-lg border outline-none text-sm" />
          <input value={newPhone} onChange={(e) => setNewPhone(e.target.value)} placeholder="📞 Phone" className="w-full bg-white px-3 py-2.5 rounded-lg border outline-none text-sm" />
          <input value={newCnic} onChange={(e) => setNewCnic(e.target.value)} placeholder="🪪 CNIC" className="w-full bg-white px-3 py-2.5 rounded-lg border outline-none text-sm" />
          <input value={newAddress} onChange={(e) => setNewAddress(e.target.value)} placeholder="🏠 Address" className="w-full bg-white px-3 py-2.5 rounded-lg border outline-none text-sm" />
          <label className="block text-xs font-bold text-slate-600">📅 Date — khaali chhoro to aaj ki</label>
          <input type="date" value={newDate} onChange={(e) => setNewDate(e.target.value)} className="w-full bg-white px-3 py-2.5 rounded-lg border outline-none text-sm font-bold" />
          <input type="number" value={newAmount} onChange={(e) => setNewAmount(e.target.value)} placeholder="💰 Kitna Udhar hai? e.g. 50000" className="w-full bg-white px-3 py-2.5 rounded-lg border outline-none text-sm font-black" />
          <input value={newNote} onChange={(e) => setNewNote(e.target.value)} placeholder="📝 Note — e.g. Purana Baqaya" className="w-full bg-white px-3 py-2.5 rounded-lg border outline-none text-sm" />
          <button onClick={() => void doAddNew()} disabled={savingNew} className="w-full bg-slate-900 text-white py-3 rounded-lg font-black text-sm disabled:opacity-50">{savingNew ? "Saving..." : "✅ Save Naya Khata"}</button>
        </div>
      )}

      <div className="space-y-3 mt-3">
        {filtered.map((c) => {
          const kh = khataRows[c.id] || [];
          return (
            <div key={c.id} className="bg-white rounded-2xl border overflow-hidden">
              <div onClick={() => toggleExpand(c)} className="w-full px-5 py-4 flex justify-between items-start text-left cursor-pointer hover:bg-slate-50">
                <div>
                  <p className="font-black text-sm">{c.name} <span className="text-slate-400 text-xs">#{c.id}</span></p>
                  <p className="text-[11px] text-slate-500">{c.phone || "No Phone"}{c.cnic ? ` • CNIC ${c.cnic}` : ""}</p>
                  {c.address && <p className="text-[11px] text-slate-500">🏠 {c.address}</p>}
                  <p className="text-xs mt-1"><span className="text-blue-500 font-bold">Baqi Rs {(c.total_udhar || 0).toLocaleString()}</span></p>
                </div>
                <div className="flex gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
                  <button onClick={() => startCustEdit(c)} className="bg-white border px-3 py-2 rounded-full text-xs font-bold">✏️ Edit</button>
                  {(c.total_udhar || 0) <= 0 ? (<><span className="px-4 py-2 rounded-full text-xs font-bold bg-emerald-100 text-emerald-700">✅ Clear</span><button onClick={() => setPendingDeleteCust(c)} className="bg-blue-50 text-blue-600 border px-3 py-2 rounded-full text-xs font-bold">🗑️ Delete</button></>) : (<span className="px-4 py-2 rounded-full text-xs font-bold bg-blue-600 text-white">Wusool</span>)}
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
                      <div className="flex gap-2"><button onClick={() => setEditingCust(null)} className="flex-1 bg-white border py-2.5 rounded-xl font-bold text-sm">Cancel</button><button onClick={() => void doSaveCustEdit(c.id)} disabled={savingEditCust} className="flex-1 bg-blue-600 text-white py-2.5 rounded-xl font-bold text-sm">{savingEditCust ? "..." : "✅ Save"}</button></div>
                    </div>
                  )}

                  <p className="font-black text-sm">📒 Khata History — {c.name}</p>
                  <div className="space-y-1 mt-2">
                    {kh.map((k) => (
                      <div key={k.id}>
                        <div className={`flex justify-between text-sm rounded-lg px-3 py-2 ${k.type === "udhar" ? "bg-amber-50" : "bg-emerald-50"}`}>
                          <span className="font-bold">{k.type === "udhar" ? "📒 Naam: " : "✅ Jama: "}Rs {k.amount.toLocaleString()} <span className="text-[11px] font-bold text-slate-600">• {k.note}</span>{isBillEntry(k.note) && <span className="block text-[10px] text-slate-500">🔒 Bill / Wapsi wali entry — edit nahi hogi</span>}</span>
                          <span className="text-xs text-slate-500 shrink-0 ml-2 text-right">{fmtDT(k.created_at)}<br /><span className="font-bold text-slate-700">Baqaya: {k.baqaya_after.toLocaleString()}</span>
                            {!isBillEntry(k.note) && (<span className="flex gap-1 mt-1 justify-end"><button onClick={() => startEdit(k)} className="bg-white border px-2 py-0.5 rounded text-[10px] font-bold">✏️</button><button onClick={() => setPendingDeleteEntry(k)} className="bg-white border text-red-600 px-2 py-0.5 rounded text-[10px] font-bold">🗑️</button></span>)}
                          </span>
                        </div>
                        {editingId === k.id && (
                          <div className="flex gap-1 mt-1 bg-white border rounded-lg p-2"><input type="number" value={editAmount} onChange={(e) => setEditAmount(e.target.value)} className="w-24 bg-slate-50 border px-2 py-1.5 rounded text-xs" /><input value={editNote} onChange={(e) => setEditNote(e.target.value)} placeholder="Note" className="flex-1 bg-slate-50 border px-2 py-1.5 rounded text-xs" /><button onClick={() => void doSaveEdit(k.id, c.id)} disabled={savingEdit} className="bg-blue-600 text-white px-3 py-1.5 rounded text-xs font-bold">Save</button><button onClick={() => setEditingId(null)} className="bg-white border px-2 py-1.5 rounded text-xs">Cancel</button></div>
                        )}
                      </div>
                    ))}
                    {kh.length === 0 && <p className="text-slate-400 text-sm">Koi entry nahi</p>}
                  </div>

                  <div className="mt-3">
                    {moreCust === c.id ? (
                      <div className="bg-amber-50 border rounded-xl p-2 space-y-2">
                        <p className="font-black text-sm">➕ {c.name} ko Aur Udhar</p>
                        <input type="number" value={moreAmount} onChange={(e) => setMoreAmount(e.target.value)} placeholder="Kitna? e.g. 50000" className="w-full bg-white border px-3 py-2.5 rounded-xl text-sm font-black" />
                        <input value={moreNote} onChange={(e) => setMoreNote(e.target.value)} placeholder="Note — e.g. Tambaku diya" className="w-full bg-white border px-3 py-2.5 rounded-xl text-sm" />
                        <input type="date" value={moreDate} onChange={(e) => setMoreDate(e.target.value)} className="w-full bg-white border px-3 py-2.5 rounded-xl text-sm" />
                        <div className="flex gap-2"><button onClick={() => setMoreCust(null)} className="flex-1 bg-white border py-2.5 rounded-xl font-bold text-sm">Cancel</button><button onClick={() => void doMoreUdhar(c)} disabled={savingMore} className="flex-1 bg-amber-500 text-white py-2.5 rounded-xl font-bold text-sm">{savingMore ? "..." : "✅ Save"}</button></div>
                      </div>
                    ) : (
                      <button onClick={() => { setMoreCust(c.id); setMoreAmount(""); setMoreNote(""); setMoreDate(""); }} className="w-full bg-amber-500 text-white py-2.5 rounded-xl font-black text-sm">➕ Aur Udhar Add Karo</button>
                    )}
                  </div>

                  <div className="bg-blue-50 border border-blue-100 rounded-xl p-3 mt-3">
                    <p className="font-black text-sm">💵 Wusool — Paisa Aaya</p>
                    <div className="flex gap-2 mt-2">
                      <input className="flex-1 bg-white border px-3 py-2.5 rounded-xl text-sm font-bold" placeholder="Wusool Amount — e.g. 500000" type="number" value={pay[c.id] || ""} onChange={(e) => setPay((p) => ({ ...p, [c.id]: e.target.value }))} />
                      <button onClick={() => void doWusool(c)} disabled={paying === c.id} className="bg-blue-600 text-white px-5 py-2.5 rounded-xl font-bold text-sm disabled:opacity-50">{paying === c.id ? "Saving..." : "Wusool"}</button>
                    </div>
                    <input className="w-full bg-white border px-3 py-2.5 rounded-xl mt-2 text-sm" placeholder="Wusool Reason — e.g. Cash diya / Bank Transfer" value={payNote[c.id] || ""} onChange={(e) => setPayNote((p) => ({ ...p, [c.id]: e.target.value }))} />
                    <div className="flex gap-2 mt-2 flex-wrap">
                      {["Cash", "Bank Transfer", "JazzCash", "Easypaisa", "Cheque"].map((r) => (
                        <button key={r} onClick={() => setPayNote((p) => ({ ...p, [c.id]: r }))} className={`px-3 py-1.5 rounded-full text-xs font-bold ${(payNote[c.id] || "") === r ? "bg-slate-900 text-white" : "bg-white border"}`}>{r}</button>
                      ))}
                    </div>
                    <div className="flex gap-2 mt-3">
                      <button onClick={() => void printCustomer(c)} disabled={printing} className="flex-1 bg-slate-100 py-2.5 rounded-xl font-bold text-sm">🖨️ Print</button>
                      <button onClick={() => void shareWhatsApp(c)} disabled={!waNumber(c.phone)} className="flex-1 bg-emerald-600 text-white py-2.5 rounded-xl font-bold text-sm disabled:opacity-50">💬 WhatsApp</button>
                    </div>
                  </div>
                  <div className="flex justify-between text-sm mt-3"><span className="font-bold">Baqi: Rs {(c.total_udhar || 0).toLocaleString()}</span></div>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {filtered.length === 0 && (<div className="bg-white rounded-2xl border p-10 text-center mt-3"><p className="text-4xl">📒</p><p className="font-bold mt-2">Koi Khata nahi mila</p><p className="text-slate-500 text-sm">Naya Khata upar se add karo, ya Bill Page se Bill banao — Khata auto ban jayega.</p></div>)}

      {pendingDeleteEntry && (<div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50"><div className="bg-white rounded-2xl p-6 max-w-sm w-full mx-4"><p className="font-black text-center text-lg">Entry delete karni hai?</p><p className="text-slate-500 text-sm text-center mt-1">Rs {pendingDeleteEntry.amount} • {pendingDeleteEntry.note}</p><div className="flex gap-2 mt-4"><button onClick={() => setPendingDeleteEntry(null)} className="flex-1 bg-slate-100 py-3 rounded-xl font-bold">Cancel</button><button onClick={() => void doDeleteEntry(pendingDeleteEntry)} className="flex-1 bg-red-600 text-white py-3 rounded-xl font-bold">🗑️ Delete</button></div></div></div>)}
      {pendingDeleteCust && (<div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50"><div className="bg-white rounded-2xl p-6 max-w-sm w-full mx-4"><p className="font-black text-center text-lg">{pendingDeleteCust.name} ka Khata DELETE?</p><p className="text-slate-500 text-sm text-center mt-1">Customer + Khata delete hoga. Pakka?</p><div className="flex gap-2 mt-4"><button onClick={() => setPendingDeleteCust(null)} className="flex-1 bg-slate-100 py-3 rounded-xl font-bold">Cancel</button><button onClick={() => void doDeleteCustomer(pendingDeleteCust)} className="flex-1 bg-red-600 text-white py-3 rounded-xl font-bold">🗑️ Delete</button></div></div></div>)}
    </div>
  );
}