module.exports = (p) => ({
  title: "Purchase file: the requester's view",
  h: 1180,
  nav: "Purchases",
  badge: 0,
  hide: ["Payments", "Reports", "ASSETS", "Assets", "Spares &amp; inventory"],
  crumb: '<a href="Purchases.dc.html">My requests</a> › <span class="mono" style="color: #0F172A">REQ-2026-0014</span>',
  initials: "AN",
  user: "Arjun Nair",
  role: "Faculty · Marine Engineering",
  body: `    <div style="padding: 24px 28px 48px; display: flex; flex-direction: column; gap: 18px; max-width: 1320px; box-sizing: border-box; width: 100%">
      <div style="display: flex; flex-direction: column; gap: 6px">
        <div style="display: flex; flex-wrap: wrap; gap: 8px; align-items: center">
          <span class="mono" style="font-size: 13px; color: #475569">REQ-2026-0014</span>
          <span style="font-size: 12px; background: #EAF0FE; color: #1E3A8A; border-radius: 4px; padding: 0 6px; display: inline-flex; gap: 4px; align-items: center">${p.clock("#1E3A8A", 12)}Ordered</span>
        </div>
        <h1 style="margin: 0; font-size: 24px; line-height: 32px; font-weight: 600; letter-spacing: -.01em">Split ACs for the Marine Engineering lab, and 2 more items</h1>
        <div style="color: #475569; font-size: 13.5px">You raised it on 18-11-2026 · needed by 15-12-2026</div>
      </div>
${p.journey}
      <section aria-label="Where your request is" class="card" style="padding: 16px 18px; display: flex; flex-wrap: wrap; gap: 20px; align-items: center">
        <div style="width: 44px; height: 44px; border-radius: 22px; background: #EAF0FE; color: #1D4ED8; display: flex; align-items: center; justify-content: center; flex: none"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M3 6h11v10H3zM14 9h4l3 3v4h-7"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/></svg></div>
        <div style="flex: 1 1 420px; display: flex; flex-direction: column; gap: 4px">
          <div style="font-weight: 600; font-size: 16px">Ordered from Coolserve Engineers: delivery expected by 20-12-2026</div>
          <div style="color: #475569; font-size: 13.5px">They dispatched it on 16-12-2026. You'll get a notification when it arrives and when it's ready to collect. Nothing is needed from you now.</div>
        </div>
        <div style="flex: 1 1 260px; border-left: 1px solid #DCE1E8; padding-left: 18px; font-size: 13px; color: #334155">
          <div style="font-weight: 600; margin-bottom: 2px">After you receive it</div>
          Register each of the 4 ACs: the room, serial number and installation date. It takes a minute each, on the desk or your phone.
        </div>
      </section>

      <div style="display: flex; flex-wrap: wrap; gap: 18px; align-items: flex-start">
        <div style="flex: 999 1 560px; min-width: 0; display: flex; flex-direction: column; gap: 14px">
          <section class="card" style="padding: 16px 18px; display: flex; flex-direction: column; gap: 6px">
            <h2 style="margin: 0 0 6px; font-size: 15px; font-weight: 600">What you asked for</h2>
            <sc-for list="{{ items }}" as="i" hint-placeholder-count="3">
              <div style="display: flex; flex-wrap: wrap; gap: 12px; padding: 9px 0; border-top: 1px solid #EEF1F5; align-items: center">
                <div style="flex: 1 1 280px"><div style="font-weight: 500">{{ i.name }}</div><div style="font-size: 12.5px; color: #5F6B7E">{{ i.kind }}</div></div>
                <div class="mono" style="font-size: 13px; width: 70px; text-align: right">{{ i.qty }}</div>
                <div style="font-size: 12.5px; width: 200px; color: #475569">{{ i.state }}</div>
              </div>
            </sc-for>
          </section>
          <section class="card" style="padding: 16px 18px; display: flex; flex-direction: column; gap: 4px">
            <h2 style="margin: 0 0 8px; font-size: 15px; font-weight: 600">Who has approved it</h2>
            <sc-for list="{{ chain }}" as="c" hint-placeholder-count="5">
              <div style="display: flex; gap: 10px; padding: 7px 0; border-top: 1px solid #EEF1F5; align-items: center">
                ${p.check()}
                <div style="flex: 1; min-width: 0"><span style="font-weight: 500">{{ c.who }}</span> <span style="color: #475569">· {{ c.what }}</span></div>
                <div style="font-size: 12.5px; color: #475569">{{ c.when }}</div>
              </div>
            </sc-for>
          </section>
        </div>
        <aside style="flex: 1 1 300px; display: flex; flex-direction: column; gap: 14px">
${p.facts("Your request")}
          <section class="card" style="padding: 14px 16px; display: flex; flex-direction: column; gap: 6px; font-size: 13px">
            <h2 style="margin: 0; font-size: 14px; font-weight: 600">A question about it?</h2>
            <div>M. Thomas, Procurement Executive, is handling the order. You are told at each step.</div>
          </section>
${p.history}
        </aside>
      </div>
    </div>`,
  vals: `${p.JOURNEY_JS}
    return {
      steps: [st('Request', 'Your HOD approved 21-11', 'd'), st('Quotations', 'Coolserve selected 02-12', 'd'), st('Approval', 'All approved 09-12', 'd'), st('Order', 'Sent to the vendor 12-12', 'd'), st('Delivery', 'Expected by 20-12', 'n'), st('Collect', 'You’ll be told', 'l'), st('Done', 'Register your ACs', 'l')],
      items: [
        { name: 'Split AC 1.5 Ton, 5-star, inverter', kind: 'Asset: you register each one', qty: '4', state: 'Ordered · dispatched 16-12' },
        { name: 'Copper piping and installation kit', kind: 'Consumable', qty: '4', state: 'Ordered · dispatched 16-12' },
        { name: 'Wall stabiliser 4 kVA', kind: 'Consumable', qty: '1', state: 'Ordered · dispatched 16-12' }
      ],
      chain: [
        { who: 'Dr. S. Iyer', what: 'your HOD, approved the need and selected the vendor', when: '02-12-2026' },
        { who: 'R. Pillai', what: 'Procurement Manager', when: '03-12-2026' },
        { who: 'Dr. R. Menon', what: 'Dean', when: '08-12-2026' },
        { who: 'Capt. K. Rao', what: 'Director', when: '09-12-2026' },
        { who: 'Accounts', what: 'approved the purchase order', when: '11-12-2026' }
      ],
      facts: [{ k: 'Department', v: 'Marine Engineering' }, { k: 'Vendor', v: 'Coolserve Engineers' }, { k: 'Order', v: 'PO-2026-0009' }, { k: 'Expected by', v: '20-12-2026' }, { k: 'Total with tax', v: '₹1,42,760.00' }, { k: 'Route', v: 'Standard' }],
      history: [{ what: 'Coolserve Engineers dispatched the goods', when: '16-12-2026' }, { what: 'The order went to Coolserve Engineers', when: '12-12-2026' }, { what: 'Capt. K. Rao (Director) approved', when: '09-12-2026' }, { what: 'Your HOD selected Coolserve Engineers', when: '02-12-2026' }]
    };`,
});
