module.exports = (p) => ({
  title: "Purchase file: the Manager asks for a payment",
  h: 1400,
  nav: "Payments",
  badge: 7,
  crumb: '<a href="PaymentsList.dc.html">Payments</a> › <span class="mono" style="color: #0F172A">PO-2026-0009</span> · to request',
  initials: "RP",
  user: "R. Pillai",
  role: "Procurement Manager",
  body: `    <div style="padding: 24px 28px 48px; display: flex; flex-direction: column; gap: 18px; max-width: 1320px; box-sizing: border-box; width: 100%">
      <div style="display: flex; flex-direction: column; gap: 6px">
        <div style="display: flex; flex-wrap: wrap; gap: 8px; align-items: center"><span class="mono" style="font-size: 13px; color: #475569">REQ-2026-0014 · PO-2026-0009</span><span style="font-size: 12px; background: #FCF1E3; color: #7C2D12; border-radius: 4px; padding: 0 6px">Part 2 due</span></div>
        <h1 style="margin: 0; font-size: 24px; line-height: 32px; font-weight: 600; letter-spacing: -.01em">Split ACs for the Marine Engineering lab, and 2 more items</h1>
        <div style="color: #475569; font-size: 13.5px">Coolserve Engineers · <b style="color: #0F172A">₹1,42,760.00</b> with tax · ₹42,828.00 paid</div>
      </div>
${p.journey}
      <section aria-label="Next step" class="card" style="border: 1.5px solid #1D4ED8; overflow: hidden">
        <div style="background: #EAF0FE; padding: 10px 18px; display: flex; flex-wrap: wrap; gap: 10px; align-items: center">
          <span style="font-weight: 600; color: #1E3A8A">Your turn: ask for part 2 (70%)</span>
          <span style="font-size: 12.5px; color: #1E3A8A">Due since the goods were received on 18-12-2026 · to be paid within 30 days, by 17-01-2027</span>
        </div>
        <form style="display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px 14px; padding: 16px 18px">
          <label style="display: flex; flex-direction: column; gap: 5px; grid-column: span 2"><span style="font-size: 13px; font-weight: 500">Part</span><select class="fld"><option>Part 2 · 70% within 30 days of receipt · ₹99,932.00</option></select></label>
          <div style="display: flex; flex-direction: column; gap: 5px; grid-column: span 2"><span style="font-size: 13px; font-weight: 500">Amount</span><div style="display: flex; gap: 12px; align-items: center"><label style="display: flex; gap: 6px; align-items: center; font-size: 13.5px; white-space: nowrap"><input type="checkbox" checked>Full payment</label><input class="fld mono" value="₹99,932.00" aria-label="Amount" disabled style="background: #F6F7F9"></div></div>
          <label style="display: flex; flex-direction: column; gap: 5px"><span style="font-size: 13px; font-weight: 500">Invoice or proforma no. <span style="font-weight: 400; color: #5F6B7E">(optional)</span></span><input class="fld" value="CS/2291"></label>
          <label style="display: flex; flex-direction: column; gap: 5px"><span style="font-size: 13px; font-weight: 500">Invoice date</span><input class="fld" value="18-12-2026"></label>
          <label style="display: flex; flex-direction: column; gap: 5px; grid-column: span 2"><span style="font-size: 13px; font-weight: 500">Remarks <span style="font-weight: 400; color: #5F6B7E">(optional)</span></span><input class="fld" value="Installed and working; invoice received with the goods."></label>
          <div style="grid-column: span 4; display: flex; flex-wrap: wrap; gap: 12px; align-items: center; border-top: 1px solid #EEF1F5; padding-top: 12px">
            <button type="button" class="btn">Attach the invoice</button>
            <span style="font-size: 12.5px; color: #475569; flex: 1 1 300px">Goes to the Dean, then the Director (Who approves what → Payments), then Accounts pays. You asked for it, so you can't approve or record it.</span>
            <button type="button" class="btn btn-p">Send for approval</button>
          </div>
        </form>
      </section>

      <div style="display: flex; flex-wrap: wrap; gap: 18px; align-items: flex-start">
        <div style="flex: 999 1 560px; min-width: 0; display: flex; flex-direction: column; gap: 10px">
          <section class="card" style="padding: 16px 18px; display: flex; flex-direction: column; gap: 10px">
            <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap"><h2 style="margin: 0; font-size: 15px; font-weight: 600">Payments</h2><span style="font-size: 12.5px; color: #5F6B7E">Schedule approved by Accounts with the PO on 11-12-2026; it can't change now</span></div>
            <div style="height: 10px; border-radius: 5px; background: #EEF1F5; overflow: hidden; display: flex; gap: 2px"><div style="width: 30%; background: #15803D"></div><div style="width: 70%; background: #F6DDBA"></div></div>
            <div style="display: flex; gap: 16px; font-size: 12.5px; color: #475569"><span><span style="display: inline-block; width: 10px; height: 10px; border-radius: 2px; background: #15803D; vertical-align: -1px"></span> Paid ₹42,828.00</span><span><span style="display: inline-block; width: 10px; height: 10px; border-radius: 2px; background: #F6DDBA; vertical-align: -1px"></span> Due ₹99,932.00</span></div>
            <div style="overflow-x: auto">
              <table style="width: 100%; border-collapse: collapse; font-size: 13.5px; min-width: 640px">
                <thead><tr style="text-align: left; color: #5F6B7E; font-size: 12px"><th style="padding: 6px 8px">Part</th><th style="padding: 6px 8px">Due</th><th style="padding: 6px 8px; text-align: right">Amount</th><th style="padding: 6px 8px">Where it stands</th></tr></thead>
                <tbody>
                  <sc-for list="{{ parts }}" as="r" hint-placeholder-count="2">
                    <tr style="border-top: 1px solid #E6EAF0"><td style="padding: 9px 8px; font-weight: 500">{{ r.part }}</td><td style="padding: 9px 8px; color: #475569">{{ r.due }}</td><td class="mono" style="padding: 9px 8px; text-align: right">{{ r.amt }}</td><td style="padding: 9px 8px"><span style="font-size: 12.5px; font-weight: 500; color: {{ r.ink }}; background: {{ r.bg }}; border-radius: 4px; padding: 1px 6px">{{ r.state }}</span> <span style="font-size: 12px; color: #5F6B7E">{{ r.ref }}</span></td></tr>
                  </sc-for>
                </tbody>
              </table>
            </div>
            <div style="font-size: 12.5px; color: #5F6B7E">A part is due when its event happens (PO sent, dispatched, delivered, everything received or the work accepted, or its date). “Within N days” is when it must be paid by.</div>
          </section>
${p.folded}
        </div>
        <aside style="flex: 1 1 300px; display: flex; flex-direction: column; gap: 14px">
${p.facts("The order")}
${p.history}
        </aside>
      </div>
    </div>`,
  vals: `${p.JOURNEY_JS}
    return {
      steps: [st('Request', 'HOD approved 21-11', 'd'), st('Quotations', 'Coolserve selected', 'd'), st('Approval', 'Director approved 09-12', 'd'), st('Order', 'Sent 12-12', 'd'), st('Delivery', 'Received 18-12', 'd'), st('Payment', 'Part 2: ask for it', 'n'), st('Done', '', 'l')],
      parts: [
        { part: 'Part 1 · 30% in advance', due: 'When the PO went out, 12-12', amt: '₹42,828.00', state: 'Paid', ink: '#14532D', bg: '#E7F4EB', ref: '14-12-2026 · PAY-2026-0011' },
        { part: 'Part 2 · 70% within 30 days of receipt', due: 'Since 18-12 · by 17-01-2027', amt: '₹99,932.00', state: 'Due · to ask for', ink: '#7C2D12', bg: '#FCF1E3', ref: '' }
      ],
      folded: [
        { title: 'Delivery', text: 'GRN-2026-0006 marked received 18-12 · all in the inventory · issue pending' },
        { title: 'Purchase order', text: 'PO-2026-0009 · NEFT / RTGS · approved by Accounts 11-12 · sent 12-12' },
        { title: 'Approvals', text: 'HOD · Manager · Dean · Director, 21-11 to 09-12-2026' }
      ],
      facts: [{ k: 'PO total', v: '₹1,42,760.00' }, { k: 'Paid', v: '₹42,828.00 (30%)' }, { k: 'Due now', v: '₹99,932.00' }, { k: 'Payment mode', v: 'NEFT / RTGS' }, { k: 'Vendor', v: 'Coolserve Engineers' }, { k: 'Invoice', v: 'CS/2291, 18-12-2026' }],
      history: [{ what: 'M. Thomas marked GRN-2026-0006 received', when: '18-12-2026, 15:31' }, { what: 'Accounts paid part 1 (₹42,828.00)', when: '14-12-2026, 11:02' }, { what: 'You asked for part 1', when: '12-12-2026, 10:30' }, { what: 'You sent the PO to the vendor', when: '12-12-2026, 10:15' }]
    };`,
});
