const assert = require("node:assert/strict");
const { readdirSync, readFileSync } = require("node:fs");

const publicFiles = ["tool.js", ...readdirSync(__dirname).filter(name => name.endsWith(".html"))];
const obsoleteDeadline = /\b25(?:\s+de\s+fevereiro|\/02)\b/i;
const offenders = publicFiles.filter(name =>
  obsoleteDeadline.test(readFileSync(`${__dirname}/${name}`, "utf8")));

assert.deepEqual(offenders, [], "Public pages must not show the obsolete e-Fatura deadline");
