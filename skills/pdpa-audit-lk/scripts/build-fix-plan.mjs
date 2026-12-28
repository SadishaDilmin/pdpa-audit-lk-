#!/usr/bin/env node
// Checks pdpa-audit/<date>/findings.json and writes fix-plan.md beside it.
// Writes no other file and does not use the network.
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { isPresent, locate, readAsset, readJson, reportProblems } from './lib/audit-folder.mjs';
import { renderFixPlan } from './lib/fix-plan.mjs';
import { validate } from './lib/validate.mjs';

const USAGE = `Usage: node build-fix-plan.mjs <product-folder>/pdpa-audit/<date>/findings.json [--replace]
Checks the findings and writes fix-plan.md beside them.
--replace  replaces a plan that already exists, including any edits to it
`;

function main(args) {
  const inputs = args.filter((argument) => argument !== '--replace');
  if (inputs.length !== 1 || inputs[0].startsWith('-')) {
    process.stdout.write(USAGE);
    return ['-h', '--help'].includes(inputs[0]) ? 0 : 1;
  }
  const { file, folder, productRoot } = locate(inputs[0], 'findings.json');
  const findings = readJson(file);
  if (reportProblems('findings.json', validate(findings, readAsset('findings.schema.json'), productRoot))) return 1;
  const output = path.join(folder, 'fix-plan.md');
  if (isPresent(output) && !args.includes('--replace')) {
    throw new Error('a fix plan already exists and may have been edited. Use --replace to replace it');
  }
  writeFileSync(output, renderFixPlan(findings));
  process.stdout.write(`Wrote ${output}\n`);
  return 0;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  process.stderr.write(`Could not build the fix plan: ${error.message}\n`);
  process.exitCode = 1;
}
