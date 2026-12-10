// Wraps each desktop screen (src/<Name>.cjs) in the AssetNXG shell -> project/<Name>.dc.html
const fs = require("fs");
const path = require("path");
const I = {
  home: '<path d="M3 10.5 12 3l9 7.5V21H15v-7H9v7H3z"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h8"/>',
  wallet: '<rect x="3" y="6" width="18" height="14" rx="2"/><path d="M3 10h18M16 15h2"/>',
  chart: '<path d="M3 3v18h18M8 17v-5M13 17V8M18 17v-9"/>',
  box: '<path d="M21 8 12 3 3 8v8l9 5 9-5zM3 8l9 5 9-5M12 13v8"/>',
  spares: '<path d="M4 7h16v13H4zM9 7V4h6v3"/>',
  setup: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
};
const ico = (k, s = 18) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">${I[k]}</svg>`;
const NAV = [
  ["PROCUREMENT"],
  ["Home", "home", "Home.dc.html"],
  ["Purchases", "file", "Purchases.dc.html"],
  ["Payments", "wallet", "Payments.dc.html"],
  ["Reports", "chart", "#"],
  ["ASSETS"],
  ["Assets", "box", "#"],
  ["Spares &amp; inventory", "spares", "#"],
];
function shell(p) {
  const SETUP = [["SETUP"], ["PO terms", "setup", "POTerms.dc.html"], ["Who approves what", "setup", "ApprovalSteps.dc.html"], ["Vendors", "box", "#"]];
  const nav = NAV.concat(p.setup ? SETUP : []).filter((n) => !(p.hide || []).includes(n[0])).map((n, i) => {
    if (n.length === 1) return `      <div class="lbl" style="padding: ${i ? 14 : 0}px 10px 6px; letter-spacing: .06em">${n[0]}</div>`;
    const on = n[0] === p.nav;
    const badge = n[0] === "Home" && p.badge ? `<span style="margin-left: auto; background: #1D4ED8; color: #fff; border-radius: 10px; font-size: 11.5px; padding: 0 7px">${p.badge}</span>` : "";
    return `      <a class="nav" href="${n[2]}"${on ? ' aria-current="page" style="background: #EAF0FE; color: #1D4ED8; font-weight: 500"' : ""}>${ico(n[1])}${n[0]}${badge}</a>`;
  }).join("\n");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${p.title}</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans:wght@400;500;600&display=swap">
<style>
body{margin:0}
a{color:#1D4ED8;text-decoration:none}a:hover{color:#1E3A8A;text-decoration:underline}
.mono{font-family:'IBM Plex Mono',monospace}
.card{background:#fff;border:1px solid #DCE1E8;border-radius:8px}
.nav{display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:6px;color:#334155;font-size:13.5px}
.btn{display:inline-flex;align-items:center;gap:6px;height:36px;padding:0 14px;border-radius:6px;font:500 13.5px 'IBM Plex Sans',sans-serif;border:1px solid #7A8597;background:#fff;color:#0F172A;cursor:pointer;box-sizing:border-box}
.btn-p{background:#1D4ED8;border-color:#1D4ED8;color:#fff}
.lbl{font-size:12px;color:#5F6B7E;font-weight:500}
.fld{font:inherit;border:1px solid #7A8597;border-radius:6px;padding:7px 10px;background:#fff;color:#0F172A;box-sizing:border-box;width:100%}
th{font-weight:500}
</style>
</helmet>
<div style="display: flex; flex-wrap: wrap; min-height: ${p.h}px; background: #F6F7F9; font-family: 'IBM Plex Sans', sans-serif; color: #0F172A; font-size: 14px; line-height: 20px">
  <aside style="flex: 1 1 232px; background: #fff; border-right: 1px solid #DCE1E8; display: flex; flex-direction: column; padding: 16px 12px; gap: 18px; box-sizing: border-box">
    <div style="display: flex; align-items: center; gap: 10px; padding: 4px 6px">
      <div style="width: 32px; height: 32px; border-radius: 6px; background: #0F172A; color: #fff; display: flex; align-items: center; justify-content: center; font-weight: 600; font-size: 12px">CL</div>
      <div style="font-weight: 600">[Client name]</div>
    </div>
    <nav aria-label="Main" style="display: flex; flex-direction: column; gap: 2px">
${nav}
    </nav>
    <div style="margin-top: auto; padding: 6px 10px; font-weight: 600; color: #1D4ED8; font-size: 15px">AssetNXG</div>
  </aside>
  <main style="flex: 999 1 560px; min-width: 0; display: flex; flex-direction: column">
    <header style="height: 56px; background: #fff; border-bottom: 1px solid #DCE1E8; display: flex; align-items: center; gap: 16px; padding: 0 28px">
      <div style="font-size: 13px; color: #5F6B7E">${p.crumb}</div>
      <label style="margin-left: auto; display: flex; align-items: center; gap: 8px; width: 300px; height: 34px; border: 1px solid #DCE1E8; border-radius: 6px; padding: 0 10px; color: #5F6B7E; font-size: 13px"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg><input aria-label="Search" placeholder="Search purchases, vendors, POs…" style="border: 0; outline: 0; font: inherit; flex: 1; min-width: 0; background: transparent"></label>
      <button class="btn" aria-label="Notifications" style="width: 36px; padding: 0; justify-content: center; border-color: #DCE1E8"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg></button>
      <div style="display: flex; align-items: center; gap: 8px"><div style="width: 32px; height: 32px; border-radius: 16px; background: #EAF0FE; color: #1D4ED8; display: flex; align-items: center; justify-content: center; font-weight: 600; font-size: 12px">${p.initials}</div><div style="line-height: 16px"><div style="font-weight: 500; font-size: 13px">${p.user}</div><div style="font-size: 12px; color: #5F6B7E">${p.role}</div></div></div>
    </header>
${p.body}
  </main>
</div>
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":1440,"height":${p.h}}}'>
class Component extends DCLogic {
  renderVals() {
${p.vals}
  }
}
</script>
</body>
</html>
`;
}
// Reusable pieces for the screens.
const parts = {
  ico,
  check: (c = "#15803D", s = 14) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2.5" aria-label="Done" role="img"><path d="M20 6 9 17l-5-5"/></svg>`,
  clock: (c = "#1D4ED8", s = 14) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2.2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>`,
  // The journey bar: expects renderVals() to return `steps` built with the st() helper (JOURNEY_JS).
  journey: `      <section aria-label="Where it stands" class="card" style="padding: 16px 18px 14px">
        <div style="display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 6px">
          <sc-for list="{{ steps }}" as="s" hint-placeholder-count="7">
            <div style="display: flex; flex-direction: column; gap: 6px">
              <div style="height: 4px; border-radius: 2px; background: {{ s.bar }}"></div>
              <div style="display: flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 600; color: {{ s.ink }}">
                <sc-if value="{{ s.done }}" hint-placeholder-val="{{ true }}"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#15803D" stroke-width="2.5" aria-label="Done" role="img"><path d="M20 6 9 17l-5-5"/></svg></sc-if>
                <sc-if value="{{ s.now }}" hint-placeholder-val="{{ false }}"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#1D4ED8" stroke-width="2.2" aria-label="Now" role="img"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg></sc-if>
                {{ s.label }}
              </div>
              <div style="font-size: 12px; line-height: 16px; color: #5F6B7E">{{ s.sub }}</div>
            </div>
          </sc-for>
        </div>
      </section>`,
  JOURNEY_JS: `    const st = (label, sub, k) => ({ label, sub, done: k === 'd', now: k === 'n', bar: k === 'd' ? '#15803D' : k === 'n' ? '#1D4ED8' : '#DCE1E8', ink: k === 'l' ? '#5F6B7E' : '#0F172A' });`,
  folded: `          <sc-for list="{{ folded }}" as="f" hint-placeholder-count="2">
            <div class="card" style="display: flex; align-items: center; gap: 12px; padding: 12px 16px">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#15803D" stroke-width="2.5" aria-label="Done" role="img"><path d="M20 6 9 17l-5-5"/></svg>
              <div style="font-weight: 600; width: 120px; flex: none">{{ f.title }}</div>
              <div style="flex: 1; color: #475569; font-size: 13px; min-width: 0">{{ f.text }}</div>
              <a href="#" style="font-size: 13px">Show</a>
            </div>
          </sc-for>`,
  later: `          <sc-for list="{{ later }}" as="l" hint-placeholder-count="3">
            <div style="display: flex; align-items: center; gap: 12px; padding: 12px 16px; border: 1px dashed #DCE1E8; border-radius: 8px; color: #5F6B7E">
              <div style="font-weight: 600; width: 160px; flex: none; color: #475569">{{ l.title }}</div>
              <div style="flex: 1; font-size: 13px">{{ l.text }}</div>
            </div>
          </sc-for>`,
  facts: (title = "At a glance") => `          <section class="card" style="padding: 14px 16px; display: flex; flex-direction: column; gap: 10px">
            <h2 style="margin: 0; font-size: 14px; font-weight: 600">${title}</h2>
            <sc-for list="{{ facts }}" as="f" hint-placeholder-count="6">
              <div style="display: flex; justify-content: space-between; gap: 12px; font-size: 13px"><span style="color: #5F6B7E">{{ f.k }}</span><span style="text-align: right">{{ f.v }}</span></div>
            </sc-for>
          </section>`,
  history: `          <section class="card" style="padding: 14px 16px; display: flex; flex-direction: column; gap: 8px">
            <h2 style="margin: 0; font-size: 14px; font-weight: 600">Latest history</h2>
            <sc-for list="{{ history }}" as="h" hint-placeholder-count="4">
              <div style="font-size: 12.5px; line-height: 18px"><div>{{ h.what }}</div><div style="color: #5F6B7E">{{ h.when }}</div></div>
            </sc-for>
            <a href="#" style="font-size: 13px">All history</a>
          </section>`,
};
module.exports = { shell, parts };
if (require.main === module) {
  const names = process.argv.slice(2);
  for (const n of names) {
    const def = require(path.join(__dirname, "src", n + ".cjs"))(parts);
    fs.writeFileSync(path.join(__dirname, "project", n + ".dc.html"), shell(def));
    console.log("built", n, fs.statSync(path.join(__dirname, "project", n + ".dc.html")).size, "bytes");
  }
}
