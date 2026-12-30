import { formatDate, parseDate } from './dates.mjs';

// Text and small lookups shared by the web page and the PDF.
export const TITLE = 'PDPA gap assessment';
export const LAW = "Sri Lanka's Personal Data Protection Act, No. 9 of 2022, as amended by Act No. 22 of 2025";
export const TOP_FIXES = 3;
export const SCORE_NOTE = 'The score is for following progress between audits. It does not measure compliance. This report is not legal advice.';
export const NOT_IN_FORCE_NOTE = 'A duty that was not in force on the audit date was tested for readiness. An unmet duty of that kind is not a breach.';
export const OPEN_QUESTIONS_NOTE = 'The product owner has not settled these. Answering them, and running the audit again, may change the results of the duties shown.';
export const FIXES_NOTE = 'Ranked by legal status, then by harm to people, then by effort.';
export const RESULT_NOTES = {
  gap: 'Evidence shows that a required part of the duty is missing.',
  partly_met: 'Evidence shows that some of the duty is met and some is not.',
  cant_verify: 'Evidence was missing or unclear. These are not findings of a problem, and they do not show that the duty is met.',
  met: 'Evidence shows that every part of the duty is met.',
  not_applicable: 'Established facts show that the duty does not apply.',
};
export const ROLES = {
  controller: 'Controller',
  joint_controller: 'Joint controller',
  processor: 'Processor',
  sub_processor: 'Sub-processor',
  unclear: 'Unclear',
  unknown: 'Unknown',
};
export const EVIDENCE_SOURCES = {
  code: ({ file, line }) => `${file}:${line}`,
  document: ({ document }) => document,
  answer: ({ questionId, date, answer }) => `Question ${questionId}, answered ${formatDate(date)}: "${answer}"`,
  search: ({ searched }) => `Searched: ${searched}`,
  technical_documentation: ({ url, date }) => `Documentation read on ${formatDate(date)}: ${url}`,
};
export const TECHNOLOGY_NOTE = 'How the code uses each technology was compared with its official documentation, where that could be read. The documentation shows how a technology behaves, not what the Act requires.';
export const TOPICS = {
  access: 'Access',
  secrets: 'Secrets and keys',
  storage: 'Storage and encryption',
  location: 'Location and sub-processors',
  collection: 'Automatic collection',
  consent: 'Consent and start-up',
  logging: 'Logging',
  retention: 'Retention and backups',
  deletion: 'Deletion',
  export: 'Export and correction',
  vendor_use: 'Use by the vendor',
  maintenance: 'Security support',
};

// When the pages for a technology were read, and anything that limited the check.
export const describeReading = ({ note, pages }) => {
  const dates = [...new Set(pages.map(({ checkedOn }) => formatDate(checkedOn)))];
  return [dates.length > 0 && `Read on ${dates.join(' and ')}.`, note].filter(Boolean).join(' ');
};
export const shortenAddress = (url) => url.replace(/^https:\/\/|\/$/g, '');
export const describeUnchecked = ({ pages, topicsNotChecked }) => (pages.length === 0 ? 'All topics' : listOr(topicsNotChecked.map((topic) => TOPICS[topic]), 'None'));

const LAW_CHECK_MAX_AGE_DAYS = 30;
const DAY_MS = 86_400_000;

export const listOr = (values, fallback) => (values.length > 0 ? values.join(', ') : fallback);
export const describeInstrument = ({ status, date }) => `${status === 'issued' ? 'Issued' : 'Draft only'}${date ? `, ${formatDate(date)}` : ''}`;
export const describeLawCheck = ({ lawCheckedOn, liveCheckCompleted }) => `Law checked on ${formatDate(lawCheckedOn)}. ${liveCheckCompleted ? 'The live check was completed.' : 'The live check was not completed.'}`;
export const describeConfirmation = ({ answer, confirmedAt }) => `The user confirmed this list on ${formatDate(confirmedAt)} with these words: ${answer}`;

export function describeReadiness({ highest, applicable, unverified }) {
  return unverified > 0
    ? `${unverified} of the ${applicable} duties that apply could not be verified, and count as nothing. If all of them proved to be met, the score would be ${highest}.`
    : `The score is based on the ${applicable} duties that apply. All of them could be tested.`;
}

export function explainScore(readiness) {
  if (!readiness) return ['No score is given, because no duty applies.'];
  return [
    `The readiness score is ${readiness.score} out of 100. ${readiness.applicable} duties apply. A duty that is met counts in full and one that is partly met counts as half. A gap counts as nothing, and so does a duty that could not be verified.`,
    'Every duty counts the same, however serious, so read the score with the results. It is not a legal test, and a high score does not mean that the product complies with the Act.',
  ];
}

// What a reader must know before the results, as [title, text].
export function getNotices({ audit, confirmation, scope }) {
  const notices = [];
  if (confirmation.partial) {
    const names = confirmation.missingApps.map((app) => app.name).join(', ');
    notices.push(['This is a partial audit', `These parts of the product were not available: ${names}. Duties that depend on them could not be verified.`]);
  }
  const age = Math.round((parseDate(audit.date) - parseDate(audit.lawCheckedOn)) / DAY_MS);
  if (age > LAW_CHECK_MAX_AGE_DAYS) {
    notices.push(['The legal references may be out of date', `The law was last checked on ${formatDate(audit.lawCheckedOn)}, ${age} days before this audit.`]);
  } else if (!audit.liveCheckCompleted) {
    notices.push(['The live law check was not completed', `This report relies on the law as checked on ${formatDate(audit.lawCheckedOn)}.`]);
  }
  if (scope.applies !== 'yes') {
    notices.push([scope.applies === 'no' ? 'The Act does not appear to apply' : 'It is unclear whether the Act applies', scope.grounds]);
  }
  return notices;
}

export const describeAudit = ({ audit, product, skillVersion }) => [
  ['Product', product.name],
  ['Product owner', product.owner ?? 'Not stated'],
  ['Audit date', formatDate(audit.date)],
  ['Law', LAW],
  ['Law checked on', formatDate(audit.lawCheckedOn)],
  ['Handling', 'Confidential. This report describes security weaknesses'],
  ['Prepared with', `pdpa-audit-lk ${skillVersion}`],
];
