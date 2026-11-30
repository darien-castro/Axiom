import { dueTime, type RankableAssignment } from "./course-workload";

export function historicalImpact(assignments: RankableAssignment[], now: number) {
  const groups = new Map<string, { id: string; name: string; missed: number; count: number }>();
  const rows = assignments.filter(a => a.submissionGrade != null).map(assignment => {
    const { pointsPossible, gradeImpactPercent, submissionGrade, groupId, groupName } = assignment;
    const score = submissionGrade?.score;
    const missed = score != null && pointsPossible != null && pointsPossible > 0 && gradeImpactPercent != null
      ? Math.max(0, 1 - score / pointsPossible) * gradeImpactPercent : null;
    if (groupId && missed != null) {
      const group = groups.get(groupId) ?? { id: groupId, name: groupName || `Group ${groupId}`, missed: 0, count: 0 };
      group.missed += missed;
      group.count++;
      groups.set(groupId, group);
    }
    return { assignment, missed };
  }).sort((a, b) => (b.missed ?? -1) - (a.missed ?? -1));
  const largest = [...groups.values()].sort((a, b) => b.missed - a.missed)[0];
  const next = largest && largest.missed > 0 ? assignments.filter(a =>
    a.groupId === largest.id && a.outstanding && !a.lockedForUser && dueTime(a) >= now &&
    Number.isFinite(dueTime(a)) && (!a.availableFrom || Date.parse(a.availableFrom) <= now) &&
    (!a.availableUntil || Date.parse(a.availableUntil) > now)
  ).sort((a, b) => dueTime(a) - dueTime(b))[0] : undefined;
  return { rows, largest, next };
}
