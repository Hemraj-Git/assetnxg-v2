module.exports = (p) => ({
  title: "Record goods received",
  h: 1380,
  nav: "Purchases",
  badge: 4,
  crumb: '<a href="OrdersList.dc.html">Orders</a> › <a href="MarkReceived.dc.html" class="mono">PO-2026-0007</a> › Record goods received',
  initials: "MT",
  user: "M. Thomas",
  role: "Procurement Executive",
  body: `    <div style="padding: 20px 28px 48px; display: flex; flex-direction: column; gap: 16px; max-width: 1320px; box-sizing: border-box; width: 100%">
      <a href="MarkReceived.dc.html" style="font-size: 13px; display: inline-flex; align-items: center; gap: 6px"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>Back to REQ-2026-0010</a>
      <div>
        <h1 style="margin: 0; font-size: 24px; line-height: 32px; font-weight: 600">Record goods received</h1>
        <div style="color: #475569; font-size: 13.5px">PO-2026-0007 · Kerala Furnishers · lab stools for Basic Sciences · second delivery (the first, GRN-2026-0005, brought 18 stools)</div>
      </div>
      <div style="display: flex; flex-wrap: wrap; gap: 18px; align-items: flex-start">
        <div style="flex: 999 1 560px; min-width: 0; display: flex; flex-direction: column; gap: 14px">
          <section class="card" style="padding: 16px 18px; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px 16px">
            <h2 style="margin: 0; font-size: 15px; font-weight: 600; grid-column: span 3">1 · When it came</h2>
            <label style="display: flex; flex-direction: column; gap: 5px"><span style="font-size: 13px; font-weight: 500">Arrived on</span><input class="fld" value="21-12-2026"></label>
            <label style="display: flex; flex-direction: column; gap: 5px"><span style="font-size: 13px; font-weight: 500">Delivery note (challan) no.</span><input class="fld" value="KF/DC/1093"></label>
            <div style="font-size: 12.5px; color: #5F6B7E; align-self: end; padding-bottom: 8px">The vendor said “partly dispatched” on 19-12-2026.</div>
          </section>

          <section class="card" style="padding: 16px 18px; display: flex; flex-direction: column; gap: 10px">
            <h2 style="margin: 0; font-size: 15px; font-weight: 600">2 · What came</h2>
            <div style="overflow-x: auto">
              <table style="width: 100%; border-collapse: collapse; font-size: 13.5px; min-width: 820px">
                <thead><tr style="text-align: left; color: #5F6B7E; font-size: 12px"><th style="padding: 6px 8px">Item</th><th style="padding: 6px 8px; text-align: right">Still due</th><th style="padding: 6px 8px; width: 80px">Received</th><th style="padding: 6px 8px; width: 80px">Accepted</th><th style="padding: 6px 8px; width: 80px">Rejected</th><th style="padding: 6px 8px">Condition or reason</th><th style="padding: 6px 8px; width: 120px">Warranty until</th></tr></thead>
                <tbody>
                  <tr style="border-top: 1px solid #E6EAF0; vertical-align: top"><td style="padding: 8px"><div style="font-weight: 500">Lab stool, height adjustable</div><div style="font-size: 12px; color: #5F6B7E">Asset · 30 ordered · 18 accepted before</div></td><td class="mono" style="padding: 8px; text-align: right">12</td><td style="padding: 8px"><input class="fld mono" value="12" style="text-align: right"></td><td style="padding: 8px"><input class="fld mono" value="10" style="text-align: right"></td><td style="padding: 8px"><input class="fld mono" value="2" style="text-align: right; border-color: #B45309"></td><td style="padding: 8px"><input class="fld" value="Seat cracked on 2"><div style="font-size: 12px; color: #7C2D12; margin-top: 4px">Needed when something is rejected</div></td><td style="padding: 8px"><input class="fld" value="20-12-2027"></td></tr>
                  <tr style="border-top: 1px solid #E6EAF0; vertical-align: top"><td style="padding: 8px"><div style="font-weight: 500">Caster wheel set</div><div style="font-size: 12px; color: #5F6B7E">Consumable · 30 ordered · none before</div></td><td class="mono" style="padding: 8px; text-align: right">30</td><td style="padding: 8px"><input class="fld mono" value="30" style="text-align: right"></td><td style="padding: 8px"><input class="fld mono" value="30" style="text-align: right"></td><td style="padding: 8px"><input class="fld mono" value="0" style="text-align: right"></td><td style="padding: 8px"><input class="fld" placeholder="Optional"></td><td style="padding: 8px"><input class="fld" placeholder="—"></td></tr>
                </tbody>
              </table>
            </div>
            <div style="font-size: 12.5px; color: #475569; display: flex; gap: 6px; align-items: center">${p.clock("#B45309")}Only accepted goods count. The 2 rejected stools stay due; their replacements are recorded as another delivery.</div>
          </section>

          <section class="card" style="padding: 16px 18px; display: flex; flex-direction: column; gap: 8px">
            <h2 style="margin: 0; font-size: 15px; font-weight: 600">3 · Documents that came with it <span style="font-weight: 400; color: #5F6B7E; font-size: 13px">from the PO's list, still to receive</span></h2>
            <sc-for list="{{ docs }}" as="d" hint-placeholder-count="2">
              <div style="display: flex; flex-wrap: wrap; align-items: center; gap: 10px; padding: 8px 0; border-top: 1px solid #EEF1F5">
                <label style="display: flex; gap: 8px; align-items: center; flex: 1 1 220px; font-weight: 500"><input type="checkbox" checked="{{ d.on }}">{{ d.name }}</label>
                <span style="font-size: 12.5px; color: #5F6B7E">{{ d.file }}</span>
                <button type="button" class="btn" style="height: 30px; font-size: 13px">Attach</button>
              </div>
            </sc-for>
            <div style="font-size: 12.5px; color: #5F6B7E">Ticked documents are marked received on the PO, with this file. A document that comes later is marked on the PO's documents list.</div>
          </section>

          <section class="card" style="padding: 16px 18px; display: flex; flex-direction: column; gap: 10px">
            <h2 style="margin: 0; font-size: 15px; font-weight: 600">4 · Photos of the goods <span style="font-weight: 400; color: #5F6B7E; font-size: 13px">optional · JPEG, PNG or WebP, up to 25 MB each</span></h2>
            <div style="display: flex; gap: 10px; flex-wrap: wrap">
              <div style="width: 120px; height: 90px; border-radius: 6px; background: #E9EDF2; display: flex; align-items: flex-end; padding: 6px; box-sizing: border-box; font-size: 11.5px; color: #475569">cracked-seat-1.jpg</div>
              <div style="width: 120px; height: 90px; border-radius: 6px; background: #E9EDF2; display: flex; align-items: flex-end; padding: 6px; box-sizing: border-box; font-size: 11.5px; color: #475569">boxes.jpg</div>
              <button type="button" style="width: 120px; height: 90px; border-radius: 6px; border: 1px dashed #7A8597; background: #fff; font: 500 13px 'IBM Plex Sans', sans-serif; color: #334155; cursor: pointer">+ Add photos</button>
            </div>
          </section>

          <section class="card" style="padding: 16px 18px; display: flex; flex-direction: column; gap: 6px">
            <label style="display: flex; flex-direction: column; gap: 5px"><span style="font-size: 15px; font-weight: 600">5 · Notes <span style="font-weight: 400; color: #5F6B7E; font-size: 13px">(optional)</span></span><textarea class="fld" rows="2" placeholder="e.g. The vendor will replace the 2 stools next week"></textarea></label>
          </section>
        </div>

        <aside style="flex: 1 1 300px; position: sticky; top: 16px; display: flex; flex-direction: column; gap: 12px">
          <section class="card" style="padding: 16px; display: flex; flex-direction: column; gap: 10px">
            <h2 style="margin: 0; font-size: 14px; font-weight: 600">This delivery</h2>
            <div style="display: flex; justify-content: space-between; font-size: 13px"><span style="color: #5F6B7E">Accepted</span><span>10 stools · 30 caster sets</span></div>
            <div style="display: flex; justify-content: space-between; font-size: 13px"><span style="color: #5F6B7E">Rejected</span><span style="color: #B45309">2 stools</span></div>
            <div style="display: flex; justify-content: space-between; font-size: 13px"><span style="color: #5F6B7E">Still due after this</span><span>2 stools</span></div>
            <div style="display: flex; justify-content: space-between; font-size: 13px"><span style="color: #5F6B7E">Documents</span><span>2 of 2 ticked</span></div>
            <div style="border-top: 1px solid #EEF1F5; padding-top: 10px; font-size: 12.5px; color: #475569">Saved as GRN-2026-0008, <b>not yet marked received</b>: nothing changes on the PO or in the inventory until you mark it. Until then no other delivery can be recorded on this PO.</div>
            <button class="btn btn-p" style="justify-content: center">Save the delivery</button>
            <a class="btn" href="MarkReceived.dc.html" style="justify-content: center; text-decoration: none">Cancel</a>
          </section>
        </aside>
      </div>
    </div>`,
  vals: `    return {
      docs: [
        { name: 'Delivery note (challan)', file: 'KF-DC-1093.pdf', on: true },
        { name: 'Warranty card', file: 'Warranty-stools.pdf', on: true }
      ]
    };`,
});
