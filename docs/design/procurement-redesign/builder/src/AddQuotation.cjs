module.exports = (p) => ({
  title: "Add a quotation",
  h: 1120,
  nav: "Purchases",
  badge: 5,
  crumb: '<a href="Purchases.dc.html">Purchases</a> › <a href="Quotations.dc.html" class="mono">REQ-2026-0019</a> › Add a quotation',
  initials: "MT",
  user: "M. Thomas",
  role: "Procurement Executive",
  body: `    <div style="padding: 20px 28px 48px; display: flex; flex-direction: column; gap: 16px; max-width: 1320px; box-sizing: border-box; width: 100%">
      <a href="Quotations.dc.html" style="font-size: 13px; display: inline-flex; align-items: center; gap: 6px"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>Back to REQ-2026-0019</a>
      <div><h1 style="margin: 0; font-size: 24px; line-height: 32px; font-weight: 600">Add a quotation</h1><div style="color: #475569; font-size: 13.5px">Digital oscilloscopes for the Marine Electrical lab · 2 items</div></div>
      <ol aria-label="Steps" style="list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 6px">
        <sc-for list="{{ steps }}" as="s" hint-placeholder-count="5">
          <li style="display: flex; flex-direction: column; gap: 6px"><div style="height: 4px; border-radius: 2px; background: {{ s.bar }}"></div><div style="font-size: 13px; font-weight: 600; color: {{ s.ink }}">{{ s.n }} · {{ s.label }}</div><div style="font-size: 12px; color: #5F6B7E">{{ s.sub }}</div></li>
        </sc-for>
      </ol>
      <div style="display: flex; flex-wrap: wrap; gap: 18px; align-items: flex-start">
        <section class="card" style="flex: 999 1 560px; min-width: 0; padding: 18px 20px; display: flex; flex-direction: column; gap: 14px">
          <h2 style="margin: 0; font-size: 17px; font-weight: 600">Prices from Rigel Electronics</h2>
          <div style="display: grid; grid-template-columns: minmax(0, 2.4fr) 140px 90px minmax(0, 1fr); gap: 10px; font-size: 12px; color: #5F6B7E"><span>Item</span><span>Price each (₹)</span><span>Tax %</span><span style="text-align: right">Line total with tax</span></div>
          <sc-for list="{{ lines }}" as="l" hint-placeholder-count="2">
            <div style="display: grid; grid-template-columns: minmax(0, 2.4fr) 140px 90px minmax(0, 1fr); gap: 10px; align-items: center; border-top: 1px solid #EEF1F5; padding-top: 10px">
              <div><div style="font-weight: 500">{{ l.name }}</div><div style="font-size: 12.5px; color: #5F6B7E">{{ l.qty }} · estimate {{ l.est }} each</div></div>
              <input class="fld mono" aria-label="Price each" value="{{ l.price }}" style="text-align: right">
              <input class="fld mono" aria-label="Tax percent" value="{{ l.tax }}" style="text-align: right">
              <div class="mono" style="text-align: right">{{ l.total }}</div>
            </div>
          </sc-for>
          <div style="display: flex; justify-content: flex-end; gap: 24px; border-top: 1px solid #DCE1E8; padding-top: 10px; font-size: 13.5px"><span style="color: #475569">Before tax <b class="mono" style="color: #0F172A; font-weight: 500">₹2,00,400.00</b></span><span style="color: #475569">Tax <b class="mono" style="color: #0F172A; font-weight: 500">₹36,072.00</b></span><span>Total <b class="mono" style="font-weight: 600">₹2,36,472.00</b></span></div>
          <div style="display: flex; gap: 8px; border-top: 1px solid #EEF1F5; padding-top: 12px"><button class="btn">Back</button><button class="btn btn-p" style="margin-left: auto">Continue: specification</button></div>
        </section>
        <aside style="flex: 1 1 300px; display: flex; flex-direction: column; gap: 12px">
          <section class="card" style="padding: 14px 16px; display: flex; flex-direction: column; gap: 8px; font-size: 13px">
            <div style="display: flex; align-items: center"><h2 style="margin: 0; font-size: 14px; font-weight: 600">1 · Vendor</h2><a href="#" style="margin-left: auto">Change</a></div>
            <div style="font-weight: 500">Rigel Electronics, Chennai</div>
            <div style="color: #475569">Their reference RE-1182 · quoted on 08-12-2026 · valid until 07-01-2027 · delivery in 14 days</div>
            <div style="font-size: 12px; color: #5F6B7E; border-top: 1px solid #EEF1F5; padding-top: 8px">Not in the list? “+ Add a new vendor” asks for the name, contact person, phone and email; it joins the Vendors list, where an Admin adds the rest.</div>
          </section>
          <section class="card" style="padding: 14px 16px; display: flex; flex-direction: column; gap: 6px; font-size: 13px">
            <h2 style="margin: 0; font-size: 14px; font-weight: 600">Still to come</h2>
            <div><b style="font-weight: 500">3 · Specification:</b> <span style="color: #475569">does it meet it? Untick if it offers a different make, size or model.</span></div>
            <div><b style="font-weight: 500">4 · Terms:</b> <span style="color: #475569">the vendor's terms (payment, warranty, installation, what they deliver) and notes.</span></div>
            <div><b style="font-weight: 500">5 · Quotation file:</b> <span style="color: #475569">PDF or photo, up to 25 MB, or tick “No file: the prices came by phone or in the email's text”.</span></div>
          </section>
          <div style="font-size: 12.5px; color: #5F6B7E">Back keeps everything. Each step is checked before Continue, with the error at the field. Change on a saved quotation opens these same steps; Withdraw keeps it on record, marked withdrawn.</div>
        </aside>
      </div>
    </div>`,
  vals: `    const st = (n, label, sub, k) => ({ n, label, sub, bar: k === 'd' ? '#15803D' : k === 'n' ? '#1D4ED8' : '#DCE1E8', ink: k === 'l' ? '#5F6B7E' : '#0F172A' });
    return {
      steps: [st('1', 'Vendor', 'Rigel Electronics', 'd'), st('2', 'Prices', 'Each item, with tax', 'n'), st('3', 'Specification', 'Does it meet it?', 'l'), st('4', 'Terms', 'Vendor terms, notes', 'l'), st('5', 'Quotation file', 'Or none', 'l')],
      lines: [
        { name: 'Digital storage oscilloscope, 100 MHz, 4 ch', qty: '3 Nos', est: '₹62,000.00', price: '63,600.00', tax: '18', total: '₹2,25,144.00' },
        { name: 'Passive probes, 10:1', qty: '12 Nos', est: '₹2,000.00', price: '800.00', tax: '18', total: '₹11,328.00' }
      ]
    };`,
});
