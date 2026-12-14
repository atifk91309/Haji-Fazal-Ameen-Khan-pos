"use client";
import { useEffect, useState } from "react";
import { SHOP, saveTobaccoBill, getBills, getNextBillNo, EMPTY_EXPENSES, totalKharcha, type TobaccoBill, type BillExpenses } from "@/lib/db";
import { openUrl } from "@tauri-apps/plugin-opener";

type Line = { zameendar_name: string; bora: string; wazan: string; dar: string };
const EMPTY_LINE: Line = { zameendar_name: "", bora: "", wazan: "", dar: "" };

function waNumber(phone?: string): string {
  let p = (phone || "").replace(/\D/g, "");
  if (!p) return "";
  if (p.startsWith("0")) p = "92" + p.slice(1);
  return p;
}

export default function BillsPage() {
  const [billTo, setBillTo] = useState("");
  const [phone, setPhone] = useState("");
  const [lines, setLines] = useState<Line[]>([{ ...EMPTY_LINE }]);
  const [expenses, setExpenses] = useState<BillExpenses>({ ...EMPTY_EXPENSES });
  const [paymentType, setPaymentType] = useState<"cash" | "udhar" | "advance">("cash");
  const [cash, setCash] = useState("");
  const [saving, setSaving] = useState(false);
  const [nextBillNo, setNextBillNo] = useState(1);
  const [recent, setRecent] = useState<TobaccoBill[]>([]);
  const [savedBill, setSavedBill] = useState<TobaccoBill | null>(null);
  const [printing, setPrinting] = useState(false);

  async function load() {
    setNextBillNo(await getNextBillNo());
    setRecent(await getBills(20));
  }
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); }, []);

  // ✅ Live hisaab
  const linesWithRaqam = lines.map((l) => ({ ...l, raqam: (Number(l.wazan || 0) || 0) * (Number(l.dar || 0) || 0) }));
  const totalRaqam = linesWithRaqam.reduce((s, l) => s + l.raqam, 0);
  const kharcha = totalKharcha(expenses);
  const grandTotal = Math.max(0, totalRaqam - kharcha);
  const cashVal = Math.max(0, Math.min(Number(cash || 0) || 0, grandTotal));
  const baqi = Math.max(0, grandTotal - cashVal);
  const totalBora = lines.reduce((s, l) => s + (Number(l.bora || 0) || 0), 0);
  const totalWazan = lines.reduce((s, l) => s + (Number(l.wazan || 0) || 0), 0);

  function setLine(i: number, key: keyof Line, v: string) {
    setLines((prev) => prev.map((l, idx) => (idx === i ? { ...l, [key]: v } : l)));
  }
  function addLine() { setLines((p) => [...p, { ...EMPTY_LINE }]); }
  function removeLine(i: number) { if (lines.length <= 1) return; setLines((p) => p.filter((_, idx) => idx !== i)); }
  function setExp(key: keyof BillExpenses, v: string) {
    setExpenses((p) => ({ ...p, [key]: v === "" ? 0 : Number(v) || 0 }));
  }

  async function saveBill() {
    if (saving) return;
    if (!billTo.trim()) return alert("Bill To naam likho — kisko bill banana hai?");
    // ✅ FIX — Zameendar Naam ab zaroori NAHI — sirf Wazan / Dar zaroori hai
    if (lines.some((l) => !(Number(l.wazan) > 0))) return alert("Har line me Wazan likho");
    if (lines.some((l) => !(Number(l.dar) > 0))) return alert("Har line me Dar (Rate) likho");
    if (paymentType === "cash" && cashVal < grandTotal) return alert("Cash wale bill me poora paisa likho, warna Udhar / Advance select karo");
    if (paymentType === "udhar" && cashVal >= grandTotal && grandTotal > 0) return alert("Advance Total ke barabar hai — Cash select karo");
    if (!confirm(`Bill #${nextBillNo} save karna hai?\nGrand Total: Rs ${grandTotal.toLocaleString()}\nCash: Rs ${cashVal.toLocaleString()}\nBaqi: Rs ${baqi.toLocaleString()}`)) return;
    setSaving(true);
    try {
      const id = await saveTobaccoBill({
        bill_to: billTo, phone,
        // ✅ FIX — Naam khali ho to Bill To wala naam jayega, dono khali hon to "-"
        items: lines.map((l) => ({ zameendar_name: l.zameendar_name.trim() || billTo.trim() || "-", bora: Number(l.bora || 0) || 0, wazan: Number(l.wazan) || 0, dar: Number(l.dar) || 0 })),
        expenses, cash: cashVal, payment_type: paymentType,
      });
      // Saved bill print ke liye
      const fresh = await getBills(5);
      setSavedBill(fresh.find((b) => b.id === id) || null);
      setBillTo(""); setPhone(""); setLines([{ ...EMPTY_LINE }]); setExpenses({ ...EMPTY_EXPENSES }); setCash(""); setPaymentType("cash");
      void load();
      alert(`✅ Bill #${nextBillNo} save ho gaya`);
    } catch (e) { alert("Fail: " + String(e)); }
    finally { setSaving(false); }
  }

  // ✅ 80mm Print - TABLE BOLD + STRONG
async function printBill(b: TobaccoBill) {
  if (printing) return;
  setPrinting(true);
  const itemsHtml = `
<table style="width:100%;border-collapse:collapse;border:2.5px solid #000;margin:6px 0;">
  <tr>
    <th style="border:2.5px solid #000;padding:5px 3px;text-align:left;font-size:12px;font-weight:900;color:#000;background:#fff;">Zameendar</th>
    <th style="border:2.5px solid #000;padding:5px 3px;font-size:12px;font-weight:900;color:#000;">Bora</th>
    <th style="border:2.5px solid #000;padding:5px 3px;font-size:12px;font-weight:900;color:#000;">KG</th>
    <th style="border:2.5px solid #000;padding:5px 3px;font-size:12px;font-weight:900;color:#000;">Rate</th>
    <th style="border:2.5px solid #000;padding:5px 3px;text-align:right;font-size:12px;font-weight:900;color:#000;">Amount</th>
  </tr>
  ${(b.items || []).map((it) => `
  <tr>
    <td style="border:2.5px solid #000;padding:5px 3px;font-size:12px;font-weight:900;color:#000;">${it.zameendar_name}</td>
    <td style="border:2.5px solid #000;padding:5px 3px;text-align:center;font-size:12px;font-weight:900;color:#000;">${it.bora}</td>
    <td style="border:2.5px solid #000;padding:5px 3px;text-align:center;font-size:12px;font-weight:900;color:#000;">${it.wazan}</td>
    <td style="border:2.5px solid #000;padding:5px 3px;text-align:right;font-size:12px;font-weight:900;color:#000;">${Number(it.dar).toLocaleString()}</td>
    <td style="border:2.5px solid #000;padding:5px 3px;text-align:right;font-size:12px;font-weight:900;color:#000;">${Number(it.raqam).toLocaleString()}</td>
  </tr>`).join("")}
</table>`;
  const exp = b.expenses;
  const expRows: [string, number][] = [["Bardana", exp?.bardana || 0], ["Weighing (Tulai)", exp?.tulai || 0], ["Tractor", exp?.tractor || 0], ["Market Fee", exp?.market_fee || 0], ["Misc", exp?.mutafarriq || 0], ["Piyai", exp?.piyai || 0], ["Commission", exp?.commission || 0], ["Sutli Rasi", exp?.sutli_rasi || 0]];
  const expHtml = expRows.filter(([, v]) => v > 0).map(([k, v]) => `<div style="display:flex;justify-content:space-between;font-weight:900;color:#000;"><span>${k}</span><span>${Number(v).toLocaleString()}</span></div>`).join("");
  const html = `<html><head><meta charset="utf-8"><title>Bill #${b.bill_no}</title><style>@page{size:80mm auto;margin:0}*{margin:0;padding:0;box-sizing:border-box}body{font-family:Arial;width:72mm;margin:0 auto;font-size:12px;font-weight:900;color:#000}b{font-weight:900}</style></head><body><div style="text-align:center;font-weight:900;font-size:16px;color:#000;">${SHOP.name}<br/><span style="font-weight:700;font-size:11px">${SHOP.address}<br/>${SHOP.owner}<br/>${SHOP.phone} | ${SHOP.phone2}</span></div><hr style="border:2px solid #000;"/><div style="display:flex;justify-content:space-between;font-weight:900;"><span>Bill No: ${b.bill_no}</span><span>${new Date(b.created_at).toLocaleDateString("en-GB")}</span></div><div style="font-weight:900;">Bill To: ${b.bill_to}</div>${itemsHtml}<div style="display:flex;justify-content:space-between;font-weight:900;"><b>Total Amount</b><b>${Number(b.total_raqam).toLocaleString()}</b></div>${expHtml}<div style="display:flex;justify-content:space-between;font-weight:900;"><span>Total Kharcha</span><span>${Number(b.total_kharcha).toLocaleString()}</span></div><div style="display:flex;justify-content:space-between;font-size:15px;font-weight:900;"><b>Grand Total</b><b>${Number(b.grand_total).toLocaleString()}</b></div><hr style="border:2px solid #000;"/><div style="display:flex;justify-content:space-between;font-weight:900;"><span>Cash / Advance</span><span>${Number(b.cash).toLocaleString()}</span></div><div style="display:flex;justify-content:space-between;font-weight:900;"><b>Baqi Udhar</b><b>${Number(b.baqi).toLocaleString()}</b></div><hr style="border:2px solid #000;"/><div style="display:flex;justify-content:space-between;font-size:11px;font-weight:900;"><span>Sign Vyapari</span><span>Sign Commission Agent</span></div></body></html>`;
  const old = document.getElementById("print-frame"); if (old) old.remove();
  const iframe = document.createElement("iframe"); iframe.id = "print-frame"; iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;"; iframe.srcdoc = html; document.body.appendChild(iframe);
  iframe.onload = () => { setTimeout(() => { try { iframe.contentWindow?.focus(); iframe.contentWindow?.print(); } catch {} setTimeout(() => { iframe.remove(); setPrinting(false); }, 1200); }, 400); };
  setTimeout(() => { if (document.getElementById("print-frame")) { iframe.remove(); setPrinting(false); } }, 5000);
}

  async function shareWhatsApp(b: TobaccoBill) {
    const num = waNumber(phone);
    if (!num) return alert("Phone nahi hai — Bill To wale ka phone upar likho");
    const msg = `Assalam-o-Alaikum ${b.bill_to} — ${SHOP.name}\n🧾 Bill #${b.bill_no}\nTotal: Rs ${Number(b.grand_total).toLocaleString()}\nCash: Rs ${Number(b.cash).toLocaleString()}\nBaqi: Rs ${Number(b.baqi).toLocaleString()}\n\nShukriya — ${SHOP.owner} (${SHOP.phone})`;
    try { await openUrl(`https://wa.me/${num}?text=${encodeURIComponent(msg)}`); }
    catch (e) { alert("WhatsApp nahi khula: " + String(e)); }
  }

  const input = "bg-slate-50 border px-3 py-2.5 rounded-xl outline-none focus:ring-2 focus:ring-blue-500 w-full text-sm";
  const expInput = "bg-white border px-3 py-2 rounded-lg outline-none w-full text-sm font-bold";

  return (
    <div className="p-4 flex gap-4">
      {/* LEFT - Naya Bill */}
      <div className="flex-1">
        <div className="flex justify-between items-center mb-3">
          <h2 className="text-xl font-black">🧾 {SHOP.name} - Naya Bill</h2>
          <span className="bg-slate-900 text-white px-3 py-1.5 rounded-full text-xs font-bold">Bill # {nextBillNo} • 80mm</span>
        </div>
        <p className="text-xs text-slate-500 mb-3">📍 {SHOP.address} — {SHOP.owner} — {SHOP.phone} | {SHOP.phone2}</p>

        {/* Bill To */}
        <div className="bg-white p-4 rounded-2xl border mb-3">
          <div className="grid grid-cols-2 gap-3">
            <input className={input} placeholder="👤 Bill To * — e.g. Ismail Maiyar" value={billTo} onChange={(e) => setBillTo(e.target.value)} />
            <input className={input} placeholder="📞 Phone (optional)" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
        </div>

        {/* Lines */}
        <div className="bg-white p-4 rounded-2xl border">
          <div className="flex justify-between items-center mb-2"><h3 className="font-black">Zameendar Lines</h3><button onClick={addLine} className="bg-blue-600 text-white px-4 py-2 rounded-xl text-sm font-bold">+ Line Add Karo</button></div>
          <div className="grid grid-cols-12 gap-2 text-xs font-bold text-slate-500 px-1 mb-1">
            <span className="col-span-4">Zameendar Naam (optional)</span><span className="col-span-2">Bora</span><span className="col-span-2">Wazan (KG) *</span><span className="col-span-2">Dar (Rate) *</span><span className="col-span-1 text-right">Raqam</span><span className="col-span-1"></span>
          </div>
          {linesWithRaqam.map((l, i) => (
            <div key={i} className="grid grid-cols-12 gap-2 mb-2 items-center">
              <input className={`${input} col-span-4`} placeholder="Zameendar naam (optional)" value={l.zameendar_name} onChange={(e) => setLine(i, "zameendar_name", e.target.value)} />
              <input className={`${input} col-span-2`} placeholder="Bora" type="number" value={l.bora} onChange={(e) => setLine(i, "bora", e.target.value)} />
              <input className={`${input} col-span-2 bg-amber-50 font-bold`} placeholder="Wazan KG" type="number" value={l.wazan} onChange={(e) => setLine(i, "wazan", e.target.value)} />
              <input className={`${input} col-span-2 bg-amber-50 font-bold`} placeholder="Dar" type="number" value={l.dar} onChange={(e) => setLine(i, "dar", e.target.value)} />
              <span className="col-span-1 text-right font-black text-sm">{l.raqam.toLocaleString()}</span>
              <button onClick={() => removeLine(i)} className="col-span-1 text-red-500 font-black">✕</button>
            </div>
          ))}
          <p className="text-xs text-slate-500 mt-1">Total Bora: <b>{totalBora}</b> • Total Wazan: <b>{totalWazan} KG</b> • Total Raqam: <b>Rs {totalRaqam.toLocaleString()}</b></p>
        </div>

        {/* Kharcha */}
        <div className="bg-white p-4 rounded-2xl border mt-3">
          <h3 className="font-black mb-3">Kharcha — jo katna hai</h3>
          <div className="grid grid-cols-4 gap-3">
            <label className="text-xs font-bold">Bardana<input className={expInput} type="number" value={expenses.bardana || ""} onChange={(e) => setExp("bardana", e.target.value)} /></label>
            <label className="text-xs font-bold">Weighing (Tulai)<input className={expInput} type="number" value={expenses.tulai || ""} onChange={(e) => setExp("tulai", e.target.value)} /></label>
            <label className="text-xs font-bold">Tractor<input className={expInput} type="number" value={expenses.tractor || ""} onChange={(e) => setExp("tractor", e.target.value)} /></label>
            <label className="text-xs font-bold">Market Fee<input className={expInput} type="number" value={expenses.market_fee || ""} onChange={(e) => setExp("market_fee", e.target.value)} /></label>
            <label className="text-xs font-bold">Misc (Mutafarriq)<input className={expInput} type="number" value={expenses.mutafarriq || ""} onChange={(e) => setExp("mutafarriq", e.target.value)} /></label>
            <label className="text-xs font-bold">Piyai<input className={expInput} type="number" value={expenses.piyai || ""} onChange={(e) => setExp("piyai", e.target.value)} /></label>
            <label className="text-xs font-bold">Commission<input className={expInput} type="number" value={expenses.commission || ""} onChange={(e) => setExp("commission", e.target.value)} /></label>
            <label className="text-xs font-bold">Sutli Rasi<input className={expInput} type="number" value={expenses.sutli_rasi || ""} onChange={(e) => setExp("sutli_rasi", e.target.value)} /></label>
          </div>
          <p className="text-sm font-bold mt-3">Total Kharcha: Rs {kharcha.toLocaleString()}</p>
        </div>

        {/* Payment */}
        <div className="bg-white p-4 rounded-2xl border mt-3">
          <div className="flex gap-2 mb-3">
            {(["cash", "udhar", "advance"] as const).map((t) => (
              <button key={t} onClick={() => setPaymentType(t)} className={`flex-1 py-2.5 rounded-xl font-bold text-sm ${paymentType === t ? "bg-slate-900 text-white" : "bg-slate-100"}`}>{t === "cash" ? "💵 Cash" : t === "udhar" ? "📒 Udhar" : "💰 Advance"}</button>
            ))}
          </div>
          {paymentType !== "cash" ? (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3">
              <p className="font-black text-sm">💵 Cash / Advance — Abhi Mila</p>
              <input className="w-full bg-white border px-3 py-2.5 rounded-xl text-sm font-black mt-2" placeholder="Advance — e.g. 100000 (khaali = 0)" type="number" value={cash} onChange={(e) => setCash(e.target.value)} />
            </div>
          ) : (
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3">
              <p className="font-black text-sm">💵 Cash — Poora Paisa</p>
              <input className="w-full bg-white border px-3 py-2.5 rounded-xl text-sm font-black mt-2" placeholder={`Cash — Rs ${grandTotal.toLocaleString()}`} type="number" value={cash} onChange={(e) => setCash(e.target.value)} />
            </div>
          )}
          <div className="mt-3 space-y-1 text-sm">
            <div className="flex justify-between"><span>Total Raqam</span><b>Rs {totalRaqam.toLocaleString()}</b></div>
            <div className="flex justify-between"><span>Total Kharcha</span><b>Rs {kharcha.toLocaleString()}</b></div>
            <div className="flex justify-between text-base"><span>Grand Total</span><b>Rs {grandTotal.toLocaleString()}</b></div>
            <div className="flex justify-between"><span>Cash / Advance</span><b className="text-emerald-600">Rs {cashVal.toLocaleString()}</b></div>
            <div className="flex justify-between"><span>Baqi Udhar</span><b className="text-red-600">Rs {baqi.toLocaleString()}</b></div>
          </div>
          <button onClick={() => void saveBill()} disabled={saving} className="w-full bg-blue-600 text-white py-3.5 rounded-xl font-black mt-3 disabled:opacity-50">{saving ? "Saving..." : `✅ Save Bill #${nextBillNo} — Grand Rs ${grandTotal.toLocaleString()} • Baqi Rs ${baqi.toLocaleString()}`}</button>
        </div>
      </div>

      {/* RIGHT - Recent + Saved */}
      <div className="w-80 shrink-0 space-y-3">
        {savedBill && (
          <div className="bg-emerald-50 border border-emerald-200 p-4 rounded-2xl">
            <p className="font-black">✅ Bill #{savedBill.bill_no} Save Ho Gaya</p>
            <p className="text-sm mt-1">Bill To: {savedBill.bill_to}<br />Grand: Rs {Number(savedBill.grand_total).toLocaleString()} • Baqi: Rs {Number(savedBill.baqi).toLocaleString()}</p>
            <div className="flex gap-2 mt-3">
              <button onClick={() => void printBill(savedBill)} disabled={printing} className="flex-1 bg-slate-900 text-white py-2.5 rounded-xl font-bold text-sm">🖨️ Print</button>
              <button onClick={() => void shareWhatsApp(savedBill)} className="flex-1 bg-emerald-600 text-white py-2.5 rounded-xl font-bold text-sm">💬 WhatsApp</button>
            </div>
            <button onClick={() => setSavedBill(null)} className="w-full bg-white border py-2 rounded-xl text-sm font-bold mt-2">Band Karo</button>
          </div>
        )}
        <div className="bg-white p-4 rounded-2xl border">
          <h3 className="font-black mb-2">Recent Bills</h3>
          <div className="space-y-2 max-h-150 overflow-y-auto">
            {recent.map((b) => (
              <div key={b.id} className="border rounded-xl p-2">
                <div className="flex justify-between"><b className="text-sm">Bill #{b.bill_no} — {b.bill_to}</b><b className="text-sm">Rs {Number(b.grand_total).toLocaleString()}</b></div>
                <p className="text-xs text-slate-500">{new Date(b.created_at).toLocaleDateString("en-GB")} • {b.payment_type} • Cash Rs {Number(b.cash).toLocaleString()} • Baqi Rs {Number(b.baqi).toLocaleString()}</p>
                <button onClick={() => void printBill(b)} className="w-full bg-slate-100 py-1.5 rounded-lg text-xs font-bold mt-1">🖨️ Print</button>
              </div>
            ))}
            {recent.length === 0 && <p className="text-slate-400 text-sm text-center py-4">Abhi koi bill nahi</p>}
          </div>
        </div>
      </div>
    </div>
  );
}