// Verifies deriveObligations() in perfil.html turns a detected profile into the right obligations,
// and attaches the real agenda deadline. Extracts the two pure functions from the page source and
// evals them (no DOM needed) so it tests the ACTUAL shipped code.
//   node test-obligations.js perfil.html
const fs = require("fs");
const src = fs.readFileSync(process.argv[2] || "perfil.html", "utf8");
let failures = 0;
function ok(name, cond) { console.log((cond ? "  PASS " : "  FAIL ") + name); if (!cond) failures++; }

// pull the two functions out of the <script> by name
function grab(name) {
  const i = src.indexOf("function " + name + "(");
  if (i < 0) throw new Error("not found: " + name);
  // balance braces from the first {
  let j = src.indexOf("{", i), depth = 0, k = j;
  for (; k < src.length; k++) { if (src[k] === "{") depth++; else if (src[k] === "}") { depth--; if (!depth) { k++; break; } } }
  return src.slice(i, k);
}
// deriveObligations references the self-declared EXTRAS + loadExtra (localStorage-backed). Provide
// them: a real EXTRAS list (grabbed from source) and a settable loadExtra stub.
global.EXTRAS = eval(src.slice(src.indexOf("var EXTRAS ="), src.indexOf("];", src.indexOf("var EXTRAS =")) + 2).replace("var ", ""));
let _extra = {};
global.loadExtra = () => _extra;
eval(grab("agendaMatch"));
eval(grab("ivaRegimeNaoLido"));
eval(grab("deriveObligations"));

function titles(obs) { return obs.map(o => o.titulo); }

// Cat B + F + IMI, a debt, an SS not-regularized, and an agenda with an IRS deadline
const prof = {
  categorias: [{ cat: "B" }, { cat: "F" }, { cat: "IMI" }],
  detalhes: {
    efatura: { porClassificar: 8, totalFaturas: 40 },
    rendas: { activos: 1 },
    patrimonio: { imoveis: 2 },
    situacao: { dividas: { n: 1 }, agenda: { proximos: [{ data: "2026-06-30", desc: "Entrega da declaracao de IRS Modelo 3" }] } },
    ss: { estado: "NAO REGULARIZADA" }
  }
};
const obs = deriveObligations(prof);
const T = titles(obs);

ok("IRS annual present", T.includes("Entregar a declaração de IRS"));
ok("e-Fatura validation present", T.some(t => /Validar faturas/.test(t)));
ok("Cat B -> Anexo B", T.includes("IRS - Anexo B"));
ok("Cat B -> IVA", T.some(t => /IVA/.test(t)));
// No activity screen read: the IVA item is a stated unknown, never the generic "salvo isencao" guess.
ok("Cat B without a read regime -> regime por confirmar, no generic line",
  T.includes("IVA - regime por confirmar") && !obs.some(o => /salvo isen/i.test(o.titulo + " " + o.porque)));
// The stored class picks the wording; the official text is quoted as is (no contract needed).
function ivaItem(at) {
  const r = deriveObligations({ categorias: [{ cat: "B" }], detalhes: { atividade: at } });
  return r.find(o => /^IVA/.test(o.titulo));
}
const a53 = ivaItem({ estadoAtual: "aberta", enquadramentoIva: "Texto oficial sintético A", enquadramentoIvaClasse: "isento_art53" });
const a9 = ivaItem({ estadoAtual: "aberta", enquadramentoIva: "Texto oficial sintético B", enquadramentoIvaClasse: "isento_art9" });
ok("art. 53 and art. 9 get different wording", a53.titulo !== a9.titulo && a53.porque !== a9.porque &&
  /art\. 53\.º/.test(a53.titulo) && /art\. 9\.º/.test(a9.titulo));
ok("official text quoted verbatim in the item", a53.porque.includes('"Texto oficial sintético A"'));
const other = ivaItem({ estadoAtual: "aberta", enquadramentoIva: "Texto oficial sintético C" });
ok("text without class (no contract here) -> confirm the obligation", other.titulo === "IVA - confirmar a obrigação" &&
  other.porque.includes('"Texto oficial sintético C"'));
const missing = ivaItem({ estadoAtual: "aberta" });
ok("open activity without Enquadramento -> Regime de IVA não lido", /Regime de IVA não lido/.test(missing.porque) &&
  !/salvo isen/i.test(missing.porque));
ok("Cat B -> Seguranca Social trimestral", T.some(t => /Segurança Social - trimestral/.test(t)));
ok("Cat F -> Anexo F", T.includes("IRS - Anexo F"));
ok("Cat F -> recibos de renda", T.some(t => /recibos de renda/.test(t)));
ok("IMI present", T.includes("IMI"));
ok("debt -> regularizar dividas", T.some(t => /Regularizar dívidas/.test(t)));
ok("SS not-regularized -> regularizar SS", T.some(t => /Regularizar Segurança Social/.test(t)));
const irsOb = obs.find(o => o.titulo === "Entregar a declaração de IRS");
ok("IRS obligation picked up the agenda deadline", irsOb && irsOb.prazo && irsOb.prazo.data === "2026-06-30");
ok("IRS names the statutory filing window and article",
  /1 de abril a 30 de junho.*dia útil.*art\. 60\.º n\.º 1 CIRS/.test(irsOb?.porque));
const efaturaOb = obs.find(o => /^Validar faturas/.test(o.titulo));
ok("e-Fatura names the communication cutoff for deductions and article",
  /deduções.*faturas comunicadas até ao final de fevereiro do ano seguinte ao da emissão.*art\. 78\.º-B n\.º 5 CIRS/.test(efaturaOb?.porque));
const imiOb = obs.find(o => o.titulo === "IMI");
ok("IMI names the three payment schedules and article",
  /maio até 100 €.*maio e novembro.*500 €.*maio, agosto e novembro.*art\. 120\.º n\.º 1 CIMI/.test(imiOb?.porque));

// A bare consumer (no categories) still gets IRS + e-Fatura, nothing else
const bare = deriveObligations({ categorias: [], detalhes: { efatura: { porClassificar: 2 } } });
ok("bare profile: only IRS + e-Fatura", titles(bare).length === 2 && titles(bare).every(t => /IRS|Validar faturas/.test(t)));
// SS regularizada -> no regularize item
const reg = deriveObligations({ categorias: [], detalhes: { ss: { estado: "REGULARIZADA" } } });
ok("SS regularizada -> no regularize obligation", !titles(reg).some(t => /Regularizar Segurança/.test(t)));

// self-declared extras feed the IRS obligations (PPR ticked -> a PPR deduction to-do appears)
_extra = { ppr: true, donativos: true };
const withExtra = deriveObligations({ categorias: [], detalhes: {} });
ok("declared PPR -> deduction obligation", titles(withExtra).some(t => /PPR/.test(t)));
ok("declared donativos -> deduction obligation", titles(withExtra).some(t => /[Dd]onativos/.test(t)));
_extra = {};
const noExtra = deriveObligations({ categorias: [], detalhes: {} });
ok("no extras -> no extra deduction obligations", !titles(noExtra).some(t => /Deduzir no IRS/.test(t)));

console.log(failures ? ("\n  " + failures + " FAILED") : "\n  all passed");
process.exit(failures ? 1 : 0);
