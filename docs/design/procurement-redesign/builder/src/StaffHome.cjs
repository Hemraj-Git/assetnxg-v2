module.exports = (p) => ({
  title: "Home for an HOD: tasks, requests, my department",
  h: 1180,
  nav: "Home",
  badge: 2,
  hide: ["Payments"],
  crumb: "Procurement",
  initials: "SI",
  user: "Dr. S. Iyer",
  role: "HOD · Marine Engineering",
  body: `    <div style="padding: 24px 28px 48px; display: flex; flex-direction: column; gap: 18px; max-width: 1320px; box-sizing: border-box; width: 100%">
      <div style="display: flex; flex-wrap: wrap; align-items: flex-end; gap: 12px">
        <div style="flex: 1 1 400px"><h1 style="margin: 0; font-size: 24px; line-height: 32px; font-weight: 600">Your tasks</h1><div style="color: #475569; font-size: 13.5px">2 waiting for you</div></div>
        <a class="btn btn-p" href="RaiseRequest.dc.html" style="text-decoration: none">+ New purchase request</a>
      </div>
      <section class="card" style="overflow: hidden">
        <sc-for list="{{ tasks }}" as="t" hint-placeholder-count="2">
          <div style="display: flex; flex-wrap: wrap; gap: 12px; align-items: center; padding: 12px 16px; border-top: 1px solid #EEF1F5">
            <span style="font-weight: 600; width: 230px">{{ t.todo }}</span>
            <span style="flex: 1 1 300px"><span>{{ t.what }}</span> <span class="mono" style="font-size: 12px; color: #5F6B7E">{{ t.code }}</span></span>
            <span style="font-size: 12.5px; color: #475569; width: 160px">{{ t.wait }}</span>
            <a class="btn" href="{{ t.href }}" style="height: 30px; font-size: 13px; text-decoration: none">{{ t.cta }}</a>
          </div>
        </sc-for>
      </section>
      <div style="display: flex; flex-wrap: wrap; gap: 16px; align-items: flex-start">
        <section class="card" style="flex: 1 1 420px; padding: 14px 16px; display: flex; flex-direction: column; gap: 6px">
          <div style="display: flex; align-items: center"><h2 style="margin: 0; font-size: 15px; font-weight: 600">Your requests</h2><a href="Purchases.dc.html" style="margin-left: auto; font-size: 13px">All of them</a></div>
          <sc-for list="{{ mine }}" as="m" hint-placeholder-count="2">
            <div style="display: flex; flex-direction: column; gap: 5px; padding: 9px 0; border-top: 1px solid #EEF1F5">
              <div style="display: flex; gap: 8px"><span style="font-weight: 500; flex: 1">{{ m.what }}</span><span class="mono" style="font-size: 12px; color: #5F6B7E">{{ m.code }}</span></div>
              <div style="display: flex; gap: 2px" aria-hidden="true"><sc-for list="{{ m.dots }}" as="d" hint-placeholder-count="7"><span style="flex: 1; height: 5px; border-radius: 2px; background: {{ d.c }}"></span></sc-for></div>
              <div style="font-size: 12.5px; color: #475569">{{ m.step }}</div>
            </div>
          </sc-for>
        </section>
        <section class="card" style="flex: 1 1 420px; padding: 14px 16px; display: flex; flex-direction: column; gap: 8px">
          <h2 style="margin: 0; font-size: 15px; font-weight: 600">Latest steps</h2>
          <sc-for list="{{ latest }}" as="h" hint-placeholder-count="5">
            <div style="display: flex; gap: 10px; font-size: 13px; border-top: 1px solid #EEF1F5; padding-top: 7px"><span style="flex: 1">{{ h.what }}</span><span style="color: #5F6B7E; white-space: nowrap">{{ h.when }}</span></div>
          </sc-for>
        </section>
      </div>
      <section class="card" style="overflow: hidden">
        <div style="padding: 14px 16px; display: flex; align-items: center; gap: 10px; border-bottom: 1px solid #DCE1E8"><h2 style="margin: 0; font-size: 15px; font-weight: 600">My department</h2><span style="font-size: 12.5px; color: #5F6B7E">Marine Engineering and the departments under it · 6 in progress</span><a href="Purchases.dc.html" style="margin-left: auto; font-size: 13px">Open as a list</a></div>
        <div style="overflow-x: auto">
          <table style="width: 100%; border-collapse: collapse; font-size: 13.5px; min-width: 820px">
            <thead><tr style="text-align: left; color: #5F6B7E; font-size: 12px; background: #F6F7F9"><th style="padding: 8px 16px">Request</th><th style="padding: 8px">Raised by</th><th style="padding: 8px; text-align: right">Value</th><th style="padding: 8px">Where it stands</th><th style="padding: 8px 16px">Raised</th></tr></thead>
            <tbody>
              <sc-for list="{{ dept }}" as="r" hint-placeholder-count="5">
                <tr style="border-top: 1px solid #E6EAF0"><td style="padding: 9px 16px"><div style="font-weight: 500">{{ r.what }}</div><div class="mono" style="font-size: 12px; color: #5F6B7E">{{ r.code }}</div></td><td style="padding: 9px 8px">{{ r.by }}</td><td class="mono" style="padding: 9px 8px; text-align: right">{{ r.value }}</td><td style="padding: 9px 8px">{{ r.step }}</td><td style="padding: 9px 16px; color: #475569">{{ r.on }}</td></tr>
              </sc-for>
            </tbody>
          </table>
        </div>
      </section>
      <div style="font-size: 12.5px; color: #5F6B7E">A requester without a department role sees the same page without My department. HODs see their department's requests, but not payments or bank details.</div>
    </div>`,
  vals: `    const D = (n) => Array.from({ length: 7 }, (_, i) => ({ c: i < n ? '#15803D' : i === n ? '#1D4ED8' : '#DCE1E8' }));
    return {
      tasks: [
        { todo: 'Approve the need', what: 'Thermal imaging camera, from Arjun Nair', code: 'REQ-2026-0025', wait: 'since 1 day', cta: 'Review', href: 'Main.dc.html' },
        { todo: 'Compare and select a quotation', what: 'Engine-room simulator UPS batteries', code: 'REQ-2026-0023', wait: '3 quotations · 2 days', cta: 'Compare', href: 'Compare.dc.html' }
      ],
      mine: [
        { what: 'Projector for seminar hall 2', code: 'REQ-2026-0015', dots: D(3), step: 'Order · PO with Accounts' },
        { what: 'Departmental library books', code: 'REQ-2026-0007', dots: D(6), step: 'Completed 30-11-2026' }
      ],
      latest: [
        { what: 'Coolserve Engineers confirmed the order', when: '12-12, 17:30' },
        { what: 'Accounts approved PO-2026-0009 (split ACs)', when: '11-12, 14:20' },
        { what: 'Arjun Nair raised REQ-2026-0025', when: '09-12, 16:40' },
        { what: 'Capt. K. Rao approved REQ-2026-0014', when: '09-12, 09:05' },
        { what: 'M. Thomas sent 3 quotations for REQ-2026-0023', when: '08-12, 12:10' }
      ],
      dept: [
        { what: 'Thermal imaging camera', code: 'REQ-2026-0025', by: 'Arjun Nair', value: '₹68,000.00', step: 'With you (the need)', on: '09-12-2026' },
        { what: 'Engine-room simulator UPS batteries', code: 'REQ-2026-0023', by: 'K. Menon', value: '₹1,64,000.00', step: 'With you to select', on: '01-12-2026' },
        { what: 'Workshop safety goggles', code: 'REQ-2026-0024', by: 'Arjun Nair', value: '₹9,600.00', step: 'Collecting quotations', on: '05-12-2026' },
        { what: 'Split ACs for the lab, and 2 more', code: 'REQ-2026-0014', by: 'Arjun Nair', value: '₹1,42,760.00', step: 'Ordered · on the way', on: '18-11-2026' },
        { what: 'Bilge pump motor, training ship model', code: 'REQ-2026-0022', by: 'K. Menon', value: '₹38,400.00', step: 'Urgent · Manager choosing the vendor', on: '17-12-2026' }
      ]
    };`,
});
