import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { formatDate } from './dates.mjs';
import { DUTIES, ITEMISED_DUTIES, PROVISIONS } from './duties.mjs';
import { capitalise, createLabels, RESULT_LABELS } from './labels.mjs';
import { getReadiness } from './score.mjs';
import { describeAudit, describeConfirmation, describeInstrument, describeLawCheck, describeReadiness, EVIDENCE_SOURCES, explainScore, FIXES_NOTE, getNotices, listOr, NOT_IN_FORCE_NOTE, OPEN_QUESTIONS_NOTE, RESULT_NOTES, ROLES, SCORE_NOTE, TITLE, TOP_FIXES } from './wording.mjs';

const RESULT_ORDER = Object.keys(RESULT_LABELS);
const OPEN_RESULTS = ['gap', 'partly_met'];
const FONTS = [['Inter', 400, 'Inter-Regular'], ['Inter', 600, 'Inter-SemiBold'], ['JetBrains Mono', 400, 'JetBrainsMono-Regular']];
const RING_RADIUS = 52;
const NAVIGATION = [['overview', 'Overview'], ['duties', 'Duties'], ['fixes', 'Fix list'], ['data', 'Personal data'], ['transfers', 'Overseas transfers'], ['questions', 'Questions'], ['scope', 'Apps and scope'], ['law', 'Legal status'], ['about', 'About']];
const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

class Markup {
  constructor(value) {
    this.value = value;
  }
}

// Findings quote the audited product, so every value is escaped unless it was built here.
function toMarkup(value) {
  if (value instanceof Markup) return value.value;
  if (Array.isArray(value)) return value.map(toMarkup).join('');
  if (value === null || value === undefined || value === false) return '';
  return String(value).replace(/[&<>"']/g, (character) => ESCAPES[character]);
}

const html = (strings, ...values) => new Markup(strings.reduce((text, part, index) => text + toMarkup(values[index - 1]) + part));
const readAsset = (name) => readFileSync(new URL(`../../assets/${name}`, import.meta.url), 'utf8');
const toHash = (text) => `'sha256-${createHash('sha256').update(text).digest('base64')}'`;
const toAnchor = (id) => `duty-${id.replace('.', '-')}`;

function readFonts() {
  return FONTS.map(([family, weight, name]) => {
    const data = readFileSync(new URL(`../vendor/fonts/${name}.ttf`, import.meta.url)).toString('base64');
    return `@font-face{font-family:"${family}";font-weight:${weight};src:url(data:font/ttf;base64,${data}) format("truetype")}`;
  }).join('\n');
}

const badge = (result) => html`<span class="badge ${result}">${RESULT_LABELS[result]}</span>`;
const dutyLink = (id, text = id) => html`<a class="tag" href="#${toAnchor(id)}">${text}</a>`;
const bullets = (values) => html`<ul class="bullets">${values.map((value) => html`<li>${value}</li>`)}</ul>`;
const facts = (entries) => html`<dl class="facts">${entries.map(([label, value]) => html`<div><dt>${label}</dt><dd>${value}</dd></div>`)}</dl>`;
const section = (id, title, intro, body) => html`<section id="${id}"><h2>${title}</h2>${intro && html`<p class="intro">${intro}</p>`}${body}</section>`;

function table(headings, rows) {
  return html`<div class="card table"><table><thead><tr>${headings.map((heading) => html`<th scope="col">${heading}</th>`)}</tr></thead><tbody>${rows.map((cells) => html`<tr>${cells.map((cell, index) => (index === 0 ? html`<th scope="row">${cell}</th>` : html`<td>${cell}</td>`))}</tr>`)}</tbody></table></div>`;
}

const renderEvidence = (evidence) => html`<ul class="evidence">${evidence.map((entry) => html`<li><span class="${entry.type === 'code' ? 'source code' : 'source'}">${EVIDENCE_SOURCES[entry.type](entry)}</span><span>${entry.description}</span></li>`)}</ul>`;

// The lighter part of the ring shows how far the score could rise.
function renderScore(readiness) {
  if (!readiness) return html`<p class="no-score">No score</p>`;
  const length = 2 * Math.PI * RING_RADIUS;
  const arc = (name, share) => share > 0 && html`<circle class="${name}" cx="60" cy="60" r="${RING_RADIUS}" stroke-dasharray="${((length * share) / 100).toFixed(2)} ${length.toFixed(2)}" transform="rotate(-90 60 60)"/>`;
  return html`<div class="score"><svg viewBox="0 0 120 120" aria-hidden="true"><circle class="track" cx="60" cy="60" r="${RING_RADIUS}"/>${arc('possible', readiness.highest)}${arc('reached', readiness.score)}</svg><p><strong>${readiness.score}</strong><span>Readiness score<br>out of 100</span></p></div>`;
}

function renderBar(counts) {
  const total = counts.reduce((sum, [, count]) => sum + count, 0);
  let x = 0;
  return html`<svg class="bar" viewBox="0 0 ${total} 1" preserveAspectRatio="none" aria-hidden="true">${counts.map(([result, count]) => {
    const part = html`<rect class="${result}" x="${x}" y="0" width="${count}" height="1"/>`;
    x += count;
    return count > 0 && part;
  })}</svg>`;
}

function renderOverview(findings, { countOf, labels }) {
  const { audit, confirmation, duties, fixes, product, summary } = findings;
  const readiness = getReadiness(duties);
  const counts = RESULT_ORDER.map((result) => [result, countOf(result)]);
  return html`<section id="overview">
<header class="title"><p class="kicker">${TITLE}</p><h1>${product.name}</h1><p>${formatDate(audit.date)} · ${confirmation.apps.length} ${confirmation.apps.length === 1 ? 'app' : 'apps'}${confirmation.partial && ' · Partial audit'}</p></header>
${getNotices(findings).map(([title, text]) => html`<div class="notice"><strong>${title}</strong><p>${text}</p></div>`)}
<div class="card hero">${renderScore(readiness)}<div><h2>Summary</h2><p class="summary">${summary}</p><p class="muted">${readiness && describeReadiness(readiness)} ${SCORE_NOTE}</p></div></div>
<div class="card results">${renderBar(counts)}<div class="counts">${counts.map(([result, count]) => html`<a class="count ${result}" href="#duties" data-show="${result}"><strong>${count}</strong><span>${RESULT_LABELS[result]}</span></a>`)}</div></div>
${fixes.length > 0 && html`<h2 class="start">Start here</h2><ol class="top">${fixes.slice(0, TOP_FIXES).map((fix) => html`<li class="card"><span class="rank">${fix.rank}</span><h3>${fix.change}</h3><p>${fix.reason}</p><p class="tags">${fix.dutyIds.map((id) => dutyLink(id, labels.title(id)))}</p></li>`)}</ol>`}
</section>`;
}

function renderFixDetails(fix) {
  return html`<div class="fix"><p class="change"><span class="rank">${fix.rank}</span>${fix.change}</p><ol>${fix.steps.map((step) => html`<li>${step}</li>`)}</ol>
${fix.decisions?.length > 0 && html`<h5>Decide first</h5>${bullets(fix.decisions)}`}
<h5>What could break</h5><p>${capitalise(fix.risk.level)} risk. ${fix.risk.note}</p>
<h5>Done when</h5>${bullets(fix.doneWhen)}
<p class="muted">${capitalise(fix.effort)} effort</p></div>`;
}

function renderDuty(duty, { fixes }, labels) {
  const related = fixes.filter(({ dutyIds }) => dutyIds.includes(duty.id));
  const { title } = DUTIES.find(({ id }) => id === duty.id);
  return html`<details class="card duty" id="${toAnchor(duty.id)}" data-result="${duty.result}">
<summary><span class="dot ${duty.result}"></span><span class="name">${title}<span class="id">${duty.id}</span></span>${badge(duty.result)}</summary>
<div class="${related.length > 0 ? 'body split' : 'body'}"><div>
<h4>${OPEN_RESULTS.includes(duty.result) ? 'What is wrong' : 'What we found'}</h4><p>${duty.explanation}</p>
${duty.byApp.length > 0 && html`<h4>By app</h4><ul class="apps">${duty.byApp.map(({ app, note, result }) => html`<li><span><strong>${labels.app(app)}</strong>${badge(result)}</span>${note && html`<p>${note}</p>`}</li>`)}</ul>`}
<h4>Evidence</h4>${renderEvidence(duty.evidence)}
</div>${related.length > 0 && html`<div><h4>How to fix it</h4>${related.map(renderFixDetails)}</div>`}
${duty.items?.length > 0 && html`<div class="wide"><h4>Required items</h4><ul class="items">${duty.items.map(({ item, note, result }) => html`<li><span class="dot ${result}"></span><span>(${item}) ${ITEMISED_DUTIES[duty.id]?.[item]}<small>${RESULT_LABELS[result]}${note && `. ${note}`}</small></span></li>`)}</ul></div>`}
<p class="wide law">${duty.law.join(', ')} · ${labels.describeDuty(duty)}</p></div></details>`;
}

function renderDuties(findings, { countOf, labels }) {
  const { duties } = findings;
  const groups = Map.groupBy(DUTIES, ({ provisions }) => provisions);
  const filters = [['all', 'All', duties.length], ...RESULT_ORDER.map((result) => [result, RESULT_LABELS[result], countOf(result)])];
  return section('duties', 'Every duty', 'Open a duty to see what was found, the evidence and how to fix it.', html`
<div class="tools" hidden><div class="filters" role="group" aria-label="Show">${filters.filter(([, , count]) => count > 0).map(([value, label, count]) => html`<button type="button" data-filter="${value}" aria-pressed="${value === 'all'}">${label}<span>${count}</span></button>`)}</div><button type="button" class="toggle">Open all</button></div>
${[...groups].map(([provisions, members]) => {
    const group = members.map(({ id }) => duties.find((duty) => duty.id === id)).sort((a, b) => RESULT_ORDER.indexOf(a.result) - RESULT_ORDER.indexOf(b.result));
    const [part, name] = PROVISIONS[provisions].split(': ');
    return html`<div class="group"><header><h3>${capitalise(name)}</h3><p>${part} · ${labels.describeProvisions(provisions)}</p></header>${group.map((duty) => renderDuty(duty, findings, labels))}</div>`;
  })}
<p class="muted">${NOT_IN_FORCE_NOTE}</p>`);
}

function renderFixes({ fixes }, { labels }) {
  if (fixes.length === 0) return section('fixes', 'Fix list', 'No fixes were identified.');
  return section('fixes', 'Fix list', `${FIXES_NOTE} To approve them, use fix-plan.md, beside this report.`, html`<ol class="card fixes">${fixes.map((fix) => html`<li><span class="rank">${fix.rank}</span><div><h3>${fix.change}</h3><p>${fix.reason}</p>${(fix.app || fix.file) && html`<p class="muted">${fix.app && labels.app(fix.app)}${fix.app && fix.file && ' · '}${fix.file && html`<code>${fix.file}</code>`}</p>`}<p class="tags">${fix.dutyIds.map((id) => dutyLink(id, labels.title(id)))}</p></div><span class="effort">${capitalise(fix.effort)} effort</span></li>`)}</ol>`);
}

function renderData({ dataMap }, { labels }) {
  if (dataMap.length === 0) return section('data', 'Personal data', 'No personal data was found.');
  return section('data', 'Personal data', 'What the product collects, why, and where it goes.', html`<div class="grid">${dataMap.map((entry) => html`<article class="card"><h3>${entry.field}</h3>${(entry.specialCategory || entry.relatesToChild) && html`<p class="tags">${entry.specialCategory && html`<span class="tag alert">Special category</span>`}${entry.relatesToChild && html`<span class="tag alert">May relate to a child</span>`}</p>`}${facts([
    ['Purpose', entry.purpose],
    ['Lawful basis', entry.basis],
    ['Collection', entry.collection],
    ['Apps', listOr(entry.apps.map(labels.app), 'None')],
    ['Storage', listOr(entry.storage, 'None found')],
    ['Recipients', listOr(entry.recipients, 'None found')],
    ['Retention', entry.retention],
    ['Deletion', entry.deletion],
  ].map(([label, value]) => [label, capitalise(value)]))}</article>`)}</div>`);
}

function renderTransfers({ transfers }) {
  if (transfers.length === 0) return section('transfers', 'Overseas transfers', 'No transfer of personal data out of Sri Lanka was found.');
  return section('transfers', 'Overseas transfers', 'Who receives personal data outside Sri Lanka, or may do.', html`<div class="grid">${transfers.map((transfer) => html`<article class="card"><h3>${transfer.recipient}</h3>${facts([
    ['Country', transfer.country],
    ['Role', ROLES[transfer.role]],
    ['Data', listOr(transfer.data, 'Not known')],
    ['Purpose', transfer.purpose],
    ['Instrument or exception', transfer.mechanism],
  ].map(([label, value]) => [label, capitalise(value)]))}${renderEvidence(transfer.evidence)}</article>`)}</div>`);
}

function renderQuestions({ lawyerQuestions, openQuestions }) {
  const list = (entries) => html`<ul class="card questions">${entries.map(({ dutyIds, question, questionId }) => html`<li><p>${questionId && html`<span class="id">${questionId}</span>`}${question}</p><p class="tags">${dutyIds.length > 0 ? dutyIds.map((id) => dutyLink(id)) : questionId && html`<span class="tag">Scope</span>`}</p></li>`)}</ul>`;
  return section('questions', 'Questions', null, html`<h3>For you</h3>${openQuestions.length > 0 ? html`<p class="intro">${OPEN_QUESTIONS_NOTE}</p>${list(openQuestions)}` : html`<p>No questions to the product owner were left open.</p>`}
<h3>For a lawyer</h3>${lawyerQuestions.length > 0 ? list(lawyerQuestions) : html`<p>No questions were recorded.</p>`}`);
}

function renderScope({ confirmation, scope }) {
  const { apps, changesSinceLastRun, exclusions, missingApps } = confirmation;
  return section('scope', 'Apps and scope', describeConfirmation(confirmation), html`
${table(['App', 'Path', 'Type', 'Stack', 'Personal data'], apps.map((app) => [app.name, html`<code>${app.path}</code>`, app.type, listOr(app.stack, 'Not known'), capitalise(app.personalData)]))}
${missingApps.length > 0 && html`<h3>Not available for this audit</h3>${table(['App', 'Purpose'], missingApps.map((app) => [app.name, app.purpose]))}`}
<h3>Excluded</h3>${exclusions.length > 0 ? table(['Item', 'Reason'], exclusions.map((item) => [item.name, item.reason])) : html`<p>Nothing was excluded.</p>`}
${changesSinceLastRun.length > 0 && html`<h3>Changes since the last audit</h3>${bullets(changesSinceLastRun)}`}
<h3>Does the Act apply?</h3><p>${capitalise(scope.applies)}. ${scope.grounds}</p>
${scope.activities.length > 0 && table(['Processing activity', 'Role of the owner', 'Reason'], scope.activities.map((activity) => [activity.name, ROLES[activity.role], activity.reason]))}`);
}

function renderLaw({ audit, duties, instruments, legalStatus }, { labels }) {
  const sources = new Map(legalStatus.map((entry) => [entry.provisions, entry.source]));
  const groups = Map.groupBy(duties, labels.describeDuty);
  return section('law', 'Legal status', describeLawCheck(audit), html`
${audit.pagesNotChecked.length > 0 && html`<p>Pages that could not be checked:</p>${bullets(audit.pagesNotChecked)}`}
${table(['Provisions', 'Status', 'Source'], Object.entries(PROVISIONS).map(([key, label]) => [label, labels.describeProvisions(key), sources.get(key)]))}
<h3>Results by legal status</h3>${table(['Legal status', ...Object.values(RESULT_LABELS), 'Total', 'Score'], [...groups].map(([label, group]) => [label, ...RESULT_ORDER.map((result) => group.filter((duty) => duty.result === result).length), group.length, getReadiness(group)?.score ?? '-']))}
${instruments.length > 0 && html`<h3>Directives, rules and drafts</h3>${table(['Title', 'Status', 'Note'], instruments.map((item) => [item.title, describeInstrument(item), item.note]))}`}
${audit.lawChanges.length > 0 && html`<h3>Changes found by the live check</h3>${table(['Change', 'Date', 'Effect'], audit.lawChanges.map((change) => [change.title, change.date ? formatDate(change.date) : 'Not stated', change.effect]))}`}`);
}

function renderAbout(findings) {
  return section('about', 'About this report', null, html`<div class="card">${facts(describeAudit(findings))}</div>
<h3>How the score works</h3>${explainScore(getReadiness(findings.duties)).map((paragraph) => html`<p>${paragraph}</p>`)}
<h3>What the results mean</h3><ul class="card meanings">${RESULT_ORDER.map((result) => html`<li>${badge(result)}<span>${RESULT_NOTES[result]}</span></li>`)}</ul>
<h3>Disclaimer</h3><p>${findings.disclaimer}</p>`);
}

// One file that opens without a server and may load nothing from elsewhere.
export function renderPage(findings) {
  const { duties, product } = findings;
  const context = { labels: createLabels(findings), countOf: (value) => duties.filter(({ result }) => result === value).length };
  const style = `${readFonts()}\n${readAsset('report.css')}`;
  const script = readAsset('report.js');
  const policy = `default-src 'none'; style-src ${toHash(style)}; script-src ${toHash(script)}; font-src data:; base-uri 'none'; form-action 'none'`;
  return html`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<meta name="color-scheme" content="light dark">
<title>${TITLE}: ${product.name}</title>
<style>${new Markup(style)}</style>
</head>
<body>
<a class="skip" href="#overview">Skip to the report</a>
<div class="layout">
<nav aria-label="Sections"><p>${product.name}</p>${NAVIGATION.map(([id, label]) => html`<a href="#${id}">${label}</a>`)}</nav>
<main>${renderOverview(findings, context)}${renderDuties(findings, context)}${renderFixes(findings, context)}${renderData(findings, context)}${renderTransfers(findings)}${renderQuestions(findings)}${renderScope(findings)}${renderLaw(findings, context)}${renderAbout(findings)}<footer>Confidential. Gap assessment, not legal advice.</footer></main>
</div>
<script>${new Markup(script)}</script>
</body>
</html>
`.value;
}
