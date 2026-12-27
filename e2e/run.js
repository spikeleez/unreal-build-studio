const fs = require("fs"); const { OUT } = require("./lib");
(async () => {
  let failed = 0; const report = [];
  for (const name of process.env.SPECS.split(/\s+/).filter(Boolean)) {
    const check = (label, ok, detail) => { if (!ok) failed++; const line = `${ok ? "PASS" : "FAIL"} [${name}] ${label}${detail === undefined ? "" : " :: " + (typeof detail === "string" ? detail : JSON.stringify(detail))}`; report.push(line); console.log(line); };
    try { await require("./specs/" + name)(check); } catch (e) { check("spec finished", false, String(e.stack || e).slice(0, 1500)); }
  }
  fs.writeFileSync(OUT + "\\report.txt", report.join("\n")); process.exit(failed ? 1 : 0);
})();
