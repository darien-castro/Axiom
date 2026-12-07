import { Router, type Request, type Response } from "express";
import authenticateSession from "../middleware/auth";
import db from "../services/databaseService";
import { userRequestedCoursesRoute } from "../services/routeService";
import monteCarloService, { type SimulationOptions, type CourseData, type GradingScale } from "../services/monteCarloService";
import { resolveCourseCredits, normalizeCourseKey } from "../services/courseCreditService";

const router = Router();

router.use(authenticateSession);

function isValidScenario(val: unknown): val is "baseline" | "pessimistic" | "optimistic" | "custom" {
  return val === "baseline" || val === "pessimistic" || val === "optimistic" || val === "custom";
}

function mergeCourseOverrides(
  profilePrefs?: Record<string, { professorName?: string; creditHours?: number; effortOffset?: number }>,
  requestOverrides?: SimulationOptions["courseOverrides"],
): SimulationOptions["courseOverrides"] {
  const merged: NonNullable<SimulationOptions["courseOverrides"]> = {};
  if (profilePrefs) {
    for (const [cid, pref] of Object.entries(profilePrefs)) {
      merged[cid] = {
        ...(pref.professorName ? { professorName: pref.professorName } : {}),
        ...(typeof pref.creditHours === "number" && pref.creditHours > 0 ? { creditHours: pref.creditHours } : {}),
        ...(typeof pref.effortOffset === "number" ? { effortOffset: pref.effortOffset } : {}),
      };
    }
  }
  if (requestOverrides) {
    for (const [cid, ov] of Object.entries(requestOverrides)) {
      merged[cid] = {
        ...(merged[cid] || {}),
        ...ov,
      };
    }
  }
  return Object.keys(merged).length > 0 ? merged : undefined;
}

/**
 * GET /api/monte-carlo
 * Retrieves the current student's course data, assignments, UNCC historical grade distributions,
 * resolved credit hours, saved personalization profile, and returns a baseline simulation.
 */
router.get("/monte-carlo", async (req: Request, res: Response) => {
  const apiKey = req.apiKey || req.body?.apiKey;
  if (!apiKey || typeof apiKey !== "string") {
    res.status(401).json({ error: "Valid session cookie or API key required" });
    return;
  }

  try {
    const userID = (await db.getUserIDByApiKey(apiKey)) || apiKey;
    const forceSync = req.query.sync === "true";

    // Refresh courses from Canvas if possible
    try {
      await userRequestedCoursesRoute(apiKey);
    } catch {
      // Continue with database data if Canvas is not reachable
    }

    // Auto-sync Canvas assignments AND submissions if either is missing or ?sync=true
    const userCourses = await db.getUserCourses(userID);
    let totalLoadedInDb = 0;
    let totalSubmissionsInDb = 0;

    if (userCourses.length > 0) {
      const counts = await Promise.all(
        userCourses.map(async (c) => {
          const [asgns, subs] = await Promise.all([
            db.getAssignments(c.courseID),
            db.getSubmissions(c.courseID, userID),
          ]);
          return { asgns: asgns.length, subs: subs.length };
        })
      );
      for (const ct of counts) {
        totalLoadedInDb += ct.asgns;
        totalSubmissionsInDb += ct.subs;
      }

      if (forceSync || totalLoadedInDb === 0 || totalSubmissionsInDb === 0) {
        try {
          await db.syncUserCanvasAssignments(apiKey, userID);
          monteCarloService.invalidateUserCache(userID);
        } catch (err) {
          console.warn("Canvas auto-sync warning in monte-carlo route:", err);
        }
      }
    }

    const [profile, context] = await Promise.all([
      db.getUserAcademicProfile(userID),
      userCourses.length > 0
        ? monteCarloService.getStudentAcademicContext(userID)
        : Promise.resolve({
            courses: [] as CourseData[],
            pastCourses: [] as CourseData[],
            detectedPriorGpa: null,
            detectedPriorCredits: null,
          }),
    ]);

    let courses = context.courses;
    if (courses.length === 0) {
      courses = monteCarloService.getMockCourseData();
    }

    const priorGpaQuery = req.query.priorCumulativeGpa ? Number(req.query.priorCumulativeGpa) : null;
    const priorCreditsQuery = req.query.priorCredits ? Number(req.query.priorCredits) : null;

    const effectivePriorGpa =
      priorGpaQuery !== null && !isNaN(priorGpaQuery)
        ? priorGpaQuery
        : profile?.priorCumulativeGpa ?? context.detectedPriorGpa ?? null;

    const effectivePriorCredits =
      priorCreditsQuery !== null && !isNaN(priorCreditsQuery)
        ? priorCreditsQuery
        : profile?.priorCredits ?? context.detectedPriorCredits ?? null;

    const initialScenario = isValidScenario(profile?.preferredScenario) ? profile!.preferredScenario : "baseline";
    const initialGradingScale: GradingScale = profile?.gradingScale === "plus_minus" ? "plus_minus" : "uncc";
    const initialCourseOverrides = mergeCourseOverrides(profile?.coursePreferences, undefined);

    const baselineResults = monteCarloService.runSimulation(courses, {
      iterations: 5000,
      scenario: initialScenario,
      targetGpa: profile?.targetGpa ?? 3.5,
      priorCumulativeGpa: effectivePriorGpa,
      priorCredits: effectivePriorCredits,
      historicalPriorWeight: profile?.historicalPriorWeight ?? null,
      gradingScale: initialGradingScale,
      courseOverrides: initialCourseOverrides,
    });

    baselineResults.summary.detectedPriorGpa = context.detectedPriorGpa;
    baselineResults.summary.detectedPriorCredits = context.detectedPriorCredits;

    let userInfo = null;
    try {
      userInfo = await db.getUserInfo(userID);
    } catch {
      // User info might not exist yet
    }

    res.json({
      user: {
        userID,
        firstName: userInfo?.firstName || "Student",
        lastName: userInfo?.lastName || "",
      },
      courses,
      simulation: baselineResults,
      profile,
      detectedPrior: {
        gpa: context.detectedPriorGpa,
        credits: context.detectedPriorCredits,
      },
    });
  } catch (error) {
    console.error("Error fetching Monte Carlo data:", error);
    res.status(500).json({
      error: error instanceof Error ? error.message : "Failed to load Monte Carlo simulator data",
    });
  }
});

/**
 * POST /api/monte-carlo/simulate
 * Runs a customized Monte Carlo simulation with client-provided parameters and saved profile defaults.
 */
router.post("/monte-carlo/simulate", async (req: Request, res: Response) => {
  const apiKey = req.apiKey || req.body?.apiKey;
  if (!apiKey || typeof apiKey !== "string") {
    res.status(401).json({ error: "Valid session cookie or API key required" });
    return;
  }

  try {
    const userID = (await db.getUserIDByApiKey(apiKey)) || apiKey;
    const body = req.body || {};

    const userCourses = await db.getUserCourses(userID);
    const [profile, context] = await Promise.all([
      db.getUserAcademicProfile(userID),
      userCourses.length > 0
        ? monteCarloService.getStudentAcademicContext(userID)
        : Promise.resolve({
            courses: [] as CourseData[],
            pastCourses: [] as CourseData[],
            detectedPriorGpa: null,
            detectedPriorCredits: null,
          }),
    ]);

    let courses = context.courses;
    if (courses.length === 0) {
      courses = monteCarloService.getMockCourseData();
    }

    const resolvedPriorGpa =
      body.priorCumulativeGpa === null
        ? null
        : typeof body.priorCumulativeGpa === "number"
        ? body.priorCumulativeGpa
        : profile?.priorCumulativeGpa ?? context.detectedPriorGpa ?? undefined;

    const resolvedPriorCredits =
      body.priorCredits === null
        ? null
        : typeof body.priorCredits === "number"
        ? body.priorCredits
        : profile?.priorCredits ?? context.detectedPriorCredits ?? undefined;

    const options: SimulationOptions = {
      iterations: typeof body.iterations === "number" ? body.iterations : 5000,
      scenario: isValidScenario(body.scenario)
        ? body.scenario
        : isValidScenario(profile?.preferredScenario)
        ? profile!.preferredScenario
        : "baseline",
      effortOffset: typeof body.effortOffset === "number" ? body.effortOffset : 0,
      targetGpa: typeof body.targetGpa === "number" ? body.targetGpa : (profile?.targetGpa ?? 3.5),
      priorCumulativeGpa: resolvedPriorGpa,
      priorCredits: resolvedPriorCredits,
      historicalPriorWeight:
        body.historicalPriorWeight === null
          ? null
          : typeof body.historicalPriorWeight === "number"
          ? body.historicalPriorWeight
          : (profile?.historicalPriorWeight ?? null),
      gradingScale:
        body.gradingScale === "plus_minus" || body.gradingScale === "uncc"
          ? body.gradingScale
          : (profile?.gradingScale ?? "uncc"),
      courseOverrides: mergeCourseOverrides(profile?.coursePreferences, body.courseOverrides),
    };

    const simulationResults = monteCarloService.runSimulation(courses, options);
    simulationResults.summary.detectedPriorGpa = context.detectedPriorGpa;
    simulationResults.summary.detectedPriorCredits = context.detectedPriorCredits;

    res.json(simulationResults);
  } catch (error) {
    console.error("Error running Monte Carlo simulation:", error);
    res.status(500).json({
      error: error instanceof Error ? error.message : "Failed to execute simulation",
    });
  }
});

/**
 * PUT /api/monte-carlo/profile
 * Persists user academic personalization profile (prior GPA/credits, target GPA, prior weight, grading scale, professor/course preferences).
 */
router.put("/monte-carlo/profile", async (req: Request, res: Response) => {
  const apiKey = req.apiKey || req.body?.apiKey;
  if (!apiKey || typeof apiKey !== "string") {
    res.status(401).json({ error: "Valid session cookie or API key required" });
    return;
  }

  try {
    const userID = (await db.getUserIDByApiKey(apiKey)) || apiKey;
    const body = req.body || {};

    const saved = await db.saveUserAcademicProfile(userID, {
      ...(body.priorCumulativeGpa !== undefined ? { priorCumulativeGpa: body.priorCumulativeGpa } : {}),
      ...(body.priorCredits !== undefined ? { priorCredits: body.priorCredits } : {}),
      ...(body.targetGpa !== undefined ? { targetGpa: body.targetGpa } : {}),
      ...(body.preferredScenario !== undefined ? { preferredScenario: body.preferredScenario } : {}),
      ...(body.historicalPriorWeight !== undefined ? { historicalPriorWeight: body.historicalPriorWeight } : {}),
      ...(body.gradingScale === "plus_minus" || body.gradingScale === "uncc"
        ? { gradingScale: body.gradingScale }
        : {}),
      ...(body.coursePreferences && typeof body.coursePreferences === "object"
        ? { coursePreferences: body.coursePreferences }
        : {}),
    });

    // Also sync any explicit creditHours in coursePreferences to course_credit_hours
    if (body.coursePreferences && typeof body.coursePreferences === "object") {
      await Promise.all(
        Object.entries(body.coursePreferences as Record<string, any>)
          .filter(([, pref]) => typeof pref?.creditHours === "number" && pref.creditHours > 0)
          .map(([courseID, pref]) => db.saveCourseCreditHours(userID, String(courseID), Number(pref.creditHours)))
      );
    }

    monteCarloService.invalidateUserCache(userID);
    res.json({ success: true, profile: saved });
  } catch (error) {
    console.error("Error saving Monte Carlo academic profile:", error);
    res.status(500).json({
      error: error instanceof Error ? error.message : "Failed to save academic profile",
    });
  }
});

/**
 * PUT /api/monte-carlo/credits
 * Persists updated credit hours for a course to the database.
 */
router.put("/monte-carlo/credits", async (req: Request, res: Response) => {
  const apiKey = req.apiKey || req.body?.apiKey;
  if (!apiKey || typeof apiKey !== "string") {
    res.status(401).json({ error: "Valid session cookie or API key required" });
    return;
  }

  const { courseID, creditHours } = req.body || {};
  if (!courseID || typeof creditHours !== "number" || creditHours <= 0) {
    res.status(400).json({ error: "courseID and a positive creditHours number are required" });
    return;
  }

  try {
    const userID = (await db.getUserIDByApiKey(apiKey)) || apiKey;
    await db.saveCourseCreditHours(userID, String(courseID), creditHours);
    monteCarloService.invalidateUserCache(userID);
    res.json({ success: true, courseID: String(courseID), creditHours });
  } catch (error) {
    console.error("Error saving course credit hours:", error);
    res.status(500).json({
      error: error instanceof Error ? error.message : "Failed to save credit hours",
    });
  }
});

/**
 * GET /api/monte-carlo/course-credits
 * Resolves / scrapes credit hours for a given UNCC course from the academic catalog.
 * Query params: ?department=ITCS&code=3160 or ?courseKey=ITCS-3160
 */
router.get("/monte-carlo/course-credits", async (req: Request, res: Response) => {
  const department = (req.query.department as string) || "";
  const code = (req.query.code as string) || "";
  const courseKey = (req.query.courseKey as string) || "";

  let dept = department.trim();
  let cd = code.trim();

  if (!dept && !cd && courseKey) {
    const parts = courseKey.split(/[- ]/);
    if (parts.length >= 2) {
      dept = parts[0];
      cd = parts[1];
    }
  }

  if (!dept && !cd) {
    res.status(400).json({ error: "Specify department and code (e.g. ITCS 3160) or courseKey" });
    return;
  }

  try {
    const resolved = await resolveCourseCredits(null, "query", dept, cd);
    res.json({
      courseKey: normalizeCourseKey(dept, cd),
      department: dept.toUpperCase(),
      code: cd.toUpperCase(),
      creditHours: resolved.creditHours,
      source: resolved.source,
    });
  } catch (error) {
    console.error("Error querying UNCC course credits:", error);
    res.status(500).json({
      error: error instanceof Error ? error.message : "Failed to query course credits",
    });
  }
});

export default router;
