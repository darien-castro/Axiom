import db from "./databaseService";
import { resolveCourseCredits, batchResolveCourseCredits, normalizeCourseKey } from "./courseCreditService";

export type GradingScale = "uncc" | "plus_minus";

export interface HistoricalDistribution {
  A: number;
  B: number;
  C: number;
  D: number;
  F: number;
  W: number;
}

export interface HistoricalProfessor {
  name: string;
  total: number;
  avgGpa: number | null;
  distribution: HistoricalDistribution;
}

export interface CourseAssignmentData {
  assignmentID: string;
  name: string;
  type: string | null;
  points: number;
  submitted: boolean;
  score: number | null;
  scorePercentage: number | null;
  dueAt: string | null;
  weightInCourse: number; // 0 to 1
  weightInCoursePercent: number; // e.g. 15.0%
  weightInSemesterPercent: number; // e.g. 3.0%
  isExam: boolean;
  isProject: boolean;
  isQuiz: boolean;
}

export interface CourseData {
  courseID: string;
  courseName: string;
  courseCode: string;
  courseDepartment: string;
  courseTerm?: string | null;
  courseTermId?: string | null;
  creditHours: number;
  creditSource: "user" | "catalog" | "scraped" | "heuristic";
  currentScore: number | null; // e.g. 88.5%
  currentGrade: string | null;
  historicalAverageGpa: number | null;
  historicalAveragePercent?: number | null;
  historicalTotalStudents?: number;
  historicalVariance: number;
  historicalDistribution: HistoricalDistribution | null;
  historicalProfessors?: HistoricalProfessor[];
  selectedProfessor?: string | null;
  completedWeight: number; // 0 to 1
  remainingWeight: number; // 0 to 1
  assignments: CourseAssignmentData[];
}

export interface SimulationOptions {
  iterations?: number; // default 5000
  scenario?: "baseline" | "pessimistic" | "optimistic" | "custom";
  effortOffset?: number; // e.g. -15 to +15
  targetGpa?: number | null;
  priorCumulativeGpa?: number | null; // previous cumulative GPA before this semester
  priorCredits?: number | null; // previous completed credits
  historicalPriorWeight?: number | null; // optional override 0..1 for historical/personal prior weight
  gradingScale?: GradingScale;
  courseOverrides?: Record<string, {
    creditHours?: number;
    currentScore?: number;
    effortOffset?: number;
    professorName?: string;
  }>;
  _skipComparison?: boolean;
}

export interface SimulationResults {
  summary: {
    // Current Standing
    currentSemesterGpa: number;
    currentCumulativeGpa: number | null;
    projectedCumulativeGpa: number | null;
    priorCumulativeGpa: number | null;
    priorCredits: number | null;
    detectedPriorGpa?: number | null;
    detectedPriorCredits?: number | null;

    // Projected Monte Carlo Standing
    expectedGpa: number;
    gpaDelta: number; // expectedGpa - currentSemesterGpa
    medianGpa: number;
    stdDevGpa: number;
    minGpa: number;
    maxGpa: number;
    maxPossibleGpa: number; // if 100% on every remaining assignment
    minPossibleGpa: number; // if 0% on every remaining assignment
    confidenceInterval80: [number, number];
    confidenceInterval95: [number, number];
    scenarioComparison?: {
      pessimistic: number;
      baseline: number;
      optimistic: number;
    };

    // Workload & Assignments Left
    totalCredits: number;
    totalAssignments: number;
    totalAssignmentsCompleted: number;
    totalAssignmentsLeft: number;
    completedWorkloadPercent: number;
    remainingWorkloadPercent: number;
  };
  probabilities: {
    p40: number; // P(GPA >= 4.0)
    p38: number; // P(GPA >= 3.8) Summa Cum Laude
    p35: number; // P(GPA >= 3.5) Dean's List
    p30: number; // P(GPA >= 3.0) Honors / Good Standing
    p25: number; // P(GPA >= 2.5)
    p20: number; // P(GPA >= 2.0)
    pTarget: number | null;
  };
  histogram: Array<{
    binStart: number;
    binEnd: number;
    label: string;
    count: number;
    frequency: number;
    cumulative: number;
  }>;
  courses: Array<{
    courseID: string;
    courseName: string;
    courseCode: string;
    courseDepartment: string;
    creditHours: number;
    creditSource: "user" | "catalog" | "scraped" | "heuristic";
    courseWeightInSemester: number; // 0 to 1

    // Current Course Status
    currentScore: number | null;
    currentGrade: string | null;
    currentGradePoints: number;

    // Theoretical Boundaries
    maxPossibleScore: number;
    minPossibleScore: number;
    maxPossibleGrade: string;
    minPossibleGrade: string;

    // Projected Stochastic Outcome
    projectedScore: number;
    projectedGrade: string;
    scoreConfidenceInterval80: [number, number];
    scoreConfidenceInterval95: [number, number];
    gradeProbabilities: {
      A: number;
      B: number;
      C: number;
      D: number;
      F: number;
    };
    historicalAverageGpa: number | null;
    historicalAveragePercent?: number | null;
    historicalTotalStudents?: number;
    historicalDistribution?: HistoricalDistribution | null;
    historicalProfessors?: HistoricalProfessor[];
    selectedProfessor?: string | null;
    effectiveBaselineScore?: number;
    riskLevel: "Low" | "Moderate" | "High";

    // Assignments Left vs Completed
    completedWeightPercent: number;
    remainingWeightPercent: number;
    assignmentsCompletedCount: number;
    assignmentsLeftCount: number;
    assignmentsLeft: CourseAssignmentData[];
    assignmentsCompleted: CourseAssignmentData[];

    targetThresholds: {
      scoreNeededForA: number | null;
      scoreNeededForB: number | null;
      scoreNeededForC: number | null;
    };
  }>;
  assignmentLeverage: Array<{
    assignmentID: string;
    name: string;
    courseID: string;
    courseCode: string;
    courseName: string;
    points: number;
    weightInCoursePercent: number;
    weightInSemesterPercent: number;
    gpaImpactPer10Percent: number;
    dueAt: string | null;
    isExam: boolean;
    isProject: boolean;
    isQuiz: boolean;
    recommendation: string;
  }>;
  metadata: {
    iterations: number;
    scenario: string;
    effortOffset: number;
    targetGpa: number | null;
    historicalPriorWeight?: number | null;
    gradingScale?: GradingScale;
    executionTimeMs: number;
  };
}

export interface StudentAcademicContext {
  courses: CourseData[];
  pastCourses: CourseData[];
  detectedPriorGpa: number | null;
  detectedPriorCredits: number | null;
}

/**
 * Converts a 0.0-4.0 GPA into a realistic percentage grade using piecewise linear mapping
 * anchored at UNCC grade centers: 4.0->94.5%, 3.0->84.5%, 2.0->74.5%, 1.0->64.5%, 0.0->45.0%
 */
export function historicalGpaToPercent(gpa: number): number {
  const clamped = Math.max(0, Math.min(4.0, gpa));
  if (clamped >= 3.0) return Number((84.5 + (clamped - 3.0) * 10.0).toFixed(1));
  if (clamped >= 2.0) return Number((74.5 + (clamped - 2.0) * 10.0).toFixed(1));
  if (clamped >= 1.0) return Number((64.5 + (clamped - 1.0) * 10.0).toFixed(1));
  return Number((45.0 + clamped * 19.5).toFixed(1));
}

/**
 * Computes distribution-weighted historical GPA, percentage mean, and realistic percentage stdDev
 */
export function distributionToStats(
  dist: Partial<HistoricalDistribution> | null | undefined,
  fallbackAvgGpa: number | null = null,
): { avgGpa: number | null; avgPercent: number | null; stdDev: number } {
  if (dist) {
    const a = Number(dist.A || 0);
    const b = Number(dist.B || 0);
    const c = Number(dist.C || 0);
    const d = Number(dist.D || 0);
    const f = Number(dist.F || 0);
    const totalGraded = a + b + c + d + f;

    if (totalGraded > 0) {
      const avgGpa = Number(((a * 4 + b * 3 + c * 2 + d * 1) / totalGraded).toFixed(2));
      const avgPercentRaw = (a * 94.5 + b * 84.5 + c * 74.5 + d * 64.5 + f * 45.0) / totalGraded;
      const variancePct =
        (a * Math.pow(94.5 - avgPercentRaw, 2) +
          b * Math.pow(84.5 - avgPercentRaw, 2) +
          c * Math.pow(74.5 - avgPercentRaw, 2) +
          d * Math.pow(64.5 - avgPercentRaw, 2) +
          f * Math.pow(45.0 - avgPercentRaw, 2)) /
        totalGraded;
      const stdDev = Number(Math.max(6.0, Math.min(18.0, Math.sqrt(variancePct))).toFixed(2));
      return {
        avgGpa,
        avgPercent: Number(avgPercentRaw.toFixed(1)),
        stdDev,
      };
    }
  }

  if (fallbackAvgGpa !== null && fallbackAvgGpa !== undefined && !isNaN(fallbackAvgGpa)) {
    return {
      avgGpa: Number(fallbackAvgGpa.toFixed(2)),
      avgPercent: historicalGpaToPercent(fallbackAvgGpa),
      stdDev: 10.5,
    };
  }

  return {
    avgGpa: null,
    avgPercent: null,
    stdDev: 10.5,
  };
}

/**
 * Standard UNCC or +/- letter grade boundaries
 */
export function scoreToLetterGrade(score: number, gradingScale: GradingScale = "uncc"): string {
  if (gradingScale === "plus_minus") {
    if (score >= 93.0) return "A";
    if (score >= 89.5) return "A-";
    if (score >= 86.5) return "B+";
    if (score >= 82.5) return "B";
    if (score >= 79.5) return "B-";
    if (score >= 76.5) return "C+";
    if (score >= 72.5) return "C";
    if (score >= 69.5) return "C-";
    if (score >= 66.5) return "D+";
    if (score >= 62.5) return "D";
    if (score >= 59.5) return "D-";
    return "F";
  }

  if (score >= 89.5) return "A";
  if (score >= 79.5) return "B";
  if (score >= 69.5) return "C";
  if (score >= 59.5) return "D";
  return "F";
}

/**
 * Standard UNCC 4.0 or +/- grade point scale
 */
export function letterGradeToPoints(grade: string, gradingScale: GradingScale = "uncc"): number {
  const g = grade.trim().toUpperCase();
  if (gradingScale === "plus_minus") {
    switch (g) {
      case "A":
      case "A+": return 4.0;
      case "A-": return 3.7;
      case "B+": return 3.3;
      case "B": return 3.0;
      case "B-": return 2.7;
      case "C+": return 2.3;
      case "C": return 2.0;
      case "C-": return 1.7;
      case "D+": return 1.3;
      case "D": return 1.0;
      case "D-": return 0.7;
      case "F":
      default: return 0.0;
    }
  }

  switch (g) {
    case "A+":
    case "A":
    case "A-": return 4.0;
    case "B+":
    case "B":
    case "B-": return 3.0;
    case "C+":
    case "C":
    case "C-": return 2.0;
    case "D+":
    case "D":
    case "D-": return 1.0;
    case "F":
    default: return 0.0;
  }
}

export function scoreToGradePoints(score: number, gradingScale: GradingScale = "uncc"): number {
  return letterGradeToPoints(scoreToLetterGrade(score, gradingScale), gradingScale);
}

function toBaseGradeBucket(letter: string): "A" | "B" | "C" | "D" | "F" {
  const ch = letter.trim().toUpperCase().charAt(0);
  if (ch === "A" || ch === "B" || ch === "C" || ch === "D") return ch;
  return "F";
}

function letterGradeToApproxScore(grade: string): number | null {
  const g = grade.trim().toUpperCase();
  switch (g) {
    case "A+": return 97.0;
    case "A": return 94.5;
    case "A-": return 91.0;
    case "B+": return 88.0;
    case "B": return 84.5;
    case "B-": return 81.0;
    case "C+": return 78.0;
    case "C": return 74.5;
    case "C-": return 71.0;
    case "D+": return 68.0;
    case "D": return 64.5;
    case "D-": return 61.0;
    case "F": return 45.0;
    default: return null;
  }
}

/**
 * Generates Gaussian random number using Box-Muller transform
 */
function randomGaussian(mean: number, stdDev: number): number {
  let u1 = 0;
  let u2 = 0;
  while (u1 === 0) u1 = Math.random();
  while (u2 === 0) u2 = Math.random();
  const z0 = Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
  return mean + z0 * stdDev;
}

const CONTEXT_CACHE_TTL_MS = 60 * 1000;

export class MonteCarloService {
  private contextCache = new Map<string, { context: StudentAcademicContext; expiresAt: number }>();

  invalidateUserCache(userID: string): void {
    this.contextCache.delete(userID);
  }

  /**
   * Loads active courses, past courses, and detected prior GPA/credits with 60s cache & parallel DB fetches
   */
  async getStudentAcademicContext(userID: string): Promise<StudentAcademicContext> {
    const cached = this.contextCache.get(userID);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.context;
    }

    const [userCourses, userGrades, hiddenCourses] = await Promise.all([
      db.getUserCourses(userID),
      db.getUserGradeInformation(userID),
      db.getHiddenCourses(userID).catch(() => []),
    ]);

    const hiddenSet = new Set(hiddenCourses.map((h) => String(h.courseId)));
    const visibleCourses = userCourses.filter((c) => !hiddenSet.has(String(c.courseID)));

    const gradeMap = new Map<string, string>();
    for (const g of userGrades) {
      if (g.courseID && g.grade) {
        gradeMap.set(String(g.courseID), String(g.grade));
      }
    }

    // Separate latest term from past terms if multiple numeric courseTermIds exist
    const numericTermIds = Array.from(
      new Set(
        visibleCourses
          .map((c) => (c.courseTermId ? String(c.courseTermId).trim() : ""))
          .filter((id) => /^\d+$/.test(id))
          .map((id) => Number(id))
      )
    );
    const maxTermId = numericTermIds.length > 1 ? Math.max(...numericTermIds) : null;

    const courseCredits = await batchResolveCourseCredits(
      userID,
      visibleCourses.map((c) => ({
        courseID: c.courseID,
        courseDepartment: c.courseDepartment,
        courseCode: c.courseCode,
        courseName: c.courseName,
      })),
    );

    const buildCourseData = async (c: any, semesterCreditsTotal: number): Promise<CourseData> => {
      const courseID = String(c.courseID);
      const dept = c.courseDepartment || "";
      const code = c.courseCode || "";
      const rawGrade = gradeMap.get(courseID) || null;

      let currentScore: number | null = null;
      if (rawGrade) {
        const parsed = parseFloat(rawGrade);
        if (!isNaN(parsed)) {
          currentScore = parsed;
        } else {
          currentScore = letterGradeToApproxScore(rawGrade);
        }
      }

      const [histRows, dbAssignments, dbSubmissions] = await Promise.all([
        dept && code
          ? db.getHistoricalGradeByCourse(dept, code).catch(() => null)
          : Promise.resolve(null),
        db.getAssignments(courseID),
        db.getSubmissions(courseID, userID),
      ]);

      let histAvg: number | null = null;
      let histAvgPercent: number | null = null;
      let histDist: HistoricalDistribution | null = null;
      let histVariance = 10.5;
      let histTotalStudents = 0;
      let histProfessors: HistoricalProfessor[] = [];

      if (histRows) {
        histDist = histRows.distribution
          ? {
              A: Number(histRows.distribution.A || 0),
              B: Number(histRows.distribution.B || 0),
              C: Number(histRows.distribution.C || 0),
              D: Number(histRows.distribution.D || 0),
              F: Number(histRows.distribution.F || 0),
              W: Number(histRows.distribution.W || 0),
            }
          : null;

        const rowAvg = histRows.course_average ?? histRows.courseAverage;
        const fallbackAvg = rowAvg !== null && rowAvg !== undefined ? Number(rowAvg) : null;
        const stats = distributionToStats(histDist, fallbackAvg);
        histAvg = stats.avgGpa;
        histAvgPercent = stats.avgPercent;
        histVariance = stats.stdDev;
        histTotalStudents = Number(histRows.total_students ?? histRows.totalStudents ?? 0);

        const rawProfs = Array.isArray(histRows.professors)
          ? histRows.professors
          : typeof histRows.professors === "string"
          ? JSON.parse(histRows.professors)
          : [];
        if (Array.isArray(rawProfs)) {
          histProfessors = rawProfs
            .filter((p: any) => p && p.name && (p.total || 0) > 0)
            .map((p: any) => ({
              name: String(p.name),
              total: Number(p.total || 0),
              avgGpa: p.avgGpa !== null && p.avgGpa !== undefined ? Number(p.avgGpa) : null,
              distribution: {
                A: Number(p.distribution?.A || 0),
                B: Number(p.distribution?.B || 0),
                C: Number(p.distribution?.C || 0),
                D: Number(p.distribution?.D || 0),
                F: Number(p.distribution?.F || 0),
                W: Number(p.distribution?.W || 0),
              },
            }))
            .sort((a: HistoricalProfessor, b: HistoricalProfessor) => b.total - a.total);
        }
      }

      const submissionMap = new Map<string, any>();
      for (const s of dbSubmissions) {
        if (s.assignmentID) {
          submissionMap.set(String(s.assignmentID), s);
        }
      }

      const creditInfo = courseCredits.get(courseID) || { creditHours: 3.0, source: "heuristic" as const };
      const courseWeightInSem = semesterCreditsTotal > 0 ? creditInfo.creditHours / semesterCreditsTotal : 0.2;

      const assignmentList: CourseAssignmentData[] = [];
      let totalCoursePoints = 0;

      for (const a of dbAssignments) {
        const pts = Number(a.points) || 0;
        if (pts <= 0) continue;
        totalCoursePoints += pts;

        const sub = submissionMap.get(String(a.assignmentID));
        let submitted = false;
        let score: number | null = null;
        let scorePct: number | null = null;

        if (sub && sub.score !== null && sub.score !== undefined) {
          const parsedScore = parseFloat(String(sub.score));
          if (!isNaN(parsedScore)) {
            score = parsedScore;
            scorePct = pts > 0 ? (parsedScore / pts) * 100 : null;
            submitted = true;
          }
        }

        const nameLower = (a.name || "").toLowerCase();
        const typeLower = (a.type || "").toLowerCase();
        const isExam = nameLower.includes("exam") || nameLower.includes("test") || nameLower.includes("midterm") || nameLower.includes("final") || typeLower.includes("exam");
        const isProject = nameLower.includes("project") || nameLower.includes("milestone") || nameLower.includes("capstone") || typeLower.includes("project");
        const isQuiz = nameLower.includes("quiz") || typeLower.includes("quiz");

        assignmentList.push({
          assignmentID: String(a.assignmentID),
          name: a.name || "Assignment",
          type: a.type,
          points: pts,
          submitted,
          score,
          scorePercentage: scorePct,
          dueAt: a.dueAt || null,
          weightInCourse: 0,
          weightInCoursePercent: 0,
          weightInSemesterPercent: 0,
          isExam,
          isProject,
          isQuiz,
        });
      }

      let completedPoints = 0;
      let completedScoreWeighted = 0;

      for (const asgn of assignmentList) {
        const wInCourse = totalCoursePoints > 0 ? asgn.points / totalCoursePoints : 0;
        asgn.weightInCourse = wInCourse;
        asgn.weightInCoursePercent = Number((wInCourse * 100).toFixed(1));
        asgn.weightInSemesterPercent = Number((wInCourse * courseWeightInSem * 100).toFixed(1));

        if (asgn.submitted && asgn.scorePercentage !== null) {
          completedPoints += asgn.points;
          completedScoreWeighted += (asgn.scorePercentage / 100) * asgn.points;
        }
      }

      let completedWeight = totalCoursePoints > 0 ? completedPoints / totalCoursePoints : 0.5;
      let remainingWeight = 1.0 - completedWeight;

      if (assignmentList.length === 0 || completedPoints === 0) {
        if (currentScore !== null) {
          completedWeight = 0.5;
          remainingWeight = 0.5;
        } else {
          completedWeight = 0.25;
          remainingWeight = 0.75;
          currentScore = histAvgPercent !== null
            ? histAvgPercent
            : histAvg !== null
            ? historicalGpaToPercent(histAvg)
            : 85.0;
        }
      } else if (completedPoints > 0 && currentScore === null) {
        currentScore = Number(((completedScoreWeighted / completedPoints) * 100).toFixed(1));
      }

      return {
        courseID,
        courseName: c.courseName,
        courseCode: code,
        courseDepartment: dept,
        courseTerm: c.courseTerm || null,
        courseTermId: c.courseTermId || null,
        creditHours: creditInfo.creditHours,
        creditSource: creditInfo.source,
        currentScore,
        currentGrade: rawGrade || (currentScore !== null ? scoreToLetterGrade(currentScore) : null),
        historicalAverageGpa: histAvg,
        historicalAveragePercent: histAvgPercent,
        historicalTotalStudents: histTotalStudents,
        historicalVariance: histVariance,
        historicalDistribution: histDist,
        historicalProfessors: histProfessors,
        selectedProfessor: null,
        completedWeight,
        remainingWeight,
        assignments: assignmentList,
      };
    };

    const rawActive = maxTermId !== null
      ? visibleCourses.filter((c) => !c.courseTermId || !/^\d+$/.test(String(c.courseTermId).trim()) || Number(c.courseTermId) === maxTermId)
      : visibleCourses;
    const rawPast = maxTermId !== null
      ? visibleCourses.filter((c) => c.courseTermId && /^\d+$/.test(String(c.courseTermId).trim()) && Number(c.courseTermId) < maxTermId)
      : [];

    const activeTotalCredits = rawActive.reduce((acc, c) => {
      const cr = courseCredits.get(String(c.courseID))?.creditHours ?? 3.0;
      return acc + cr;
    }, 0);

    const [courses, pastCourses] = await Promise.all([
      Promise.all(rawActive.map((c) => buildCourseData(c, activeTotalCredits))),
      Promise.all(rawPast.map((c) => buildCourseData(c, 12))),
    ]);

    // Derive prior cumulative GPA and credits from graded past courses if available
    let pastQualityPoints = 0;
    let pastCredits = 0;
    for (const pc of pastCourses) {
      const rawG = gradeMap.get(pc.courseID);
      if (!rawG && pc.currentScore === null) continue;
      let pts: number | null = null;
      if (rawG && isNaN(parseFloat(rawG))) {
        pts = letterGradeToPoints(rawG);
      } else if (pc.currentScore !== null) {
        pts = scoreToGradePoints(pc.currentScore);
      }
      if (pts !== null) {
        pastQualityPoints += pts * pc.creditHours;
        pastCredits += pc.creditHours;
      }
    }

    const detectedPriorGpa = pastCredits > 0 ? Number((pastQualityPoints / pastCredits).toFixed(2)) : null;
    const detectedPriorCredits = pastCredits > 0 ? pastCredits : null;

    const context: StudentAcademicContext = {
      courses,
      pastCourses,
      detectedPriorGpa,
      detectedPriorCredits,
    };

    this.contextCache.set(userID, {
      context,
      expiresAt: Date.now() + CONTEXT_CACHE_TTL_MS,
    });

    return context;
  }

  /**
   * Loads and prepares active course & assignment data for the user from the database
   */
  async getStudentCourseData(userID: string): Promise<CourseData[]> {
    const context = await this.getStudentAcademicContext(userID);
    return context.courses;
  }

  /**
   * Generates realistic mock courses & assignments if user has no live Canvas data
   */
  getMockCourseData(): CourseData[] {
    return [
      {
        courseID: "265289",
        courseName: "Database Design and Implementation",
        courseCode: "3160",
        courseDepartment: "ITCS",
        creditHours: 3.0,
        creditSource: "catalog",
        currentScore: 92.4,
        currentGrade: "A",
        historicalAverageGpa: 2.92,
        historicalAveragePercent: 83.4,
        historicalTotalStudents: 4780,
        historicalVariance: 11.4,
        historicalDistribution: { A: 1420, B: 1680, C: 910, D: 320, F: 210, W: 240 },
        historicalProfessors: [
          { name: "Pamidighantam, S", total: 1420, avgGpa: 3.28, distribution: { A: 680, B: 460, C: 180, D: 45, F: 25, W: 30 } },
          { name: "Ge, X", total: 1180, avgGpa: 2.86, distribution: { A: 350, B: 420, C: 240, D: 85, F: 45, W: 40 } },
          { name: "Raz, T", total: 960, avgGpa: 2.58, distribution: { A: 210, B: 310, C: 240, D: 100, F: 60, W: 40 } },
        ],
        completedWeight: 0.55,
        remainingWeight: 0.45,
        assignments: [
          {
            assignmentID: "101",
            name: "Homework 1: Relational Algebra",
            type: "points",
            points: 50,
            submitted: true,
            score: 48,
            scorePercentage: 96.0,
            dueAt: "2026-09-20T23:59:59Z",
            weightInCourse: 0.10,
            weightInCoursePercent: 10.0,
            weightInSemesterPercent: 2.0,
            isExam: false,
            isProject: false,
            isQuiz: false,
          },
          {
            assignmentID: "102",
            name: "Homework 2: Complex SQL Queries",
            type: "points",
            points: 50,
            submitted: true,
            score: 45,
            scorePercentage: 90.0,
            dueAt: "2026-10-05T23:59:59Z",
            weightInCourse: 0.10,
            weightInCoursePercent: 10.0,
            weightInSemesterPercent: 2.0,
            isExam: false,
            isProject: false,
            isQuiz: false,
          },
          {
            assignmentID: "103",
            name: "Midterm Exam: ER Modeling & Normalization",
            type: "points",
            points: 125,
            submitted: true,
            score: 115,
            scorePercentage: 92.0,
            dueAt: "2026-10-24T23:59:59Z",
            weightInCourse: 0.25,
            weightInCoursePercent: 25.0,
            weightInSemesterPercent: 5.0,
            isExam: true,
            isProject: false,
            isQuiz: false,
          },
          {
            assignmentID: "104",
            name: "Homework 3: Indexing & B-Trees",
            type: "points",
            points: 50,
            submitted: true,
            score: 47,
            scorePercentage: 94.0,
            dueAt: "2026-11-10T23:59:59Z",
            weightInCourse: 0.10,
            weightInCoursePercent: 10.0,
            weightInSemesterPercent: 2.0,
            isExam: false,
            isProject: false,
            isQuiz: false,
          },
          {
            assignmentID: "105",
            name: "Term Project: Full-Stack Database Application",
            type: "points",
            points: 100,
            submitted: false,
            score: null,
            scorePercentage: null,
            dueAt: "2026-12-05T23:59:59Z",
            weightInCourse: 0.20,
            weightInCoursePercent: 20.0,
            weightInSemesterPercent: 4.0,
            isExam: false,
            isProject: true,
            isQuiz: false,
          },
          {
            assignmentID: "106",
            name: "Final Comprehensive Exam",
            type: "points",
            points: 125,
            submitted: false,
            score: null,
            scorePercentage: null,
            dueAt: "2026-12-14T23:59:59Z",
            weightInCourse: 0.25,
            weightInCoursePercent: 25.0,
            weightInSemesterPercent: 5.0,
            isExam: true,
            isProject: false,
            isQuiz: false,
          },
        ],
      },
      {
        courseID: "265290",
        courseName: "Parallel and Distributed Computing",
        courseCode: "3145",
        courseDepartment: "ITCS",
        creditHours: 3.0,
        creditSource: "catalog",
        currentScore: 84.8,
        currentGrade: "B",
        historicalAverageGpa: 2.76,
        historicalAveragePercent: 81.1,
        historicalTotalStudents: 4090,
        historicalVariance: 12.6,
        historicalDistribution: { A: 980, B: 1240, C: 860, D: 410, F: 290, W: 310 },
        historicalProfessors: [
          { name: "Saule, E", total: 1850, avgGpa: 2.94, distribution: { A: 540, B: 620, C: 360, D: 140, F: 90, W: 100 } },
          { name: "Wilkinson, B", total: 1120, avgGpa: 2.62, distribution: { A: 240, B: 330, C: 260, D: 130, F: 90, W: 70 } },
        ],
        completedWeight: 0.45,
        remainingWeight: 0.55,
        assignments: [
          {
            assignmentID: "201",
            name: "Lab 1: POSIX Threads Synchronization",
            type: "points",
            points: 60,
            submitted: true,
            score: 52,
            scorePercentage: 86.6,
            dueAt: "2026-09-25T23:59:59Z",
            weightInCourse: 0.12,
            weightInCoursePercent: 12.0,
            weightInSemesterPercent: 2.4,
            isExam: false,
            isProject: false,
            isQuiz: false,
          },
          {
            assignmentID: "202",
            name: "Lab 2: OpenMP Parallel Loops & Reductions",
            type: "points",
            points: 65,
            submitted: true,
            score: 56,
            scorePercentage: 86.1,
            dueAt: "2026-10-15T23:59:59Z",
            weightInCourse: 0.13,
            weightInCoursePercent: 13.0,
            weightInSemesterPercent: 2.6,
            isExam: false,
            isProject: false,
            isQuiz: false,
          },
          {
            assignmentID: "203",
            name: "Midterm Exam: Memory Models & Race Conditions",
            type: "points",
            points: 100,
            submitted: true,
            score: 82,
            scorePercentage: 82.0,
            dueAt: "2026-10-28T23:59:59Z",
            weightInCourse: 0.20,
            weightInCoursePercent: 20.0,
            weightInSemesterPercent: 4.0,
            isExam: true,
            isProject: false,
            isQuiz: false,
          },
          {
            assignmentID: "204",
            name: "Lab 3: MPI Message Passing Cluster",
            type: "points",
            points: 75,
            submitted: false,
            score: null,
            scorePercentage: null,
            dueAt: "2026-11-30T23:59:59Z",
            weightInCourse: 0.15,
            weightInCoursePercent: 15.0,
            weightInSemesterPercent: 3.0,
            isExam: false,
            isProject: false,
            isQuiz: false,
          },
          {
            assignmentID: "205",
            name: "CUDA GPU Accelerated Matrix Multiplier",
            type: "points",
            points: 100,
            submitted: false,
            score: null,
            scorePercentage: null,
            dueAt: "2026-12-07T23:59:59Z",
            weightInCourse: 0.20,
            weightInCoursePercent: 20.0,
            weightInSemesterPercent: 4.0,
            isExam: false,
            isProject: true,
            isQuiz: false,
          },
          {
            assignmentID: "206",
            name: "Final Comprehensive Exam",
            type: "points",
            points: 100,
            submitted: false,
            score: null,
            scorePercentage: null,
            dueAt: "2026-12-16T23:59:59Z",
            weightInCourse: 0.20,
            weightInCoursePercent: 20.0,
            weightInSemesterPercent: 4.0,
            isExam: true,
            isProject: false,
            isQuiz: false,
          },
        ],
      },
      {
        courseID: "265094",
        courseName: "Matrices & Linear Algebra",
        courseCode: "2164",
        courseDepartment: "MATH",
        creditHours: 3.0,
        creditSource: "catalog",
        currentScore: 91.2,
        currentGrade: "A",
        historicalAverageGpa: 2.82,
        historicalAveragePercent: 81.9,
        historicalTotalStudents: 6820,
        historicalVariance: 12.8,
        historicalDistribution: { A: 1840, B: 2010, C: 1350, D: 580, F: 420, W: 620 },
        historicalProfessors: [
          { name: "Sonin, I", total: 1640, avgGpa: 3.12, distribution: { A: 620, B: 540, C: 280, D: 80, F: 50, W: 70 } },
          { name: "Crosby, S", total: 1410, avgGpa: 2.65, distribution: { A: 310, B: 410, C: 330, D: 160, F: 110, W: 90 } },
        ],
        completedWeight: 0.50,
        remainingWeight: 0.50,
        assignments: [
          {
            assignmentID: "301",
            name: "WebAssign Problem Sets 1-4",
            type: "points",
            points: 100,
            submitted: true,
            score: 95,
            scorePercentage: 95.0,
            dueAt: "2026-10-10T23:59:59Z",
            weightInCourse: 0.20,
            weightInCoursePercent: 20.0,
            weightInSemesterPercent: 4.0,
            isExam: false,
            isProject: false,
            isQuiz: false,
          },
          {
            assignmentID: "302",
            name: "Midterm Exam 1: Systems of Linear Equations",
            type: "points",
            points: 150,
            submitted: true,
            score: 133,
            scorePercentage: 88.6,
            dueAt: "2026-10-22T23:59:59Z",
            weightInCourse: 0.30,
            weightInCoursePercent: 30.0,
            weightInSemesterPercent: 6.0,
            isExam: true,
            isProject: false,
            isQuiz: false,
          },
          {
            assignmentID: "303",
            name: "WebAssign Problem Sets 5-8",
            type: "points",
            points: 100,
            submitted: false,
            score: null,
            scorePercentage: null,
            dueAt: "2026-11-28T23:59:59Z",
            weightInCourse: 0.20,
            weightInCoursePercent: 20.0,
            weightInSemesterPercent: 4.0,
            isExam: false,
            isProject: false,
            isQuiz: false,
          },
          {
            assignmentID: "304",
            name: "Final Exam: Eigenvalues & Diagonalization",
            type: "points",
            points: 150,
            submitted: false,
            score: null,
            scorePercentage: null,
            dueAt: "2026-12-12T23:59:59Z",
            weightInCourse: 0.30,
            weightInCoursePercent: 30.0,
            weightInSemesterPercent: 6.0,
            isExam: true,
            isProject: false,
            isQuiz: false,
          },
        ],
      },
      {
        courseID: "264020",
        courseName: "Intro to Computer Systems",
        courseCode: "2181",
        courseDepartment: "ITSC",
        creditHours: 3.0,
        creditSource: "catalog",
        currentScore: 88.2,
        currentGrade: "B",
        historicalAverageGpa: 2.74,
        historicalAveragePercent: 80.7,
        historicalTotalStudents: 4450,
        historicalVariance: 13.0,
        historicalDistribution: { A: 1120, B: 1450, C: 840, D: 410, F: 300, W: 330 },
        historicalProfessors: [
          { name: "Mostafavi, S", total: 1520, avgGpa: 2.89, distribution: { A: 480, B: 520, C: 280, D: 110, F: 70, W: 60 } },
          { name: "Bahamon, J", total: 1340, avgGpa: 2.61, distribution: { A: 310, B: 420, C: 290, D: 150, F: 100, W: 70 } },
        ],
        completedWeight: 0.50,
        remainingWeight: 0.50,
        assignments: [
          {
            assignmentID: "401",
            name: "Checkpoint 1: C Pointers & Memory Allocation",
            type: "points",
            points: 80,
            submitted: true,
            score: 72,
            scorePercentage: 90.0,
            dueAt: "2026-09-30T23:59:59Z",
            weightInCourse: 0.20,
            weightInCoursePercent: 20.0,
            weightInSemesterPercent: 4.0,
            isExam: false,
            isProject: false,
            isQuiz: false,
          },
          {
            assignmentID: "402",
            name: "Midterm Assembly Translation Exam",
            type: "points",
            points: 120,
            submitted: true,
            score: 104,
            scorePercentage: 86.6,
            dueAt: "2026-10-27T23:59:59Z",
            weightInCourse: 0.30,
            weightInCoursePercent: 30.0,
            weightInSemesterPercent: 6.0,
            isExam: true,
            isProject: false,
            isQuiz: false,
          },
          {
            assignmentID: "403",
            name: "Checkpoint 2: RISC-V Pipeline Simulator",
            type: "points",
            points: 80,
            submitted: false,
            score: null,
            scorePercentage: null,
            dueAt: "2026-12-01T23:59:59Z",
            weightInCourse: 0.20,
            weightInCoursePercent: 20.0,
            weightInSemesterPercent: 4.0,
            isExam: false,
            isProject: true,
            isQuiz: false,
          },
          {
            assignmentID: "404",
            name: "Final Comprehensive Systems Exam",
            type: "points",
            points: 120,
            submitted: false,
            score: null,
            scorePercentage: null,
            dueAt: "2026-12-15T23:59:59Z",
            weightInCourse: 0.30,
            weightInCoursePercent: 30.0,
            weightInSemesterPercent: 6.0,
            isExam: true,
            isProject: false,
            isQuiz: false,
          },
        ],
      },
      {
        courseID: "265312",
        courseName: "Physics for Science & Engineering I",
        courseCode: "2101",
        courseDepartment: "PHYS",
        creditHours: 3.0,
        creditSource: "catalog",
        currentScore: 82.0,
        currentGrade: "B",
        historicalAverageGpa: 2.54,
        historicalAveragePercent: 78.2,
        historicalTotalStudents: 5870,
        historicalVariance: 13.8,
        historicalDistribution: { A: 1210, B: 1540, C: 1290, D: 640, F: 580, W: 610 },
        historicalProfessors: [
          { name: "Jacobs, D", total: 1920, avgGpa: 2.71, distribution: { A: 480, B: 580, C: 420, D: 180, F: 140, W: 120 } },
          { name: "Raja, M", total: 1640, avgGpa: 2.38, distribution: { A: 260, B: 410, C: 410, D: 220, F: 190, W: 150 } },
        ],
        completedWeight: 0.50,
        remainingWeight: 0.50,
        assignments: [
          {
            assignmentID: "501",
            name: "MasteringPhysics Homework 1-5",
            type: "points",
            points: 100,
            submitted: true,
            score: 88,
            scorePercentage: 88.0,
            dueAt: "2026-10-12T23:59:59Z",
            weightInCourse: 0.20,
            weightInCoursePercent: 20.0,
            weightInSemesterPercent: 4.0,
            isExam: false,
            isProject: false,
            isQuiz: false,
          },
          {
            assignmentID: "502",
            name: "Midterm Exam 1: Mechanics & Newton's Laws",
            type: "points",
            points: 150,
            submitted: true,
            score: 117,
            scorePercentage: 78.0,
            dueAt: "2026-10-25T23:59:59Z",
            weightInCourse: 0.30,
            weightInCoursePercent: 30.0,
            weightInSemesterPercent: 6.0,
            isExam: true,
            isProject: false,
            isQuiz: false,
          },
          {
            assignmentID: "503",
            name: "MasteringPhysics Homework 6-10",
            type: "points",
            points: 100,
            submitted: false,
            score: null,
            scorePercentage: null,
            dueAt: "2026-12-02T23:59:59Z",
            weightInCourse: 0.20,
            weightInCoursePercent: 20.0,
            weightInSemesterPercent: 4.0,
            isExam: false,
            isProject: false,
            isQuiz: false,
          },
          {
            assignmentID: "504",
            name: "Final Exam: Rotational Dynamics & Thermodynamics",
            type: "points",
            points: 150,
            submitted: false,
            score: null,
            scorePercentage: null,
            dueAt: "2026-12-13T23:59:59Z",
            weightInCourse: 0.30,
            weightInCoursePercent: 30.0,
            weightInSemesterPercent: 6.0,
            isExam: true,
            isProject: false,
            isQuiz: false,
          },
        ],
      },
    ];
  }

  /**
   * Runs the Monte Carlo simulation given courses and user options
   */
  runSimulation(courses: CourseData[], options: SimulationOptions = {}): SimulationResults {
    const startTime = performance.now();
    const iterations = Math.min(20000, Math.max(500, options.iterations || 5000));
    const scenario = options.scenario || "baseline";
    const gradingScale: GradingScale = options.gradingScale === "plus_minus" ? "plus_minus" : "uncc";
    const targetGpa = options.targetGpa !== undefined && options.targetGpa !== null ? Number(options.targetGpa) : 3.5;
    const priorCumulativeGpa = options.priorCumulativeGpa !== undefined && options.priorCumulativeGpa !== null && !isNaN(Number(options.priorCumulativeGpa))
      ? Number(options.priorCumulativeGpa)
      : null;
    const priorCredits = options.priorCredits !== undefined && options.priorCredits !== null && !isNaN(Number(options.priorCredits))
      ? Number(options.priorCredits)
      : null;
    const explicitPriorWeight =
      options.historicalPriorWeight !== undefined &&
      options.historicalPriorWeight !== null &&
      !isNaN(Number(options.historicalPriorWeight))
        ? Math.max(0, Math.min(0.85, Number(options.historicalPriorWeight)))
        : null;

    // Apply scenario base effort offset
    let baseEffortOffset = 0;
    if (scenario === "optimistic") baseEffortOffset = 6.0;
    else if (scenario === "pessimistic") baseEffortOffset = -8.0;
    else if (scenario === "custom" && typeof options.effortOffset === "number") {
      baseEffortOffset = options.effortOffset;
    }

    // Apply any course-level & professor overrides
    const adjustedCourses = courses.map((course) => {
      const override = options.courseOverrides?.[course.courseID];
      const creditHours = override?.creditHours !== undefined && override.creditHours > 0
        ? override.creditHours
        : course.creditHours;
      const currentScore = override?.currentScore !== undefined && override.currentScore >= 0
        ? override.currentScore
        : course.currentScore;
      const courseEffort = (override?.effortOffset ?? 0) + baseEffortOffset;

      const selectedProfName = override?.professorName !== undefined
        ? (override.professorName || null)
        : (course.selectedProfessor ?? null);

      const matchedProf = selectedProfName && course.historicalProfessors
        ? course.historicalProfessors.find((p) => p.name === selectedProfName)
        : undefined;

      const activeDist = matchedProf ? matchedProf.distribution : course.historicalDistribution;
      const activeFallbackAvg = matchedProf ? matchedProf.avgGpa : course.historicalAverageGpa;
      const stats = distributionToStats(activeDist, activeFallbackAvg);

      const effHistGpa = stats.avgGpa ?? course.historicalAverageGpa;
      const effHistPct = stats.avgPercent ?? course.historicalAveragePercent ?? (effHistGpa !== null ? historicalGpaToPercent(effHistGpa) : null);
      const effVariance = activeDist ? stats.stdDev : Math.max(6.0, Math.min(18.0, course.historicalVariance || 10.5));
      const effTotalStudents = matchedProf ? matchedProf.total : (course.historicalTotalStudents ?? 0);

      // Compute course baseline anchor blending current score + historical difficulty + personal prior GPA
      const curScoreSafe = currentScore ?? effHistPct ?? 85.0;
      const adaptivePriorWeight = Math.max(0.12, Math.min(0.45, 0.42 * (1 - course.completedWeight)));
      const effPriorWeight = explicitPriorWeight !== null ? explicitPriorWeight : adaptivePriorWeight;

      const courseHistPct = effHistPct ?? curScoreSafe;
      let priorAnchor = courseHistPct;
      if (priorCumulativeGpa !== null && priorCumulativeGpa > 0) {
        const personalPct = historicalGpaToPercent(priorCumulativeGpa);
        priorAnchor = 0.55 * courseHistPct + 0.45 * personalPct;
      }

      const effectiveBaselineScore = Number(
        Math.min(105, Math.max(0, (1 - effPriorWeight) * curScoreSafe + effPriorWeight * priorAnchor + courseEffort)).toFixed(1)
      );

      return {
        ...course,
        creditHours,
        currentScore,
        courseEffort,
        selectedProfessor: matchedProf ? matchedProf.name : selectedProfName,
        effHistGpa,
        effHistPct,
        effVariance,
        effDist: activeDist,
        effTotalStudents,
        effectiveBaselineScore,
      };
    });

    const totalCredits = adjustedCourses.reduce((acc, c) => acc + c.creditHours, 0);

    // 1. Calculate Current Semester GPA based on current submitted grades
    let currentQualityPoints = 0;
    let maxQualityPoints = 0;
    let minQualityPoints = 0;

    let totalAssignmentsCount = 0;
    let totalAssignmentsCompletedCount = 0;
    let totalAssignmentsLeftCount = 0;

    for (const course of adjustedCourses) {
      const curScore = course.currentScore ?? course.effHistPct ?? 85.0;
      const curLetter = scoreToLetterGrade(curScore, gradingScale);
      const curGradePoint = letterGradeToPoints(curLetter, gradingScale);
      currentQualityPoints += curGradePoint * course.creditHours;

      // Theoretical max (100% on remaining assignments) & min (0% on remaining)
      const doneW = course.completedWeight;
      const remW = course.remainingWeight;
      const maxScore = Math.min(100, Number((doneW * curScore + remW * 100).toFixed(1)));
      const minScore = Math.max(0, Number((doneW * curScore).toFixed(1)));

      maxQualityPoints += scoreToGradePoints(maxScore, gradingScale) * course.creditHours;
      minQualityPoints += scoreToGradePoints(minScore, gradingScale) * course.creditHours;

      const completedAsgns = course.assignments.filter((a) => a.submitted);
      const leftAsgns = course.assignments.filter((a) => !a.submitted);

      totalAssignmentsCount += course.assignments.length;
      totalAssignmentsCompletedCount += completedAsgns.length;
      totalAssignmentsLeftCount += leftAsgns.length;
    }

    const currentSemesterGpa = totalCredits > 0 ? Number((currentQualityPoints / totalCredits).toFixed(2)) : 0;
    const maxPossibleGpa = totalCredits > 0 ? Number((maxQualityPoints / totalCredits).toFixed(2)) : 4.0;
    const minPossibleGpa = totalCredits > 0 ? Number((minQualityPoints / totalCredits).toFixed(2)) : 0.0;

    // Pre-filter remaining assignments per course for inner loop speed
    const courseRemAssignments = adjustedCourses.map((c) => c.assignments.filter((a) => !a.submitted));

    // 2. Monte Carlo simulation runs with correlated hierarchical shocks
    const gpaSamples = new Float64Array(iterations);
    const courseFinalScoreSums = new Float64Array(adjustedCourses.length);
    const courseGradeCounts = adjustedCourses.map(() => ({ A: 0, B: 0, C: 0, D: 0, F: 0 }));
    const courseSampleScores: Float64Array[] = adjustedCourses.map(() => new Float64Array(iterations));

    for (let iter = 0; iter < iterations; iter++) {
      let weightedGpaPoints = 0;
      // Semester-wide correlated shock (e.g. finals week workload, sickness, motivation)
      const semesterShock = randomGaussian(0, 1);

      for (let cIdx = 0; cIdx < adjustedCourses.length; cIdx++) {
        const course = adjustedCourses[cIdx];
        const doneWeight = course.completedWeight;
        const remWeight = course.remainingWeight;
        const currentScore = course.currentScore ?? course.effHistPct ?? 85.0;
        const expectedBase = course.effectiveBaselineScore;

        // Course-level correlated shock (difficulty/alignment with instructor style)
        const courseShock = randomGaussian(0, 1);
        let simulatedScore: number;

        if (remWeight <= 0.001) {
          simulatedScore = currentScore;
        } else {
          const remainingAssignments = courseRemAssignments[cIdx];

          if (remainingAssignments.length > 0) {
            let simulatedRemainingSum = 0;
            let sumRemWeights = 0;

            for (let aIdx = 0; aIdx < remainingAssignments.length; aIdx++) {
              const asgn = remainingAssignments[aIdx];
              const w = asgn.weightInCourse;
              sumRemWeights += w;

              let asgnSigma = course.effVariance;
              if (asgn.isExam) asgnSigma *= 1.25;
              else if (asgn.isQuiz) asgnSigma *= 0.9;
              else if (!asgn.isProject) asgnSigma *= 0.7;

              const asgnShock = randomGaussian(0, 1);
              // Weights satisfy 0.25^2 + 0.65^2 + 0.7176^2 = 1.0 so total variance is preserved without CLT collapse
              const zCombined = 0.25 * semesterShock + 0.65 * courseShock + 0.7176 * asgnShock;
              const sampled = Math.min(105, Math.max(0, expectedBase + zCombined * asgnSigma));
              simulatedRemainingSum += sampled * w;
            }

            const remScoreAvg = sumRemWeights > 0 ? simulatedRemainingSum / sumRemWeights : expectedBase;
            simulatedScore = (doneWeight * currentScore) + (remWeight * remScoreAvg);
          } else {
            const zCombined = 0.35 * semesterShock + 0.9367 * courseShock;
            const sampledRem = Math.min(105, Math.max(0, expectedBase + zCombined * course.effVariance));
            simulatedScore = (doneWeight * currentScore) + (remWeight * sampledRem);
          }
        }

        simulatedScore = Math.min(105, Math.max(0, simulatedScore));
        courseFinalScoreSums[cIdx] += simulatedScore;
        courseSampleScores[cIdx][iter] = simulatedScore;

        const letter = scoreToLetterGrade(simulatedScore, gradingScale);
        const gradePoint = letterGradeToPoints(letter, gradingScale);
        const bucket = toBaseGradeBucket(letter);
        courseGradeCounts[cIdx][bucket]++;

        weightedGpaPoints += gradePoint * course.creditHours;
      }

      const simGpa = totalCredits > 0 ? weightedGpaPoints / totalCredits : 0;
      gpaSamples[iter] = simGpa;
    }

    // Statistical processing of GPA samples
    gpaSamples.sort();

    let gpaSum = 0;
    for (let i = 0; i < iterations; i++) gpaSum += gpaSamples[i];
    const meanGpa = gpaSum / iterations;

    let varianceSum = 0;
    for (let i = 0; i < iterations; i++) varianceSum += Math.pow(gpaSamples[i] - meanGpa, 2);
    const stdDevGpa = Math.sqrt(varianceSum / iterations);

    const medianGpa = gpaSamples[Math.floor(iterations * 0.5)];
    const p025 = gpaSamples[Math.floor(iterations * 0.025)];
    const p975 = gpaSamples[Math.min(iterations - 1, Math.floor(iterations * 0.975))];
    const p100 = gpaSamples[Math.floor(iterations * 0.10)];
    const p900 = gpaSamples[Math.min(iterations - 1, Math.floor(iterations * 0.90))];

    // Probability milestones
    let count40 = 0;
    let count38 = 0;
    let count35 = 0;
    let count30 = 0;
    let count25 = 0;
    let count20 = 0;
    let countTarget = 0;

    for (let i = 0; i < iterations; i++) {
      const g = gpaSamples[i];
      if (g >= 3.999) count40++;
      if (g >= 3.8) count38++;
      if (g >= 3.5) count35++;
      if (g >= 3.0) count30++;
      if (g >= 2.5) count25++;
      if (g >= 2.0) count20++;
      if (targetGpa !== null && g >= targetGpa) countTarget++;
    }

    // Histogram Bins
    const minSample = Math.max(0, Math.floor(gpaSamples[0] * 10) / 10);
    const maxSample = Math.min(4.0, Math.ceil(gpaSamples[iterations - 1] * 10) / 10);
    const binCount = 15;
    const binWidth = Math.max(0.05, (maxSample - minSample) / binCount);

    const histogram: SimulationResults["histogram"] = [];
    let cumulativeCount = 0;

    for (let b = 0; b < binCount; b++) {
      const bStart = minSample + b * binWidth;
      const bEnd = b === binCount - 1 ? maxSample + 0.001 : bStart + binWidth;
      let inBin = 0;

      for (let i = 0; i < iterations; i++) {
        if (gpaSamples[i] >= bStart && gpaSamples[i] < bEnd) {
          inBin++;
        }
      }
      cumulativeCount += inBin;

      histogram.push({
        binStart: Number(bStart.toFixed(2)),
        binEnd: Number(bEnd.toFixed(2)),
        label: bStart.toFixed(2) + " - " + (bStart + binWidth).toFixed(2),
        count: inBin,
        frequency: Number((inBin / iterations).toFixed(4)),
        cumulative: Number((cumulativeCount / iterations).toFixed(4)),
      });
    }

    // Process per-course statistics
    const processedCourses: SimulationResults["courses"] = adjustedCourses.map((c, cIdx) => {
      const projectedScore = Number((courseFinalScoreSums[cIdx] / iterations).toFixed(1));
      const projectedGrade = scoreToLetterGrade(projectedScore, gradingScale);

      const samples = courseSampleScores[cIdx];
      samples.sort();
      const score80Low = Number(samples[Math.floor(iterations * 0.10)].toFixed(1));
      const score80High = Number(samples[Math.min(iterations - 1, Math.floor(iterations * 0.90))].toFixed(1));
      const score95Low = Number(samples[Math.floor(iterations * 0.025)].toFixed(1));
      const score95High = Number(samples[Math.min(iterations - 1, Math.floor(iterations * 0.975))].toFixed(1));

      const counts = courseGradeCounts[cIdx];
      const probA = Number((counts.A / iterations).toFixed(3));
      const probB = Number((counts.B / iterations).toFixed(3));
      const probC = Number((counts.C / iterations).toFixed(3));
      const probD = Number((counts.D / iterations).toFixed(3));
      const probF = Number((counts.F / iterations).toFixed(3));

      const curScore = c.currentScore ?? c.effHistPct ?? 85;
      const curLetter = scoreToLetterGrade(curScore, gradingScale);
      const curGradePoints = letterGradeToPoints(curLetter, gradingScale);

      const doneW = c.completedWeight;
      const remW = c.remainingWeight;

      const maxScore = Math.min(100, Number((doneW * curScore + remW * 100).toFixed(1)));
      const minScore = Math.max(0, Number((doneW * curScore).toFixed(1)));

      function calcNeeded(target: number): number | null {
        if (remW <= 0.001) return null;
        const needed = (target - (doneW * curScore)) / remW;
        return Number(needed.toFixed(1));
      }

      let riskLevel: "Low" | "Moderate" | "High" = "Low";
      if (probD + probF > 0.15 || probC > 0.40) {
        riskLevel = "High";
      } else if (probA < 0.35 && probB > 0.45) {
        riskLevel = "Moderate";
      }

      const assignmentsCompleted = c.assignments.filter((a) => a.submitted);
      const assignmentsLeft = c.assignments.filter((a) => !a.submitted);

      return {
        courseID: c.courseID,
        courseName: c.courseName,
        courseCode: c.courseDepartment && c.courseCode ? c.courseDepartment + " " + c.courseCode : c.courseCode || c.courseName,
        courseDepartment: c.courseDepartment,
        creditHours: c.creditHours,
        creditSource: c.creditSource,
        courseWeightInSemester: totalCredits > 0 ? Number((c.creditHours / totalCredits).toFixed(3)) : 0.2,

        currentScore: c.currentScore,
        currentGrade: c.currentGrade || curLetter,
        currentGradePoints: curGradePoints,

        maxPossibleScore: maxScore,
        minPossibleScore: minScore,
        maxPossibleGrade: scoreToLetterGrade(maxScore, gradingScale),
        minPossibleGrade: scoreToLetterGrade(minScore, gradingScale),

        projectedScore,
        projectedGrade,
        scoreConfidenceInterval80: [score80Low, score80High],
        scoreConfidenceInterval95: [score95Low, score95High],
        gradeProbabilities: {
          A: probA,
          B: probB,
          C: probC,
          D: probD,
          F: probF,
        },
        historicalAverageGpa: c.effHistGpa,
        historicalAveragePercent: c.effHistPct,
        historicalTotalStudents: c.effTotalStudents,
        historicalDistribution: c.effDist,
        historicalProfessors: c.historicalProfessors,
        selectedProfessor: c.selectedProfessor,
        effectiveBaselineScore: c.effectiveBaselineScore,
        riskLevel,

        completedWeightPercent: Number((c.completedWeight * 100).toFixed(1)),
        remainingWeightPercent: Number((c.remainingWeight * 100).toFixed(1)),
        assignmentsCompletedCount: assignmentsCompleted.length,
        assignmentsLeftCount: assignmentsLeft.length,
        assignmentsCompleted,
        assignmentsLeft,

        targetThresholds: {
          scoreNeededForA: calcNeeded(89.5),
          scoreNeededForB: calcNeeded(79.5),
          scoreNeededForC: calcNeeded(69.5),
        },
      };
    });

    // Assignment Leverage Matrix (Sensitivity Analysis)
    const leverageItems: SimulationResults["assignmentLeverage"] = [];

    for (const c of adjustedCourses) {
      const courseWeightInSem = totalCredits > 0 ? c.creditHours / totalCredits : 0.2;
      const unsubmitted = c.assignments.filter((a) => !a.submitted);

      for (const a of unsubmitted) {
        const weightInCourse = a.weightInCourse;
        const weightInSemester = courseWeightInSem * weightInCourse;
        const gpaImpact = Number((weightInSemester * 1.0).toFixed(3));

        let recommendation = "Standard priority course assignment.";
        if (a.isExam) {
          recommendation = "High Priority: Final/Midterm carries " + (weightInSemester * 100).toFixed(1) + "% of total semester GPA weight.";
        } else if (a.isProject) {
          recommendation = "Major Project: Significant cumulative influence on final grade bracket.";
        } else if (weightInSemester > 0.04) {
          recommendation = "Key Milestone: Focus revision here for substantial GPA upside.";
        }

        leverageItems.push({
          assignmentID: a.assignmentID,
          name: a.name,
          courseID: c.courseID,
          courseCode: c.courseDepartment && c.courseCode ? c.courseDepartment + " " + c.courseCode : c.courseName,
          courseName: c.courseName,
          points: a.points,
          weightInCoursePercent: Number((weightInCourse * 100).toFixed(1)),
          weightInSemesterPercent: Number((weightInSemester * 100).toFixed(1)),
          gpaImpactPer10Percent: gpaImpact,
          dueAt: a.dueAt,
          isExam: a.isExam,
          isProject: a.isProject,
          isQuiz: a.isQuiz,
          recommendation,
        });
      }
    }

    leverageItems.sort((a, b) => b.weightInSemesterPercent - a.weightInSemesterPercent);

    const avgCompleted = adjustedCourses.reduce((acc, c) => acc + c.completedWeight * c.creditHours, 0) / (totalCredits || 1);
    const completedWorkloadPercent = Number((avgCompleted * 100).toFixed(1));
    const remainingWorkloadPercent = Number((100 - completedWorkloadPercent).toFixed(1));

    // Cumulative GPA calculation if prior GPA / credits provided
    let currentCumulativeGpa: number | null = null;
    let projectedCumulativeGpa: number | null = null;

    if (priorCumulativeGpa !== null && priorCredits !== null && priorCredits > 0) {
      const totalAllCredits = priorCredits + totalCredits;
      currentCumulativeGpa = Number(((priorCumulativeGpa * priorCredits + currentSemesterGpa * totalCredits) / totalAllCredits).toFixed(2));
      projectedCumulativeGpa = Number(((priorCumulativeGpa * priorCredits + meanGpa * totalCredits) / totalAllCredits).toFixed(2));
    }

    const expectedGpa = Number(meanGpa.toFixed(2));
    const gpaDelta = Number((expectedGpa - currentSemesterGpa).toFixed(2));

    // Lightweight scenario comparison strip (Pessimistic / Baseline / Optimistic)
    let scenarioComparison: { pessimistic: number; baseline: number; optimistic: number } | undefined;
    if (!options._skipComparison) {
      const compIterations = 800;
      const pessGpa = scenario === "pessimistic"
        ? expectedGpa
        : this.runSimulation(courses, { ...options, iterations: compIterations, scenario: "pessimistic", _skipComparison: true }).summary.expectedGpa;
      const baseGpa = scenario === "baseline"
        ? expectedGpa
        : this.runSimulation(courses, { ...options, iterations: compIterations, scenario: "baseline", _skipComparison: true }).summary.expectedGpa;
      const optGpa = scenario === "optimistic"
        ? expectedGpa
        : this.runSimulation(courses, { ...options, iterations: compIterations, scenario: "optimistic", _skipComparison: true }).summary.expectedGpa;
      scenarioComparison = {
        pessimistic: pessGpa,
        baseline: baseGpa,
        optimistic: optGpa,
      };
    }

    const execTime = performance.now() - startTime;

    return {
      summary: {
        currentSemesterGpa,
        currentCumulativeGpa,
        projectedCumulativeGpa,
        priorCumulativeGpa,
        priorCredits,
        expectedGpa,
        gpaDelta,
        medianGpa: Number(medianGpa.toFixed(2)),
        stdDevGpa: Number(stdDevGpa.toFixed(3)),
        minGpa: Number(gpaSamples[0].toFixed(2)),
        maxGpa: Number(gpaSamples[iterations - 1].toFixed(2)),
        maxPossibleGpa,
        minPossibleGpa,
        confidenceInterval80: [Number(p100.toFixed(2)), Number(p900.toFixed(2))],
        confidenceInterval95: [Number(p025.toFixed(2)), Number(p975.toFixed(2))],
        scenarioComparison,
        totalCredits,
        totalAssignments: totalAssignmentsCount,
        totalAssignmentsCompleted: totalAssignmentsCompletedCount,
        totalAssignmentsLeft: totalAssignmentsLeftCount,
        completedWorkloadPercent,
        remainingWorkloadPercent,
      },
      probabilities: {
        p40: Number((count40 / iterations).toFixed(3)),
        p38: Number((count38 / iterations).toFixed(3)),
        p35: Number((count35 / iterations).toFixed(3)),
        p30: Number((count30 / iterations).toFixed(3)),
        p25: Number((count25 / iterations).toFixed(3)),
        p20: Number((count20 / iterations).toFixed(3)),
        pTarget: targetGpa !== null ? Number((countTarget / iterations).toFixed(3)) : null,
      },
      histogram,
      courses: processedCourses,
      assignmentLeverage: leverageItems,
      metadata: {
        iterations,
        scenario,
        effortOffset: baseEffortOffset,
        targetGpa,
        historicalPriorWeight: explicitPriorWeight,
        gradingScale,
        executionTimeMs: Number(execTime.toFixed(1)),
      },
    };
  }
}

export const monteCarloService = new MonteCarloService();
export default monteCarloService;
