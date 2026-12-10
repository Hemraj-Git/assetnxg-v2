module.exports = (p) => ({
  title: "Assets to register",
  h: 980,
  nav: "Purchases",
  badge: 2,
  hide: ["Payments", "Reports", "ASSETS", "Assets", "Spares &amp; inventory"],
  crumb: 'Purchases › Assets to register',
  initials: "AN",
  user: "Arjun Nair",
  role: "Faculty · Marine Engineering",
  body: `    <div style="padding: 24px 28px 48px; display: flex; flex-direction: column; gap: 16px; max-width: 1320px; box-sizing: border-box; width: 100%">
      <div><h1 style="margin: 0; font-size: 24px; line-height: 32px; font-weight: 600">Assets to register</h1><div style="color: #475569; font-size: 13.5px">Each asset you received waits here until you say where it is. A reminder comes after 2 days, and your HOD is told.</div></div>
      <div style="display: flex; flex-wrap: wrap; gap: 16px; align-items: flex-start">
        <section class="card" style="flex: 999 1 560px; min-width: 0; overflow: hidden">
          <div style="overflow-x: auto">
            <table style="width: 100%; border-collapse: collapse; font-size: 13.5px; min-width: 640px">
              <thead><tr style="text-align: left; color: #5F6B7E; font-size: 12px; background: #F6F7F9"><th style="padding: 9px 16px">Asset</th><th style="padding: 9px 8px">Request</th><th style="padding: 9px 8px">Given to</th><th style="padding: 9px 8px">Issued</th><th style="padding: 9px 16px" aria-label="Register"></th></tr></thead>
              <tbody>
                <sc-for list="{{ rows }}" as="r" hint-placeholder-count="4">
                  <tr style="border-top: 1px solid #E6EAF0; background: {{ r.bg }}">
                    <td style="padding: 10px 16px; font-weight: 500">{{ r.name }}</td>
                    <td class="mono" style="padding: 10px 8px; font-size: 12.5px">{{ r.req }}</td>
                    <td style="padding: 10px 8px">{{ r.to }}</td>
                    <td style="padding: 10px 8px; color: {{ r.ink }}">{{ r.issued }}</td>
                    <td style="padding: 10px 16px; text-align: right"><button class="btn" style="height: 30px; font-size: 13px; border-color: {{ r.btnLine }}; color: {{ r.btnInk }}">Register</button></td>
                  </tr>
                </sc-for>
              </tbody>
            </table>
          </div>
        </section>
        <section class="card" style="flex: 1 1 360px; border: 1.5px solid #1D4ED8; overflow: hidden">
          <div style="background: #EAF0FE; padding: 10px 16px; font-weight: 600; color: #1E3A8A">Register: Split AC 1.5 Ton (unit 1 of 4)</div>
          <form style="padding: 14px 16px; display: flex; flex-direction: column; gap: 11px">
            <label style="display: flex; flex-direction: column; gap: 5px"><span style="font-size: 13px; font-weight: 500">Name</span><input class="fld" value="Split AC 1.5 Ton, Marine Engineering lab"></label>
            <div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px">
              <label style="display: flex; flex-direction: column; gap: 5px"><span style="font-size: 13px; font-weight: 500">Building or block</span><select class="fld"><option>Engineering Block</option></select></label>
              <label style="display: flex; flex-direction: column; gap: 5px"><span style="font-size: 13px; font-weight: 500">Room or area</span><select class="fld"><option>EB-G04 Marine Engg. Lab</option></select></label>
              <label style="display: flex; flex-direction: column; gap: 5px"><span style="font-size: 13px; font-weight: 500">Serial number</span><input class="fld" value="CS15-88213-A"></label>
              <label style="display: flex; flex-direction: column; gap: 5px"><span style="font-size: 13px; font-weight: 500">Installed on</span><input class="fld" value="20-12-2026"></label>
            </div>
            <div style="font-size: 12px; font-weight: 600; color: #5F6B7E; letter-spacing: .04em; padding-top: 4px">SPLIT AC DETAILS (FROM ITS SUB-CATEGORY)</div>
            <div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px">
              <label style="display: flex; flex-direction: column; gap: 5px"><span style="font-size: 13px; font-weight: 500">Capacity (ton)</span><input class="fld" value="1.5"></label>
              <label style="display: flex; flex-direction: column; gap: 5px"><span style="font-size: 13px; font-weight: 500">Star rating</span><input class="fld" value="5"></label>
            </div>
            <div style="font-size: 12.5px; color: #475569; background: #F6F7F9; border-radius: 6px; padding: 8px 10px">It becomes asset AST-…, with the order's documents and a running warranty until 17-12-2029 (from the delivery).</div>
            <div style="display: flex; gap: 8px; justify-content: flex-end"><button type="button" class="btn">Cancel</button><button type="button" class="btn btn-p">Register the asset</button></div>
          </form>
        </section>
      </div>
      <div style="font-size: 12.5px; color: #5F6B7E">Admins see every unit waiting (all departments) and can register on someone's behalf. On the phone it's the "To register" list.</div>
    </div>`,
  vals: `    const r = (name, req, to, issued, on, late) => ({ name, req, to, issued, bg: on ? '#F3F6FE' : '#FFFFFF', ink: late ? '#B45309' : '#475569', btnLine: on ? '#1D4ED8' : '#7A8597', btnInk: on ? '#1D4ED8' : '#0F172A' });
    return {
      rows: [
        r('Split AC 1.5 Ton · unit 1 of 4', 'REQ-2026-0014', 'Arjun Nair', '19-12-2026', true),
        r('Split AC 1.5 Ton · unit 2 of 4', 'REQ-2026-0014', 'Arjun Nair', '19-12-2026'),
        r('Split AC 1.5 Ton · unit 3 of 4', 'REQ-2026-0014', 'Arjun Nair', '19-12-2026'),
        r('Split AC 1.5 Ton · unit 4 of 4', 'REQ-2026-0014', 'Arjun Nair', '19-12-2026'),
        r('Welding transformer 300 A', 'REQ-2026-0006', 'Arjun Nair', '14-12-2026 · 6 days', false, true)
      ]
    };`,
});
