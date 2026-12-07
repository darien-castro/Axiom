import { describe, it, expect, beforeAll, afterAll } from "vitest";
import express from "express";
import db from "../../services/databaseService";
import prisma from "../../services/db";
import crypto from "../../crypto/crypto";
import monteCarloRoute from "../monteCarlo";
import monteCarloService, {
  scoreToLetterGrade,
  letterGradeToPoints,
  historicalGpaToPercent,
  distributionToStats,
} from "../../services/monteCarloService";
import {
  inferDefaultCredits,
  normalizeCourseKey,
  resolveCourseCredits,
} from "../../services/courseCreditService";

describe("Monte Carlo Simulation & Course Credit Services", () => {
  const userId = "student_montecarlo_test_1";
  const apiKey = "test_mc_canvas_key";
  const userKey = Uint8Array.from(crypto.hmacLookup(userId));

  const course1 = {
    courseID: "MC-CS-3160",
    courseName: "Database Design and Implementation",
    courseDepartment: "ITCS",
    courseCode: "3160",
  };

  const course2 = {
    courseID: "MC-MATH-1242",
    courseName: "Calculus II",
    courseDepartment: "MATH",
    courseCode: "1242",
  };

  const course3 = {
    courseID: "MC-PHYS-2101L",
    courseName: "Physics Lab I",
    courseDepartment: "PHYS",
    courseCode: "2101L",
  };

  beforeAll(async () => {
    await db.initAllTables();

    // Create test user
    await db.pushGeneralUserInfo(
      { userID: userId, firstName: "Monte", lastName: "Carlo" },
      apiKey
    );

    // Create test courses
    await db.pushCourseInformation([course1, course2, course3]);
    await db.pushUserCourses(userId, [course1.courseID, course2.courseID, course3.courseID]);

    // Push course grades
    await db.pushGradeInformation({
      userID: userId,
      courseID: course1.courseID,
      grade: "91.5",
    });
    await db.pushGradeInformation({
      userID: userId,
      courseID: course2.courseID,
      grade: "82.0",
    });
    await db.pushGradeInformation({
      userID: userId,
      courseID: course3.courseID,
      grade: "96.0",
    });

    // Push assignments
    await db.pushAssignments(course1.courseID, [
      {
        assignmentID: "MC-A1",
        name: "SQL Queries Project",
        type: "points",
        points: 100,
        due_at: new Date(Date.now() + 86400000 * 5).toISOString(),
      },
      {
        assignmentID: "MC-A2",
        name: "Final Comprehensive Exam",
        type: "points",
        points: 150,
        due_at: new Date(Date.now() + 86400000 * 15).toISOString(),
      },
    ]);

    await db.pushAssignments(course2.courseID, [
      {
        assignmentID: "MC-M1",
        name: "Series & Sequences Final Exam",
        type: "points",
        points: 200,
        due_at: new Date(Date.now() + 86400000 * 12).toISOString(),
      },
    ]);

    // Push submission for MC-A1
    await db.pushSubmissions(course1.courseID, userId, [
      {
        id: "MC-SUB-1",
        assignment_id: "MC-A1",
        score: 92,
        grade: "92",
        submitted_at: new Date().toISOString(),
      },
    ]);
  });

  afterAll(async () => {
    try {
      await prisma.$executeRaw`DELETE FROM user_academic_profile WHERE student_key = ${userKey}`;
      await prisma.$executeRaw`DELETE FROM submission WHERE courseid IN (${course1.courseID}, ${course2.courseID}, ${course3.courseID})`;
      await prisma.$executeRaw`DELETE FROM assignment WHERE courseid IN (${course1.courseID}, ${course2.courseID}, ${course3.courseID})`;
      await prisma.$executeRaw`DELETE FROM course_credit_hours WHERE course_id IN (${course1.courseID}, ${course2.courseID}, ${course3.courseID})`;
      await prisma.$executeRaw`DELETE FROM user_courses WHERE userid = ${userKey}`;
      await prisma.$executeRaw`DELETE FROM courses WHERE courseid IN (${course1.courseID}, ${course2.courseID}, ${course3.courseID})`;
      await prisma.$executeRaw`DELETE FROM users WHERE userid = ${userKey}`;
    } catch {
      // Ignore cleanup error
    }
  });

  describe("Course Credits & Weight Queries", () => {
    it("correctly normalizes department and code into standard keys", () => {
      expect(normalizeCourseKey("ITCS", "3160")).toBe("ITCS-3160");
      expect(normalizeCourseKey(null, "MATH 1242")).toBe("MATH-1242");
      expect(normalizeCourseKey(null, "PHYS-2101L")).toBe("PHYS-2101L");
    });

    it("correctly infers default credit hours for standard UNCC courses and labs", () => {
      expect(inferDefaultCredits("PHYS-2101L")).toBe(1.0);
      expect(inferDefaultCredits("CHEM-1251L")).toBe(1.0);
      expect(inferDefaultCredits("ITCS-1212")).toBe(4.0);
      expect(inferDefaultCredits("ITCS-3160")).toBe(3.0);
      expect(inferDefaultCredits("ENGR-1201")).toBe(2.0);
    });

    it("resolves course credits with user override priority", async () => {
      // Before override, resolves to catalog default
      const defaultRes = await resolveCourseCredits(userId, course1.courseID, "ITCS", "3160");
      expect(defaultRes.creditHours).toBe(3.0);

      // Save custom 4.0 credit hours override
      await db.saveCourseCreditHours(userId, course1.courseID, 4.0);
      const customRes = await resolveCourseCredits(userId, course1.courseID, "ITCS", "3160");
      expect(customRes.creditHours).toBe(4.0);
      expect(customRes.source).toBe("user");
    });
  });

  describe("Monte Carlo Simulation Engine", () => {
    it("converts numerical scores to correct UNCC and +/- letter grades and grade points", () => {
      expect(scoreToLetterGrade(95)).toBe("A");
      expect(scoreToLetterGrade(89.5)).toBe("A");
      expect(scoreToLetterGrade(84)).toBe("B");
      expect(scoreToLetterGrade(72)).toBe("C");
      expect(scoreToLetterGrade(61)).toBe("D");
      expect(scoreToLetterGrade(52)).toBe("F");

      expect(letterGradeToPoints("A")).toBe(4.0);
      expect(letterGradeToPoints("B")).toBe(3.0);
      expect(letterGradeToPoints("C")).toBe(2.0);
      expect(letterGradeToPoints("D")).toBe(1.0);
      expect(letterGradeToPoints("F")).toBe(0.0);

      // Plus/Minus scale
      expect(scoreToLetterGrade(90.5, "plus_minus")).toBe("A-");
      expect(scoreToLetterGrade(87.5, "plus_minus")).toBe("B+");
      expect(letterGradeToPoints("A-", "plus_minus")).toBe(3.7);
      expect(letterGradeToPoints("B+", "plus_minus")).toBe(3.3);
    });

    it("maps historical GPA and grade distributions to calibrated percentages instead of naive GPA/4*100", () => {
      expect(historicalGpaToPercent(4.0)).toBe(94.5);
      expect(historicalGpaToPercent(3.0)).toBe(84.5);
      expect(historicalGpaToPercent(2.0)).toBe(74.5);

      const stats = distributionToStats({ A: 1420, B: 1680, C: 910, D: 320, F: 210, W: 240 });
      expect(stats.avgGpa).toBeCloseTo(2.83, 1);
      expect(stats.avgPercent).toBeGreaterThan(80);
      expect(stats.avgPercent).toBeLessThan(86);
      expect(stats.stdDev).toBeGreaterThanOrEqual(6.0);
      expect(stats.stdDev).toBeLessThanOrEqual(18.0);
    });

    it("runs Monte Carlo simulation and outputs valid correlated statistical distributions", () => {
      const mockCourses = monteCarloService.getMockCourseData();
      const results = monteCarloService.runSimulation(mockCourses, {
        iterations: 2000,
        scenario: "baseline",
        targetGpa: 3.5,
      });

      // Valid GPA bounds
      expect(results.summary.expectedGpa).toBeGreaterThanOrEqual(1.0);
      expect(results.summary.expectedGpa).toBeLessThanOrEqual(4.0);
      expect(results.summary.medianGpa).toBeGreaterThanOrEqual(1.0);
      expect(results.summary.medianGpa).toBeLessThanOrEqual(4.0);

      // Correlated shocks preserve realistic variance (not collapsed to 0)
      expect(results.summary.stdDevGpa).toBeGreaterThan(0.05);

      // Scenario comparison strip populated
      expect(results.summary.scenarioComparison).toBeDefined();
      expect(results.summary.scenarioComparison!.optimistic).toBeGreaterThan(
        results.summary.scenarioComparison!.pessimistic
      );

      // Confidence intervals order
      expect(results.summary.confidenceInterval95[0]).toBeLessThanOrEqual(results.summary.confidenceInterval95[1]);
      expect(results.summary.confidenceInterval80[0]).toBeLessThanOrEqual(results.summary.confidenceInterval80[1]);

      // Probabilities between 0 and 1
      expect(results.probabilities.p35).toBeGreaterThanOrEqual(0);
      expect(results.probabilities.p35).toBeLessThanOrEqual(1);

      // Histogram bins generated
      expect(results.histogram.length).toBeGreaterThan(0);

      // Courses analyzed
      expect(results.courses.length).toBe(mockCourses.length);
      for (const c of results.courses) {
        expect(c.creditHours).toBeGreaterThan(0);
        const probSum = c.gradeProbabilities.A + c.gradeProbabilities.B + c.gradeProbabilities.C + c.gradeProbabilities.D + c.gradeProbabilities.F;
        expect(probSum).toBeCloseTo(1.0, 1);
      }

      // Assignment leverage generated and sorted
      expect(results.assignmentLeverage.length).toBeGreaterThan(0);
      for (let i = 0; i < results.assignmentLeverage.length - 1; i++) {
        expect(results.assignmentLeverage[i].weightInSemesterPercent).toBeGreaterThanOrEqual(
          results.assignmentLeverage[i + 1].weightInSemesterPercent
        );
      }
    });

    it("reflects professor override and priorCumulativeGpa personalization in projected outcomes", () => {
      const mockCourses = monteCarloService.getMockCourseData();
      const firstCourse = mockCourses[0];
      const topProf = firstCourse.historicalProfessors![0];
      const toughProf = firstCourse.historicalProfessors![firstCourse.historicalProfessors!.length - 1];

      const highPriorWithEasyProf = monteCarloService.runSimulation(mockCourses, {
        iterations: 1500,
        priorCumulativeGpa: 3.9,
        priorCredits: 60,
        historicalPriorWeight: 0.45,
        courseOverrides: {
          [firstCourse.courseID]: { professorName: topProf.name },
        },
      });

      const lowPriorWithToughProf = monteCarloService.runSimulation(mockCourses, {
        iterations: 1500,
        priorCumulativeGpa: 2.3,
        priorCredits: 60,
        historicalPriorWeight: 0.45,
        courseOverrides: {
          [firstCourse.courseID]: { professorName: toughProf.name },
        },
      });

      expect(highPriorWithEasyProf.summary.expectedGpa).toBeGreaterThan(
        lowPriorWithToughProf.summary.expectedGpa
      );
      expect(highPriorWithEasyProf.courses[0].selectedProfessor).toBe(topProf.name);
      expect(highPriorWithEasyProf.courses[0].effectiveBaselineScore).toBeGreaterThan(
        lowPriorWithToughProf.courses[0].effectiveBaselineScore!
      );
    });

    it("optimistic scenario produces higher expected GPA than pessimistic scenario", () => {
      const mockCourses = monteCarloService.getMockCourseData();
      const optimistic = monteCarloService.runSimulation(mockCourses, {
        iterations: 2000,
        scenario: "optimistic",
      });
      const pessimistic = monteCarloService.runSimulation(mockCourses, {
        iterations: 2000,
        scenario: "pessimistic",
      });

      expect(optimistic.summary.expectedGpa).toBeGreaterThan(pessimistic.summary.expectedGpa);
      expect(optimistic.probabilities.p35).toBeGreaterThanOrEqual(pessimistic.probabilities.p35);
    });
  });

  describe("Monte Carlo HTTP Endpoints", () => {
    const app = express();
    app.use(express.json());
    app.use("/api", monteCarloRoute);

    it("GET /api/monte-carlo returns 401 without API key", async () => {
      const server = app.listen(0);
      const port = (server.address() as any).port;
      const res = await fetch(`http://localhost:${port}/api/monte-carlo`);
      expect(res.status).toBe(401);
      server.close();
    });

    it("GET /api/monte-carlo with valid apiKey returns student courses and baseline simulation", async () => {
      const server = app.listen(0);
      const port = (server.address() as any).port;

      const response = await fetch(`http://localhost:${port}/api/monte-carlo`, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${apiKey}`,
        },
      });

      expect(response.status).toBe(200);
      const data = (await response.json()) as any;
      expect(data).toHaveProperty("simulation");
      expect(data).toHaveProperty("courses");
      expect(data).toHaveProperty("detectedPrior");
      expect(data.simulation.summary).toHaveProperty("expectedGpa");

      server.close();
    });

    it("POST /api/monte-carlo/simulate returns custom simulation with target GPA", async () => {
      const server = app.listen(0);
      const port = (server.address() as any).port;

      const response = await fetch(`http://localhost:${port}/api/monte-carlo/simulate`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          iterations: 1000,
          scenario: "optimistic",
          targetGpa: 3.75,
          gradingScale: "plus_minus",
        }),
      });

      expect(response.status).toBe(200);
      const data = (await response.json()) as any;
      expect(data.metadata.scenario).toBe("optimistic");
      expect(data.metadata.targetGpa).toBe(3.75);
      expect(data.metadata.gradingScale).toBe("plus_minus");
      expect(data.summary).toHaveProperty("expectedGpa");

      server.close();
    });

    it("PUT /api/monte-carlo/profile persists personalization settings and applies them on GET", async () => {
      const server = app.listen(0);
      const port = (server.address() as any).port;

      const putRes = await fetch(`http://localhost:${port}/api/monte-carlo/profile`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          priorCumulativeGpa: 3.62,
          priorCredits: 54,
          targetGpa: 3.7,
          historicalPriorWeight: 0.3,
          gradingScale: "plus_minus",
        }),
      });

      expect(putRes.status).toBe(200);
      const putData = (await putRes.json()) as any;
      expect(putData.success).toBe(true);
      expect(putData.profile.priorCumulativeGpa).toBe(3.62);
      expect(putData.profile.priorCredits).toBe(54);

      const getRes = await fetch(`http://localhost:${port}/api/monte-carlo`, {
        method: "GET",
        headers: {
          "Authorization": `Bearer ${apiKey}`,
        },
      });
      expect(getRes.status).toBe(200);
      const getData = (await getRes.json()) as any;
      expect(getData.profile.priorCumulativeGpa).toBe(3.62);
      expect(getData.simulation.summary.priorCumulativeGpa).toBe(3.62);
      expect(getData.simulation.summary.priorCredits).toBe(54);
      expect(getData.simulation.metadata.gradingScale).toBe("plus_minus");

      server.close();
    });

    it("PUT /api/monte-carlo/credits updates credit hours in database", async () => {
      const server = app.listen(0);
      const port = (server.address() as any).port;

      const response = await fetch(`http://localhost:${port}/api/monte-carlo/credits`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          courseID: course2.courseID,
          creditHours: 4.0,
        }),
      });

      expect(response.status).toBe(200);
      const data = (await response.json()) as any;
      expect(data.success).toBe(true);
      expect(data.creditHours).toBe(4.0);

      const dbCredits = await db.getCourseCreditHours(userId);
      const found = dbCredits.find((c) => c.courseId === course2.courseID);
      expect(found?.creditHours).toBe(4.0);

      server.close();
    });

    it("GET /api/monte-carlo/course-credits queries UNCC course catalog credit mapping", async () => {
      const server = app.listen(0);
      const port = (server.address() as any).port;

      const response = await fetch(`http://localhost:${port}/api/monte-carlo/course-credits?department=ITCS&code=3160`, {
        method: "GET",
        headers: {
          "Authorization": `Bearer ${apiKey}`,
        },
      });

      expect(response.status).toBe(200);
      const data = (await response.json()) as any;
      expect(data.courseKey).toBe("ITCS-3160");
      expect(data.creditHours).toBe(3.0);
      expect(data.source).toBe("catalog");

      server.close();
    });
  });
});
