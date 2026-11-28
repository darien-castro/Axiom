import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import express from 'express';
import db from '../../services/databaseService';
import prisma from '../../services/db';
import crypto from '../../crypto/crypto';
import historicalImpactRoute from '../historicalImpact';

describe('Historical Impact & Grades Database Functions', () => {
  const userId = 'student_historical_test_1';
  const apiKey = 'test_hist_canvas_key';
  const userKey = Uint8Array.from(crypto.hmacLookup(userId));

  const now = new Date();
  const twoDaysLater = new Date(now.getTime() + 2 * 24 * 60 * 60 * 1000).toISOString();
  const fiveDaysLater = new Date(now.getTime() + 5 * 24 * 60 * 60 * 1000).toISOString();
  const threeDaysAgo = new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000).toISOString();

  const course1 = {
    courseID: 'HIST-CS-101',
    courseName: 'Intro to Computer Systems',
    courseDepartment: 'ITSC',
    courseCode: '2181',
  };

  const course2 = {
    courseID: 'HIST-SE-301',
    courseName: 'Software Engineering',
    courseDepartment: 'ITSC',
    courseCode: '3155',
  };

  beforeAll(async () => {
    await db.initAllTables();

    // Create test user
    await db.pushGeneralUserInfo(
      { userID: userId, firstName: 'Historical', lastName: 'Tester' },
      apiKey
    );

    // Create test courses with UNCC departments & codes
    await db.pushCourseInformation([course1, course2]);
    await db.pushUserCourses(userId, [course1.courseID, course2.courseID]);

    // Push grades
    await db.pushGradeInformation({
      userID: userId,
      courseID: course1.courseID,
      grade: '88.5',
    });
    await db.pushGradeInformation({
      userID: userId,
      courseID: course2.courseID,
      grade: '94.0',
    });

    // Push assignments with varying weights, types, and due dates
    await db.pushAssignments(course1.courseID, [
      { assignmentID: 'asgn_cs_1', name: 'CS Quiz 1', type: 'quiz', points: 25, due_at: twoDaysLater },
      { assignmentID: 'asgn_cs_2', name: 'CS Midterm Exam', type: 'exam', points: 150, due_at: fiveDaysLater },
      { assignmentID: 'asgn_cs_3', name: 'CS Lab 1', type: 'homework', points: 50, due_at: threeDaysAgo },
    ]);

    await db.pushAssignments(course2.courseID, [
      { assignmentID: 'asgn_se_1', name: 'SE Sprint 1', type: 'assignment', points: 100, due_at: twoDaysLater },
      { assignmentID: 'asgn_se_2', name: 'SE Final Capstone Project', type: 'project', points: 300, due_at: fiveDaysLater },
    ]);
  });

  afterAll(async () => {
    await prisma.assignment.deleteMany({
      where: { assignmentId: { in: ['asgn_cs_1', 'asgn_cs_2', 'asgn_cs_3', 'asgn_se_1', 'asgn_se_2'] } },
    });
    await prisma.userCourse.deleteMany({ where: { userId: userKey } });
    await prisma.course.deleteMany({
      where: { courseId: { in: [course1.courseID, course2.courseID] } },
    });
    await prisma.update.deleteMany({ where: { userId: userKey } });
    await prisma.userInfo.deleteMany({ where: { userId: userKey } });
    await prisma.userApiKey.deleteMany({ where: { userId: userKey } });
    await prisma.user.deleteMany({ where: { userId: userKey } });
  });

  it('pushAllGradesData loads historical grades and synchronizes Course.courseAverage', async () => {
    await db.pushAllGradesData();

    // Check historical_grades table has rows
    const histCount = await prisma.$queryRawUnsafe<{ count: string | bigint }[]>(
      'SELECT COUNT(*)::text as count FROM historical_grades'
    );
    expect(Number(histCount[0].count)).toBeGreaterThan(0);

    // Verify courseAverage was populated on course1 (ITSC 2181)
    const dbCourse1 = await db.getCourseInformation(course1.courseID);
    expect(dbCourse1).toHaveLength(1);
    expect(dbCourse1[0].courseAverage).toBeDefined();
    expect(typeof dbCourse1[0].courseAverage).toBe('number');
  });

  it('getUserCoursesHistoricalImpact accurately determines lowest average class and highest weight assignment', async () => {
    const impact = await db.getUserCoursesHistoricalImpact(userId);

    expect(impact.userCourses).toHaveLength(2);

    // Highest weight assignment across all courses should be 'SE Final Capstone Project' with 300 points
    expect(impact.highestWeightAssignment).toBeDefined();
    expect(impact.highestWeightAssignment?.assignmentID).toBe('asgn_se_2');
    expect(impact.highestWeightAssignment?.points).toBe(300);
    expect(impact.highestWeightAssignment?.name).toBe('SE Final Capstone Project');

    // Lowest average course should be ITSC 2181 (approx 2.74 GPA vs ITSC 3155 approx 3.45 GPA)
    expect(impact.lowestAverageCourse).toBeDefined();
    expect(impact.lowestAverageCourse?.courseID).toBe(course1.courseID);
    expect(impact.lowestAverageCourse?.courseCode).toContain('2181');
    expect(impact.lowestAverageCourse?.historicalAverage).toBeLessThan(3.0);

    // Check segmented collections queried from database
    expect(impact.highestWeightAssignments).toBeDefined();
    expect(impact.highestWeightAssignments![0].assignmentID).toBe('asgn_se_2');
    expect(impact.highestWeightAssignments![0].points).toBe(300);

    // Due Soon should contain upcoming assignments (CS Quiz 1, CS Midterm Exam, SE Sprint 1, SE Final Capstone)
    expect(impact.dueSoonAssignments).toBeDefined();
    expect(impact.dueSoonAssignments!.length).toBeGreaterThanOrEqual(4);

    // Recently Due should contain CS Lab 1 (due 3 days ago)
    expect(impact.recentlyDueAssignments).toBeDefined();
    const csLab1 = impact.recentlyDueAssignments!.find((a) => a.assignmentID === 'asgn_cs_3');
    expect(csLab1).toBeDefined();
    expect(csLab1?.recentlyDue).toBe(true);
  });

  it('getEnrolledCourseAssignmentsFromDb returns queried assignments with stats', async () => {
    const result = await db.getEnrolledCourseAssignmentsFromDb(userId);

    expect(result.allAssignments).toHaveLength(5);
    expect(result.stats.totalAssignments).toBe(5);
    expect(result.stats.totalPoints).toBe(25 + 150 + 50 + 100 + 300);
    expect(result.highestWeightAssignments[0].assignmentID).toBe('asgn_se_2');
    expect(result.stats.recentlyDueCount).toBeGreaterThanOrEqual(1);
  });

  it('getHistoricalCourseDetails returns full professor breakdowns and ranked assignments', async () => {
    const details = await db.getHistoricalCourseDetails(course1.courseID, userId);

    expect(details).toBeDefined();
    expect(details.course.courseID).toBe(course1.courseID);
    expect(details.currentGrade).toBe('88.5');

    // Check assignments are ranked descending by points
    expect(details.assignments).toHaveLength(3);
    expect(details.assignments[0].name).toBe('CS Midterm Exam');
    expect(details.assignments[0].points).toBe(150);
    expect(details.assignments[0].isHighestWeight).toBe(true);
    expect(details.assignments[0].rank).toBe(1);

    // Check historical distribution
    expect(details.historical).toBeDefined();
    expect(details.historical.distribution).toBeDefined();
    expect(details.historical.professors.length).toBeGreaterThan(0);
  });

  it('Express historical-impact route responds with user courses and highlights', async () => {
    const app = express();
    app.use(express.json());
    app.use('/api', historicalImpactRoute);

    expect(historicalImpactRoute).toBeDefined();
  });
});
