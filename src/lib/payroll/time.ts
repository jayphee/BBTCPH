/** Turns time in / time out into paid hours, overtime, late, undertime and night hours. */

export interface Schedule {
  shiftStart: string; // "08:00"
  shiftEnd: string; // "17:00"
  breakMinutes: number;
}

export interface DayHours {
  hoursWorked: number; // regular hours, at most 8
  overtimeHours: number;
  lateMinutes: number;
  undertimeMinutes: number;
  nightDiffHours: number;
}

export function toMinutes(t: string): number {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + (m || 0);
}

const overlap = (a1: number, a2: number, b1: number, b2: number) => Math.max(0, Math.min(a2, b2) - Math.max(a1, b1));

/** Overtime is counted in whole 15-minute blocks. */
const OT_BLOCK = 15;

export function hoursFromTimes(timeIn: string, timeOut: string, s: Schedule): DayHours {
  const shiftStart = toMinutes(s.shiftStart);
  let shiftEnd = toMinutes(s.shiftEnd);
  if (shiftEnd <= shiftStart) shiftEnd += 1440;

  let tin = toMinutes(timeIn);
  let tout = toMinutes(timeOut);
  // Overnight shift: someone clocking in just after midnight for a 22:00 shift is late, not early.
  if (shiftEnd > 1440 && tin < shiftStart - 360) tin += 1440;
  if (tout <= tin) tout += 1440;

  // Arriving early is not paid; counting starts at the scheduled start.
  const start = Math.max(tin, shiftStart);
  const span = Math.max(0, tout - start);
  const breakMin = span > 300 ? s.breakMinutes : 0; // break only deducted on shifts over 5 hours
  const worked = Math.max(0, span - breakMin);

  const regular = Math.min(480, worked);
  const ot = Math.floor(Math.max(0, worked - 480) / OT_BLOCK) * OT_BLOCK;

  // Night differential: 10 PM to 6 AM.
  const night = overlap(start, tout, 1320, 1800) + overlap(start, tout, 0, 360) + overlap(start, tout, 2760, 3240);

  return {
    hoursWorked: round(regular / 60),
    overtimeHours: round(ot / 60),
    lateMinutes: Math.max(0, tin - shiftStart),
    undertimeMinutes: tout < shiftEnd ? shiftEnd - tout : 0,
    nightDiffHours: round(Math.min(night, worked + breakMin) / 60),
  };
}

const round = (n: number) => Math.round(n * 100) / 100;
