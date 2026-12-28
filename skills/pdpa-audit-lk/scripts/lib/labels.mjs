import { formatDate } from './dates.mjs';
import { DUTIES, getStatus, PROVISIONS } from './duties.mjs';

export const RESULT_LABELS = {
  gap: 'Gap',
  partly_met: 'Partly met',
  cant_verify: "Can't verify",
  met: 'Met',
  not_applicable: 'Not applicable',
};

export const capitalise = (value) => value[0].toUpperCase() + value.slice(1);

// The duties by Part of the Act, each with its heading.
export function groupDuties(duties) {
  return [...Map.groupBy(DUTIES, ({ provisions }) => provisions)].map(([provisions, members]) => {
    const [part, name] = PROVISIONS[provisions].split(': ');
    return { provisions, part, name: capitalise(name), members: members.map(({ id }) => duties.find((duty) => duty.id === id)) };
  });
}

export function createLabels(findings) {
  const commencement = new Map(findings.legalStatus.map((entry) => [entry.provisions, entry.commencement]));
  const describeProvisions = (provisions) => {
    const date = commencement.get(provisions);
    const status = getStatus(date, findings.audit.date);
    if (status === 'no_date') return 'No date appointed';
    return status === 'in_force' ? 'In force' : `Starts ${formatDate(date)}`;
  };
  const definitions = new Map(DUTIES.map((duty) => [duty.id, duty]));
  const apps = new Map(findings.confirmation.apps.map((app) => [app.id, app.name]));
  return {
    describeProvisions,
    describeDuty: (duty) => describeProvisions(definitions.get(duty.id).provisions),
    title: (id) => `${id} ${definitions.get(id).title}`,
    app: (id) => apps.get(id),
  };
}
