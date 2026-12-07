const apiBase = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000";

export interface CourseDistribution {
  A: number;
  B: number;
  C: number;
  D: number;
  F: number;
  W: number;
}

export interface ProfessorHistory {
  name: string;
  total: number;
  avgGpa: number | null;
  distribution: Record<string, number>;
  semesters: Record<string, Record<string, number>>;
}

export interface HighestWeightAssignment {
  assignmentID: string;
  name: string;
  points: number | null;
  type: string | null;
  percentageOfCourseTotal?: number | null;
  courseID?: string;
  courseName?: string;
  courseCode?: string;
}

export interface RankedOverviewAssignment {
  assignmentID: string;
  name: string;
  points: number;
  type: string | null;
  courseID: string;
  courseName: string;
  courseCode: string;
  rank: number;
  dueAt?: string | null;
  dueSoon?: boolean;
  recentlyDue?: boolean;
  isOverdue?: boolean;
  daysUntilDue?: number | null;
  weightPercentage?: number | null;
  isQuiz?: boolean;
  isExam?: boolean;
  isProject?: boolean;
}

export interface HistoricalCourseSummary {
  courseID: string;
  courseName: string;
  courseCode: string | null;
  courseDepartment: string | null;
  courseTerm: string | null;
  currentGrade: string | null;
  currentScore: number | null;
  creditHours: number | null;
  courseAverage: number | null; // e.g. 2.74 GPA
  courseAveragePercent: number | null; // e.g. 68.5%
  historicalTotalStudents: number;
  historicalGradedStudents: number;
  historicalDistribution: CourseDistribution | null;
  highestWeightAssignment: HighestWeightAssignment | null;
  assignmentsCount: number;
}

export interface LowestAverageCourse {
  courseID: string;
  courseName: string;
  courseCode: string;
  courseDepartment: string;
  historicalAverage: number;
  historicalAveragePercent: number | null;
  currentGrade: string | null;
}

export interface HistoricalImpactSummary {
  user: {
    userID: string;
    firstName: string;
    lastName: string;
  };
  userCourses: HistoricalCourseSummary[];
  lowestAverageCourse: LowestAverageCourse | null;
  highestWeightAssignment: HighestWeightAssignment | null;
  allAssignments?: RankedOverviewAssignment[];
  mostRecentAssignments?: RankedOverviewAssignment[];
  highestWeightAssignments?: RankedOverviewAssignment[];
  dueSoonAssignments?: RankedOverviewAssignment[];
  recentlyDueAssignments?: RankedOverviewAssignment[];
}

export interface CourseAssignmentDetail {
  assignmentID: string;
  name: string;
  type: string | null;
  points: number;
  grade: string | null;
  rank: number;
  isHighestWeight: boolean;
  weightPercentage: number | null;
}

export interface CourseHistoricalDetail {
  course: {
    courseID: string;
    courseName: string;
    courseDepartment: string | null;
    courseCode: string | null;
    courseSection: string | null;
    courseTerm: string | null;
    courseAverage: number | null;
    courseAveragePercent: number | null;
  };
  currentGrade: string | null;
  historical: {
    courseKey: string;
    averageGpa: number | null;
    averagePercent: number | null;
    totalStudents: number;
    totalGraded: number;
    distribution: CourseDistribution;
    professors: ProfessorHistory[];
  } | null;
  assignments: CourseAssignmentDetail[];
  highestWeightAssignment: CourseAssignmentDetail | null;
  totalPoints: number;
}

export class HistoricalImpactError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

async function request<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`${apiBase}/api${path}`, {
    signal,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
    },
  });

  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new HistoricalImpactError(
      response.status,
      data?.error || `Failed to fetch historical impact data (HTTP ${response.status})`
    );
  }

  return response.json();
}

export async function getHistoricalImpactSummary(signal?: AbortSignal): Promise<HistoricalImpactSummary> {
  return request<HistoricalImpactSummary>("/historical-impact", signal);
}

export async function syncCanvasAssignments(signal?: AbortSignal): Promise<{
  message: string;
  syncResult: { coursesCount: number; assignmentsCount: number; quizzesCount: number };
  user?: { userID: string; firstName: string; lastName: string };
  userCourses?: HistoricalCourseSummary[];
  lowestAverageCourse?: LowestAverageCourse | null;
  highestWeightAssignment?: HighestWeightAssignment | null;
  allAssignments?: RankedOverviewAssignment[];
  mostRecentAssignments?: RankedOverviewAssignment[];
  highestWeightAssignments?: RankedOverviewAssignment[];
  dueSoonAssignments?: RankedOverviewAssignment[];
  recentlyDueAssignments?: RankedOverviewAssignment[];
}> {
  const response = await fetch(`${apiBase}/api/historical-impact/sync-canvas`, {
    method: "POST",
    signal,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
    },
  });

  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new HistoricalImpactError(
      response.status,
      data?.error || `Failed to sync Canvas assignments (HTTP ${response.status})`
    );
  }

  return response.json();
}

export async function getEnrolledCourseAssignments(signal?: AbortSignal): Promise<{
  allAssignments: RankedOverviewAssignment[];
  mostRecentAssignments: RankedOverviewAssignment[];
  highestWeightAssignments: RankedOverviewAssignment[];
  dueSoonAssignments: RankedOverviewAssignment[];
  recentlyDueAssignments: RankedOverviewAssignment[];
  stats: {
    totalAssignments: number;
    totalPoints: number;
    upcomingCount: number;
    recentlyDueCount: number;
    mostRecentCount: number;
  };
}> {
  return request("/historical-impact/assignments", signal);
}

export async function getCourseHistoricalDetails(
  courseId: string,
  signal?: AbortSignal
): Promise<CourseHistoricalDetail> {
  return request<CourseHistoricalDetail>(`/historical-impact/course/${encodeURIComponent(courseId)}`, signal);
}

// Fallback demo data for when backend is unauthenticated or in preview mode
export const DEMO_HISTORICAL_DATA: HistoricalImpactSummary = {
  user: {
    userID: "demo-student-1",
    firstName: "Alex",
    lastName: "Student",
  },
  lowestAverageCourse: {
    courseID: "264020",
    courseName: "Intro to Computer Systems",
    courseCode: "ITSC 2181",
    courseDepartment: "ITSC",
    historicalAverage: 2.74,
    historicalAveragePercent: 68.5,
    currentGrade: "88.2%",
  },
  highestWeightAssignment: {
    assignmentID: "2932864",
    name: "Final Group Presentation & Architecture Defense",
    points: 150,
    type: "points",
    courseID: "268763",
    courseName: "Computing Professionals II",
    courseCode: "ITSC 2600",
    percentageOfCourseTotal: 25.0,
  },
  mostRecentAssignments: [
    {
      assignmentID: "3015187",
      name: "Checkpoint 3 Retake & Pipeline Architecture",
      points: 120,
      type: "points",
      courseID: "264020",
      courseName: "Intro to Computer Systems",
      courseCode: "ITSC 2181",
      rank: 3,
      dueSoon: true,
      dueAt: new Date(Date.now() + 2 * 86400000).toISOString(),
    },
    {
      assignmentID: "2984120",
      name: "Relational Schema Normalization & Query Engine Project",
      points: 100,
      type: "points",
      courseID: "265289",
      courseName: "Database Design & Implementation",
      courseCode: "ITSC 3160",
      rank: 5,
      dueSoon: true,
      dueAt: new Date(Date.now() + 4 * 86400000).toISOString(),
    },
    {
      assignmentID: "2991045",
      name: "Full-Stack Agile Release Milestone 3",
      points: 100,
      type: "points",
      courseID: "266138",
      courseName: "Software Engineering",
      courseCode: "ITSC 3155",
      rank: 6,
      recentlyDue: true,
      dueAt: new Date(Date.now() - 3 * 86400000).toISOString(),
    },
  ],
  allAssignments: [
    {
      assignmentID: "2932864",
      name: "Final Group Presentation & Architecture Defense",
      points: 150,
      type: "points",
      courseID: "268763",
      courseName: "Computing Professionals II",
      courseCode: "ITSC 2600",
      rank: 1,
    },
    {
      assignmentID: "3018241",
      name: "Linear Transformation Final Exam",
      points: 125,
      type: "points",
      courseID: "265094",
      courseName: "Matrices & Linear Algebra",
      courseCode: "MATH 2164",
      rank: 2,
    },
    {
      assignmentID: "3015187",
      name: "Checkpoint 3 Retake & Pipeline Architecture",
      points: 120,
      type: "points",
      courseID: "264020",
      courseName: "Intro to Computer Systems",
      courseCode: "ITSC 2181",
      rank: 3,
    },
    {
      assignmentID: "3015054",
      name: "Checkpoint 1 - Principles and Number Systems",
      points: 120,
      type: "points",
      courseID: "264020",
      courseName: "Intro to Computer Systems",
      courseCode: "ITSC 2181",
      rank: 4,
    },
    {
      assignmentID: "2984120",
      name: "Relational Schema Normalization & Query Engine Project",
      points: 100,
      type: "points",
      courseID: "265289",
      courseName: "Database Design & Implementation",
      courseCode: "ITSC 3160",
      rank: 5,
    },
    {
      assignmentID: "2991045",
      name: "Full-Stack Agile Release Milestone 3",
      points: 100,
      type: "points",
      courseID: "266138",
      courseName: "Software Engineering",
      courseCode: "ITSC 3155",
      rank: 6,
    },
    {
      assignmentID: "3015079",
      name: "Checkpoint 2 - Intro to RISC-V Assembly",
      points: 80,
      type: "points",
      courseID: "264020",
      courseName: "Intro to Computer Systems",
      courseCode: "ITSC 2181",
      rank: 7,
    },
    {
      assignmentID: "2984121",
      name: "Database Midterm SQL Exam",
      points: 75,
      type: "points",
      courseID: "265289",
      courseName: "Database Design & Implementation",
      courseCode: "ITSC 3160",
      rank: 8,
    },
  ],
  userCourses: [
    {
      courseID: "264020",
      courseName: "Intro to Computer Systems",
      courseCode: "2181",
      courseDepartment: "ITSC",
      courseTerm: "Fall 2026",
      currentGrade: "88.2%",
      currentScore: 88.2,
      creditHours: 3,
      courseAverage: 2.74,
      courseAveragePercent: 68.5,
      historicalTotalStudents: 4450,
      historicalGradedStudents: 4120,
      historicalDistribution: {
        A: 1120,
        B: 1450,
        C: 840,
        D: 410,
        F: 300,
        W: 330,
      },
      highestWeightAssignment: {
        assignmentID: "3015187",
        name: "Checkpoint 3 Retake & Pipeline Architecture",
        points: 120,
        type: "points",
        percentageOfCourseTotal: 20.0,
      },
      assignmentsCount: 14,
    },
    {
      courseID: "265094",
      courseName: "Matrices & Linear Algebra",
      courseCode: "2164",
      courseDepartment: "MATH",
      courseTerm: "Fall 2026",
      currentGrade: "91.0%",
      currentScore: 91.0,
      creditHours: 3,
      courseAverage: 2.82,
      courseAveragePercent: 70.5,
      historicalTotalStudents: 6820,
      historicalGradedStudents: 6200,
      historicalDistribution: {
        A: 1840,
        B: 2010,
        C: 1350,
        D: 580,
        F: 420,
        W: 620,
      },
      highestWeightAssignment: {
        assignmentID: "3018241",
        name: "Linear Transformation Final Exam",
        points: 125,
        type: "points",
        percentageOfCourseTotal: 25.0,
      },
      assignmentsCount: 12,
    },
    {
      courseID: "268763",
      courseName: "Computing Professionals II",
      courseCode: "2600",
      courseDepartment: "ITSC",
      courseTerm: "Fall 2026",
      currentGrade: "96.4%",
      currentScore: 96.4,
      creditHours: 2,
      courseAverage: 3.3,
      courseAveragePercent: 82.5,
      historicalTotalStudents: 2190,
      historicalGradedStudents: 2110,
      historicalDistribution: {
        A: 1180,
        B: 640,
        C: 210,
        D: 45,
        F: 35,
        W: 80,
      },
      highestWeightAssignment: {
        assignmentID: "2932864",
        name: "Final Group Presentation & Architecture Defense",
        points: 150,
        type: "points",
        percentageOfCourseTotal: 25.0,
      },
      assignmentsCount: 8,
    },
    {
      courseID: "265289",
      courseName: "Database Design & Implementation",
      courseCode: "3160",
      courseDepartment: "ITSC",
      courseTerm: "Fall 2026",
      currentGrade: "93.1%",
      currentScore: 93.1,
      creditHours: 3,
      courseAverage: 3.37,
      courseAveragePercent: 84.3,
      historicalTotalStudents: 6475,
      historicalGradedStudents: 6290,
      historicalDistribution: {
        A: 3912,
        B: 1538,
        C: 491,
        D: 140,
        F: 209,
        W: 185,
      },
      highestWeightAssignment: {
        assignmentID: "2984120",
        name: "Relational Schema Normalization & Query Engine Project",
        points: 100,
        type: "points",
        percentageOfCourseTotal: 20.0,
      },
      assignmentsCount: 11,
    },
    {
      courseID: "266138",
      courseName: "Software Engineering",
      courseCode: "3155",
      courseDepartment: "ITSC",
      courseTerm: "Fall 2026",
      currentGrade: "95.0%",
      currentScore: 95.0,
      creditHours: 3,
      courseAverage: 3.45,
      courseAveragePercent: 86.3,
      historicalTotalStudents: 3840,
      historicalGradedStudents: 3710,
      historicalDistribution: {
        A: 2310,
        B: 1020,
        C: 280,
        D: 55,
        F: 45,
        W: 130,
      },
      highestWeightAssignment: {
        assignmentID: "2991045",
        name: "Full-Stack Agile Release Milestone 3",
        points: 100,
        type: "points",
        percentageOfCourseTotal: 20.0,
      },
      assignmentsCount: 10,
    },
  ],
};
