module.exports = (p) => ({
  title: "Purchase file: the HOD changes items and approves",
  h: 1260,
  nav: "Purchases",
  badge: 2,
  hide: ["Payments"],
  crumb: '<a href="Purchases.dc.html">Purchases</a> › <span class="mono" style="color: #0F172A">REQ-2026-0026</span>',
  initials: "PV",
  user: "Dr. P. Varghese",
  role: "HOD · Marine Electrical",
  body: `    <div style="padding: 24px 28px 48px; display: flex; flex-direction: column; gap: 18px; max-width: 1320px; box-sizing: border-box; width: 100%">
      <div style="display: flex; flex-direction: column; gap: 6px">
        <div style="display: flex; flex-wrap: wrap; gap: 8px; align-items: center"><span class="mono" style="font-size: 13px; color: #475569">REQ-2026-0026</span><span style="font-size: 12px; border: 1px solid #DCE1E8; border-radius: 4px; padding: 0 6px; color: #334155">Goods</span><span style="font-size: 12px; background: #FCF1E3; color: #7C2D12; border-radius: 4px; padding: 0 6px">With you (the need)</span></div>
        <h1 style="margin: 0; font-size: 24px; line-height: 32px; font-weight: 600; letter-spacing: -.01em">Digital multimeters and safety kit for the electrical lab</h1>
        <div style="color: #475569; font-size: 13.5px">Marine Electrical · Raised by Nisha Kurian on 21-12-2026 · Needed by 15-01-2027 · “Two batches share 2 meters; practicals are delayed.”</div>
      </div>
${p.journey}
      <section aria-label="Next step" class="card" style="border: 1.5px solid #1D4ED8; overflow: hidden">
        <div style="background: #EAF0FE; padding: 10px 18px; display: flex; flex-wrap: wrap; gap: 10px; align-items: center">
          <span style="font-weight: 600; color: #1E3A8A">Your turn: approve the need</span>
          <span style="font-size: 12.5px; color: #1E3A8A">You can change a quantity, a description or a specification before approving</span>
        </div>
        <div style="padding: 12px 18px 16px; display: flex; flex-direction: column; gap: 12px">
          <div style="overflow-x: auto">
            <table style="width: 100%; border-collapse: collapse; font-size: 13.5px; min-width: 900px">
              <thead><tr style="text-align: left; color: #5F6B7E; font-size: 12px"><th style="padding: 6px 8px; width: 26%">What is needed</th><th style="padding: 6px 8px; width: 30%">Specification</th><th style="padding: 6px 8px">Kind</th><th style="padding: 6px 8px; width: 90px">Quantity</th><th style="padding: 6px 8px">Unit</th><th style="padding: 6px 8px; text-align: right">Est. each</th><th style="padding: 6px 8px; text-align: right">Estimate</th></tr></thead>
              <tbody>
                <sc-for list="{{ items }}" as="i" hint-placeholder-count="3">
                  <tr style="border-top: 1px solid #E6EAF0; vertical-align: top">
                    <td style="padding: 8px"><input class="fld" aria-label="What is needed" value="{{ i.what }}" style="border-color: {{ i.whatLine }}; background: {{ i.whatBg }}"><div style="font-size: 12px; color: #7C2D12; margin-top: 3px">{{ i.whatWas }}</div></td>
                    <td style="padding: 8px"><input class="fld" aria-label="Specification" value="{{ i.spec }}" style="border-color: {{ i.specLine }}; background: {{ i.specBg }}"><div style="font-size: 12px; color: #7C2D12; margin-top: 3px">{{ i.specWas }}</div></td>
                    <td style="padding: 8px; color: #475569">{{ i.kind }}</td>
                    <td style="padding: 8px"><input class="fld mono" aria-label="Quantity" value="{{ i.qty }}" style="text-align: right; border-color: {{ i.qtyLine }}; background: {{ i.qtyBg }}"><div style="font-size: 12px; color: #7C2D12; margin-top: 3px; text-align: right">{{ i.qtyWas }}</div></td>
                    <td style="padding: 8px; color: #475569">{{ i.unit }}</td>
                    <td class="mono" style="padding: 8px; text-align: right">{{ i.each }}</td>
                    <td class="mono" style="padding: 8px; text-align: right">{{ i.total }}</td>
                  </tr>
                </sc-for>
                <tr style="border-top: 1px solid #DCE1E8"><td colspan="6" style="padding: 8px; font-weight: 600">Estimate</td><td class="mono" style="padding: 8px; text-align: right; font-weight: 600">₹28,800.00 <span style="font-weight: 400; color: #5F6B7E; text-decoration: line-through">₹40,200.00</span></td></tr>
              </tbody>
            </table>
          </div>
          <div style="display: flex; flex-wrap: wrap; gap: 16px; align-items: flex-end">
            <label style="flex: 1 1 420px; display: flex; flex-direction: column; gap: 5px"><span style="font-size: 13px; font-weight: 500">Why the changes? <span style="font-weight: 400; color: #7C2D12">(needed: you changed 4 things)</span></span><input class="fld" value="4 meters are enough with the 2 we have; CAT III needed for the 415 V panel. 30 goggles cover a batch."></label>
            <div style="display: flex; flex-wrap: wrap; gap: 8px">
              <button class="btn">Undo my changes</button>
              <button class="btn btn-p">${p.check("#FFFFFF", 16)}Approve with these changes</button>
            </div>
          </div>
          <div style="display: flex; flex-wrap: wrap; gap: 12px; align-items: center; border-top: 1px solid #EEF1F5; padding-top: 10px">
            <span style="flex: 1 1 400px; font-size: 12.5px; color: #475569">It goes straight on to the Procurement Executive. Nisha Kurian is told, and the history keeps each old and new value with your reason. To add or remove an item, send it back to her.</span>
            <button class="btn">Send back to Nisha</button>
            <button class="btn" style="color: #B91C1C; border-color: #DCE1E8">Reject</button>
          </div>
        </div>
      </section>
      <div style="display: flex; flex-wrap: wrap; gap: 18px; align-items: flex-start">
        <div style="flex: 999 1 560px; min-width: 0; display: flex; flex-direction: column; gap: 10px">
          <section class="card" style="padding: 14px 16px; display: flex; flex-direction: column; gap: 8px">
            <h2 style="margin: 0; font-size: 15px; font-weight: 600">What the history will say</h2>
            <sc-for list="{{ after }}" as="h" hint-placeholder-count="4">
              <div style="font-size: 13px; border-top: 1px solid #EEF1F5; padding-top: 7px">{{ h.t }}</div>
            </sc-for>
            <div style="font-size: 12.5px; color: #5F6B7E">The requester sees the same lines, and the request shows “Changed by the HOD” next to each changed item.</div>
          </section>
${p.later}
        </div>
        <aside style="flex: 1 1 300px; display: flex; flex-direction: column; gap: 14px">
${p.facts("The request")}
        </aside>
      </div>
    </div>`,
  vals: `${p.JOURNEY_JS}
    const A = '#B45309', AB = '#FFFBF2', N = '#7A8597', NB = '#FFFFFF';
    const it = (what, whatWas, spec, specWas, kind, qty, qtyWas, unit, each, total) => ({ what, spec, kind, qty, unit, each, total,
      whatWas: whatWas ? 'was: ' + whatWas : '', whatLine: whatWas ? A : N, whatBg: whatWas ? AB : NB,
      specWas: specWas ? 'was: ' + specWas : '', specLine: specWas ? A : N, specBg: specWas ? AB : NB,
      qtyWas: qtyWas ? 'was ' + qtyWas : '', qtyLine: qtyWas ? A : N, qtyBg: qtyWas ? AB : NB });
    return {
      steps: [st('Request', 'With the HOD · you', 'n'), st('Quotations', '', 'l'), st('Approval', '', 'l'), st('Order', '', 'l'), st('Delivery', '', 'l'), st('Payment', '', 'l'), st('Done', '', 'l')],
      items: [
        it('Digital multimeter', '', 'True RMS, 6000 count, CAT III 600 V', 'True RMS, 6000 count', 'Asset', '4', '6', 'Nos', '₹4,500.00', '₹18,000.00'),
        it('Test lead set with crocodile clips', 'Test lead set', '1 m, 10 A', '', 'Consumable', '6', '', 'Set', '₹600.00', '₹3,600.00'),
        it('Safety goggles, anti-fog', '', 'EN166, clear lens', '', 'Consumable', '30', '40', 'Nos', '₹240.00', '₹7,200.00')
      ],
      after: [
        { t: 'Dr. P. Varghese changed Digital multimeter: quantity 6 → 4; specification “True RMS, 6000 count” → “True RMS, 6000 count, CAT III 600 V”' },
        { t: 'Dr. P. Varghese changed Test lead set → “Test lead set with crocodile clips”' },
        { t: 'Dr. P. Varghese changed Safety goggles, anti-fog: quantity 40 → 30' },
        { t: 'Dr. P. Varghese approved the need: “4 meters are enough with the 2 we have; …” · estimate ₹40,200.00 → ₹28,800.00' }
      ],
      later: [{ title: 'Quotations', text: 'M. Thomas collects quotations for the new quantities and wording.' }, { title: 'Approval', text: 'Manager, then the Dean (up to ₹1,00,000 the Dean is final).' }],
      facts: [{ k: 'Estimate now', v: '₹28,800.00' }, { k: 'Asked for', v: '₹40,200.00' }, { k: 'Department', v: 'Marine Electrical' }, { k: 'Requester', v: 'Nisha Kurian' }, { k: 'Needed by', v: '15-01-2027' }, { k: 'Route', v: 'Standard' }]
    };`,
});
