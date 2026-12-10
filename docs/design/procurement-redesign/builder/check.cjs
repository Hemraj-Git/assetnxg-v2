const fs=require("fs");
for (const f of process.argv.slice(2)) {
  const s=fs.readFileSync("project/"+f+".dc.html","utf8");
  const js=s.split("data-dc-script")[1].split(">").slice(1).join(">").split("</script>")[0];
  let ok="script parses";
  try{const C=new Function("DCLogic",js+";return Component")(class{constructor(){this.props={};this.state={}}});const v=new C().renderVals();
    const holes=[...s.matchAll(/\{\{\s*([^}]+?)\s*\}\}/g)].map(m=>m[1]);
    const top=new Set(Object.keys(v)); const loopVars=new Set([...s.matchAll(/as="(\w+)"/g)].map(m=>m[1]).concat(["$index","true","false"]));
    const bad=holes.filter(h=>!top.has(h.split(".")[0])&&!loopVars.has(h.split(".")[0]));
    if(bad.length) ok+=" · unknown holes: "+[...new Set(bad)].join(", ");
  }catch(e){ok="SCRIPT ERROR "+e.message}
  console.log(f, ok, "· expr holes:", (s.match(/\{\{[^}]*[+!()][^}]*\}\}/g)||[]).length, "·", s.length, "chars");
}
