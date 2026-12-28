#!/usr/bin/env node
// Checks pdpa-audit/<date>/findings.json and renders report.html and report.pdf beside it.
// Writes no other file and does not use the network.
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { isPresent, locate, readAsset, readJson, reportProblems } from './lib/audit-folder.mjs';
import { renderPage } from './lib/page.mjs';
import { renderReport } from './lib/report.mjs';
import { getReadiness } from './lib/score.mjs';
import { validate } from './lib/validate.mjs';

const USAGE = `Usage: node build-report.mjs <product-folder>/pdpa-audit/<date>/findings.json [--check]
Checks the findings and writes report.html and report.pdf beside them. --check only checks.
`;

async function main(args) {
  const checkOnly = args.includes('--check');
  const inputs = args.filter((argument) => argument !== '--check');
  if (inputs.length !== 1 || inputs[0].startsWith('-')) {
    process.stdout.write(USAGE);
    return ['-h', '--help'].includes(inputs[0]) ? 0 : 1;
  }
  const { file, folder, productRoot } = locate(inputs[0], 'findings.json');
  const findings = readJson(file);
  if (reportProblems('findings.json', validate(findings, readAsset('findings.schema.json'), productRoot))) return 1;
  if (checkOnly) {
    process.stdout.write('findings.json is valid.\n');
    return 0;
  }
  const reports = { 'report.html': renderPage(findings), 'report.pdf': await renderReport(findings) };
  const outputs = Object.keys(reports).map((name) => path.join(folder, name));
  outputs.forEach(isPresent);
  outputs.forEach((output) => writeFileSync(output, reports[path.basename(output)]));
  const readiness = getReadiness(findings.duties);
  process.stdout.write(`${outputs.map((output) => `Wrote ${output}\n`).join('')}${readiness ? `Readiness score: ${readiness.score} out of 100. ${readiness.unverified} of ${readiness.applicable} duties could not be verified.\n` : 'No readiness score: no duty applies.\n'}`);
  return 0;
}

try {
  process.exitCode = await main(process.argv.slice(2));
} catch (error) {
  process.stderr.write(`Could not build the report: ${error.message}\n`);
  process.exitCode = 1;
}
