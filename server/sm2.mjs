/**
 * SM-2 Spaced Repetition calculation pure function.
 */
export function calculateSm2({ easeFactor = 2.5, intervalDays = 0, repetitions = 0, quality = 3 }) {
  const parsed = Number(quality);
  const qScore = Number.isFinite(parsed) ? Math.min(5, Math.max(0, parsed)) : 3;
  let ef = Number(easeFactor) || 2.5;
  let interval = Number(intervalDays) || 0;
  let reps = Number(repetitions) || 0;

  if (qScore < 3) {
    reps = 0;
    interval = 1;
  } else {
    if (reps === 0) interval = 1;
    else if (reps === 1) interval = 6;
    else interval = Math.round(interval * ef);
    reps += 1;
  }

  ef = ef + (0.1 - (5 - qScore) * (0.08 + (5 - qScore) * 0.02));
  if (ef < 1.3) ef = 1.3;

  // If mastered (quality === 5), schedule 14+ days
  if (qScore === 5 && interval < 14) {
    interval = 14;
  }

  return {
    easeFactor: Number(ef.toFixed(2)),
    intervalDays: interval,
    repetitions: reps,
  };
}
