module.exports = (p) => ({
  title: "Compare and select a quotation",
  h: 1220,
  nav: "Purchases",
  badge: 1,
  hide: ["Payments"],
  crumb: '<a href="Purchases.dc.html">Purchases</a> › <a href="Quotations.dc.html" class="mono">REQ-2026-0019</a> › Compare and select',
  initials: "PV",
  user: "Dr. P. Varghese",
  role: "HOD · Marine Electrical",
  body: `    <div style="padding: 20px 28px 0; display: flex; flex-direction: column; gap: 16px; max-width: 1320px; box-sizing: border-box; width: 100%">
      <a href="Quotations.dc.html" style="font-size: 13px; display: inline-flex; align-items: center; gap: 6px"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>Back to REQ-2026-0019</a>
      <div>
        <h1 style="margin: 0; font-size: 24px; line-height: 32px; font-weight: 600">Compare and select a quotation</h1>
        <div style="color: #475569; font-size: 13.5px">Digital oscilloscopes for the Marine Electrical lab · 3 oscilloscopes and 12 probes · sent to you by M. Thomas on 09-12-2026</div>
      </div>
      <section class="card" style="overflow-x: auto">
        <div style="min-width: 920px">
          <div style="display: grid; grid-template-columns: 210px repeat(3, minmax(0, 1fr)); border-bottom: 1px solid #DCE1E8">
            <div style="padding: 14px 16px; font-size: 12px; color: #5F6B7E; align-self: end">3 quotations · 2 valid</div>
            <sc-for list="{{ vendors }}" as="v" hint-placeholder-count="3">
              <div style="padding: 14px 16px; display: flex; flex-direction: column; gap: 6px; background: {{ v.bg }}; border-left: 1px solid #DCE1E8; border-top: 3px solid {{ v.edge }}">
                <div style="display: flex; flex-wrap: wrap; gap: 6px; align-items: center"><span style="font-weight: 600; color: {{ v.ink }}">{{ v.name }}</span><sc-if value="{{ v.lowest }}" hint-placeholder-val="{{ false }}"><span style="font-size: 11.5px; background: #E7F4EB; color: #14532D; border-radius: 4px; padding: 0 6px; font-weight: 500">Lowest total</span></sc-if><sc-if value="{{ v.expired }}" hint-placeholder-val="{{ false }}"><span style="font-size: 11.5px; background: #FCF1E3; color: #7C2D12; border-radius: 4px; padding: 0 6px; font-weight: 500">Expired</span></sc-if></div>
                <div style="font-size: 22px; font-weight: 600; line-height: 30px; color: {{ v.ink }}" class="mono">{{ v.total }}</div>
                <div style="font-size: 12px; color: #5F6B7E">total with tax · <span class="mono">{{ v.code }}</span></div>
                <sc-if value="{{ v.canPick }}" hint-placeholder-val="{{ true }}"><button class="btn" onClick="{{ v.pick }}" aria-pressed="{{ v.on }}" style="margin-top: 4px; justify-content: center; border-color: {{ v.btnLine }}; background: {{ v.btnBg }}; color: {{ v.btnInk }}">{{ v.btn }}</button></sc-if>
                <sc-if value="{{ v.expired }}" hint-placeholder-val="{{ false }}"><button class="btn" disabled style="margin-top: 4px; justify-content: center; border-color: #DCE1E8; color: #5F6B7E; cursor: not-allowed">Expired 05-12-2026</button></sc-if>
              </div>
            </sc-for>
          </div>
          <sc-for list="{{ rows }}" as="r" hint-placeholder-count="11">
            <div style="display: grid; grid-template-columns: 210px repeat(3, minmax(0, 1fr)); border-top: 1px solid #EEF1F5">
              <div style="padding: 10px 16px; font-size: 13px; color: #475569; font-weight: 500">{{ r.label }}</div>
              <sc-for list="{{ r.cells }}" as="c" hint-placeholder-count="3">
                <div style="padding: 10px 16px; font-size: 13.5px; border-left: 1px solid #EEF1F5; background: {{ c.bg }}; color: {{ c.ink }}; font-weight: {{ c.w }}">{{ c.t }}</div>
              </sc-for>
            </div>
          </sc-for>
        </div>
      </section>
      <div style="font-size: 12.5px; color: #5F6B7E">The lowest total is marked, not chosen for you. Ratings are the average the procurement team gave after earlier orders.</div>
    </div>
    <div style="position: sticky; bottom: 0; margin-top: 16px; background: #fff; border-top: 1px solid #DCE1E8; box-shadow: 0 -4px 12px rgba(15,23,42,.06)">
      <div style="padding: 14px 28px; display: flex; flex-wrap: wrap; gap: 16px; align-items: flex-end; max-width: 1320px; box-sizing: border-box">
        <div style="flex: 0 1 280px"><div class="lbl">Your choice</div><div style="font-weight: 600">{{ pickedName }}</div><div class="mono" style="font-size: 13px; color: #475569">{{ pickedTotal }}</div></div>
        <label style="flex: 1 1 380px; display: flex; flex-direction: column; gap: 5px"><span style="font-size: 13px; font-weight: 500">Why this one? <span style="font-weight: 400; color: #5F6B7E">(needed)</span></span><input class="fld" placeholder="{{ reason }}"></label>
        <div style="display: flex; gap: 8px; flex-wrap: wrap">
          <button class="btn">Ask for more quotations…</button>
          <button class="btn btn-p">{{ cta }}</button>
        </div>
      </div>
    </div>`,
  vals: `    const picked = (this.state && this.state.picked) || 'tl';
    const V = [
      { id: 'tl', name: 'TechnoLab Instruments', code: 'QT-2026-0040', total: '₹2,47,800.00', lowest: false, expired: false, reason: '3-year warranty with installation and training included; rated 4.6 of 5.' },
      { id: 're', name: 'Rigel Electronics', code: 'QT-2026-0042', total: '₹2,36,472.00', lowest: true, expired: false, reason: 'Lowest total and meets the specification.' },
      { id: 'st', name: 'Scientific Traders', code: 'QT-2026-0037', total: '₹2,30,100.00', lowest: false, expired: true, reason: '' }
    ];
    const cols = V.map((v) => ({ on: v.id === picked, expired: v.expired }));
    const cell = (i, t, strong) => ({ t, bg: cols[i].on ? '#F3F6FE' : '#FFFFFF', ink: cols[i].expired ? '#5F6B7E' : '#0F172A', w: strong ? '600' : '400' });
    const row = (label, a, b, c, strong) => ({ label, cells: [cell(0, a, strong), cell(1, b, strong), cell(2, c, strong)] });
    const me = V.find((v) => v.id === picked);
    return {
      vendors: V.map((v) => {
        const on = v.id === picked;
        return { ...v, canPick: !v.expired, on: on ? 'true' : 'false', bg: on ? '#F3F6FE' : '#FFFFFF', edge: on ? '#1D4ED8' : 'transparent', ink: v.expired ? '#5F6B7E' : '#0F172A', btn: on ? 'Selected' : 'Select this one', btnBg: on ? '#1D4ED8' : '#FFFFFF', btnInk: on ? '#FFFFFF' : '#0F172A', btnLine: on ? '#1D4ED8' : '#7A8597', pick: () => this.setState({ picked: v.id }) };
      }),
      rows: [
        row('Before tax', '₹2,10,000.00', '₹2,00,400.00', '₹1,95,000.00'),
        row('GST 18%', '₹37,800.00', '₹36,072.00', '₹35,100.00'),
        row('Oscilloscope × 3', '₹66,000.00 each', '₹63,600.00 each', '₹61,000.00 each'),
        row('Probes × 12', '₹1,000.00 each', '₹800.00 each', '₹1,000.00 each'),
        row('Meets the specification', 'Yes', 'Yes', 'No: probes are not 10:1 only'),
        row('Delivery', '7 days', '14 days', '10 days'),
        row('Valid until', '03-01-2027', '07-01-2027', 'Expired 05-12-2026'),
        row('Vendor’s terms', '3-year warranty; installation and training included; 100% after delivery', '2-year warranty; training ₹4,000 extra; 50% advance, 50% on delivery', '1-year warranty; no installation; 100% in advance'),
        row('Vendor rating', '4.6 of 5 (9 orders)', 'New vendor, no orders yet', 'Not rated yet (1 order)'),
        row('Quotation file', 'Quote.pdf', 'RE-1182.pdf', 'ST quote.jpg')
      ],
      pickedName: me.name,
      pickedTotal: me.total,
      reason: me.reason,
      cta: 'Select ' + me.name
    };`,
});
