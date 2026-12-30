const POINTS = { met: 1, partly_met: 0.5, gap: 0, cant_verify: 0 };

// Duties that could not be verified earn nothing, so that missing evidence never raises the score.
// Rounded down, so that 100 is only possible when every duty that applies is met.
export function getReadiness(duties) {
  const applicable = duties.filter(({ result }) => result !== 'not_applicable');
  if (applicable.length === 0) return null;
  const unverified = applicable.filter(({ result }) => result === 'cant_verify').length;
  const points = applicable.reduce((total, { result }) => total + POINTS[result], 0);
  const toScore = (value) => Math.floor((value * 100) / applicable.length);
  return { score: toScore(points), highest: toScore(points + unverified), applicable: applicable.length, unverified };
}
