import {
  runLocalMonteCarloSimulation,
  type CourseAssignmentData,
  type CourseData,
  type HistoricalDistribution,
  type HistoricalProfessor,
  type MonteCarloInitialData,
} from "./monte-carlo";
import type {
  HistoricalCourseSummary,
  HistoricalImpactSummary,
  RankedOverviewAssignment,
} from "./historical-impact";
import type { WorkloadAssignment, WorkloadCourse } from "./course-workload";

const apiBase = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000";

export type MockStudentKey = "mock_marcus" | "mock_elena";

export interface MockCanvasUser {
  id: number;
  name: string;
  short_name: string;
  sortable_name: string;
  first_name: string;
  last_name: string;
  primary_email: string;
  login_id: string;
}

export interface MockCanvasEnrollment {
  type: "student";
  role: "StudentEnrollment";
  user_id: number;
  enrollment_state: "active" | "completed";
  computed_current_score: number;
  computed_current_grade: string;
  computed_final_score?: number;
  computed_final_grade?: string;
}

export interface MockCanvasCourse {
  id: number;
  name: string;
  course_code: string;
  enrollment_term_id: number;
  term: { id: number; name: string };
  enrollments: MockCanvasEnrollment[];
}

export interface MockCanvasSubmission {
  id: number;
  assignment_id: number;
  course_id: number;
  user_id: number;
  score: number | null;
  grade: string | null;
  submitted_at: string | null;
  workflow_state: "graded" | "submitted" | "unsubmitted";
  missing: boolean;
  excused: boolean;
}

export interface MockCanvasAssignment {
  id: number;
  course_id: number;
  name: string;
  description: string;
  due_at: string;
  unlock_at: string;
  lock_at: string | null;
  locked_for_user: boolean;
  points_possible: number;
  grading_type: string;
  submission_types: string[];
  is_quiz_assignment: boolean;
  quiz_id?: number;
  submission: MockCanvasSubmission;
}

export interface MockCanvasQuiz {
  id: number;
  assignment_id: number;
  title: string;
  points_possible: number;
  due_at: string;
  question_count: number;
  time_limit: number;
  quiz_type: string;
}

export interface MockCourseHistoricalMeta {
  creditHours: number;
  historicalAverageGpa: number;
  historicalAveragePercent: number;
  historicalTotalStudents: number;
  historicalVariance: number;
  historicalDistribution: HistoricalDistribution;
  historicalProfessors: HistoricalProfessor[];
  defaultProfessor: string;
}

export interface MockStudentState {
  apiKey: MockStudentKey;
  gender: "male" | "female";
  major: string;
  year: string;
  bio: string;
  priorGpa: number;
  priorCredits: number;
  targetGpa: number;
  user: MockCanvasUser;
  courses: MockCanvasCourse[];
  assignmentsByCourse: Record<string, MockCanvasAssignment[]>;
  quizzesByCourse: Record<string, MockCanvasQuiz[]>;
  submissionsByCourse: Record<string, MockCanvasSubmission[]>;
  courseMetaByCourse: Record<string, MockCourseHistoricalMeta>;
}

export interface SimulatedCanvasResponse {
  endpoint: string;
  status: number;
  statusText: string;
  source: "express-backend" | "client-mock-service";
  latencyMs: number;
  headers: Record<string, string>;
  body: unknown;
}

function isoOffsetDays(daysFromNow: number, hour = 23, minute = 59): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + daysFromNow);
  d.setUTCHours(hour, minute, 0, 0);
  return d.toISOString();
}

function scoreToLetter(score: number): string {
  if (score >= 89.5) return "A";
  if (score >= 79.5) return "B";
  if (score >= 69.5) return "C";
  if (score >= 59.5) return "D";
  return "F";
}

function distToPercent(d: HistoricalDistribution): number {
  const graded = d.A + d.B + d.C + d.D + d.F;
  if (graded <= 0) return 78.0;
  const pts = d.A * 94.5 + d.B * 84.5 + d.C * 74.5 + d.D * 64.5 + d.F * 45.0;
  return Number((pts / graded).toFixed(1));
}

function distToVariance(d: HistoricalDistribution): number {
  const graded = d.A + d.B + d.C + d.D + d.F;
  if (graded <= 0) return 10.5;
  const mean = distToPercent(d);
  const v =
    (d.A * Math.pow(94.5 - mean, 2) +
      d.B * Math.pow(84.5 - mean, 2) +
      d.C * Math.pow(74.5 - mean, 2) +
      d.D * Math.pow(64.5 - mean, 2) +
      d.F * Math.pow(45.0 - mean, 2)) /
    graded;
  return Number(Math.max(6.0, Math.min(18.0, Math.sqrt(v))).toFixed(2));
}

// Verified UNCC historical grade distributions from grades.json
const UNCC_COURSE_META: Record<string, Omit<MockCourseHistoricalMeta, "historicalAveragePercent" | "historicalVariance">> = {
  "ITSC-2181": {
    creditHours: 4,
    historicalAverageGpa: 2.74,
    historicalTotalStudents: 3567,
    historicalDistribution: { A: 1232, B: 1031, C: 589, D: 189, F: 387, W: 139 },
    defaultProfessor: "Ayman Hajja",
    historicalProfessors: [
      { name: "Ayman Hajja", total: 1024, avgGpa: 2.85, distribution: { A: 372, B: 327, C: 166, D: 50, F: 84, W: 25 } },
      { name: "Lolo Aboufoul", total: 499, avgGpa: 2.76, distribution: { A: 152, B: 174, C: 90, D: 26, F: 42, W: 15 } },
      { name: "Yonghong Yan", total: 498, avgGpa: 2.71, distribution: { A: 172, B: 134, C: 84, D: 35, F: 52, W: 21 } },
      { name: "Braxton Haight", total: 379, avgGpa: 2.77, distribution: { A: 149, B: 80, C: 55, D: 17, F: 47, W: 31 } },
    ],
  },
  "ITCS-3160": {
    creditHours: 3,
    historicalAverageGpa: 3.4,
    historicalTotalStudents: 6475,
    historicalDistribution: { A: 3912, B: 1538, C: 491, D: 140, F: 209, W: 185 },
    defaultProfessor: "Sara Scott",
    historicalProfessors: [
      { name: "Sara Scott", total: 2180, avgGpa: 3.49, distribution: { A: 1371, B: 572, C: 122, D: 35, F: 43, W: 37 } },
      { name: "Zeinab Riazi", total: 1064, avgGpa: 3.19, distribution: { A: 530, B: 282, C: 89, D: 34, F: 61, W: 68 } },
      { name: "Qiong Cheng", total: 500, avgGpa: 3.6, distribution: { A: 377, B: 63, C: 20, D: 11, F: 15, W: 14 } },
      { name: "Pamela Thompson", total: 475, avgGpa: 3.31, distribution: { A: 241, B: 155, C: 49, D: 7, F: 12, W: 11 } },
    ],
  },
  "MATH-2164": {
    creditHours: 3,
    historicalAverageGpa: 2.82,
    historicalTotalStudents: 12689,
    historicalDistribution: { A: 4532, B: 3326, C: 2155, D: 741, F: 1006, W: 929 },
    defaultProfessor: "Adriana Ocejo Monge",
    historicalProfessors: [
      { name: "Evan Wantland", total: 1342, avgGpa: 2.71, distribution: { A: 437, B: 357, C: 214, D: 114, F: 120, W: 100 } },
      { name: "Adriana Ocejo Monge", total: 1095, avgGpa: 2.96, distribution: { A: 490, B: 251, C: 154, D: 74, F: 78, W: 48 } },
      { name: "Isaac Sonin", total: 978, avgGpa: 2.67, distribution: { A: 286, B: 163, C: 165, D: 27, F: 105, W: 232 } },
      { name: "Yuanan Diao", total: 974, avgGpa: 2.89, distribution: { A: 367, B: 310, C: 165, D: 42, F: 73, W: 17 } },
    ],
  },
  "PHYS-2101": {
    creditHours: 3,
    historicalAverageGpa: 2.53,
    historicalTotalStudents: 9494,
    historicalDistribution: { A: 2592, B: 2396, C: 2222, D: 885, F: 944, W: 455 },
    defaultProfessor: "Pedram Leilabady",
    historicalProfessors: [
      { name: "Pedram Leilabady", total: 4248, avgGpa: 2.5, distribution: { A: 1133, B: 1036, C: 975, D: 453, F: 414, W: 237 } },
      { name: "Susan Trammell", total: 2408, avgGpa: 2.58, distribution: { A: 656, B: 693, C: 537, D: 210, F: 229, W: 83 } },
      { name: "Awad Gerges", total: 730, avgGpa: 2.75, distribution: { A: 227, B: 206, C: 184, D: 39, F: 46, W: 28 } },
      { name: "Ranko Heindl", total: 622, avgGpa: 2.9, distribution: { A: 236, B: 182, C: 125, D: 36, F: 34, W: 9 } },
    ],
  },
  "PHYS-2101L": {
    creditHours: 1,
    historicalAverageGpa: 3.66,
    historicalTotalStudents: 7784,
    historicalDistribution: { A: 5742, B: 1265, C: 277, D: 65, F: 136, W: 299 },
    defaultProfessor: "Shree Bhattarai",
    historicalProfessors: [
      { name: "Shree Bhattarai", total: 4370, avgGpa: 3.68, distribution: { A: 3271, B: 657, C: 135, D: 38, F: 79, W: 190 } },
      { name: "Umesh Silwal", total: 2717, avgGpa: 3.69, distribution: { A: 2050, B: 457, C: 86, D: 16, F: 39, W: 69 } },
      { name: "Pedram Leilabady", total: 687, avgGpa: 3.43, distribution: { A: 412, B: 151, C: 56, D: 11, F: 18, W: 39 } },
    ],
  },
  "DTSC-3601": {
    creditHours: 3,
    historicalAverageGpa: 3.5,
    historicalTotalStudents: 329,
    historicalDistribution: { A: 218, B: 78, C: 20, D: 6, F: 7, W: 0 },
    defaultProfessor: "Nadia Najjar",
    historicalProfessors: [
      { name: "Nadia Najjar", total: 262, avgGpa: 3.6, distribution: { A: 185, B: 58, C: 13, D: 2, F: 4, W: 0 } },
      { name: "Ilieva Ageenko", total: 67, avgGpa: 3.13, distribution: { A: 33, B: 20, C: 7, D: 4, F: 3, W: 0 } },
    ],
  },
  "ITCS-3153": {
    creditHours: 3,
    historicalAverageGpa: 3.19,
    historicalTotalStudents: 3221,
    historicalDistribution: { A: 1634, B: 774, C: 373, D: 108, F: 152, W: 180 },
    defaultProfessor: "Daniel Jugan",
    historicalProfessors: [
      { name: "Daniel Jugan", total: 1383, avgGpa: 3.54, distribution: { A: 977, B: 192, C: 95, D: 17, F: 46, W: 56 } },
      { name: "Julio Bahamon", total: 630, avgGpa: 2.73, distribution: { A: 168, B: 230, C: 125, D: 36, F: 44, W: 27 } },
      { name: "Sterling McLeod", total: 390, avgGpa: 3.13, distribution: { A: 169, B: 126, C: 39, D: 17, F: 16, W: 23 } },
      { name: "Li Yang", total: 310, avgGpa: 3.17, distribution: { A: 141, B: 96, C: 39, D: 12, F: 9, W: 13 } },
    ],
  },
  "STAT-3110": {
    creditHours: 3,
    historicalAverageGpa: 3.04,
    historicalTotalStudents: 1066,
    historicalDistribution: { A: 452, B: 316, C: 137, D: 47, F: 59, W: 55 },
    defaultProfessor: "Eliana Christou",
    historicalProfessors: [
      { name: "Qingning Zhou", total: 389, avgGpa: 3.18, distribution: { A: 192, B: 117, C: 41, D: 12, F: 19, W: 8 } },
      { name: "Shaoyu Li", total: 256, avgGpa: 2.75, distribution: { A: 79, B: 78, C: 44, D: 19, F: 19, W: 17 } },
      { name: "Eliana Christou", total: 117, avgGpa: 3.13, distribution: { A: 54, B: 31, C: 12, D: 5, F: 6, W: 9 } },
      { name: "Wenyu Gao", total: 106, avgGpa: 3.34, distribution: { A: 56, B: 30, C: 6, D: 1, F: 5, W: 8 } },
    ],
  },
  "ITCS-4122": {
    creditHours: 3,
    historicalAverageGpa: 3.43,
    historicalTotalStudents: 752,
    historicalDistribution: { A: 495, B: 124, C: 42, D: 18, F: 36, W: 37 },
    defaultProfessor: "Gabriel Terejanu",
    historicalProfessors: [
      { name: "Jing Yang", total: 305, avgGpa: 3.55, distribution: { A: 212, B: 52, C: 17, D: 5, F: 8, W: 11 } },
      { name: "Gabriel Terejanu", total: 113, avgGpa: 3.56, distribution: { A: 78, B: 17, C: 8, D: 2, F: 2, W: 6 } },
      { name: "Zachary Wartell", total: 88, avgGpa: 3.13, distribution: { A: 53, B: 10, C: 8, D: 2, F: 10, W: 5 } },
      { name: "Laurel Powell", total: 84, avgGpa: 3.2, distribution: { A: 49, B: 20, C: 2, D: 6, F: 6, W: 1 } },
    ],
  },
  "ITCS-3155": {
    creditHours: 3,
    historicalAverageGpa: 3.1,
    historicalTotalStudents: 202,
    historicalDistribution: { A: 81, B: 65, C: 38, D: 6, F: 4, W: 8 },
    defaultProfessor: "Mohsen Dorodchi",
    historicalProfessors: [
      { name: "Richard Ilson", total: 182, avgGpa: 3.03, distribution: { A: 67, B: 59, C: 38, D: 6, F: 4, W: 8 } },
      { name: "Mohsen Dorodchi", total: 20, avgGpa: 3.7, distribution: { A: 14, B: 6, C: 0, D: 0, F: 0, W: 0 } },
    ],
  },
};

function enrichMeta(courseCode: string): MockCourseHistoricalMeta {
  const base = UNCC_COURSE_META[courseCode] ?? {
    creditHours: 3,
    historicalAverageGpa: 3.15,
    historicalTotalStudents: 450,
    historicalDistribution: { A: 210, B: 140, C: 60, D: 15, F: 15, W: 10 },
    historicalProfessors: [],
    defaultProfessor: "Faculty Staff",
  };
  return {
    ...base,
    historicalAveragePercent: distToPercent(base.historicalDistribution),
    historicalVariance: distToVariance(base.historicalDistribution),
  };
}

interface SeedCourseConfig {
  id: number;
  name: string;
  course_code: string;
  enrollment_term_id: number;
  termName: string;
  state: "active" | "completed";
  currentScore: number;
  assignments?: Array<{
    id: number;
    name: string;
    points: number;
    dueOffsetDays: number;
    isQuiz?: boolean;
    submitted: boolean;
    score: number | null;
  }>;
}

function buildStudentState(config: {
  apiKey: MockStudentKey;
  gender: "male" | "female";
  major: string;
  year: string;
  bio: string;
  priorGpa: number;
  priorCredits: number;
  targetGpa: number;
  user: MockCanvasUser;
  courseSeeds: SeedCourseConfig[];
}): MockStudentState {
  const courses: MockCanvasCourse[] = [];
  const assignmentsByCourse: Record<string, MockCanvasAssignment[]> = {};
  const quizzesByCourse: Record<string, MockCanvasQuiz[]> = {};
  const submissionsByCourse: Record<string, MockCanvasSubmission[]> = {};
  const courseMetaByCourse: Record<string, MockCourseHistoricalMeta> = {};

  for (const seed of config.courseSeeds) {
    const letter = scoreToLetter(seed.currentScore);
    courses.push({
      id: seed.id,
      name: seed.name,
      course_code: seed.course_code,
      enrollment_term_id: seed.enrollment_term_id,
      term: { id: seed.enrollment_term_id, name: seed.termName },
      enrollments: [
        {
          type: "student",
          role: "StudentEnrollment",
          user_id: config.user.id,
          enrollment_state: seed.state,
          computed_current_score: seed.currentScore,
          computed_current_grade: letter,
          ...(seed.state === "completed"
            ? { computed_final_score: seed.currentScore, computed_final_grade: letter }
            : {}),
        },
      ],
    });

    const cid = String(seed.id);
    courseMetaByCourse[cid] = enrichMeta(seed.course_code);

    const assignments: MockCanvasAssignment[] = [];
    const quizzes: MockCanvasQuiz[] = [];
    const submissions: MockCanvasSubmission[] = [];

    for (const a of seed.assignments || []) {
      const dueAt = isoOffsetDays(a.dueOffsetDays);
      const unlockAt = isoOffsetDays(a.dueOffsetDays - 14, 8, 0);
      const submittedAt = a.submitted ? isoOffsetDays(Math.min(a.dueOffsetDays, -1), 19, 30) : null;

      const sub: MockCanvasSubmission = {
        id: a.id * 10 + 1,
        assignment_id: a.id,
        course_id: seed.id,
        user_id: config.user.id,
        score: a.score,
        grade: a.score !== null ? String(a.score) : null,
        submitted_at: submittedAt,
        workflow_state: a.submitted ? (a.score !== null ? "graded" : "submitted") : "unsubmitted",
        missing: false,
        excused: false,
      };
      submissions.push(sub);

      assignments.push({
        id: a.id,
        course_id: seed.id,
        name: a.name,
        description: `Mock Canvas coursework for ${seed.course_code}: ${a.name}`,
        due_at: dueAt,
        unlock_at: unlockAt,
        lock_at: null,
        locked_for_user: false,
        points_possible: a.points,
        grading_type: "points",
        submission_types: a.isQuiz ? ["online_quiz"] : ["online_upload"],
        is_quiz_assignment: Boolean(a.isQuiz),
        quiz_id: a.isQuiz ? a.id + 50000 : undefined,
        submission: sub,
      });

      if (a.isQuiz) {
        quizzes.push({
          id: a.id + 50000,
          assignment_id: a.id,
          title: a.name,
          points_possible: a.points,
          due_at: dueAt,
          question_count: Math.max(10, Math.round(a.points / 4)),
          time_limit: 45,
          quiz_type: "assignment",
        });
      }
    }

    assignmentsByCourse[cid] = assignments;
    quizzesByCourse[cid] = quizzes;
    submissionsByCourse[cid] = submissions;
  }

  return {
    apiKey: config.apiKey,
    gender: config.gender,
    major: config.major,
    year: config.year,
    bio: config.bio,
    priorGpa: config.priorGpa,
    priorCredits: config.priorCredits,
    targetGpa: config.targetGpa,
    user: config.user,
    courses,
    assignmentsByCourse,
    quizzesByCourse,
    submissionsByCourse,
    courseMetaByCourse,
  };
}

export function createMockStudentState(key: MockStudentKey): MockStudentState {
  if (key === "mock_elena") {
    return buildStudentState({
      apiKey: "mock_elena",
      gender: "female",
      major: "B.S. Data Science & Honors Mathematics",
      year: "Senior",
      bio: "Aiming to graduate Summa Cum Laude (3.85+ cumulative) with heavy capstone modeling, AI, and regression coursework.",
      priorGpa: 3.78,
      priorCredits: 90,
      targetGpa: 3.85,
      user: {
        id: 900202,
        name: "Elena Rostova",
        short_name: "Elena",
        sortable_name: "Rostova, Elena",
        first_name: "Elena",
        last_name: "Rostova",
        primary_email: "erostova@charlotte.edu",
        login_id: "erostova",
      },
      courseSeeds: [
        { id: 252011, name: "202580-Fall 2025-DTSC-1301-001-Intro to Data Science", course_code: "DTSC-1301", enrollment_term_id: 202580, termName: "Fall 2025", state: "completed", currentScore: 96.0 },
        { id: 252012, name: "202580-Fall 2025-STAT-2122-002-Intro to Probability & Statistics", course_code: "STAT-2122", enrollment_term_id: 202580, termName: "Fall 2025", state: "completed", currentScore: 92.4 },
        { id: 262011, name: "202610-Spring 2026-DTSC-2301-001-Modeling & Society", course_code: "DTSC-2301", enrollment_term_id: 202610, termName: "Spring 2026", state: "completed", currentScore: 94.8 },
        { id: 262012, name: "202610-Spring 2026-MATH-2241-001-Calculus III", course_code: "MATH-2241", enrollment_term_id: 202610, termName: "Spring 2026", state: "completed", currentScore: 87.5 },
        {
          id: 268201,
          name: "202680-Fall 2026-DTSC-3601-001-Predictive Analytics",
          course_code: "DTSC-3601",
          enrollment_term_id: 202680,
          termName: "Fall 2026",
          state: "active",
          currentScore: 94.6,
          assignments: [
            { id: 20101, name: "Feature Engineering & Cross-Validation Lab", points: 80, dueOffsetDays: -26, submitted: true, score: 77 },
            { id: 20102, name: "Regularization & Ridge/Lasso Quiz", points: 50, dueOffsetDays: -13, isQuiz: true, submitted: true, score: 48 },
            { id: 20103, name: "Ensemble Modeling Midterm", points: 100, dueOffsetDays: -5, submitted: true, score: 92.5 },
            { id: 20104, name: "Gradient Boosting Kaggle Benchmark", points: 120, dueOffsetDays: 4, submitted: false, score: null },
            { id: 20105, name: "Predictive Analytics Capstone Defense", points: 150, dueOffsetDays: 18, submitted: false, score: null },
          ],
        },
        {
          id: 268202,
          name: "202680-Fall 2026-ITCS-3153-002-Intro to Artificial Intelligence",
          course_code: "ITCS-3153",
          enrollment_term_id: 202680,
          termName: "Fall 2026",
          state: "active",
          currentScore: 90.8,
          assignments: [
            { id: 20201, name: "A* Search & Heuristic Pac-Man Agent", points: 100, dueOffsetDays: -24, submitted: true, score: 94 },
            { id: 20202, name: "Markov Decision Processes Quiz", points: 50, dueOffsetDays: -9, isQuiz: true, submitted: true, score: 45 },
            { id: 20203, name: "AI Search & Logic Midterm", points: 120, dueOffsetDays: -2, submitted: true, score: 106 },
            { id: 20204, name: "Bayesian Belief Network Implementation", points: 100, dueOffsetDays: 3, submitted: false, score: null },
            { id: 20205, name: "Reinforcement Learning Final Exam", points: 160, dueOffsetDays: 20, submitted: false, score: null },
          ],
        },
        {
          id: 268203,
          name: "202680-Fall 2026-STAT-3110-001-Applied Regression Analysis",
          course_code: "STAT-3110",
          enrollment_term_id: 202680,
          termName: "Fall 2026",
          state: "active",
          currentScore: 88.4,
          assignments: [
            { id: 20301, name: "OLS Assumptions & Residuals Diagnostics HW", points: 60, dueOffsetDays: -21, submitted: true, score: 54 },
            { id: 20302, name: "ANOVA F-Tests & Confidence Intervals Quiz", points: 40, dueOffsetDays: -10, isQuiz: true, submitted: true, score: 35 },
            { id: 20303, name: "Multiple Regression Midterm Exam", points: 110, dueOffsetDays: -4, submitted: true, score: 96.5 },
            { id: 20304, name: "Logistic Regression Case Study", points: 90, dueOffsetDays: 2, submitted: false, score: null },
            { id: 20305, name: "Applied Regression Comprehensive Final", points: 160, dueOffsetDays: 19, submitted: false, score: null },
          ],
        },
        {
          id: 268204,
          name: "202680-Fall 2026-ITCS-4122-001-Visual Analytics",
          course_code: "ITCS-4122",
          enrollment_term_id: 202680,
          termName: "Fall 2026",
          state: "active",
          currentScore: 96.1,
          assignments: [
            { id: 20401, name: "D3.js Interactive Time-Series Critique", points: 60, dueOffsetDays: -19, submitted: true, score: 58 },
            { id: 20402, name: "Multidimensional Encoding Workshop", points: 80, dueOffsetDays: -7, submitted: true, score: 76.5 },
            { id: 20403, name: "Interactive Dashboard Final Exhibition", points: 140, dueOffsetDays: 14, submitted: false, score: null },
          ],
        },
        {
          id: 268205,
          name: "202680-Fall 2026-ITCS-3155-003-Software Engineering",
          course_code: "ITCS-3155",
          enrollment_term_id: 202680,
          termName: "Fall 2026",
          state: "active",
          currentScore: 91.9,
          assignments: [
            { id: 20501, name: "Sprint 1: Architecture & User Stories", points: 75, dueOffsetDays: -23, submitted: true, score: 70 },
            { id: 20502, name: "Unit Testing & CI/CD Pipeline Quiz", points: 45, dueOffsetDays: -8, isQuiz: true, submitted: true, score: 41 },
            { id: 20503, name: "Sprint 2: Full-Stack Integration Release", points: 100, dueOffsetDays: 5, submitted: false, score: null },
            { id: 20504, name: "Final System Architecture Presentation", points: 130, dueOffsetDays: 17, submitted: false, score: null },
          ],
        },
      ],
    });
  }

  return buildStudentState({
    apiKey: "mock_marcus",
    gender: "male",
    major: "B.S. Computer Science (Systems & Networking)",
    year: "Junior",
    bio: "Balancing upper-division CS systems, linear algebra, and Physics I where upcoming exams create big grade swings.",
    priorGpa: 3.42,
    priorCredits: 62,
    targetGpa: 3.5,
    user: {
      id: 900101,
      name: "Marcus Vance",
      short_name: "Marcus",
      sortable_name: "Vance, Marcus",
      first_name: "Marcus",
      last_name: "Vance",
      primary_email: "mvance14@charlotte.edu",
      login_id: "mvance14",
    },
    courseSeeds: [
      { id: 251011, name: "202580-Fall 2025-ITSC-1213-001-Intro to Computer Science II", course_code: "ITSC-1213", enrollment_term_id: 202580, termName: "Fall 2025", state: "completed", currentScore: 93.4 },
      { id: 251012, name: "202580-Fall 2025-MATH-1241-003-Calculus I", course_code: "MATH-1241", enrollment_term_id: 202580, termName: "Fall 2025", state: "completed", currentScore: 84.2 },
      { id: 261011, name: "202610-Spring 2026-ITSC-2214-002-Data Structures & Algorithms", course_code: "ITSC-2214", enrollment_term_id: 202610, termName: "Spring 2026", state: "completed", currentScore: 91.8 },
      { id: 261012, name: "202610-Spring 2026-MATH-1242-001-Calculus II", course_code: "MATH-1242", enrollment_term_id: 202610, termName: "Spring 2026", state: "completed", currentScore: 82.6 },
      {
        id: 268101,
        name: "202680-Fall 2026-ITSC-2181-001-Intro to Computer Systems",
        course_code: "ITSC-2181",
        enrollment_term_id: 202680,
        termName: "Fall 2026",
        state: "active",
        currentScore: 84.5,
        assignments: [
          { id: 10101, name: "Checkpoint 1: C Pointers & Bitwise Lab", points: 100, dueOffsetDays: -28, submitted: true, score: 89 },
          { id: 10102, name: "Checkpoint 2: RISC-V Assembly & Stack Frames", points: 100, dueOffsetDays: -14, submitted: true, score: 83 },
          { id: 10103, name: "Systems Architecture Midterm", points: 150, dueOffsetDays: -5, submitted: true, score: 123 },
          { id: 10104, name: "Cache Simulator Lab & Quiz", points: 80, dueOffsetDays: 3, isQuiz: true, submitted: false, score: null },
          { id: 10105, name: "Checkpoint 3: Pipelined CPU & Hazard Unit", points: 120, dueOffsetDays: 9, submitted: false, score: null },
          { id: 10106, name: "Comprehensive Systems Final Exam", points: 200, dueOffsetDays: 21, submitted: false, score: null },
        ],
      },
      {
        id: 268102,
        name: "202680-Fall 2026-ITCS-3160-001-Database Design & Implementation",
        course_code: "ITCS-3160",
        enrollment_term_id: 202680,
        termName: "Fall 2026",
        state: "active",
        currentScore: 92.5,
        assignments: [
          { id: 10201, name: "ER Modeling & Relational Algebra HW", points: 60, dueOffsetDays: -25, submitted: true, score: 57 },
          { id: 10202, name: "SQL Joins & Subqueries Quiz", points: 50, dueOffsetDays: -12, isQuiz: true, submitted: true, score: 47 },
          { id: 10203, name: "Database Midterm Exam", points: 100, dueOffsetDays: -6, submitted: true, score: 90.5 },
          { id: 10204, name: "Normalization & B-Tree Indexing Project", points: 120, dueOffsetDays: 4, submitted: false, score: null },
          { id: 10205, name: "Query Optimization Final Exam", points: 140, dueOffsetDays: 19, submitted: false, score: null },
        ],
      },
      {
        id: 268103,
        name: "202680-Fall 2026-MATH-2164-004-Matrices & Linear Algebra",
        course_code: "MATH-2164",
        enrollment_term_id: 202680,
        termName: "Fall 2026",
        state: "active",
        currentScore: 87.8,
        assignments: [
          { id: 10301, name: "Gaussian Elimination Problem Set", points: 50, dueOffsetDays: -22, submitted: true, score: 46 },
          { id: 10302, name: "Vector Spaces & Rank Quiz", points: 40, dueOffsetDays: -10, isQuiz: true, submitted: true, score: 35 },
          { id: 10303, name: "Midterm 1: Determinants & Invertibility", points: 100, dueOffsetDays: -4, submitted: true, score: 86 },
          { id: 10304, name: "Eigenvalues & Diagonalization Homework", points: 60, dueOffsetDays: 2, submitted: false, score: null },
          { id: 10305, name: "Linear Transformations Comprehensive Final", points: 150, dueOffsetDays: 18, submitted: false, score: null },
        ],
      },
      {
        id: 268104,
        name: "202680-Fall 2026-PHYS-2101-002-Physics for Science & Engineering I",
        course_code: "PHYS-2101",
        enrollment_term_id: 202680,
        termName: "Fall 2026",
        state: "active",
        currentScore: 79.1,
        assignments: [
          { id: 10401, name: "1D & 2D Kinematics WebAssign", points: 60, dueOffsetDays: -24, submitted: true, score: 51 },
          { id: 10402, name: "Newtonian Dynamics Quiz", points: 50, dueOffsetDays: -11, isQuiz: true, submitted: true, score: 38 },
          { id: 10403, name: "Work, Energy & Momentum Midterm", points: 120, dueOffsetDays: -3, submitted: true, score: 93 },
          { id: 10404, name: "Rotational Inertia Problem Set", points: 60, dueOffsetDays: 5, submitted: false, score: null },
          { id: 10405, name: "Mechanics Comprehensive Final Exam", points: 180, dueOffsetDays: 22, submitted: false, score: null },
        ],
      },
      {
        id: 268105,
        name: "202680-Fall 2026-PHYS-2101L-005-Physics I Laboratory",
        course_code: "PHYS-2101L",
        enrollment_term_id: 202680,
        termName: "Fall 2026",
        state: "active",
        currentScore: 95.2,
        assignments: [
          { id: 10501, name: "Lab 1: Error Propagation & Motion", points: 50, dueOffsetDays: -20, submitted: true, score: 48 },
          { id: 10502, name: "Lab 2: Conservation of Momentum", points: 50, dueOffsetDays: -7, submitted: true, score: 47.2 },
          { id: 10503, name: "Lab 3: Torque & Rotational Equilibrium Report", points: 60, dueOffsetDays: 6, submitted: false, score: null },
        ],
      },
    ],
  });
}

function parseCourseNameParts(course: MockCanvasCourse) {
  const match = course.name.match(/^(\d{6})-(.*?)-([A-Z]{2,5})-(\d{4}[A-Z]?)-([A-Z0-9]{2,5})-(.*)$/i);
  if (match) {
    return {
      termId: match[1],
      termName: match[2].trim(),
      department: match[3].toUpperCase(),
      code: match[4].toUpperCase(),
      section: match[5].toUpperCase(),
      title: match[6].trim(),
    };
  }
  const [dept, code] = (course.course_code || "UNCC-1000").split("-");
  return {
    termId: String(course.enrollment_term_id),
    termName: course.term.name,
    department: dept || "UNCC",
    code: code || "1000",
    section: "001",
    title: course.name,
  };
}

export function applyCanvasGradeMutation(
  state: MockStudentState,
  courseID: string | number,
  assignmentID: string | number,
  score: number | null,
  submitted = score !== null,
): MockStudentState {
  const cid = String(courseID);
  const aid = String(assignmentID);
  const existingAssignments = state.assignmentsByCourse[cid];
  if (!existingAssignments) return state;

  const nowIso = new Date().toISOString();
  const nextAssignments = existingAssignments.map((a) => {
    if (String(a.id) !== aid) return a;
    const clampedScore =
      score === null ? null : Math.max(0, Math.min(a.points_possible * 1.1, score));
    const nextSub: MockCanvasSubmission = {
      ...a.submission,
      score: clampedScore,
      grade: clampedScore !== null ? String(clampedScore) : null,
      submitted_at: submitted ? a.submission.submitted_at || nowIso : null,
      workflow_state: submitted
        ? clampedScore !== null
          ? "graded"
          : "submitted"
        : "unsubmitted",
      missing: false,
    };
    return { ...a, submission: nextSub };
  });

  let earnedPts = 0;
  let possiblePts = 0;
  for (const a of nextAssignments) {
    if (a.points_possible > 0 && a.submission.score !== null) {
      earnedPts += a.submission.score;
      possiblePts += a.points_possible;
    }
  }

  const nextCourses = state.courses.map((c) => {
    if (String(c.id) !== cid || possiblePts <= 0) return c;
    const nextScore = Number(((earnedPts / possiblePts) * 100).toFixed(1));
    const nextLetter = scoreToLetter(nextScore);
    return {
      ...c,
      enrollments: c.enrollments.map((e) => ({
        ...e,
        computed_current_score: nextScore,
        computed_current_grade: nextLetter,
      })),
    };
  });

  return {
    ...state,
    courses: nextCourses,
    assignmentsByCourse: {
      ...state.assignmentsByCourse,
      [cid]: nextAssignments,
    },
    submissionsByCourse: {
      ...state.submissionsByCourse,
      [cid]: nextAssignments.map((a) => a.submission),
    },
  };
}

export function toMonteCarloCourseData(state: MockStudentState): CourseData[] {
  const activeCourses = state.courses.filter((c) =>
    c.enrollments.some((e) => e.enrollment_state === "active")
  );
  const totalCredits = activeCourses.reduce(
    (sum, c) => sum + (state.courseMetaByCourse[String(c.id)]?.creditHours ?? 3),
    0
  );

  return activeCourses.map((c) => {
    const cid = String(c.id);
    const parsed = parseCourseNameParts(c);
    const meta = state.courseMetaByCourse[cid] ?? enrichMeta(c.course_code);
    const enrollment = c.enrollments[0];
    const currentScore = enrollment?.computed_current_score ?? 85;
    const currentGrade = enrollment?.computed_current_grade ?? scoreToLetter(currentScore);
    const rawAssignments = state.assignmentsByCourse[cid] || [];
    const totalPoints = rawAssignments.reduce((sum, a) => sum + a.points_possible, 0);
    const courseWeightInSem = totalCredits > 0 ? meta.creditHours / totalCredits : 0.2;

    const assignmentData: CourseAssignmentData[] = rawAssignments.map((a) => {
      const wInCourse = totalPoints > 0 ? a.points_possible / totalPoints : 0;
      const submitted = a.submission.workflow_state !== "unsubmitted" && a.submission.score !== null;
      const scorePct =
        submitted && a.submission.score !== null && a.points_possible > 0
          ? Number(((a.submission.score / a.points_possible) * 100).toFixed(1))
          : null;
      const lower = a.name.toLowerCase();
      return {
        assignmentID: String(a.id),
        name: a.name,
        type: a.is_quiz_assignment ? "quiz" : a.grading_type,
        points: a.points_possible,
        submitted,
        score: a.submission.score,
        scorePercentage: scorePct,
        dueAt: a.due_at,
        weightInCourse: wInCourse,
        weightInCoursePercent: Number((wInCourse * 100).toFixed(1)),
        weightInSemesterPercent: Number((wInCourse * courseWeightInSem * 100).toFixed(1)),
        isExam: lower.includes("exam") || lower.includes("midterm") || lower.includes("final"),
        isProject:
          lower.includes("project") ||
          lower.includes("checkpoint") ||
          lower.includes("capstone") ||
          lower.includes("benchmark") ||
          lower.includes("sprint") ||
          lower.includes("exhibition") ||
          lower.includes("case study"),
        isQuiz: a.is_quiz_assignment || lower.includes("quiz"),
      };
    });

    const completedPoints = assignmentData
      .filter((a) => a.submitted)
      .reduce((s, a) => s + a.points, 0);
    const completedWeight = totalPoints > 0 ? completedPoints / totalPoints : 0.5;

    return {
      courseID: cid,
      courseName: parsed.title,
      courseCode: parsed.code,
      courseDepartment: parsed.department,
      courseTerm: parsed.termName,
      courseTermId: parsed.termId,
      creditHours: meta.creditHours,
      creditSource: "catalog",
      currentScore,
      currentGrade,
      historicalAverageGpa: meta.historicalAverageGpa,
      historicalAveragePercent: meta.historicalAveragePercent,
      historicalTotalStudents: meta.historicalTotalStudents,
      historicalVariance: meta.historicalVariance,
      historicalDistribution: meta.historicalDistribution,
      historicalProfessors: meta.historicalProfessors,
      selectedProfessor: meta.defaultProfessor,
      completedWeight,
      remainingWeight: Math.max(0, 1 - completedWeight),
      assignments: assignmentData,
    };
  });
}

export function toMonteCarloInitialData(state: MockStudentState): MonteCarloInitialData {
  const courses = toMonteCarloCourseData(state);
  const simulation = runLocalMonteCarloSimulation(courses, {
    iterations: 3500,
    scenario: "baseline",
    targetGpa: state.targetGpa,
    priorCumulativeGpa: state.priorGpa,
    priorCredits: state.priorCredits,
    gradingScale: "uncc",
  });
  simulation.summary.detectedPriorGpa = state.priorGpa;
  simulation.summary.detectedPriorCredits = state.priorCredits;

  return {
    user: {
      userID: String(state.user.id),
      firstName: state.user.first_name,
      lastName: state.user.last_name,
    },
    courses,
    simulation,
    profile: {
      priorCumulativeGpa: state.priorGpa,
      priorCredits: state.priorCredits,
      targetGpa: state.targetGpa,
      preferredScenario: "baseline",
      historicalPriorWeight: null,
      gradingScale: "uncc",
      coursePreferences: Object.fromEntries(
        courses.map((c) => [
          c.courseID,
          {
            professorName: c.selectedProfessor || undefined,
            creditHours: c.creditHours,
            effortOffset: 0,
          },
        ])
      ),
    },
    detectedPrior: {
      gpa: state.priorGpa,
      credits: state.priorCredits,
    },
  };
}

export function toHistoricalImpactSummary(state: MockStudentState): HistoricalImpactSummary {
  const activeCourses = state.courses.filter((c) =>
    c.enrollments.some((e) => e.enrollment_state === "active")
  );
  const now = Date.now();
  const fourteenDaysMs = 14 * 24 * 60 * 60 * 1000;

  const userCourses: HistoricalCourseSummary[] = [];
  const allAssignmentsRaw: RankedOverviewAssignment[] = [];

  for (const c of activeCourses) {
    const cid = String(c.id);
    const parsed = parseCourseNameParts(c);
    const meta = state.courseMetaByCourse[cid] ?? enrichMeta(c.course_code);
    const score = c.enrollments[0]?.computed_current_score ?? null;
    const rawAssignments = state.assignmentsByCourse[cid] || [];
    const sorted = [...rawAssignments].sort((a, b) => b.points_possible - a.points_possible);
    const totalPoints = sorted.reduce((s, a) => s + a.points_possible, 0);
    const top = sorted[0];

    for (const a of sorted) {
      const dueMs = Date.parse(a.due_at);
      const diffMs = Number.isFinite(dueMs) ? dueMs - now : NaN;
      const daysUntilDue = Number.isFinite(diffMs) ? Math.round(diffMs / 86400000) : null;
      const lower = a.name.toLowerCase();
      allAssignmentsRaw.push({
        assignmentID: String(a.id),
        name: a.name,
        points: a.points_possible,
        type: a.is_quiz_assignment ? "quiz" : "points",
        courseID: cid,
        courseName: parsed.title,
        courseCode: `${parsed.department} ${parsed.code}`,
        rank: 0,
        dueAt: a.due_at,
        dueSoon: Number.isFinite(diffMs) && diffMs >= -12 * 3600 * 1000 && diffMs <= fourteenDaysMs,
        recentlyDue: Number.isFinite(diffMs) && diffMs < 0 && Math.abs(diffMs) <= fourteenDaysMs,
        isOverdue: Number.isFinite(diffMs) && diffMs < 0 && a.submission.workflow_state === "unsubmitted",
        daysUntilDue,
        weightPercentage:
          totalPoints > 0 ? Number(((a.points_possible / totalPoints) * 100).toFixed(1)) : null,
        isQuiz: a.is_quiz_assignment || lower.includes("quiz"),
        isExam: lower.includes("exam") || lower.includes("midterm") || lower.includes("final"),
        isProject:
          lower.includes("project") ||
          lower.includes("checkpoint") ||
          lower.includes("capstone") ||
          lower.includes("benchmark") ||
          lower.includes("sprint"),
      });
    }

    userCourses.push({
      courseID: cid,
      courseName: parsed.title,
      courseCode: parsed.code,
      courseDepartment: parsed.department,
      courseTerm: parsed.termName,
      currentGrade: score !== null ? `${score.toFixed(1)}%` : null,
      currentScore: score,
      creditHours: meta.creditHours,
      courseAverage: meta.historicalAverageGpa,
      courseAveragePercent: meta.historicalAveragePercent,
      historicalTotalStudents: meta.historicalTotalStudents,
      historicalGradedStudents: meta.historicalTotalStudents - meta.historicalDistribution.W,
      historicalDistribution: meta.historicalDistribution,
      highestWeightAssignment: top
        ? {
            assignmentID: String(top.id),
            name: top.name,
            points: top.points_possible,
            type: top.is_quiz_assignment ? "quiz" : "points",
            percentageOfCourseTotal:
              totalPoints > 0 ? Number(((top.points_possible / totalPoints) * 100).toFixed(1)) : null,
          }
        : null,
      assignmentsCount: rawAssignments.length,
    });
  }

  allAssignmentsRaw.sort((a, b) => b.points - a.points);
  const allAssignments = allAssignmentsRaw.map((a, idx) => ({ ...a, rank: idx + 1 }));
  const sortedByHist = [...userCourses].sort(
    (a, b) => (a.courseAverage ?? 4) - (b.courseAverage ?? 4)
  );
  const lowest = sortedByHist[0] || null;
  const topGlobal = allAssignments[0] || null;

  return {
    user: {
      userID: String(state.user.id),
      firstName: state.user.first_name,
      lastName: state.user.last_name,
    },
    userCourses,
    lowestAverageCourse: lowest
      ? {
          courseID: lowest.courseID,
          courseName: lowest.courseName,
          courseCode: `${lowest.courseDepartment} ${lowest.courseCode}`,
          courseDepartment: lowest.courseDepartment || "",
          historicalAverage: lowest.courseAverage || 0,
          historicalAveragePercent: lowest.courseAveragePercent,
          currentGrade: lowest.currentGrade,
        }
      : null,
    highestWeightAssignment: topGlobal
      ? {
          assignmentID: topGlobal.assignmentID,
          name: topGlobal.name,
          points: topGlobal.points,
          type: topGlobal.type,
          courseID: topGlobal.courseID,
          courseName: topGlobal.courseName,
          courseCode: topGlobal.courseCode,
          percentageOfCourseTotal: topGlobal.weightPercentage,
        }
      : null,
    allAssignments,
    mostRecentAssignments: allAssignments.filter((a) => a.dueSoon || a.recentlyDue).slice(0, 6),
    highestWeightAssignments: allAssignments.slice(0, 10),
    dueSoonAssignments: allAssignments.filter((a) => a.dueSoon),
    recentlyDueAssignments: allAssignments.filter((a) => a.recentlyDue),
  };
}

export function toWorkloadCoursesAndAssignments(state: MockStudentState): {
  courses: WorkloadCourse[];
  assignmentsByCourse: Record<string, WorkloadAssignment[]>;
} {
  const activeCourses = state.courses.filter((c) =>
    c.enrollments.some((e) => e.enrollment_state === "active")
  );
  const courses: WorkloadCourse[] = [];
  const assignmentsByCourse: Record<string, WorkloadAssignment[]> = {};

  for (const c of activeCourses) {
    const cid = String(c.id);
    const parsed = parseCourseNameParts(c);
    const meta = state.courseMetaByCourse[cid] ?? enrichMeta(c.course_code);
    const enr = c.enrollments[0];
    courses.push({
      courseId: cid,
      courseName: parsed.title,
      courseCode: `${parsed.department} ${parsed.code}`,
      term: parsed.termName,
      gradeScore: enr?.computed_current_score ?? null,
      gradeLetter: enr?.computed_current_grade ?? null,
      creditHours: meta.creditHours,
      hidden: false,
      canvasUrl: `https://instructure.charlotte.edu/courses/${cid}`,
    });

    const list = state.assignmentsByCourse[cid] || [];
    assignmentsByCourse[cid] = list.map((a) => ({
      assignmentId: String(a.id),
      assignmentName: a.name,
      availableFrom: a.unlock_at,
      dueAt: a.due_at,
      availableUntil: a.lock_at,
      lockedForUser: a.locked_for_user,
      outstanding: a.submission.workflow_state === "unsubmitted",
      estimatedMinutes: a.is_quiz_assignment
        ? 45
        : a.points_possible >= 140
        ? 240
        : a.points_possible >= 100
        ? 150
        : 75,
      reportCount: 4,
    }));
  }

  return { courses, assignmentsByCourse };
}

export function toPhysicsCourses(state: MockStudentState) {
  return state.courses
    .filter((c) => c.enrollments.some((e) => e.enrollment_state === "active"))
    .map((c) => {
      const cid = String(c.id);
      const parsed = parseCourseNameParts(c);
      const meta = state.courseMetaByCourse[cid] ?? enrichMeta(c.course_code);
      const score = c.enrollments[0]?.computed_current_score ?? 85;
      const assignments = (state.assignmentsByCourse[cid] || []).map((a) => ({
        name: a.name,
        weight: a.points_possible,
      }));
      return {
        name: `${parsed.department} ${parsed.code}`,
        credits: meta.creditHours,
        gradeLow: score < 85 || meta.historicalAverageGpa < 2.8,
        assignments,
      };
    });
}

function resolveLocalMockEndpoint(state: MockStudentState, endpointPath: string): {
  status: number;
  body: unknown;
} {
  const [pathOnly, queryStr] = endpointPath.split("?");
  const clean = pathOnly.replace(/\/+$/, "");

  if (clean === "/api/v1/users/self") {
    return { status: 200, body: state.user };
  }
  if (clean === "/api/v1/courses") {
    const activeOnly = queryStr?.includes("enrollment_state=active");
    const courses = activeOnly
      ? state.courses.filter((c) => c.enrollments.some((e) => e.enrollment_state === "active"))
      : state.courses;
    return { status: 200, body: courses };
  }
  const courseMatch = clean.match(/^\/api\/v1\/courses\/([^/]+)$/);
  if (courseMatch) {
    const found = state.courses.find((c) => String(c.id) === courseMatch[1]);
    return found
      ? { status: 200, body: found }
      : { status: 404, body: { errors: [{ message: "The specified resource does not exist." }] } };
  }
  const asgnMatch = clean.match(/^\/api\/v1\/courses\/([^/]+)\/assignments$/);
  if (asgnMatch) {
    const list = state.assignmentsByCourse[asgnMatch[1]];
    if (!list) {
      return { status: 404, body: { errors: [{ message: "The specified resource does not exist." }] } };
    }
    const includeSub = queryStr?.includes("include[]=submission");
    return {
      status: 200,
      body: includeSub
        ? list
        : list.map((a) => {
            const rest = { ...a };
            delete (rest as { submission?: unknown }).submission;
            return rest;
          }),
    };
  }
  const quizMatch = clean.match(/^\/api\/v1\/courses\/([^/]+)\/quizzes$/);
  if (quizMatch) {
    const list = state.quizzesByCourse[quizMatch[1]];
    return list
      ? { status: 200, body: list }
      : { status: 404, body: { errors: [{ message: "The specified resource does not exist." }] } };
  }
  const subMatch = clean.match(/^\/api\/v1\/courses\/([^/]+)\/students\/submissions$/);
  if (subMatch) {
    const list = state.submissionsByCourse[subMatch[1]];
    return list
      ? { status: 200, body: list }
      : { status: 404, body: { errors: [{ message: "The specified resource does not exist." }] } };
  }
  return {
    status: 404,
    body: { errors: [{ message: `Endpoint ${clean} not mocked.` }] },
  };
}

export async function simulateCanvasHttpRequest(
  state: MockStudentState,
  endpointPath: string,
  preferLiveBackend = true,
): Promise<SimulatedCanvasResponse> {
  const started = performance.now();
  const normalized = endpointPath.startsWith("/") ? endpointPath : `/${endpointPath}`;

  if (preferLiveBackend) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1600);
    try {
      const response = await fetch(`${apiBase}/mock-canvas${normalized}`, {
        method: "GET",
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${state.apiKey}`,
        },
      });
      clearTimeout(timer);
      const body = await response.json().catch(() => null);
      const latencyMs = Math.max(1, Math.round(performance.now() - started));
      return {
        endpoint: `/mock-canvas${normalized}`,
        status: response.status,
        statusText: response.statusText || (response.ok ? "OK" : "Error"),
        source: "express-backend",
        latencyMs,
        headers: {
          "content-type": "application/json; charset=utf-8",
          "x-canvas-responder": "Axiom-Mock-Canvas-Server",
          "x-canvas-student-token": state.apiKey,
        },
        body,
      };
    } catch {
      clearTimeout(timer);
    }
  }

  const local = resolveLocalMockEndpoint(state, normalized);
  const latencyMs = Math.max(1, Math.round(performance.now() - started));
  return {
    endpoint: `/mock-canvas${normalized}`,
    status: local.status,
    statusText: local.status === 200 ? "OK" : "Not Found",
    source: "client-mock-service",
    latencyMs,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "x-canvas-responder": "Axiom-Client-Mock-Fallback",
      "x-canvas-student-token": state.apiKey,
    },
    body: local.body,
  };
}

export async function gradeMockCanvasAssignment(
  apiKey: MockStudentKey,
  courseID: string | number,
  assignmentID: string | number,
  score: number | null,
  submitted = score !== null,
): Promise<boolean> {
  try {
    const res = await fetch(
      `${apiBase}/mock-canvas/api/v1/courses/${encodeURIComponent(String(courseID))}/assignments/${encodeURIComponent(String(assignmentID))}/submissions/self`,
      {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({ score, submitted }),
      },
    );
    return res.ok;
  } catch {
    return false;
  }
}

export async function loginMockStudentInBackend(apiKey: MockStudentKey): Promise<boolean> {
  try {
    const res = await fetch(`${apiBase}/api/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ apiKey }),
    });
    return res.ok;
  } catch {
    return false;
  }
}
