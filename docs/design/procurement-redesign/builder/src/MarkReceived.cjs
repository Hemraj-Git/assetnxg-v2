module.exports = (p) => ({
  title: "Purchase file: a delivery to mark received",
  h: 1560,
  nav: "Purchases",
  badge: 4,
  crumb: '<a href="OrdersList.dc.html">Orders</a> › <span class="mono" style="color: #0F172A">PO-2026-0007</span>',
  initials: "MT",
  user: "M. Thomas",
  role: "Procurement Executive",
  body: `    <div style="padding: 24px 28px 48px; display: flex; flex-direction: column; gap: 18px; max-width: 1320px; box-sizing: border-box; width: 100%">
      <div style="display: flex; flex-direction: column; gap: 6px">
        <div style="display: flex; flex-wrap: wrap; gap: 8px; align-items: center">
          <span class="mono" style="font-size: 13px; color: #475569">REQ-2026-0010 · PO-2026-0007</span>
          <span style="font-size: 12px; border: 1px solid #DCE1E8; border-radius: 4px; padding: 0 6px; color: #334155">Goods</span>
          <span style="font-size: 12px; background: #FCF1E3; color: #7C2D12; border-radius: 4px; padding: 0 6px">Part received</span>
        </div>
        <h1 style="margin: 0; font-size: 24px; line-height: 32px; font-weight: 600; letter-spacing: -.01em">Lab stools for Basic Sciences, and caster sets</h1>
        <div style="color: #475569; font-size: 13.5px">Basic Sciences · Raised by Dr. L. Mathew · Kerala Furnishers · <b style="color: #0F172A">₹63,720.00</b> with tax · deliver by 12-12-2026 (late)</div>
      </div>
${p.journey}
      <section aria-label="Next step" class="card" style="border: 1.5px solid #1D4ED8; overflow: hidden">
        <div style="background: #EAF0FE; padding: 10px 18px; display: flex; flex-wrap: wrap; gap: 10px; align-items: center">
          <span style="font-weight: 600; color: #1E3A8A">Your turn: check GRN-2026-0008 and mark it received</span>
          <span style="font-size: 12.5px; color: #1E3A8A">Recorded by you on 21-12-2026, 11:05</span>
        </div>
        <div style="display: flex; flex-wrap: wrap; gap: 20px; padding: 14px 18px; align-items: center">
          <div style="flex: 1 1 440px; font-size: 13.5px; display: flex; flex-direction: column; gap: 4px">
            <div><b style="font-weight: 600">10 stools</b> accepted, <b style="font-weight: 600; color: #B45309">2 rejected</b> (seat cracked) · <b style="font-weight: 600">30 caster sets</b> accepted · challan KF/DC/1093 · 2 photos · 2 documents</div>
            <div style="font-size: 12.5px; color: #475569">Marking it received updates the PO's quantities and tells Dr. L. Mathew. Then add the goods to the inventory.</div>
          </div>
          <div style="display: flex; gap: 8px; flex-wrap: wrap">
            <button class="btn">Change</button>
            <button class="btn" style="color: #B91C1C; border-color: #DCE1E8">Cancel the receipt…</button>
            <button class="btn btn-p">Mark as received</button>
          </div>
        </div>
      </section>

      <div style="display: flex; flex-wrap: wrap; gap: 18px; align-items: flex-start">
        <div style="flex: 999 1 560px; min-width: 0; display: flex; flex-direction: column; gap: 10px">
${p.folded}
          <section class="card" style="padding: 16px 18px; display: flex; flex-direction: column; gap: 10px">
            <div style="display: flex; align-items: center; gap: 10px"><h2 style="margin: 0; font-size: 15px; font-weight: 600">Delivery and inventory</h2><span style="margin-left: auto; font-size: 12.5px; color: #5F6B7E" title="Mark GRN-2026-0008 received, or cancel it, before recording another">Record goods received (after GRN-2026-0008)</span></div>
            <div style="overflow-x: auto">
              <table style="width: 100%; border-collapse: collapse; font-size: 13.5px; min-width: 680px">
                <thead><tr style="text-align: left; color: #5F6B7E; font-size: 12px"><th style="padding: 6px 8px">Item</th><th style="padding: 6px 8px; text-align: right">Ordered</th><th style="padding: 6px 8px; text-align: right">Accepted</th><th style="padding: 6px 8px; text-align: right">Still due</th><th style="padding: 6px 8px; text-align: right">In the inventory</th><th style="padding: 6px 8px; text-align: right">Issued</th></tr></thead>
                <tbody>
                  <tr style="border-top: 1px solid #E6EAF0"><td style="padding: 8px">Lab stool, height adjustable <span style="font-size: 12px; color: #5F6B7E">· INV-0031</span></td><td class="mono" style="padding: 8px; text-align: right">30</td><td class="mono" style="padding: 8px; text-align: right">18 <span style="color: #5F6B7E">+10</span></td><td class="mono" style="padding: 8px; text-align: right; color: #B45309">2</td><td class="mono" style="padding: 8px; text-align: right">18</td><td class="mono" style="padding: 8px; text-align: right">18</td></tr>
                  <tr style="border-top: 1px solid #E6EAF0"><td style="padding: 8px">Caster wheel set</td><td class="mono" style="padding: 8px; text-align: right">30</td><td class="mono" style="padding: 8px; text-align: right">0 <span style="color: #5F6B7E">+30</span></td><td class="mono" style="padding: 8px; text-align: right">0</td><td class="mono" style="padding: 8px; text-align: right">0</td><td class="mono" style="padding: 8px; text-align: right">0</td></tr>
                </tbody>
              </table>
            </div>
            <div style="font-size: 12px; color: #5F6B7E">+ figures are on GRN-2026-0008 and count once it is marked received.</div>
            <sc-for list="{{ grns }}" as="g" hint-placeholder-count="2">
              <div style="border: 1px solid {{ g.line }}; border-radius: 8px; padding: 12px 14px; display: flex; flex-direction: column; gap: 6px; background: {{ g.bg }}">
                <div style="display: flex; flex-wrap: wrap; gap: 8px; align-items: center"><span class="mono" style="font-weight: 500">{{ g.code }}</span><span style="font-size: 12.5px; color: #475569">{{ g.when }}</span><span style="margin-left: auto; font-size: 12px; font-weight: 500; color: {{ g.ink }}; background: {{ g.chip }}; border-radius: 4px; padding: 1px 6px">{{ g.state }}</span></div>
                <div style="font-size: 13px">{{ g.what }}</div>
                <div style="display: flex; flex-wrap: wrap; gap: 14px; font-size: 13px"><a href="#">{{ g.photos }}</a><a href="#">{{ g.papers }}</a><span style="color: #5F6B7E">{{ g.note }}</span></div>
              </div>
            </sc-for>
          </section>
${p.later}
        </div>
        <aside style="flex: 1 1 300px; display: flex; flex-direction: column; gap: 14px">
${p.facts("The order")}
          <section class="card" style="padding: 14px 16px; display: flex; flex-direction: column; gap: 8px">
            <div style="display: flex; align-items: center"><h2 style="margin: 0; font-size: 14px; font-weight: 600">From the vendor</h2><a href="#" style="margin-left: auto; font-size: 13px">+ Add an update</a></div>
            <sc-for list="{{ vendor }}" as="v" hint-placeholder-count="4">
              <div style="font-size: 12.5px; line-height: 18px"><div>{{ v.what }}</div><div style="color: #5F6B7E">{{ v.when }}</div></div>
            </sc-for>
            <div style="font-size: 12px; color: #5F6B7E; border-top: 1px solid #EEF1F5; padding-top: 6px">Updates: confirmed the order (their reference), dispatched, partly dispatched, delayed, new delivery date, work started, work done, a note. A new date becomes the PO's expected date.</div>
          </section>
${p.history}
        </aside>
      </div>
    </div>`,
  vals: `${p.JOURNEY_JS}
    return {
      steps: [st('Request', 'HOD approved 18-11', 'd'), st('Quotations', 'Kerala Furnishers selected', 'd'), st('Approval', 'Dean approved 27-11', 'd'), st('Order', 'Sent 30-11 · confirmed', 'd'), st('Delivery', '18 of 30 in · 10 more to mark', 'n'), st('Payment', 'Part 1 asked for', 'l'), st('Done', '', 'l')],
      folded: [
        { title: 'Request', text: '2 items · raised by Dr. L. Mathew · HOD approved 18-11-2026' },
        { title: 'Quotations', text: '2 received · Kerala Furnishers selected (₹63,720.00)' },
        { title: 'Approvals', text: 'Manager 26-11 · Dean 27-11-2026 (up to ₹1,00,000: the Dean is final)' },
        { title: 'Purchase order', text: 'PO-2026-0007 · approved by Accounts 29-11 · sent 30-11 · vendor ref KF/SO/411' }
      ],
      grns: [
        { code: 'GRN-2026-0008', when: 'arrived 21-12-2026', state: 'Not marked received', ink: '#7C2D12', chip: '#FCF1E3', line: '#E5B87E', bg: '#FFFCF7', what: 'Stools 12 received, 10 accepted, 2 rejected (seat cracked) · caster sets 30 of 30', photos: '2 photos of the goods', papers: 'Challan KF-DC-1093.pdf · Warranty card', note: '' },
        { code: 'GRN-2026-0005', when: 'arrived 14-12-2026', state: 'Received · in the inventory · issued', ink: '#14532D', chip: '#E7F4EB', line: '#DCE1E8', bg: '#FFFFFF', what: 'Stools 18 of 30 accepted · caster sets not sent yet', photos: '3 photos', papers: 'Challan KF-DC-1071.pdf', note: 'Added to INV-0031, issued 15-12' }
      ],
      later: [
        { title: 'Documents', text: 'Delivery note and warranty card: ticked on GRN-2026-0008; marked received with it.' },
        { title: 'Payments', text: 'Part 1, 50% on delivery (₹31,860.00): asked for, with the Dean.' }
      ],
      facts: [{ k: 'PO', v: 'PO-2026-0007' }, { k: 'Vendor', v: 'Kerala Furnishers' }, { k: 'Deliver by', v: '12-12-2026 · late' }, { k: 'Expected now', v: '28-12-2026' }, { k: 'Paid', v: '0%' }, { k: 'Requester', v: 'Dr. L. Mathew' }],
      vendor: [{ what: 'New delivery date: 28-12-2026 (the rest)', when: '19-12-2026' }, { what: 'Partly dispatched: 12 stools, 30 caster sets', when: '19-12-2026' }, { what: 'Delayed: “Seat moulds short”', when: '10-12-2026' }, { what: 'Confirmed the order, ref KF/SO/411', when: '01-12-2026' }],
      history: [{ what: 'You recorded GRN-2026-0008', when: '21-12-2026, 11:05' }, { what: 'R. Pillai asked for part 1 (₹31,860.00)', when: '16-12-2026, 10:00' }, { what: 'You issued 18 stools to Dr. L. Mathew', when: '15-12-2026, 12:30' }, { what: 'You added 18 stools to INV-0031', when: '14-12-2026, 16:10' }]
    };`,
});
