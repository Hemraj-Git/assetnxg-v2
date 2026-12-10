module.exports = ({ back }) => ({
  title: "Phone: approve a payment",
  header: back("PhoneHome.dc.html", "PAY-2026-0014 · PO-2026-0007", "Payment to Kerala Furnishers"),
  body: `    <section class="card" style="border: 1.5px solid #1D4ED8; overflow: hidden">
      <div style="background: #EAF0FE; padding: 9px 12px; font-weight: 600; color: #1E3A8A">Your turn: approve this payment</div>
      <div style="padding: 12px; display: flex; flex-direction: column; gap: 10px">
        <div style="display: flex; gap: 12px"><div style="flex: 1"><div class="lbl">Amount</div><div style="font-weight: 600; font-size: 18px; line-height: 26px">₹31,860.00</div><div style="font-size: 12px; color: #475569">Part 1 · 50% on delivery</div></div><div style="flex: 1"><div class="lbl">Order total</div><div>₹63,720.00</div><div style="font-size: 12px; color: #475569">Nothing paid yet</div></div></div>
        <div><div class="lbl">Is it due?</div><div style="font-size: 13.5px">Delivered 14-12-2026 (18 of 30 stools; the rest by 28-12)</div></div>
        <div><div class="lbl">Invoice</div><div style="font-size: 13.5px">KF/INV/702 · 14-12-2026 · <a href="#">open</a></div></div>
        <div><div class="lbl">Asked for by R. Pillai, 16-12-2026</div><div style="font-size: 13.5px; color: #334155">“As per the PO, half on the first delivery.”</div></div>
      </div>
    </section>
    <section class="card" style="padding: 10px 12px; display: flex; flex-direction: column; gap: 6px; font-size: 13px">
      <div style="font-weight: 600">Approvals</div>
      <div style="display: flex; gap: 8px"><span style="color: #15803D; font-weight: 600">✓</span><span style="flex: 1">Asked for · R. Pillai</span><span style="color: #5F6B7E">16-12</span></div>
      <div style="display: flex; gap: 8px"><span style="color: #1D4ED8; font-weight: 600">●</span><span style="flex: 1">Dean · you</span><span style="color: #5F6B7E">now</span></div>
      <div style="display: flex; gap: 8px; color: #5F6B7E"><span>○</span><span style="flex: 1">Director, then Accounts pays</span></div>
    </section>
    <label style="display: flex; flex-direction: column; gap: 5px"><span style="font-size: 13px; font-weight: 500">Remarks <span style="color: #5F6B7E; font-weight: 400">(needed to send back or reject)</span></span><textarea rows="2" class="fld"></textarea></label>`,
  footer: `  <div style="background: #fff; border-top: 1px solid #DCE1E8; padding: 10px 12px 14px; display: flex; flex-direction: column; gap: 8px">
    <button class="pb" style="background: #1D4ED8; border-color: #1D4ED8; color: #fff; flex: none; width: 100%">Approve</button>
    <div style="display: flex; gap: 8px"><button class="pb">Send back</button><button class="pb" style="color: #B91C1C; border-color: #DCE1E8">Reject</button></div>
  </div>`,
});
