import { Router, type Request, type Response } from 'express';
import authenticateSession from '../middleware/auth';
import db from '../services/databaseService';
import { userRequestedCoursesRoute } from '../services/routeService';

const router = Router();

router.use(authenticateSession);

/**
 * GET /api/historical-impact
 * Returns historical impact data, ranking which assignment ranks highest currently (via weight)
 * and which class has the lowest average grade, specifically for the user's current courses.
 * Queries all assignments loaded in the database, including dueSoon and recentlyDue metrics.
 */
router.get('/historical-impact', async (req: Request, res: Response) => {
  const apiKey = req.apiKey || req.body?.apiKey;
  if (!apiKey || typeof apiKey !== 'string') {
    res.status(401).json({ error: 'Valid session cookie or API key required' });
    return;
  }

  try {
    const userID = (await db.getUserIDByApiKey(apiKey)) || apiKey;

    // Refresh courses & grades from Canvas if needed
    try {
      await userRequestedCoursesRoute(apiKey);
    } catch {
      // Fallback to existing db data if Canvas is unreachable
    }

    // Auto-sync Canvas assignments & quizzes if forced via query param
    // or if the user's enrolled courses have 0 assignments loaded in the database
    const forceSync = req.query.sync === 'true' || req.query.forceSync === 'true';
    if (forceSync) {
      try {
        await db.syncUserCanvasAssignments(apiKey, userID);
      } catch (err) {
        console.warn('Canvas assignments sync warning in historical-impact route:', err);
      }
    } else {
      const userCourses = await db.getUserCourses(userID);
      let totalLoadedInDb = 0;
      for (const c of userCourses) {
        const asgns = await db.getAssignments(c.courseID);
        totalLoadedInDb += asgns.length;
      }
      if (totalLoadedInDb === 0 && userCourses.length > 0) {
        try {
          await db.syncUserCanvasAssignments(apiKey, userID);
        } catch (err) {
          console.warn('Auto-sync Canvas assignments/quizzes warning:', err);
        }
      }
    }

    const impactData = await db.getUserCoursesHistoricalImpact(userID);

    let userInfo = null;
    try {
      userInfo = await db.getUserInfo(userID);
    } catch {
      // User info might not exist yet
    }

    res.json({
      user: {
        userID,
        firstName: userInfo?.firstName || '',
        lastName: userInfo?.lastName || '',
      },
      ...impactData,
    });
  } catch (error) {
    console.error('Error fetching historical impact summary:', error);
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Failed to retrieve historical impact data',
    });
  }
});

/**
 * GET /api/historical-impact/assignments
 * Directly queries the database for all loaded assignments and quizzes across
 * the user's enrolled courses, segmented into highestWeight, dueSoon, and recentlyDue.
 */
router.get('/historical-impact/assignments', async (req: Request, res: Response) => {
  const apiKey = req.apiKey || req.body?.apiKey;
  if (!apiKey || typeof apiKey !== 'string') {
    res.status(401).json({ error: 'Valid session cookie or API key required' });
    return;
  }

  try {
    const userID = (await db.getUserIDByApiKey(apiKey)) || apiKey;
    const assignmentsResult = await db.getEnrolledCourseAssignmentsFromDb(userID);
    res.json(assignmentsResult);
  } catch (error) {
    console.error('Error fetching enrolled course assignments:', error);
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Failed to query assignments from database',
    });
  }
});

/**
 * POST /api/historical-impact/sync-canvas
 * Explicitly pulls all assignments and quizzes from Canvas via canvasClient,
 * stores them adequately in the database, and returns the queried results.
 */
router.post('/historical-impact/sync-canvas', async (req: Request, res: Response) => {
  const apiKey = req.apiKey || req.body?.apiKey;
  if (!apiKey || typeof apiKey !== 'string') {
    res.status(401).json({ error: 'Valid session cookie or API key required' });
    return;
  }

  try {
    const userID = (await db.getUserIDByApiKey(apiKey)) || apiKey;
    const syncResult = await db.syncUserCanvasAssignments(apiKey, userID);
    const impactData = await db.getUserCoursesHistoricalImpact(userID);

    res.json({
      message: 'Canvas assignments and quizzes successfully loaded into database',
      syncResult,
      ...impactData,
    });
  } catch (error) {
    console.error('Error syncing Canvas assignments to database:', error);
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Failed to sync assignments and quizzes from Canvas',
    });
  }
});

/**
 * GET /api/historical-impact/course/:courseID
 * Returns detailed historical grade distribution, professor breakdown,
 * and ranked assignments by weight for a single course.
 */
router.get('/historical-impact/course/:courseID', async (req: Request, res: Response) => {
  const apiKey = req.apiKey || req.body?.apiKey;
  const rawCourseID = req.params.courseID;
  const courseID = Array.isArray(rawCourseID) ? rawCourseID[0] : rawCourseID;

  if (!courseID) {
    res.status(400).json({ error: 'courseID is required' });
    return;
  }

  try {
    const userID = apiKey ? (await db.getUserIDByApiKey(apiKey)) || apiKey : undefined;
    const details = await db.getHistoricalCourseDetails(courseID, userID);

    if (!details) {
      res.status(404).json({ error: `Course with ID ${courseID} not found` });
      return;
    }

    res.json(details);
  } catch (error) {
    console.error(`Error fetching historical details for course ${courseID}:`, error);
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Failed to retrieve course historical details',
    });
  }
});

/**
 * POST /api/historical-impact/sync
 * Forces re-import and recalculation from grades.json.
 */
router.post('/historical-impact/sync', async (_req: Request, res: Response) => {
  try {
    await db.pushAllGradesData(true);
    res.json({ success: true, message: 'Historical grades data re-synchronized successfully' });
  } catch (error) {
    console.error('Error syncing historical grades:', error);
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Failed to synchronize historical grades data',
    });
  }
});

export default router;
