// Phone artboards (390x844): phone.cjs <Name> ... from psrc/<Name>.cjs -> project/<Name>.dc.html
const fs = require("fs");
const path = require("path");
const back = (href, code, title) => `  <header style="background: #fff; border-bottom: 1px solid #DCE1E8; padding: 10px 12px; display: flex; align-items: center; gap: 6px">
    <a href="${href}" aria-label="Back" style="width: 44px; height: 44px; display: flex; align-items: center; justify-content: center; color: #0F172A"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M19 12H5M12 19l-7-7 7-7"/></svg></a>
    <div style="flex: 1; min-width: 0"><div class="mono" style="font-size: 12px; color: #5F6B7E">${code}</div><div style="font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">${title}</div></div>
  </header>`;
function phone(p) {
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
a{color:#1D4ED8;text-decoration:none}
.mono{font-family:'IBM Plex Mono',monospace}
.lbl{font-size:12px;color:#5F6B7E;font-weight:500}
.fld{font:inherit;border:1px solid #7A8597;border-radius:6px;padding:9px 10px;width:100%;box-sizing:border-box;background:#fff;min-height:44px}
.pb{display:flex;align-items:center;justify-content:center;gap:6px;height:44px;border-radius:6px;font:500 14px 'IBM Plex Sans',sans-serif;border:1px solid #7A8597;background:#fff;color:#0F172A;cursor:pointer;flex:1}
.card{background:#fff;border:1px solid #DCE1E8;border-radius:8px}
</style>
</helmet>
<div style="width: 390px; height: 844px; box-sizing: border-box; background: #F6F7F9; font-family: 'IBM Plex Sans', sans-serif; color: #0F172A; font-size: 14px; line-height: 20px; display: flex; flex-direction: column; overflow: hidden">
${p.header}
  <div style="flex: 1; overflow: auto; padding: 12px; display: flex; flex-direction: column; gap: 12px">
${p.body}
  </div>
${p.footer || ""}
</div>
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":390,"height":844}}'>
class Component extends DCLogic {
  renderVals() {
${p.vals || "    return {};"}
  }
}
</script>
</body>
</html>
`;
}
module.exports = { phone, back };
if (require.main === module) {
  for (const n of process.argv.slice(2)) {
    const def = require(path.join(__dirname, "psrc", n + ".cjs"))({ back });
    fs.writeFileSync(path.join(__dirname, "project", n + ".dc.html"), phone(def));
    console.log("built", n);
  }
}
