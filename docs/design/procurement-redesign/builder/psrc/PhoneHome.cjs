module.exports = () => ({
  title: "Phone: purchase requests home",
  header: `  <header style="background: #fff; border-bottom: 1px solid #DCE1E8; padding: 14px 16px 12px; display: flex; flex-direction: column; gap: 10px">
    <div style="display: flex; align-items: center; gap: 8px"><div style="width: 26px; height: 26px; border-radius: 5px; background: #0F172A; color: #fff; display: flex; align-items: center; justify-content: center; font-weight: 600; font-size: 10px">CL</div><span style="font-size: 13px; font-weight: 600">[Client name]</span><span style="margin-left: auto; font-size: 12.5px; color: #475569">Dr. R. Menon · Dean</span></div>
    <div style="display: flex; align-items: center"><h1 style="margin: 0; font-size: 20px; line-height: 28px; font-weight: 600; flex: 1">Purchase requests</h1><a href="PhoneNew.dc.html" style="height: 36px; display: inline-flex; align-items: center; padding: 0 12px; border-radius: 6px; background: #1D4ED8; color: #fff; font-weight: 500; font-size: 13.5px">+ New</a></div>
  </header>`,
  body: `    <div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px">
      <sc-for list="{{ tiles }}" as="t" hint-placeholder-count="6">
        <a href="{{ t.href }}" class="card" style="padding: 12px; display: flex; flex-direction: column; gap: 2px; color: #0F172A; border-top: 3px solid {{ t.edge }}; min-height: 44px"><span style="font-size: 24px; font-weight: 600; line-height: 30px">{{ t.n }}</span><span style="font-size: 13px; color: #334155">{{ t.label }}</span><span class="mono" style="font-size: 11.5px; color: #5F6B7E">{{ t.sub }}</span></a>
      </sc-for>
    </div>
    <div style="display: flex; flex-direction: column; gap: 8px">
      <div class="lbl" style="letter-spacing: .05em">WAITING FOR YOUR APPROVAL</div>
      <sc-for list="{{ waiting }}" as="w" hint-placeholder-count="3">
        <a href="{{ w.href }}" class="card" style="padding: 10px 12px; display: flex; flex-direction: column; gap: 2px; color: #0F172A"><span style="display: flex; gap: 8px"><b style="font-weight: 600; flex: 1">{{ w.what }}</b><span class="mono" style="font-size: 12.5px">{{ w.amt }}</span></span><span style="font-size: 12.5px; color: #475569">{{ w.sub }}</span></a>
      </sc-for>
    </div>`,
  footer: `  <nav aria-label="App" style="background: #fff; border-top: 1px solid #DCE1E8; display: flex; justify-content: space-around; padding: 6px 0 10px">
    <a href="#" style="display: flex; flex-direction: column; align-items: center; gap: 2px; font-size: 11px; color: #5F6B7E; min-width: 64px; min-height: 44px; justify-content: center"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5V21H15v-7H9v7H3z"/></svg>Home</a>
    <a href="#" aria-current="page" style="display: flex; flex-direction: column; align-items: center; gap: 2px; font-size: 11px; color: #1D4ED8; font-weight: 600; min-width: 64px; min-height: 44px; justify-content: center"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h8"/></svg>Purchases</a>
    <a href="#" style="display: flex; flex-direction: column; align-items: center; gap: 2px; font-size: 11px; color: #5F6B7E; min-width: 64px; min-height: 44px; justify-content: center"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>Alerts</a>
    <a href="#" style="display: flex; flex-direction: column; align-items: center; gap: 2px; font-size: 11px; color: #5F6B7E; min-width: 64px; min-height: 44px; justify-content: center"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>Me</a>
  </nav>`,
  vals: `    return {
      tiles: [
        { n: '3', label: 'Waiting for your approval', sub: '', href: 'PhoneApprove.dc.html', edge: '#1D4ED8' },
        { n: '2', label: 'Payments to approve', sub: '₹46,860.00', href: 'PhonePayApprove.dc.html', edge: '#1D4ED8' },
        { n: '1', label: 'Your requests in progress', sub: '', href: 'PhoneRequests.dc.html', edge: '#DCE1E8' },
        { n: '1', label: 'Ordered, on the way to you', sub: '', href: 'PhoneRequests.dc.html', edge: '#DCE1E8' },
        { n: '0', label: 'Assets to register', sub: '', href: 'PhoneRegister.dc.html', edge: '#DCE1E8' },
        { n: '4', label: 'Your department’s in progress', sub: 'shown to heads', href: 'PhoneRequests.dc.html', edge: '#DCE1E8' }
      ],
      waiting: [
        { what: 'Split ACs for the lab, and 2 more', amt: '₹1,42,760.00', sub: 'REQ-2026-0014 · the purchase · 2 days', href: 'PhoneApprove.dc.html' },
        { what: 'Payment: Kerala Furnishers, part 1', amt: '₹31,860.00', sub: 'PAY-2026-0014 · 50% on delivery · 4 days', href: 'PhonePayApprove.dc.html' },
        { what: 'Chemistry lab glassware', amt: '₹33,600.00', sub: 'REQ-2026-0017 · the purchase · 1 day', href: 'PhoneApprove.dc.html' }
      ]
    };`,
});
