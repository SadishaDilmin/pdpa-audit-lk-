import { formatDate, parseDate } from './dates.mjs';
import { DUTIES, ITEMISED_DUTIES, PROVISIONS, STATUS_ORDER } from './duties.mjs';
import { capitalise, createLabels, groupDuties, RESULT_LABELS } from './labels.mjs';
import { COLOURS, hex, PdfWriter } from './pdf.mjs';
import { getReadiness } from './score.mjs';
import { describeAudit, describeConfirmation, describeInstrument, describeLawCheck, describeReadiness, describeReading, describeUnchecked, EVIDENCE_SOURCES, explainScore, FIXES_NOTE, getNotices, listOr, NOT_IN_FORCE_NOTE, OPEN_QUESTIONS_NOTE, RESULT_NOTES, ROLES, SCORE_NOTE, shortenAddress, TECHNOLOGY_NOTE, TITLE, TOP_FIXES, TOPICS } from './wording.mjs';

// These get a full section each. The rest are listed briefly, in this order.
const DETAILED_RESULTS = ['gap', 'partly_met'];
const BRIEF_RESULTS = ['cant_verify', 'met', 'not_applicable'];

const START_HEADING_HEIGHT = 36;
const START_LAYOUTS = [
  { before: 12, firstSize: 20, padding: 15, restSize: 13.5 },
  { before: 4, firstSize: 16, padding: 11, restSize: 12 },
  { before: 4, firstSize: 16, padding: 11, restSize: 12, isBrief: true },
];

const RESULT_COLOURS = {
  gap: hex(0xb83a14),
  partly_met: COLOURS.attention,
  cant_verify: COLOURS.muted,
  met: hex(0x0d6b4a),
  not_applicable: COLOURS.muted,
};
const resultCell = (result) => ({ text: RESULT_LABELS[result], bold: true, colour: RESULT_COLOURS[result] });

const toSources = (evidence) => evidence.map((entry) => ({ source: EVIDENCE_SOURCES[entry.type](entry), mono: entry.type === 'code', detail: entry.description }));
const findDuty = (duties, id) => duties.find((duty) => duty.id === id);
const describeParts = (parts, getName) => parts.map((part) => `${getName(part)}: ${RESULT_LABELS[part.result].toLowerCase()}${part.note ? `. ${part.note}` : ''}`);

// The first fix stands out, with the next ones side by side below it. They use the roomiest layout
// that fits on the cover. If none does, the next ones are left to the fix list.
function writeStart(pdf, { duties, fixes }, labels) {
  const describe = ({ change, dutyIds, effort, reason }, size, isBrief) => [
    { text: change, heading: true, size },
    ...(isBrief ? [] : [{ text: reason, colour: COLOURS.soft, size: 9.5, gap: 5 }]),
    { text: `${capitalise(effort)} effort. ${listFixDuties(dutyIds, duties, labels)}`, colour: COLOURS.accent, size: 8.5, gap: 4 },
  ];
  const [first, ...rest] = fixes.slice(0, TOP_FIXES);
  const columns = rest.map(() => ['', 1]);
  const plan = ({ before, firstSize, isBrief, padding, restSize }) => {
    const panel = [[describe(first, firstSize)]];
    const row = [rest.map((fix) => describe(fix, restSize, isBrief))];
    const options = { rules: false, after: 0 };
    const height = before + START_HEADING_HEIGHT + pdf.panelHeight(panel, { padding }) + (rest.length > 0 ? pdf.tableHeight(columns, row, options) : 0);
    return { before, height, options, padding, panel, row };
  };
  const plans = START_LAYOUTS.map(plan);
  const chosen = plans.find(({ height }) => height <= pdf.remaining);
  const { before, options, padding, panel, row } = chosen ?? plans.at(-1);
  pdf.space(before);
  pdf.text('Start here', { size: 23, heading: true, after: 8, keepWith: 120 });
  pdf.panel(panel, { padding, after: 0 });
  if (rest.length > 0 && chosen) pdf.table(columns, row, options);
}

function writeCover(pdf, findings, labels) {
  const { audit, confirmation, duties, fixes, product, summary } = findings;
  const appCount = `${confirmation.apps.length} ${confirmation.apps.length === 1 ? 'app' : 'apps'}`;
  const readiness = getReadiness(duties);
  pdf.cover({
    kicker: TITLE,
    title: product.name,
    facts: [formatDate(audit.date), appCount, ...(confirmation.partial ? ['Partial audit'] : [])],
    summary,
    score: readiness && { label: 'Readiness score', value: readiness.score, highest: readiness.highest, note: describeReadiness(readiness) },
    map: {
      rows: groupDuties(duties).map(({ members, name, provisions }) => ({
        name,
        detail: labels.describeProvisions(provisions),
        tiles: members.map(({ id, result }) => ({ text: id.slice(1), result, anchor: id })),
      })),
      key: Object.entries(RESULT_LABELS).map(([result, label]) => ({ result, label, count: duties.filter((duty) => duty.result === result).length })),
      note: SCORE_NOTE,
    },
  });
  for (const [title, text] of getNotices(findings)) pdf.notice(title, text);
  if (fixes.length > 0) writeStart(pdf, findings, labels);
  pdf.endCover();
}

function writeReadiness(pdf, { duties }) {
  pdf.heading('How the score works', { level: 2 });
  for (const paragraph of explainScore(getReadiness(duties))) pdf.text(paragraph);
}

function writeAbout(pdf, findings) {
  pdf.heading('About this audit', { level: 2 });
  pdf.table([['', 1], ['', 3]], describeAudit(findings).map(([label, value]) => [{ text: label, bold: true }, value]));
}

function writeSummary(pdf, findings, labels) {
  const { duties } = findings;
  pdf.heading('Summary');
  pdf.text(findings.summary);
  pdf.heading('Results by legal status', { level: 2 });
  const statuses = STATUS_ORDER.map((status) => duties.filter((duty) => duty.legalStatus === status)).filter((group) => group.length > 0);
  const groups = new Map();
  for (const duty of statuses.flat()) {
    const label = labels.describeDuty(duty);
    groups.set(label, [...(groups.get(label) ?? []), duty]);
  }
  pdf.table(
    [['Legal status', 3.5], ['Gap', 0.9], ['Partly met', 1.5], ["Can't verify", 1.6], ['Met', 0.9], ['Not applicable', 2], ['Total', 1], ['Score', 1]],
    [...groups].map(([label, group]) => [
      { text: label, bold: true },
      ...Object.keys(RESULT_LABELS).map((result) => String(group.filter((duty) => duty.result === result).length)),
      String(group.length),
      String(getReadiness(group)?.score ?? '-'),
    ]),
  );
  pdf.text(NOT_IN_FORCE_NOTE, { size: 9, colour: COLOURS.muted });
  pdf.heading('Every duty at a glance', { level: 2 });
  for (const provisions of new Set(DUTIES.map((duty) => duty.provisions))) {
    const cells = DUTIES.filter((duty) => duty.provisions === provisions).flatMap(({ id }) => {
      const { result } = findDuty(duties, id);
      return [{ text: labels.title(id), mark: result }, { text: RESULT_LABELS[result], bold: true, colour: RESULT_COLOURS[result] }];
    });
    const rows = Array.from({ length: Math.ceil(cells.length / 4) }, (_, index) => [0, 1, 2, 3].map((column) => cells[index * 4 + column]));
    pdf.text(`${PROVISIONS[provisions]}. ${labels.describeProvisions(provisions)}`, { size: 9, bold: true, after: 2, keepWith: 60 });
    pdf.table([['', 3.1], ['', 1.3], ['', 3.1], ['', 1.3]], rows, { rules: false, padding: 3, size: 8.5, after: 10 });
  }
  writeReadiness(pdf, findings);
  writeAbout(pdf, findings);
}

function writeOpenQuestions(pdf, { openQuestions }) {
  pdf.heading('Questions still open');
  if (openQuestions.length === 0) {
    pdf.text('No questions to the product owner were left open.');
    return;
  }
  pdf.text(OPEN_QUESTIONS_NOTE);
  pdf.table([['ID', 0.6], ['Question', 5], ['Duties', 1.6]], openQuestions.map(({ questionId, question, dutyIds }) => [{ text: questionId, bold: true }, question, listOr(dutyIds, 'Scope')]));
}

function writeApps(pdf, { confirmation, scope }) {
  pdf.heading('Apps covered');
  pdf.text(describeConfirmation(confirmation));
  pdf.table(
    [['App', 2], ['Path', 2.2], ['Type', 1.5], ['Stack', 2], ['Personal data', 1.3]],
    confirmation.apps.map((app) => [{ text: app.name, bold: true }, app.path, app.type, listOr(app.stack, 'Not known'), capitalise(app.personalData)]),
  );
  if (confirmation.missingApps.length > 0) {
    pdf.heading('Not available for this audit', { level: 2 });
    pdf.table([['App', 1], ['Purpose', 2]], confirmation.missingApps.map((app) => [{ text: app.name, bold: true }, app.purpose]));
  }
  pdf.heading('Excluded', { level: 2 });
  if (confirmation.exclusions.length > 0) pdf.table([['Item', 1], ['Reason', 2]], confirmation.exclusions.map((item) => [{ text: item.name, bold: true }, item.reason]));
  else pdf.text('Nothing was excluded.');
  if (confirmation.changesSinceLastRun.length > 0) {
    pdf.heading('Changes since the last audit', { level: 2 });
    pdf.bullets(confirmation.changesSinceLastRun);
  }
  pdf.heading('Scope and role', { level: 2 });
  pdf.text(`Does the Act apply? ${capitalise(scope.applies)}. ${scope.grounds}`);
  pdf.table([['Processing activity', 2], ['Role of the owner', 1.3], ['Reason', 3]], scope.activities.map((activity) => [{ text: activity.name, bold: true }, ROLES[activity.role], activity.reason]));
}

function writeTechnology(pdf, { technicalQuestions, technologies }, labels) {
  pdf.heading('Technology');
  if (technologies.length === 0) {
    pdf.text('No technology that handles personal data was recorded.');
    return;
  }
  pdf.text(TECHNOLOGY_NOTE);
  pdf.table([['Technology', 1.6], ['Official documentation', 4.6], ['Not checked', 1.4]], technologies.map((entry) => [
    [{ text: entry.name, bold: true }, { text: `${capitalise(entry.version)}. ${entry.apps.map(labels.app).join(', ')}`, size: 8.5, colour: COLOURS.muted }],
    [...entry.pages.map(({ url }) => ({ text: shortenAddress(url), size: 8 })), { text: describeReading(entry), size: 8, colour: COLOURS.muted, gap: entry.pages.length > 0 ? 3 : 0 }],
    describeUnchecked(entry),
  ]));
  pdf.heading('Questions this raised', { level: 2 });
  if (technicalQuestions.length === 0) pdf.text('None.');
  else pdf.table([['ID', 0.6], ['Question', 5], ['Duties', 1.6]], technicalQuestions.map((entry) => [
    { text: entry.questionId, bold: true },
    [entry.question, { text: `${entry.technology}, ${TOPICS[entry.topic].toLowerCase()}. ${entry.reason}`, size: 8.5, colour: COLOURS.muted, gap: 2 }],
    entry.dutyIds.join(', '),
  ]));
}

function writeLegalStatus(pdf, { audit, instruments, legalStatus }, labels) {
  pdf.heading('Legal status on the audit date');
  pdf.text(describeLawCheck(audit));
  if (audit.pagesNotChecked.length > 0) {
    pdf.text('Pages that could not be checked:', { after: 2 });
    pdf.bullets(audit.pagesNotChecked);
  }
  const sources = new Map(legalStatus.map((entry) => [entry.provisions, entry.source]));
  pdf.table([['Provisions', 3], ['Status', 1.6], ['Source', 2.4]], Object.entries(PROVISIONS).map(([key, label]) => [label, { text: labels.describeProvisions(key), bold: true }, sources.get(key)]));
  if (instruments.length > 0) {
    pdf.heading('Directives, rules and drafts', { level: 2 });
    pdf.table([['Title', 3], ['Status', 1.6], ['Note', 2.4]], instruments.map((item) => [
      item.title,
      { text: describeInstrument(item), bold: true },
      item.note ?? '',
    ]));
  }
  if (audit.lawChanges.length > 0) {
    pdf.heading('Changes found by the live check', { level: 2 });
    pdf.table([['Change', 2], ['Date', 1], ['Effect', 3]], audit.lawChanges.map((change) => [{ text: change.title, bold: true }, change.date ? formatDate(change.date) : 'Not stated', change.effect]));
  }
}

function writeData(pdf, { dataMap, transfers }, labels) {
  pdf.heading('Data map', { keepWith: dataMap.length > 0 ? 220 : 60 });
  if (dataMap.length === 0) pdf.text('No personal data was found.');
  for (const entry of dataMap) {
    const flags = [entry.specialCategory && 'Special category', entry.relatesToChild && 'May relate to a child'].filter(Boolean);
    pdf.heading(entry.field, { level: 3, keepWith: 150 });
    if (flags.length > 0) pdf.text(flags.join('  \u00b7  '), { size: 9, bold: true, colour: COLOURS.attention, after: 2 });
    pdf.facts([
      ['Purpose', entry.purpose],
      ['Lawful basis', entry.basis],
      ['Collection', entry.collection],
      ['Apps', listOr(entry.apps.map(labels.app), 'None')],
      ['Storage', listOr(entry.storage, 'None found')],
      ['Recipients', listOr(entry.recipients, 'None found')],
      ['Retention', entry.retention],
      ['Deletion', entry.deletion],
    ].map(([label, value]) => [label, capitalise(value)]));
    pdf.divider();
  }
  pdf.heading('Overseas transfers', { keepWith: transfers.length > 0 ? 220 : 60 });
  if (transfers.length === 0) {
    pdf.text('No transfer of personal data out of Sri Lanka was found.');
    return;
  }
  for (const transfer of transfers) {
    pdf.heading(transfer.recipient, { level: 3, keepWith: 150 });
    pdf.facts([
      ['Country', transfer.country],
      ['Role', ROLES[transfer.role]],
      ['Data', listOr(transfer.data, 'Not known')],
      ['Purpose', transfer.purpose],
      ['Instrument or exception', transfer.mechanism],
    ].map(([label, value]) => [label, capitalise(value)]));
    pdf.sources(toSources(transfer.evidence));
  }
}

function writeDutyItems(pdf, duty) {
  const cells = duty.items.map(({ item, result, note }) => [
    { text: `(${item}) ${ITEMISED_DUTIES[duty.id]?.[item] ?? ''}`, mark: result },
    { text: `${RESULT_LABELS[result]}${note ? `. ${note}` : ''}`, colour: COLOURS.muted },
  ]);
  const half = Math.ceil(cells.length / 2);
  pdf.label('Items');
  pdf.table([['', 1], ['', 1]], cells.slice(0, half).map((cell, index) => [cell, cells[index + half]]), { rules: false, padding: 4, after: 8 });
}

function writeDetailedDuties(pdf, { duties, fixes }, labels) {
  pdf.heading('Gaps and partly met duties');
  const detailed = DUTIES.map(({ id }) => findDuty(duties, id)).filter(({ result }) => DETAILED_RESULTS.includes(result));
  if (detailed.length === 0) {
    pdf.text('None were found.');
    return;
  }
  for (const duty of detailed) {
    pdf.finding({
      number: duty.id.slice(1),
      title: DUTIES.find(({ id }) => id === duty.id).title,
      contentsTitle: labels.title(duty.id),
      anchor: duty.id,
      result: duty.result,
      label: RESULT_LABELS[duty.result],
      colour: RESULT_COLOURS[duty.result],
      detail: `${duty.law.join(', ')} of the Act. ${labels.describeDuty(duty)}`,
    });
    pdf.text(duty.explanation, { size: 10.5, after: 8 });
    if (duty.byApp.length > 0) {
      pdf.label('By app');
      pdf.table([['', 1.7], ['', 1.2], ['', 4]], duty.byApp.map((entry) => [{ text: labels.app(entry.app), bold: true }, resultCell(entry.result), entry.note ?? '']));
    }
    if (duty.items?.length > 0) writeDutyItems(pdf, duty);
    pdf.label('Evidence');
    pdf.sources(toSources(duty.evidence));
    pdf.panel(fixes.filter(({ dutyIds }) => dutyIds.includes(duty.id)).map(({ change, effort, rank }) => [[
      { text: `Fix ${rank}`, bold: true, colour: COLOURS.accent, size: 9.5 },
      { text: change, heading: true, size: 15.5, gap: 3 },
      { text: `${capitalise(effort)} effort. The steps are in fix-plan.md.`, colour: COLOURS.soft, size: 9.5, gap: 4 },
    ]]));
  }
}

function writeBriefDuties(pdf, { duties }, labels) {
  pdf.heading('Other duties');
  for (const result of BRIEF_RESULTS) {
    const group = DUTIES.map(({ id }) => findDuty(duties, id)).filter((duty) => duty.result === result);
    if (group.length > 0) {
      pdf.heading(`${RESULT_LABELS[result]} (${group.length})`, { level: 2 });
      pdf.text(RESULT_NOTES[result], { size: 9.5, colour: COLOURS.muted });
      pdf.table([['', 1.5], ['', 4]], group.map((duty) => [
        [{ text: labels.title(duty.id), bold: true, mark: result }, { text: `${duty.law.join(', ')}. ${labels.describeDuty(duty)}`, size: 8, colour: COLOURS.muted }],
        [
          { text: duty.explanation, size: 9.5 },
          ...describeParts(duty.byApp, ({ app }) => labels.app(app)),
          ...describeParts(duty.items ?? [], ({ item }) => `(${item}) ${ITEMISED_DUTIES[duty.id]?.[item] ?? ''}`),
          ...toSources(duty.evidence).flatMap(({ source, mono, detail }) => [{ text: source, mono, size: 8, colour: COLOURS.muted }, { text: detail, size: 8.5, colour: COLOURS.muted }]),
        ],
      ]), { padding: 9, anchors: group.map(({ id }) => id) });
    }
  }
}

function listFixDuties(dutyIds, duties, labels) {
  const groups = Map.groupBy(dutyIds.map((id) => findDuty(duties, id)), labels.describeDuty);
  return [...groups].map(([status, group]) => `${group.map(({ id }) => labels.title(id)).join(', ')}. ${status}`).join('\n');
}

function writeFixes(pdf, { duties, fixes }, labels) {
  pdf.heading('Fix list');
  if (fixes.length === 0) {
    pdf.text('No fixes were identified.');
    return;
  }
  pdf.text(`${FIXES_NOTE} The steps for each one are in fix-plan.md, beside this report.`);
  pdf.table([['', 0.4], ['', 5.4], ['', 2.4]], fixes.map((fix) => [
    { text: String(fix.rank), heading: true, size: 18, colour: COLOURS.accent },
    [
      { text: fix.change, heading: true, size: 14 },
      { text: fix.reason, size: 9.5, gap: 3 },
      ...(fix.app || fix.file ? [{ text: [fix.app && labels.app(fix.app), fix.file].filter(Boolean).join(': '), mono: Boolean(fix.file), size: 8, colour: COLOURS.muted }] : []),
    ],
    [{ text: `${capitalise(fix.effort)} effort`, bold: true }, { text: listFixDuties(fix.dutyIds, duties, labels), size: 8.5, colour: COLOURS.muted }],
  ]), { padding: 10 });
}

function writeQuestions(pdf, { lawyerQuestions, disclaimer }) {
  pdf.heading('Questions for a lawyer');
  if (lawyerQuestions.length === 0) pdf.text('No questions were recorded.');
  else pdf.bullets(lawyerQuestions.map(({ question, dutyIds }) => (dutyIds.length > 0 ? `${question} (${dutyIds.join(', ')})` : question)));
  pdf.heading('Disclaimer', { keepWith: 90 });
  pdf.text(disclaimer);
  if (pdf.replacedCharacters) {
    pdf.text('Some characters cannot be shown in this PDF and appear as "?". The original text is in findings.json.', { size: 9, colour: COLOURS.muted });
  }
}

export async function renderReport(findings) {
  const pdf = await PdfWriter.create({
    title: `${TITLE}: ${findings.product.name}`,
    date: parseDate(findings.audit.date),
    header: `${findings.product.name}: ${TITLE}, ${formatDate(findings.audit.date)}`,
    footer: 'Confidential. Gap assessment, not legal advice',
  });
  const labels = createLabels(findings);
  writeCover(pdf, findings, labels);
  writeSummary(pdf, findings, labels);
  writeOpenQuestions(pdf, findings);
  writeApps(pdf, findings);
  writeTechnology(pdf, findings, labels);
  writeLegalStatus(pdf, findings, labels);
  writeData(pdf, findings, labels);
  writeDetailedDuties(pdf, findings, labels);
  writeBriefDuties(pdf, findings, labels);
  writeFixes(pdf, findings, labels);
  writeQuestions(pdf, findings);
  return pdf.finish();
}
