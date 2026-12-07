import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import prisma from './db';
import crypto, { decryptValue, encryptValue } from '../crypto/crypto';
import CanvasClient, { canvasBaseUrl } from '../client/canvasclient';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface UserInfo {
  userID: string;
  firstName: string;
  lastName: string;
}

export interface CourseInfo {
  courseID: string;
  courseName: string;
  courseTerm?: string;
  courseTermId?: string;
  courseCode?: string;
  courseSection?: string;
  courseDepartment?: string;
  courseAverage?: number | null;
}

export interface GradeInfo {
  userID: string;
  courseID: string;
  grade: string;
}

export interface AssignmentTimeEstimate {
  assignmentId: string;
  estimatedMinutes: number;
  reportCount: number;
}

export interface UserAcademicProfile {
  priorCumulativeGpa: number | null;
  priorCredits: number | null;
  targetGpa: number | null;
  preferredScenario: string | null;
  historicalPriorWeight: number | null;
  gradingScale: "uncc" | "plus_minus";
  coursePreferences: Record<string, {
    professorName?: string;
    creditHours?: number;
    effortOffset?: number;
  }>;
}

export interface CourseHistoricalImpact {
  courseID: string;
  courseName: string;
  courseCode: string | null;
  courseDepartment: string | null;
  courseTerm: string | null;
  currentGrade: string | null;
  currentScore: number | null;
  creditHours: number | null;
  courseAverage: number | null;
  courseAveragePercent: number | null;
  historicalTotalStudents: number;
  historicalGradedStudents: number;
  historicalDistribution: {
    A: number;
    B: number;
    C: number;
    D: number;
    F: number;
    W: number;
  } | null;
  highestWeightAssignment: {
    assignmentID: string;
    name: string;
    points: number | null;
    type: string | null;
    percentageOfCourseTotal?: number | null;
  } | null;
  assignmentsCount: number;
}

export interface RankedAssignmentSummary {
  assignmentID: string;
  name: string;
  points: number;
  type: string | null;
  courseID: string;
  courseName: string;
  courseCode: string;
  rank: number;
  dueAt: string | null;
  dueSoon: boolean;
  recentlyDue: boolean;
  isOverdue: boolean;
  daysUntilDue: number | null;
  weightPercentage: number | null;
  isQuiz: boolean;
  isExam: boolean;
  isProject: boolean;
}

export interface UserHistoricalImpactSummary {
  userCourses: CourseHistoricalImpact[];
  lowestAverageCourse: {
    courseID: string;
    courseName: string;
    courseCode: string;
    courseDepartment: string;
    historicalAverage: number;
    historicalAveragePercent: number | null;
    currentGrade: string | null;
  } | null;
  highestWeightAssignment: {
    assignmentID: string;
    name: string;
    points: number;
    type: string | null;
    courseID: string;
    courseName: string;
    courseCode: string;
    dueAt?: string | null;
  } | null;
  allAssignments?: RankedAssignmentSummary[];
  mostRecentAssignments?: RankedAssignmentSummary[];
  highestWeightAssignments?: RankedAssignmentSummary[];
  dueSoonAssignments?: RankedAssignmentSummary[];
  recentlyDueAssignments?: RankedAssignmentSummary[];
}

function userKey(userID: string): Uint8Array<ArrayBuffer> {
  const buf = crypto.hmacLookup(userID);
  const ab = new ArrayBuffer(buf.byteLength);
  const u8 = new Uint8Array(ab);
  u8.set(buf);
  return u8;
}

function encryptedNullable(value: string | number | null | undefined): string | null {
  return value === null || value === undefined ? null : encryptValue(String(value));
}

function decryptedNullable(value: string | null): string | null {
  if (value === null || value === undefined) return null;
  try {
    return decryptValue(value);
  } catch {
    return null;
  }
}

export class DatabaseService {
  constructor() {}

  async createUserTable(): Promise<void> {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS Users (
        userID BYTEA PRIMARY KEY
      )`);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE Users ADD COLUMN IF NOT EXISTS first_name VARCHAR(255)
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE Users ADD COLUMN IF NOT EXISTS last_name VARCHAR(255)
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE Users ALTER COLUMN first_name DROP NOT NULL
    `);
  }

  async createUserApiKeyTable(): Promise<void> {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS User_Api_Keys (\n        userID BYTEA PRIMARY KEY REFERENCES Users(userID) ON DELETE CASCADE,
        encrypted_user_id TEXT,
        encrypted_api_key TEXT NOT NULL,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )`);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE User_Api_Keys ADD COLUMN IF NOT EXISTS encrypted_user_id TEXT
    `);
  }

  async createUserInfoTable(): Promise<void> {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS User_Info (
        userID BYTEA PRIMARY KEY REFERENCES Users(userID) ON DELETE CASCADE,
        first_name TEXT NOT NULL,
        last_name TEXT,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )`);
  }

  async createCourseTable(): Promise<void> {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS Course (
        courseID VARCHAR(255) PRIMARY KEY,
        course_name VARCHAR(255) NOT NULL,
        course_term VARCHAR(255),
        course_term_id VARCHAR(50),
        course_code VARCHAR(50),
        course_section VARCHAR(50),
        courseDepartment VARCHAR(255),
        courseAverage NUMERIC
      )`);
    await prisma.$executeRawUnsafe(`ALTER TABLE Course ADD COLUMN IF NOT EXISTS course_term_id VARCHAR(50)`);
    await prisma.$executeRawUnsafe(`ALTER TABLE Course ADD COLUMN IF NOT EXISTS course_code VARCHAR(50)`);
    await prisma.$executeRawUnsafe(`ALTER TABLE Course ADD COLUMN IF NOT EXISTS courseAverage NUMERIC`);
  }

  async createHistoricalGradesTable(): Promise<void> {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS historical_grades (
        course_key VARCHAR(50) PRIMARY KEY,
        department VARCHAR(50),
        course_code VARCHAR(50),
        course_average NUMERIC,
        total_students INTEGER,
        total_graded INTEGER,
        distribution JSONB,
        professors JSONB
      )`);
  }

  async createUserCoursesTable(): Promise<void> {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS User_Courses (
        userID BYTEA REFERENCES Users(userID),
        courseID VARCHAR(255) REFERENCES Course(courseID),
        grade TEXT,
        PRIMARY KEY (userID, courseID)
      )`);
    await prisma.$executeRawUnsafe('ALTER TABLE User_Courses ALTER COLUMN grade TYPE TEXT');
  }

  async createAssignmentTable(): Promise<void> {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS Assignment (
        assignmentID VARCHAR(255) PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        type VARCHAR(255),
        grade TEXT,
        points FLOAT,
        courseID VARCHAR(255) REFERENCES Course(courseID),
        due_at TIMESTAMP WITH TIME ZONE
      )`);
    await prisma.$executeRawUnsafe(`ALTER TABLE Assignment ADD COLUMN IF NOT EXISTS points FLOAT`);
    await prisma.$executeRawUnsafe(`ALTER TABLE Assignment ALTER COLUMN grade TYPE TEXT`);
    await prisma.$executeRawUnsafe(`ALTER TABLE Assignment ADD COLUMN IF NOT EXISTS due_at TIMESTAMP WITH TIME ZONE`);
  }

  async createSubmissionTable(): Promise<void> {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS Submission (
        submissionID VARCHAR(255) PRIMARY KEY,
        assignmentID VARCHAR(255),
        courseID VARCHAR(255),
        userID BYTEA,
        score TEXT,
        grade TEXT,
        submitted_at TEXT
      )`);
    await prisma.$executeRawUnsafe(`ALTER TABLE Submission ALTER COLUMN score TYPE TEXT`);
    await prisma.$executeRawUnsafe(`ALTER TABLE Submission ALTER COLUMN grade TYPE TEXT`);
    await prisma.$executeRawUnsafe(`ALTER TABLE Submission ALTER COLUMN submitted_at TYPE TEXT`);
  }

  async createUpdateTable(): Promise<void> {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS Updates (
        updateID SERIAL PRIMARY KEY,
        userID BYTEA REFERENCES Users(userID),
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )`);
  }

  async createSessionTable(): Promise<void> {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS Sessions (
        session_key VARCHAR(255) PRIMARY KEY,
        api_key TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )`);
  }

  async createWorkloadTables(): Promise<void> {
    await prisma.$executeRaw`
      CREATE TABLE IF NOT EXISTS course_credit_hours (
        student_key BYTEA NOT NULL,
        course_id TEXT NOT NULL,
        credit_hours DOUBLE PRECISION NOT NULL CHECK (credit_hours >= 0),
        PRIMARY KEY (student_key, course_id)
      )`;
    await prisma.$executeRaw`
      CREATE TABLE IF NOT EXISTS hidden_courses (
        student_key BYTEA NOT NULL,
        course_id TEXT NOT NULL,
        PRIMARY KEY (student_key, course_id)
      )`;
    await prisma.$executeRaw`
      CREATE TABLE IF NOT EXISTS assignment_time_reports (
        course_id TEXT NOT NULL,
        assignment_id TEXT NOT NULL,
        student_key BYTEA NOT NULL,
        minutes INTEGER NOT NULL CHECK (minutes > 0),
        PRIMARY KEY (course_id, assignment_id, student_key)
      )`;
    await prisma.$executeRaw`
      CREATE TABLE IF NOT EXISTS user_academic_profile (
        student_key BYTEA PRIMARY KEY,
        prior_cumulative_gpa DOUBLE PRECISION,
        prior_credits DOUBLE PRECISION,
        target_gpa DOUBLE PRECISION,
        preferred_scenario TEXT,
        historical_prior_weight DOUBLE PRECISION,
        grading_scale TEXT DEFAULT 'uncc',
        course_preferences JSONB DEFAULT '{}'::jsonb,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )`;
  }

  async getCourseCreditHours(userID: string) {
    return prisma.$queryRaw<{ courseId: string; creditHours: number }[]>`
      SELECT course_id AS "courseId", credit_hours AS "creditHours"
      FROM course_credit_hours WHERE student_key = ${userKey(userID)}`;
  }

  async saveCourseCreditHours(userID: string, courseID: string, creditHours: number) {
    await prisma.$executeRaw`
      INSERT INTO course_credit_hours (student_key, course_id, credit_hours)
      VALUES (${userKey(userID)}, ${courseID}, ${creditHours})
      ON CONFLICT (student_key, course_id) DO UPDATE SET credit_hours = EXCLUDED.credit_hours`;
  }

  async getHiddenCourses(userID: string) {
    return prisma.$queryRaw<{ courseId: string }[]>`
      SELECT course_id AS "courseId" FROM hidden_courses WHERE student_key = ${userKey(userID)}`;
  }

  async saveCourseVisibility(userID: string, courseID: string, hidden: boolean) {
    const studentKey = userKey(userID);
    if (hidden) {
      await prisma.$executeRaw`
        INSERT INTO hidden_courses (student_key, course_id) VALUES (${studentKey}, ${courseID})
        ON CONFLICT (student_key, course_id) DO NOTHING`;
    } else {
      await prisma.$executeRaw`DELETE FROM hidden_courses WHERE student_key = ${studentKey} AND course_id = ${courseID}`;
    }
  }

  async getAssignmentTimeEstimates(courseID: string) {
    return prisma.$queryRaw<AssignmentTimeEstimate[]>`
      SELECT assignment_id AS "assignmentId",
        PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY minutes) AS "estimatedMinutes",
        COUNT(*)::int AS "reportCount"
      FROM assignment_time_reports WHERE course_id = ${courseID}
      GROUP BY assignment_id`;
  }

  async saveAssignmentTimeReport(userID: string, courseID: string, assignmentID: string, minutes: number) {
    await prisma.$executeRaw`
      INSERT INTO assignment_time_reports (course_id, assignment_id, student_key, minutes)
      VALUES (${courseID}, ${assignmentID}, ${userKey(userID)}, ${minutes}::integer)
      ON CONFLICT (course_id, assignment_id, student_key) DO UPDATE SET minutes = EXCLUDED.minutes`;
  }

  async getUserAcademicProfile(userID: string): Promise<UserAcademicProfile | null> {
    try {
      await this.createWorkloadTables();
      const rows = await prisma.$queryRaw<any[]>`
        SELECT prior_cumulative_gpa, prior_credits, target_gpa, preferred_scenario, historical_prior_weight, grading_scale, course_preferences
        FROM user_academic_profile WHERE student_key = ${userKey(userID)} LIMIT 1`;
      if (!rows || rows.length === 0) return null;
      const r = rows[0];
      return {
        priorCumulativeGpa: r.prior_cumulative_gpa !== null && r.prior_cumulative_gpa !== undefined ? Number(r.prior_cumulative_gpa) : null,
        priorCredits: r.prior_credits !== null && r.prior_credits !== undefined ? Number(r.prior_credits) : null,
        targetGpa: r.target_gpa !== null && r.target_gpa !== undefined ? Number(r.target_gpa) : null,
        preferredScenario: r.preferred_scenario || null,
        historicalPriorWeight: r.historical_prior_weight !== null && r.historical_prior_weight !== undefined ? Number(r.historical_prior_weight) : null,
        gradingScale: r.grading_scale === "plus_minus" ? "plus_minus" : "uncc",
        coursePreferences: (r.course_preferences && typeof r.course_preferences === "object") ? r.course_preferences : {},
      };
    } catch {
      return null;
    }
  }

  async saveUserAcademicProfile(userID: string, profile: Partial<UserAcademicProfile>): Promise<UserAcademicProfile> {
    await this.createWorkloadTables();
    const existing = await this.getUserAcademicProfile(userID);
    const merged: UserAcademicProfile = {
      priorCumulativeGpa: profile.priorCumulativeGpa !== undefined ? profile.priorCumulativeGpa : (existing?.priorCumulativeGpa ?? null),
      priorCredits: profile.priorCredits !== undefined ? profile.priorCredits : (existing?.priorCredits ?? null),
      targetGpa: profile.targetGpa !== undefined ? profile.targetGpa : (existing?.targetGpa ?? null),
      preferredScenario: profile.preferredScenario !== undefined ? profile.preferredScenario : (existing?.preferredScenario ?? null),
      historicalPriorWeight: profile.historicalPriorWeight !== undefined ? profile.historicalPriorWeight : (existing?.historicalPriorWeight ?? null),
      gradingScale: profile.gradingScale !== undefined ? profile.gradingScale : (existing?.gradingScale ?? "uncc"),
      coursePreferences: profile.coursePreferences !== undefined ? { ...(existing?.coursePreferences || {}), ...profile.coursePreferences } : (existing?.coursePreferences || {}),
    };
    const prefsJson = JSON.stringify(merged.coursePreferences || {});
    await prisma.$executeRaw`
      INSERT INTO user_academic_profile (student_key, prior_cumulative_gpa, prior_credits, target_gpa, preferred_scenario, historical_prior_weight, grading_scale, course_preferences, updated_at)
      VALUES (${userKey(userID)}, ${merged.priorCumulativeGpa}, ${merged.priorCredits}, ${merged.targetGpa}, ${merged.preferredScenario}, ${merged.historicalPriorWeight}, ${merged.gradingScale}, ${prefsJson}::jsonb, CURRENT_TIMESTAMP)
      ON CONFLICT (student_key) DO UPDATE SET
        prior_cumulative_gpa = EXCLUDED.prior_cumulative_gpa,
        prior_credits = EXCLUDED.prior_credits,
        target_gpa = EXCLUDED.target_gpa,
        preferred_scenario = EXCLUDED.preferred_scenario,
        historical_prior_weight = EXCLUDED.historical_prior_weight,
        grading_scale = EXCLUDED.grading_scale,
        course_preferences = EXCLUDED.course_preferences,
        updated_at = CURRENT_TIMESTAMP`;
    return merged;
  }

  async initAllTables(): Promise<void> {
    console.log('Connecting to database via Prisma and initializing schema...');
    try {
      await prisma.$connect();
      await this.createUserTable();
      await this.createUserApiKeyTable();
      await this.createUserInfoTable();
      await this.createCourseTable();
      await this.createUserCoursesTable();
      await this.createAssignmentTable();
      await this.createSubmissionTable();
      await this.createUpdateTable();
      await this.createSessionTable();
      await this.createWorkloadTables();
      await this.createHistoricalGradesTable();
      await this.pushAllGradesData();
      console.log('All tables verified and initialized successfully!');
    } catch (error) {
      console.error('Error initializing tables via Prisma:', error);
    }
  }

  async pushGeneralUserInfo(userInfoJSON: UserInfo, apiKey?: string): Promise<void> {
    try {
      const key = userKey(userInfoJSON.userID);
      await prisma.user.upsert({
        where: { userId: key },
        update: {
          firstName: userInfoJSON.firstName || '',
          lastName: userInfoJSON.lastName || null,
        },
        create: {
          userId: key,
          firstName: userInfoJSON.firstName || '',
          lastName: userInfoJSON.lastName || null,
        },
      });
      await this.pushUserApiKey(userInfoJSON.userID, apiKey || userInfoJSON.userID);
      await this.pushUserInfo(userInfoJSON);
    } catch (error) {
      console.error('Error pushing user data:', error);
      throw error;
    }
  }

  async pushAllGradesData(force: boolean = false): Promise<void> {
    try {
      const candidates = [
        path.resolve(__dirname, '../../data/grades.json'),
        path.resolve(process.cwd(), 'data/grades.json'),
        path.resolve(process.cwd(), 'apps/api/backend/data/grades.json'),
        path.resolve(__dirname, '../data/grades.json'),
      ];
      const targetPath = candidates.find((p) => fs.existsSync(p));

      if (!targetPath) {
        console.warn('[Axiom Database] grades.json not found in data folder. Skipping historical grades import.');
        return;
      }

      const countResult = await prisma.$queryRawUnsafe<{ count: string | number | bigint }[]>(
        'SELECT COUNT(*)::text as count FROM historical_grades'
      );
      const currentCount = Number(countResult[0]?.count || 0);

      if (!force && currentCount > 0) {
        console.log(`[Axiom Database] Historical grades already loaded (${currentCount} courses). Syncing Course averages...`);
        await this.syncCourseAveragesWithHistorical();
        return;
      }

      console.log(`[Axiom Database] Found grades.json. Pushing historical grade data to database from ${targetPath}...`);
      const raw = fs.readFileSync(targetPath, 'utf-8');
      const data = JSON.parse(raw);
      const entries = Object.entries(data);

      const batchSize = 500;
      for (let i = 0; i < entries.length; i += batchSize) {
        const chunk = entries.slice(i, i + batchSize);
        const values = chunk.map(([key, courseData]: [string, any]) => {
          const parts = key.split('-');
          const dept = parts[0] || '';
          const code = parts[1] || '';

          let totalA = 0;
          let totalB = 0;
          let totalC = 0;
          let totalD = 0;
          let totalF = 0;
          let totalW = 0;
          const professors: any[] = [];

          for (const [profName, profData] of Object.entries(courseData as Record<string, any>)) {
            const all = profData.all || { A: 0, B: 0, C: 0, D: 0, F: 0, W: 0 };
            totalA += (all.A || 0);
            totalB += (all.B || 0);
            totalC += (all.C || 0);
            totalD += (all.D || 0);
            totalF += (all.F || 0);
            totalW += (all.W || 0);
            const pGraded = (all.A || 0) + (all.B || 0) + (all.C || 0) + (all.D || 0) + (all.F || 0);
            const pPts = (all.A || 0) * 4 + (all.B || 0) * 3 + (all.C || 0) * 2 + (all.D || 0) * 1;
            professors.push({
              name: profName,
              total: pGraded + (all.W || 0),
              avgGpa: pGraded > 0 ? Number((pPts / pGraded).toFixed(2)) : null,
              distribution: all,
              semesters: profData.semesters || {},
            });
          }

          const totalGraded = totalA + totalB + totalC + totalD + totalF;
          const totalPoints = totalA * 4 + totalB * 3 + totalC * 2 + totalD * 1;
          const avgGpa = totalGraded > 0 ? Number((totalPoints / totalGraded).toFixed(2)) : null;
          const avgPercent = totalGraded > 0 ? Number(((totalPoints / (totalGraded * 4)) * 100).toFixed(1)) : null;

          return {
            key,
            dept,
            code,
            avgGpa,
            avgPercent,
            totalStudents: totalGraded + totalW,
            totalGraded,
            distribution: JSON.stringify({ A: totalA, B: totalB, C: totalC, D: totalD, F: totalF, W: totalW, avgGpa, avgPercent }),
            professors: JSON.stringify(professors),
          };
        });

        const sql = `
          INSERT INTO historical_grades (course_key, department, course_code, course_average, total_students, total_graded, distribution, professors)
          VALUES ${values.map((_, idx) => `($${idx * 8 + 1}, $${idx * 8 + 2}, $${idx * 8 + 3}, $${idx * 8 + 4}, $${idx * 8 + 5}, $${idx * 8 + 6}, $${idx * 8 + 7}::jsonb, $${idx * 8 + 8}::jsonb)`).join(', ')}
          ON CONFLICT (course_key) DO UPDATE SET
            department = EXCLUDED.department,
            course_code = EXCLUDED.course_code,
            course_average = EXCLUDED.course_average,
            total_students = EXCLUDED.total_students,
            total_graded = EXCLUDED.total_graded,
            distribution = EXCLUDED.distribution,
            professors = EXCLUDED.professors;
        `;

        const params: any[] = [];
        for (const v of values) {
          params.push(v.key, v.dept, v.code, v.avgGpa, v.totalStudents, v.totalGraded, v.distribution, v.professors);
        }

        await prisma.$executeRawUnsafe(sql, ...params);
      }

      await this.syncCourseAveragesWithHistorical();
      console.log(`[Axiom Database] Successfully pushed ${entries.length} course grades from grades.json into database.`);
    } catch (error) {
      console.error('[Axiom Database] Error in pushAllGradesData:', error);
      throw error;
    }
  }

  async syncCourseAveragesWithHistorical(): Promise<void> {
    try {
      await prisma.$executeRawUnsafe(`
        UPDATE Course c
        SET courseAverage = h.course_average
        FROM historical_grades h
        WHERE UPPER(TRIM(c.coursedepartment)) = UPPER(TRIM(h.department))
          AND UPPER(TRIM(c.course_code)) = UPPER(TRIM(h.course_code));
      `);
    } catch (err) {
      console.error('Error synchronizing course averages:', err);
    }
  }

  async pushUserApiKey(userID: string, apiKey: string): Promise<void> {
    const key = userKey(userID);
    await prisma.userApiKey.upsert({
      where: { userId: key },
      update: {
        encryptedUserId: encryptValue(userID),
        encryptedApiKey: encryptValue(apiKey),
        updatedAt: new Date(),
      },
      create: {
        userId: key,
        encryptedUserId: encryptValue(userID),
        encryptedApiKey: encryptValue(apiKey),
        updatedAt: new Date(),
      },
    });
  }

  async pushUserInfo(userInfo: UserInfo): Promise<void> {
    const key = userKey(userInfo.userID);
    await prisma.userInfo.upsert({
      where: { userId: key },
      update: {
        firstName: encryptValue(userInfo.firstName),
        lastName: encryptValue(userInfo.lastName),
        updatedAt: new Date(),
      },
      create: {
        userId: key,
        firstName: encryptValue(userInfo.firstName),
        lastName: encryptValue(userInfo.lastName),
        updatedAt: new Date(),
      },
    });
  }

  async pushCourseInformation(courseInfoJSON: CourseInfo[]): Promise<void> {
    try {
      for (const course of courseInfoJSON) {
        let avg: number | null = course.courseAverage !== undefined ? course.courseAverage : null;
        if (avg === null && course.courseDepartment && course.courseCode) {
          try {
            const histRows = await prisma.$queryRawUnsafe<any[]>(`
              SELECT course_average FROM historical_grades
              WHERE (UPPER(TRIM(department)) = UPPER(TRIM($1)) AND UPPER(TRIM(course_code)) = UPPER(TRIM($2)))
                 OR course_key = UPPER(TRIM($1)) || '-' || UPPER(TRIM($2))
              LIMIT 1
            `, course.courseDepartment, course.courseCode);
            if (histRows && histRows.length > 0 && histRows[0].course_average !== null) {
              avg = Number(histRows[0].course_average);
            }
          } catch {
            // ignore lookup error
          }
        }

        await prisma.course.upsert({
          where: { courseId: course.courseID },
          update: {
            courseName: course.courseName,
            courseTerm: course.courseTerm || null,
            courseTermId: course.courseTermId || null,
            courseCode: course.courseCode || null,
            courseSection: course.courseSection || null,
            courseDepartment: course.courseDepartment || null,
            ...(avg !== null ? { courseAverage: avg } : {}),
          },
          create: {
            courseId: course.courseID,
            courseName: course.courseName,
            courseTerm: course.courseTerm || null,
            courseTermId: course.courseTermId || null,
            courseCode: course.courseCode || null,
            courseSection: course.courseSection || null,
            courseDepartment: course.courseDepartment || null,
            courseAverage: avg !== null ? avg : null,
          },
        });
      }
    } catch (error) {
      console.error('Error pushing course data:', error);
    }
  }

  async pushUserCourses(userID: string, courseIDs: string[]): Promise<void> {
    try {
      const key = userKey(userID);
      for (const courseID of courseIDs) {
        await prisma.userCourse.upsert({
          where: {
            userId_courseId: {
              userId: key,
              courseId: courseID,
            },
          },
          update: {},
          create: {
            userId: key,
            courseId: courseID,
          },
        });
      }
    } catch (error) {
      console.error('Error pushing user courses:', error);
    }
  }

  async getUserCourses(userID: string): Promise<any[]> {
    const key = userKey(userID);
    const userCourses = await prisma.userCourse.findMany({
      where: { userId: key },
      include: {
        course: true,
      },
    });
    return userCourses.map((uc) => ({
      courseID: uc.course.courseId,
      courseName: uc.course.courseName,
      courseTerm: uc.course.courseTerm,
      courseTermId: uc.course.courseTermId,
      courseCode: uc.course.courseCode,
      courseSection: uc.course.courseSection,
      courseDepartment: uc.course.courseDepartment,
      courseAverage: uc.course.courseAverage !== null && uc.course.courseAverage !== undefined ? Number(uc.course.courseAverage) : null,
    }));
  }

  async pushAssignments(courseID: string, assignments: any[]): Promise<void> {
    try {
      for (const a of assignments) {
        const id = a.id ?? a.assignmentID ?? a.assignmentId;
        if (!id) continue;
        const name = a.name ?? a.assignmentName ?? '';
        const type = a.grading_type ?? a.type ?? a.assignmentType ?? null;
        const points = a.points_possible ?? a.assignmentPoints ?? a.points ?? null;
        const grade = a.grade ?? null;

        const dueAtRaw = a.due_at ?? a.dueAt ?? null;
        let validDueAt: Date | null = null;
        if (dueAtRaw) {
          const d = new Date(dueAtRaw);
          if (!isNaN(d.getTime())) {
            validDueAt = d;
          }
        }

        await prisma.assignment.upsert({
          where: { assignmentId: String(id) },
          update: {
            name,
            type,
            grade,
            points: points !== null && points !== undefined ? Number(points) : null,
            courseId: String(courseID),
            dueAt: validDueAt,
          },
          create: {
            assignmentId: String(id),
            name,
            type,
            grade,
            points: points !== null && points !== undefined ? Number(points) : null,
            courseId: String(courseID),
            dueAt: validDueAt,
          },
        });
      }
    } catch (error) {
      console.error('Error pushing assignments:', error);
      throw error;
    }
  }

  async getAssignments(courseID: string): Promise<any[]> {
    const assignments = await prisma.assignment.findMany({
      where: { courseId: String(courseID) },
    });
    return assignments.map((row) => ({
      assignmentID: row.assignmentId,
      name: row.name,
      type: row.type,
      grade: row.grade,
      points: row.points,
      courseID: row.courseId,
      due_at: row.dueAt ? row.dueAt.toISOString() : null,
      dueAt: row.dueAt ? row.dueAt.toISOString() : null,
    }));
  }

  async getAssignment(assignmentID: string): Promise<any | null> {
    const assignment = await prisma.assignment.findUnique({
      where: { assignmentId: String(assignmentID) },
    });
    if (!assignment) return null;
    return {
      assignmentID: assignment.assignmentId,
      name: assignment.name,
      type: assignment.type,
      grade: assignment.grade,
      points: assignment.points,
      courseID: assignment.courseId,
      due_at: assignment.dueAt ? assignment.dueAt.toISOString() : null,
      dueAt: assignment.dueAt ? assignment.dueAt.toISOString() : null,
    };
  }

  async pushSubmissions(courseID: string, userID: string, submissions: any[]): Promise<void> {
    try {
      const key = userKey(userID);
      for (const s of submissions) {
        const id = s.id
          ? String(s.id)
          : `${courseID}_${s.assignment_id || s.assignmentID}_${Buffer.from(key).toString('hex')}`;
        await prisma.submission.upsert({
          where: { submissionId: id },
          update: {
            score: encryptedNullable(s.score !== null && s.score !== undefined ? Number(s.score) : null),
            grade: encryptedNullable(s.grade ? String(s.grade) : null),
            submittedAt: encryptedNullable(s.submitted_at ? String(s.submitted_at) : null),
          },
          create: {
            submissionId: id,
            assignmentId: String(s.assignment_id || s.assignmentID || ''),
            courseId: String(courseID),
            userId: key,
            score: encryptedNullable(s.score !== null && s.score !== undefined ? Number(s.score) : null),
            grade: encryptedNullable(s.grade ? String(s.grade) : null),
            submittedAt: encryptedNullable(s.submitted_at ? String(s.submitted_at) : null),
          },
        });
      }
    } catch (error) {
      console.error('Error pushing submissions:', error);
    }
  }

  async getSubmissions(courseID: string, userID?: string): Promise<any[]> {
    const submissions = await prisma.submission.findMany({
      where: {
        courseId: String(courseID),
        ...(userID ? { userId: userKey(userID) } : {}),
      },
    });
    return submissions.map((row) => ({
      submissionID: row.submissionId,
      assignmentID: row.assignmentId,
      courseID: row.courseId,
      userID: row.userId,
      score: decryptedNullable(row.score),
      grade: decryptedNullable(row.grade),
      submitted_at: decryptedNullable(row.submittedAt),
    }));
  }

  async pushGradeInformation(gradeInfoJSON: GradeInfo): Promise<void> {
    try {
      const key = userKey(gradeInfoJSON.userID);
      await prisma.userCourse.upsert({
        where: {
          userId_courseId: {
            userId: key,
            courseId: gradeInfoJSON.courseID,
          },
        },
        update: {
          grade: gradeInfoJSON.grade,
        },
        create: {
          userId: key,
          courseId: gradeInfoJSON.courseID,
          grade: gradeInfoJSON.grade,
        },
      });
      await this.syncUpdate(gradeInfoJSON.userID);
    } catch (error) {
      console.error('Error pushing grade data:', error);
    }
  }

  async getUserInfo(userID: string): Promise<UserInfo> {
    const key = userKey(userID);
    const user = await prisma.userInfo.findUnique({
      where: { userId: key },
    });
    if (!user) {
      throw new Error(`User with ID ${userID} not found in database`);
    }

    const retUserInfo: UserInfo = {
      userID,
      firstName: decryptValue(user.firstName),
      lastName: user.lastName ? decryptValue(user.lastName) : '',
    };
    return retUserInfo;
  }

  async getUserIDByApiKey(apiKey: string): Promise<string | null> {
    const rows = await prisma.userApiKey.findMany({
      select: {
        encryptedUserId: true,
        encryptedApiKey: true,
      },
    });
    const matchingRow = rows.find((row) => {
      if (!row.encryptedUserId || !row.encryptedApiKey) return false;
      try {
        return decryptValue(row.encryptedApiKey) === apiKey;
      } catch {
        return false;
      }
    });
    if (!matchingRow || !matchingRow.encryptedUserId) {
      return null;
    }
    try {
      return decryptValue(matchingRow.encryptedUserId);
    } catch {
      return null;
    }
  }

  async getStoredApiKey(userID: string): Promise<string> {
    const key = userKey(userID);
    const row = await prisma.userApiKey.findUnique({
      where: { userId: key },
      select: { encryptedApiKey: true },
    });
    const apiKey = row?.encryptedApiKey;
    if (!apiKey) {
      throw new Error(`API key for user ${userID} not found in database`);
    }
    return decryptValue(apiKey);
  }

  async getCourseInformation(courseID: string): Promise<any[]> {
    const rows = await prisma.course.findMany({
      where: { courseId: courseID },
    });
    return rows.map((r) => ({
      courseID: r.courseId,
      course_name: r.courseName,
      course_term: r.courseTerm,
      course_term_id: r.courseTermId,
      course_code: r.courseCode,
      course_section: r.courseSection,
      courseDepartment: r.courseDepartment,
      courseAverage: r.courseAverage !== null && r.courseAverage !== undefined ? Number(r.courseAverage) : null,
    }));
  }

  async getGradeInformation(courseID: string): Promise<any[]> {
    const rows = await prisma.userCourse.findMany({
      where: { courseId: courseID },
    });
    return rows.map((row) => ({
      userID: row.userId,
      courseID: row.courseId,
      grade: row.grade,
    }));
  }

  async getUserGradeInformation(userID: string): Promise<GradeInfo[]> {
    const key = userKey(userID);
    const rows = await prisma.userCourse.findMany({
      where: { userId: key },
    });
    return rows.map((row) => ({
      userID: userID,
      courseID: row.courseId,
      grade: row.grade ?? '',
    }));
  }

  async getUserCoursesHistoricalImpact(userID: string): Promise<UserHistoricalImpactSummary> {
    const userCourses = await this.getUserCourses(userID);
    const userGrades = await this.getUserGradeInformation(userID);
    const userCredits = await this.getCourseCreditHours(userID);
    const creditsMap = new Map(userCredits.map((r) => [r.courseId, r.creditHours]));
    const gradeMap = new Map<string, string>();
    for (const g of userGrades) {
      if (g.courseID && g.grade) {
        gradeMap.set(String(g.courseID), String(g.grade));
      }
    }

    const impactCourses: CourseHistoricalImpact[] = [];
    const allAssignmentsWithCourse: RankedAssignmentSummary[] = [];
    const now = new Date();
    const FOURTEEN_DAYS_MS = 14 * 24 * 60 * 60 * 1000;

    for (const c of userCourses) {
      const courseID = c.courseID;
      const dept = c.courseDepartment || '';
      const code = c.courseCode || '';
      const rawGrade = gradeMap.get(String(courseID)) || null;

      let currentScore: number | null = null;
      if (rawGrade) {
        const parsed = parseFloat(rawGrade);
        if (!isNaN(parsed)) currentScore = parsed;
      }

      let histData: any = null;
      if (dept && code) {
        const histRows = await prisma.$queryRawUnsafe<any[]>(`
          SELECT * FROM historical_grades
          WHERE (UPPER(TRIM(department)) = UPPER(TRIM($1)) AND UPPER(TRIM(course_code)) = UPPER(TRIM($2)))
             OR course_key = UPPER(TRIM($1)) || '-' || UPPER(TRIM($2))
          LIMIT 1
        `, dept, code);
        if (histRows && histRows.length > 0) {
          histData = histRows[0];
        }
      }

      const histAvg = histData?.course_average
        ? Number(histData.course_average)
        : (c.courseAverage !== null && c.courseAverage !== undefined ? Number(c.courseAverage) : null);

      const dist = histData?.distribution || null;
      const avgPercent = dist?.avgPercent ?? (histAvg !== null ? Number(((histAvg / 4) * 100).toFixed(1)) : null);

      const assignments = await this.getAssignments(courseID);
      const gradedAssignments = assignments
        .filter((a) => a.points !== null && a.points !== undefined && !isNaN(Number(a.points)))
        .map((a) => ({
          ...a,
          points: Number(a.points),
        }))
        .sort((a, b) => (b.points || 0) - (a.points || 0));

      const totalCoursePoints = gradedAssignments.reduce((acc, curr) => acc + (curr.points || 0), 0);
      const topAsgn = gradedAssignments[0] || null;

      const highestWeightAssignment = topAsgn
        ? {
            assignmentID: String(topAsgn.assignmentID),
            name: topAsgn.name,
            points: topAsgn.points,
            type: topAsgn.type,
            percentageOfCourseTotal: totalCoursePoints > 0
              ? Number(((topAsgn.points / totalCoursePoints) * 100).toFixed(1))
              : null,
          }
        : null;

      for (const a of gradedAssignments) {
        const dueAt = a.due_at || a.dueAt || null;
        let dueDate: Date | null = null;
        let dueSoon = false;
        let recentlyDue = false;
        let isOverdue = false;
        let daysUntilDue: number | null = null;

        if (dueAt) {
          dueDate = new Date(dueAt);
          if (!isNaN(dueDate.getTime())) {
            const diffMs = dueDate.getTime() - now.getTime();
            daysUntilDue = Math.round(diffMs / (24 * 60 * 60 * 1000));
            if (diffMs >= -12 * 60 * 60 * 1000 && diffMs <= FOURTEEN_DAYS_MS) {
              dueSoon = true;
            }
            if (diffMs < 0 && Math.abs(diffMs) <= FOURTEEN_DAYS_MS) {
              recentlyDue = true;
            }
            if (diffMs < 0) {
              isOverdue = true;
            }
          }
        }

        const typeStr = (a.type || '').toLowerCase();
        const nameStr = a.name.toLowerCase();
        const isQuiz = typeStr.includes('quiz') || nameStr.includes('quiz');
        const isExam = typeStr.includes('exam') || typeStr.includes('test') || nameStr.includes('exam') || nameStr.includes('test') || nameStr.includes('midterm') || nameStr.includes('final');
        const isProject = typeStr.includes('project') || typeStr.includes('capstone') || nameStr.includes('project') || nameStr.includes('milestone');

        allAssignmentsWithCourse.push({
          assignmentID: String(a.assignmentID),
          name: a.name,
          points: a.points,
          type: a.type,
          courseID,
          courseName: c.courseName,
          courseCode: dept && code ? `${dept} ${code}` : (code || c.courseName),
          rank: 0,
          dueAt,
          dueSoon,
          recentlyDue,
          isOverdue,
          daysUntilDue,
          weightPercentage: totalCoursePoints > 0 ? Number(((a.points / totalCoursePoints) * 100).toFixed(1)) : null,
          isQuiz,
          isExam,
          isProject,
        });
      }

      impactCourses.push({
        courseID,
        courseName: c.courseName,
        courseCode: code,
        courseDepartment: dept,
        courseTerm: c.courseTerm || null,
        currentGrade: rawGrade,
        currentScore,
        creditHours: creditsMap.get(courseID) ?? (code.endsWith("L") ? 1.0 : 3.0),
        courseAverage: histAvg,
        courseAveragePercent: avgPercent,
        historicalTotalStudents: histData?.total_students || 0,
        historicalGradedStudents: histData?.total_graded || 0,
        historicalDistribution: dist
          ? {
              A: dist.A || 0,
              B: dist.B || 0,
              C: dist.C || 0,
              D: dist.D || 0,
              F: dist.F || 0,
              W: dist.W || 0,
            }
          : null,
        highestWeightAssignment,
        assignmentsCount: assignments.length,
      });
    }

    const coursesWithHistoricalAvg = impactCourses.filter(
      (c) => c.courseAverage !== null && c.courseAverage !== undefined
    );
    coursesWithHistoricalAvg.sort((a, b) => (a.courseAverage || 0) - (b.courseAverage || 0));

    const lowestCourse = coursesWithHistoricalAvg[0] || null;
    const lowestAverageCourse = lowestCourse
      ? {
          courseID: lowestCourse.courseID,
          courseName: lowestCourse.courseName,
          courseCode: lowestCourse.courseDepartment && lowestCourse.courseCode
            ? `${lowestCourse.courseDepartment} ${lowestCourse.courseCode}`
            : (lowestCourse.courseCode || lowestCourse.courseName),
          courseDepartment: lowestCourse.courseDepartment || '',
          historicalAverage: lowestCourse.courseAverage!,
          historicalAveragePercent: lowestCourse.courseAveragePercent,
          currentGrade: lowestCourse.currentGrade,
        }
      : null;

    allAssignmentsWithCourse.sort((a, b) => b.points - a.points);
    const rankedAllAssignments = allAssignmentsWithCourse.map((a, idx) => ({
      ...a,
      rank: idx + 1,
    }));
    const globalHighestWeightAssignment = rankedAllAssignments[0] || null;

    const highestWeightAssignments = [...rankedAllAssignments].sort((a, b) => b.points - a.points).slice(0, 15);

    const dueSoonAssignments = rankedAllAssignments
      .filter((a) => a.dueSoon)
      .sort((a, b) => {
        if (!a.dueAt) return 1;
        if (!b.dueAt) return -1;
        return new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime();
      });

    const recentlyDueAssignments = rankedAllAssignments
      .filter((a) => a.recentlyDue)
      .sort((a, b) => {
        if (!a.dueAt) return 1;
        if (!b.dueAt) return -1;
        return new Date(b.dueAt).getTime() - new Date(a.dueAt).getTime();
      });

    let mostRecentAssignments = rankedAllAssignments
      .filter((a) => a.dueSoon || a.recentlyDue)
      .sort((a, b) => {
        if (a.dueSoon && !b.dueSoon) return -1;
        if (!a.dueSoon && b.dueSoon) return 1;
        if (a.dueSoon && b.dueSoon) {
          return (a.dueAt ? new Date(a.dueAt).getTime() : 0) - (b.dueAt ? new Date(b.dueAt).getTime() : 0);
        }
        return (b.dueAt ? new Date(b.dueAt).getTime() : 0) - (a.dueAt ? new Date(a.dueAt).getTime() : 0);
      });

    if (mostRecentAssignments.length === 0) {
      mostRecentAssignments = rankedAllAssignments
        .filter((a) => a.dueAt)
        .sort((a, b) => {
          const diffA = Math.abs(new Date(a.dueAt!).getTime() - now.getTime());
          const diffB = Math.abs(new Date(b.dueAt!).getTime() - now.getTime());
          return diffA - diffB;
        })
        .slice(0, 15);
    }

    return {
      userCourses: impactCourses,
      lowestAverageCourse,
      highestWeightAssignment: globalHighestWeightAssignment,
      allAssignments: rankedAllAssignments,
      mostRecentAssignments,
      highestWeightAssignments,
      dueSoonAssignments,
      recentlyDueAssignments,
    };
  }

  async syncUserCanvasAssignments(apiKey: string, userID?: string): Promise<{
    coursesCount: number;
    assignmentsCount: number;
    quizzesCount: number;
  }> {
    const resolvedUserId = userID || (await this.getUserIDByApiKey(apiKey)) || apiKey;
    const canvas = new CanvasClient(canvasBaseUrl, apiKey);

    let courses = await this.getUserCourses(resolvedUserId);
    if (!courses || courses.length === 0) {
      try {
        let canvasCourses = await canvas.GetActiveStudentCourses().catch(() => []);
        if (canvasCourses.length === 0) {
          canvasCourses = await canvas.GetCourses();
        }
        const cleanCourses: CourseInfo[] = canvasCourses.map((c) => ({
          courseID: String(c.id),
          courseName: c.name,
          courseTerm: c.term?.name || undefined,
          courseTermId: c.enrollment_term_id ? String(c.enrollment_term_id) : undefined,
          courseCode: c.course_code || undefined,
          courseSection: undefined,
          courseDepartment: c.course_code ? c.course_code.split(' ')[0] : undefined,
        }));
        await this.pushCourseInformation(cleanCourses);
        await this.pushUserCourses(resolvedUserId, cleanCourses.map((c) => c.courseID));
        courses = cleanCourses;
      } catch (err) {
        console.warn('[Axiom Database] Unable to fetch courses from Canvas:', err);
      }
    }

    let totalAssignments = 0;
    let totalQuizzes = 0;

    for (const c of courses) {
      const courseID = String(c.courseID);
      try {
        const [rawAssignments, rawQuizzes] = await Promise.all([
          canvas.GetCourseAssignments(courseID, true).catch(() => []),
          canvas.GetCourseQuizzes(courseID).catch(() => []),
        ]);

        const assignmentMap = new Map<string, any>();

        for (const a of rawAssignments) {
          const aId = String(a.id);
          const isQuiz = Boolean(
            a.is_quiz_assignment ||
            a.quiz_id ||
            (Array.isArray(a.submission_types) && a.submission_types.includes('online_quiz'))
          );
          assignmentMap.set(aId, {
            id: aId,
            name: a.name,
            type: isQuiz ? 'quiz' : (a.grading_type || a.type || 'assignment'),
            points: a.points_possible ?? null,
            due_at: a.due_at ?? null,
          });
          if (isQuiz) totalQuizzes++;
          totalAssignments++;
        }

        for (const q of rawQuizzes) {
          const qAsgnId = q.assignment_id ? String(q.assignment_id) : null;
          if (qAsgnId && assignmentMap.has(qAsgnId)) {
            const existing = assignmentMap.get(qAsgnId);
            existing.type = 'quiz';
            if (!existing.due_at && q.due_at) existing.due_at = q.due_at;
          } else {
            const fallbackId = qAsgnId || `quiz_${q.id}`;
            if (!assignmentMap.has(fallbackId)) {
              assignmentMap.set(fallbackId, {
                id: fallbackId,
                name: q.title || `Quiz ${q.id}`,
                type: 'quiz',
                points: q.points_possible ?? null,
                due_at: q.due_at ?? null,
              });
              totalQuizzes++;
              totalAssignments++;
            }
          }
        }

        const mergedAssignments = Array.from(assignmentMap.values());
        if (mergedAssignments.length > 0) {
          await this.pushAssignments(courseID, mergedAssignments);
        }

        const submissions = rawAssignments.flatMap((a) =>
          a.submission
            ? [{
                id: a.submission.id,
                assignment_id: a.id,
                score: a.submission.score,
                grade: a.submission.grade,
                submitted_at: a.submission.submitted_at,
              }]
            : []
        );
        if (submissions.length > 0) {
          await this.pushSubmissions(courseID, resolvedUserId, submissions);
        }
      } catch (err) {
        console.warn(`[Axiom Database] Error syncing course ${courseID} assignments/quizzes:`, err);
      }
    }

    await this.syncUpdate(resolvedUserId);
    return {
      coursesCount: courses.length,
      assignmentsCount: totalAssignments,
      quizzesCount: totalQuizzes,
    };
  }

  async getEnrolledCourseAssignmentsFromDb(userID: string): Promise<{
    allAssignments: RankedAssignmentSummary[];
    mostRecentAssignments: RankedAssignmentSummary[];
    highestWeightAssignments: RankedAssignmentSummary[];
    dueSoonAssignments: RankedAssignmentSummary[];
    recentlyDueAssignments: RankedAssignmentSummary[];
    stats: {
      totalAssignments: number;
      totalPoints: number;
      upcomingCount: number;
      recentlyDueCount: number;
      mostRecentCount: number;
    };
  }> {
    const summary = await this.getUserCoursesHistoricalImpact(userID);
    const allAssignments = summary.allAssignments || [];
    const mostRecentAssignments = summary.mostRecentAssignments || [];
    const highestWeightAssignments = summary.highestWeightAssignments || [];
    const dueSoonAssignments = summary.dueSoonAssignments || [];
    const recentlyDueAssignments = summary.recentlyDueAssignments || [];

    const totalPoints = allAssignments.reduce((acc, a) => acc + (a.points || 0), 0);

    return {
      allAssignments,
      mostRecentAssignments,
      highestWeightAssignments,
      dueSoonAssignments,
      recentlyDueAssignments,
      stats: {
        totalAssignments: allAssignments.length,
        totalPoints,
        upcomingCount: dueSoonAssignments.length,
        recentlyDueCount: recentlyDueAssignments.length,
        mostRecentCount: mostRecentAssignments.length,
      },
    };
  }

  async getHistoricalCourseDetails(courseID: string, userID?: string): Promise<any | null> {
    const courseRows = await this.getCourseInformation(courseID);
    if (!courseRows || courseRows.length === 0) return null;
    const course = courseRows[0];
    const dept = course.courseDepartment || '';
    const code = course.course_code || '';

    let hist: any = null;
    if (dept && code) {
      const histRows = await prisma.$queryRawUnsafe<any[]>(`
        SELECT * FROM historical_grades
        WHERE (UPPER(TRIM(department)) = UPPER(TRIM($1)) AND UPPER(TRIM(course_code)) = UPPER(TRIM($2)))
           OR course_key = UPPER(TRIM($1)) || '-' || UPPER(TRIM($2))
        LIMIT 1
      `, dept, code);
      if (histRows && histRows.length > 0) {
        hist = histRows[0];
      }
    }

    const assignments = await this.getAssignments(courseID);
    const gradedAssignments = assignments
      .map((a) => ({
        assignmentID: a.assignmentID,
        name: a.name,
        type: a.type,
        points: a.points !== null && a.points !== undefined ? Number(a.points) : 0,
        grade: a.grade,
      }))
      .sort((a, b) => b.points - a.points);

    const totalPoints = gradedAssignments.reduce((acc, a) => acc + a.points, 0);
    const rankedAssignments = gradedAssignments.map((a, idx) => ({
      ...a,
      rank: idx + 1,
      isHighestWeight: idx === 0 && a.points > 0,
      weightPercentage: totalPoints > 0 ? Number(((a.points / totalPoints) * 100).toFixed(1)) : null,
    }));

    let currentGrade: string | null = null;
    if (userID) {
      const grades = await this.getUserGradeInformation(userID);
      const matched = grades.find((g) => String(g.courseID) === String(courseID));
      if (matched) currentGrade = matched.grade;
    }

    const dist = hist?.distribution || null;
    const avgGpa = hist?.course_average ? Number(hist.course_average) : (course.courseAverage ? Number(course.courseAverage) : null);
    const avgPercent = dist?.avgPercent ?? (avgGpa !== null ? Number(((avgGpa / 4) * 100).toFixed(1)) : null);

    return {
      course: {
        courseID: course.courseID,
        courseName: course.course_name,
        courseDepartment: course.courseDepartment,
        courseCode: course.course_code,
        courseSection: course.courseSection,
        courseTerm: course.course_term,
        courseAverage: avgGpa,
        courseAveragePercent: avgPercent,
      },
      currentGrade,
      historical: hist
        ? {
            courseKey: hist.course_key,
            averageGpa: avgGpa,
            averagePercent: avgPercent,
            totalStudents: hist.total_students,
            totalGraded: hist.total_graded,
            distribution: dist,
            professors: hist.professors || [],
          }
        : null,
      assignments: rankedAssignments,
      highestWeightAssignment: rankedAssignments[0] || null,
      totalPoints,
    };
  }

  async syncUpdate(userID: string): Promise<void> {
    try {
      const key = userKey(userID);
      await prisma.update.create({
        data: {
          userId: key,
          updatedAt: new Date(),
        },
      });
    } catch (error) {
      console.error(`Error Syncing Database: ${error}`);
    }
  }

  async lastUpdated(userID: string): Promise<Date | null> {
    const key = userKey(userID);
    const row = await prisma.update.findFirst({
      where: { userId: key },
      orderBy: { updatedAt: 'desc' },
      select: { updatedAt: true },
    });
    if (!row || !row.updatedAt) {
      return null;
    }
    return new Date(row.updatedAt);
  }

  async insertSessionKey(sessionKey: string, apiKey: string): Promise<void> {
    try {
      await prisma.session.upsert({
        where: { sessionKey },
        update: {
          apiKey,
          createdAt: new Date(),
        },
        create: {
          sessionKey,
          apiKey,
          createdAt: new Date(),
        },
      });
    } catch (error) {
      console.error('Error inserting session key:', error);
      throw error;
    }
  }

  async getHistoricalGradeByCourse(department: string, code: string): Promise<any | null> {
    try {
      const histRows = await prisma.$queryRawUnsafe<any[]>(`
        SELECT * FROM historical_grades
        WHERE (UPPER(TRIM(department)) = UPPER(TRIM($1)) AND UPPER(TRIM(course_code)) = UPPER(TRIM($2)))
           OR course_key = UPPER(TRIM($1)) || '-' || UPPER(TRIM($2))
        LIMIT 1
      `, department, code);
      return histRows && histRows.length > 0 ? histRows[0] : null;
    } catch (error) {
      console.error("Error fetching historical grade by course:", error);
      return null;
    }
  }

  async getSessionApiKey(sessionKey: string): Promise<string | null> {
    try {
      const session = await prisma.session.findUnique({
        where: { sessionKey },
        select: { apiKey: true },
      });
      if (!session || !session.apiKey) {
        return null;
      }
      return session.apiKey;
    } catch (error) {
      console.error('Error retrieving session key:', error);
      return null;
    }
  }

  async isSessionValid(sessionKey: string): Promise<boolean> {
    const apiKey = await this.getSessionApiKey(sessionKey);
    return apiKey !== null;
  }

  async deleteSessionKey(sessionKey: string): Promise<void> {
    try {
      await prisma.session.deleteMany({
        where: { sessionKey },
      });
    } catch (error) {
      console.error('Error deleting session key:', error);
    }
  }
}

export default new DatabaseService();
