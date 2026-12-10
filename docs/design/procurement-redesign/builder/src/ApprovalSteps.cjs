module.exports = (p) => ({
  title: "Setup: who approves what",
  h: 1560,
  nav: "Who approves what",
  badge: 0,
  setup: true,
  crumb: "Setup › Who approves what",
  initials: "KV",
  user: "K. Varma",
  role: "Admin",
  body: `    <div style="padding: 24px 28px 48px; display: flex; flex-direction: column; gap: 16px; max-width: 1320px; box-sizing: border-box; width: 100%">
      <div><h1 style="margin: 0; font-size: 24px; line-height: 32px; font-weight: 600">Who approves what</h1><div style="color: #475569; font-size: 13.5px">Requests already sent keep the steps they started with. Every change is recorded.</div></div>
      <nav aria-label="Route" style="display: flex; gap: 4px; border-bottom: 1px solid #DCE1E8"><a href="#" style="padding: 8px 12px; font-weight: 600; color: #1D4ED8; border-bottom: 2px solid #1D4ED8; margin-bottom: -1px; text-decoration: none">Standard requests</a><a href="#" style="padding: 8px 12px; color: #334155; text-decoration: none">Urgent requests</a></nav>
      <section class="card" style="padding: 12px 16px; background: #F6F7F9; font-size: 13.5px">
        <div class="lbl" style="margin-bottom: 4px">WHO APPROVES, BY AMOUNT</div>
        <div><b style="font-weight: 600">Up to ₹1,00,000:</b> HOD (the need) → HOD selects → Procurement Manager → Dean</div>
        <div><b style="font-weight: 600">Above ₹1,00,000:</b> HOD (the need) → HOD selects → Procurement Manager → Dean → Director</div>
      </section>
      <sc-for list="{{ stages }}" as="s" hint-placeholder-count="4">
        <section class="card" style="padding: 14px 16px; display: flex; flex-direction: column; gap: 4px">
          <div style="display: flex; align-items: center; gap: 10px"><h2 style="margin: 0; font-size: 15px; font-weight: 600">{{ s.title }}</h2><span style="font-size: 12.5px; color: #5F6B7E">{{ s.sub }}</span><button class="btn" style="margin-left: auto; height: 30px; font-size: 13px">+ Add step</button></div>
          <sc-for list="{{ s.steps }}" as="t" hint-placeholder-count="3">
            <div style="display: flex; flex-wrap: wrap; gap: 12px; align-items: center; border-top: 1px solid #EEF1F5; padding: 9px 0; font-size: 13.5px; color: {{ t.ink }}">
              <span class="mono" style="width: 18px; color: #5F6B7E">{{ t.pos }}</span>
              <span style="flex: 1 1 360px"><b style="font-weight: 500">{{ t.name }}</b><br><span style="font-size: 12.5px; color: #5F6B7E">{{ t.who }}</span></span>
              <span style="width: 220px; font-size: 13px">{{ t.band }}</span>
              <label style="display: flex; gap: 6px; align-items: center; font-size: 13px; width: 60px"><input type="checkbox" checked="{{ t.on }}">On</label>
              <span style="display: flex; gap: 4px"><button class="btn" aria-label="Move up" style="width: 30px; height: 30px; padding: 0; justify-content: center; border-color: #DCE1E8">↑</button><button class="btn" aria-label="Move down" style="width: 30px; height: 30px; padding: 0; justify-content: center; border-color: #DCE1E8">↓</button></span>
              <a href="#" style="font-size: 13px">Change</a><a href="#" style="font-size: 13px; color: #B91C1C">Remove</a>
            </div>
          </sc-for>
        </section>
      </sc-for>
      <section class="card" style="padding: 16px 18px; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px 16px">
        <h2 style="margin: 0; font-size: 15px; font-weight: 600; grid-column: span 3">Rules</h2>
        <label style="display: flex; flex-direction: column; gap: 5px"><span style="font-size: 13px; font-weight: 500">Minimum quotations</span><input class="fld" value="2"><span style="font-size: 12px; color: #5F6B7E">Before a quotation can be chosen (urgent: 1)</span></label>
        <label style="display: flex; flex-direction: column; gap: 5px"><span style="font-size: 13px; font-weight: 500">Remind approvers after (days)</span><input class="fld" value="2"><span style="font-size: 12px; color: #5F6B7E">0: no reminders</span></label>
        <div style="display: flex; flex-direction: column; gap: 8px; font-size: 13.5px"><label style="display: flex; gap: 8px"><input type="checkbox" checked>One approval per person</label><label style="display: flex; gap: 8px"><input type="checkbox" checked>Amounts include tax</label></div>
        <label style="display: flex; flex-direction: column; gap: 5px"><span style="font-size: 13px; font-weight: 500">PO number prefix</span><input class="fld" value="PO"><span style="font-size: 12px; color: #5F6B7E">Numbers read PO-2026-0001</span></label>
        <label style="display: flex; flex-direction: column; gap: 5px"><span style="font-size: 13px; font-weight: 500">Number ends with</span><input class="fld" placeholder="e.g. v1"></label>
        <label style="display: flex; flex-direction: column; gap: 5px"><span style="font-size: 13px; font-weight: 500">Told when a PO is issued</span><select class="fld"><option>Capt. K. Rao (Director), S. Fernandes (Accounts)</option></select></label>
        <label style="display: flex; flex-direction: column; gap: 5px; grid-column: span 3"><span style="font-size: 13px; font-weight: 500">Deliver to <span style="font-weight: 400; color: #5F6B7E">copied onto each new PO; blank uses your address from PO terms</span></span><input class="fld" placeholder="[Store address]"></label>
        <div style="grid-column: span 3; display: flex; justify-content: flex-end"><button class="btn btn-p">Save rules</button></div>
      </section>
    </div>`,
  vals: `    const T = (pos, name, who, band, on) => ({ pos, name, who, band, on: on !== false, ink: on === false ? '#5F6B7E' : '#0F172A' });
    const HEAD = 'The head of the requester’s department (or the head above, when the requester is the head)';
    return {
      stages: [
        { title: 'The need', sub: 'After the request is sent', steps: [T('1', 'HOD', HEAD, 'Any amount')] },
        { title: 'The purchase', sub: 'After the HOD selects a quotation (urgent: after the Manager chooses the vendor)', steps: [T('1', 'Procurement Manager', 'Anyone with the role: Procurement Manager', 'Any amount'), T('2', 'Dean', 'Anyone with the role: Dean', 'Any amount'), T('3', 'Director', 'Anyone with the role: Director', 'Above ₹1,00,000')] },
        { title: 'Purchase orders', sub: 'Standard and urgent', steps: [T('1', 'Accounts', 'Anyone with the role: Accounts', 'Any amount')] },
        { title: 'Payments', sub: 'Standard and urgent · none on: payments go straight to Accounts', steps: [T('1', 'Dean', 'Anyone with the role: Dean', 'Any amount'), T('2', 'Director', 'Anyone with the role: Director', 'Any amount'), T('3', 'Head of Accounts', 'Anyone with the role: Accounts', 'Above ₹5,00,000', false)] }
      ]
    };`,
});
