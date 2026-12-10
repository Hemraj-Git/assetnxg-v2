module.exports = (p) => ({
  title: "Payments: ask for several at once",
  h: 1180,
  nav: "Payments",
  badge: 7,
  crumb: 'Payments › To request',
  initials: "RP",
  user: "R. Pillai",
  role: "Procurement Manager",
  body: `    <div style="padding: 24px 28px 48px; display: flex; flex-direction: column; gap: 16px; max-width: 1320px; box-sizing: border-box; width: 100%">
      <div><h1 style="margin: 0; font-size: 24px; line-height: 32px; font-weight: 600">Payments</h1><div style="color: #475569; font-size: 13.5px">Tick the parts that are due and ask for their approval together. Each still goes to the Dean, then the Director, on its own.</div></div>
      <nav aria-label="Views" style="display: flex; flex-wrap: wrap; gap: 4px; border-bottom: 1px solid #DCE1E8">
        <sc-for list="{{ views }}" as="v" hint-placeholder-count="5">
          <a href="#" style="padding: 8px 12px; font-size: 13.5px; text-decoration: none; color: {{ v.ink }}; font-weight: {{ v.w }}; border-bottom: 2px solid {{ v.line }}; margin-bottom: -1px">{{ v.label }} <span style="color: #5F6B7E; font-weight: 400">{{ v.n }}</span></a>
        </sc-for>
      </nav>
      <div style="display: flex; flex-wrap: wrap; gap: 12px; align-items: center; background: #EAF0FE; border: 1px solid #C7D6FB; border-radius: 8px; padding: 10px 14px">
        <span style="font-weight: 600; color: #1E3A8A">3 selected · ₹1,79,972.00</span>
        <a href="#" style="font-size: 13px">Clear</a>
        <button class="btn btn-p" style="margin-left: auto">Ask for approval of 3…</button>
      </div>
      <section class="card" style="overflow: hidden">
        <div style="overflow-x: auto">
          <table style="width: 100%; border-collapse: collapse; font-size: 13.5px; min-width: 980px">
            <thead><tr style="text-align: left; color: #5F6B7E; font-size: 12px; background: #F6F7F9"><th style="padding: 9px 16px; width: 36px"><input type="checkbox" aria-label="Select all"></th><th style="padding: 9px 8px">Vendor and order</th><th style="padding: 9px 8px">Part</th><th style="padding: 9px 8px">Due</th><th style="padding: 9px 8px; text-align: right">Amount</th><th style="padding: 9px 16px">For</th></tr></thead>
            <tbody>
              <sc-for list="{{ rows }}" as="r" hint-placeholder-count="4">
                <tr style="border-top: 1px solid #E6EAF0; background: {{ r.bg }}">
                  <td style="padding: 10px 16px"><input type="checkbox" aria-label="Select {{ r.po }}" checked="{{ r.on }}"></td>
                  <td style="padding: 10px 8px"><div style="font-weight: 500">{{ r.vendor }}</div><div class="mono" style="font-size: 12px; color: #5F6B7E">{{ r.po }}</div></td>
                  <td style="padding: 10px 8px">{{ r.part }}</td>
                  <td style="padding: 10px 8px; color: #475569">{{ r.due }}</td>
                  <td class="mono" style="padding: 10px 8px; text-align: right">{{ r.amt }}</td>
                  <td style="padding: 10px 16px; color: #475569">{{ r.what }}</td>
                </tr>
              </sc-for>
            </tbody>
          </table>
        </div>
      </section>

      <section class="card" style="border: 1.5px solid #1D4ED8; overflow: hidden">
        <div style="background: #EAF0FE; padding: 10px 18px; font-weight: 600; color: #1E3A8A">Ask for approval of 3 payments</div>
        <div style="padding: 14px 18px; display: flex; flex-direction: column; gap: 10px">
          <div style="display: grid; grid-template-columns: minmax(0, 2fr) 140px 180px 140px; gap: 10px; font-size: 12px; color: #5F6B7E"><span>Payment</span><span style="text-align: right">Amount (full part)</span><span>Invoice or proforma no. <span style="font-style: italic">optional</span></span><span>Invoice date</span></div>
          <sc-for list="{{ picked }}" as="k" hint-placeholder-count="3">
            <div style="display: grid; grid-template-columns: minmax(0, 2fr) 140px 180px 140px; gap: 10px; align-items: center; border-top: 1px solid #EEF1F5; padding-top: 8px">
              <span><b style="font-weight: 500">{{ k.vendor }}</b> <span class="mono" style="font-size: 12px; color: #5F6B7E">{{ k.po }}</span><br><span style="font-size: 12.5px; color: #475569">{{ k.part }}</span></span>
              <span class="mono" style="text-align: right">{{ k.amt }}</span>
              <input class="fld" aria-label="Invoice number" value="{{ k.inv }}">
              <input class="fld" aria-label="Invoice date" value="{{ k.date }}">
            </div>
          </sc-for>
          <label style="display: flex; flex-direction: column; gap: 5px; margin-top: 4px"><span style="font-size: 13px; font-weight: 500">Remarks for all <span style="font-weight: 400; color: #5F6B7E">(optional)</span></span><input class="fld" value="Goods received and checked; invoices attached on each order."></label>
          <div style="display: flex; flex-wrap: wrap; gap: 12px; align-items: center; border-top: 1px solid #EEF1F5; padding-top: 12px">
            <span style="flex: 1 1 420px; font-size: 12.5px; color: #475569">Each becomes its own payment request (PAY-…), approved by the Dean, then the Director, and paid by Accounts. To ask for less than a full part, or attach a file, ask for it on its own from the purchase file.</span>
            <button class="btn">Cancel</button>
            <button class="btn btn-p">Ask for approval of 3</button>
          </div>
        </div>
      </section>
      <div class="lbl" style="letter-spacing: .05em">AFTER SENDING, IF ONE COULDN'T GO</div>
      <div style="display: flex; gap: 10px; align-items: flex-start; background: #fff; border: 1px solid #DCE1E8; border-radius: 8px; padding: 10px 14px; font-size: 13px; box-shadow: 0 4px 12px rgba(15,23,42,.08); max-width: 560px">
        ${p.check("#15803D", 16)}<span><b style="font-weight: 600">2 sent for approval.</b> 1 couldn't be: PO-2026-0012 (full payment) was asked for by someone else a moment ago. Nothing else changed.</span>
      </div>
    </div>`,
  vals: `    const tab = (label, n, on) => ({ label, n, ink: on ? '#1D4ED8' : '#334155', w: on ? '600' : '400', line: on ? '#1D4ED8' : 'transparent' });
    const R = [
      { vendor: 'Coolserve Engineers', po: 'PO-2026-0009', part: 'Part 2 · 70% within 30 days of receipt', due: 'since 18-12 · by 17-01', amt: '₹99,932.00', what: 'Split ACs, Marine Engineering', on: true, inv: 'CS/2291', date: '18-12-2026' },
      { vendor: 'Fuel Point Agencies', po: 'PO-2026-0011', part: 'Full payment after receipt, within 15 days', due: 'since 20-12 · by 04-01', amt: '₹55,260.00', what: 'Diesel 600 L, Estate', on: true, inv: 'FPA/1187', date: '20-12-2026' },
      { vendor: 'Office Mart, Kochi', po: 'PO-2026-0012', part: 'Full payment after receipt', due: 'since 21-12', amt: '₹24,780.00', what: 'Toner cartridges, Administration', on: true, inv: '', date: '' },
      { vendor: 'Seaway Marine Electronics', po: 'PO-2026-0010', part: 'Part 1 · 30% in advance', due: 'since 15-12', amt: '₹35,400.00', what: 'GMDSS trainer servicing, Navigation', on: false, inv: '', date: '' }
    ].map((x) => ({ ...x, bg: x.on ? '#F3F6FE' : '#FFFFFF' }));
    return {
      views: [tab('To request', '4', true), tab('Waiting for approval', '2', false), tab('To pay', '2', false), tab('Paid', '41', false), tab('All', '49', false)],
      rows: R,
      picked: R.filter((x) => x.on)
    };`,
});
