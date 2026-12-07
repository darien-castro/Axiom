# Routes API Reference

All backend routes are mounted under the `/api` prefix on port `5000`.

---

## Route Catalog

### `GET /healthz`
- **Description**: Lightweight health probe.
- **Response**: `200 OK`
  ```json
  { "ok": true, "status": "healthy" }
  ```

---

### `POST /api/verify`
- **Description**: Validates a Canvas API key against Canvas LMS, registers the student in PostgreSQL, and caches user details.
- **Request Body**:
  ```json
  { "apiKey": "canvas_bearer_token" }
  ```
- **Responses**:
  - `200 OK`: Valid token (`true`).
  - `400 Bad Request`: Missing or non-string API key.
  - `401 Unauthorized`: Invalid Canvas token (`false`).

---

### `POST /api/courses`
- **Description**: Retrieves all courses enrolled by the authenticated student.
- **Request Body**:
  ```json
  { "apiKey": "canvas_bearer_token" }
  ```
- **Response**: `200 OK` array of `CleanCourse` objects.

---

### `POST /api/course`
- **Description**: Retrieves details for an individual course by ID.
- **Request Body**:
  ```json
  { "apiKey": "canvas_bearer_token", "courseID": "265289" }
  ```

---

### `POST /api/assignments`
- **Description**: Retrieves the complete list of assignments for a course.
- **Request Body**:
  ```json
  { "apiKey": "canvas_bearer_token", "courseID": "265289" }
  ```

---

### `GET /api/courses/:courseID/assignments/availability`
- **Description**: Retrieves the student's effective assignment availability dates for a course, including any extensions. Dates Canvas leaves unset are `null`.
- **Authentication**: Signed-in session cookie (`credentials: "include"` in the web app) or `X-API-Key` header.
- **Response**: `200 OK`
  ```json
  {
    "assignments": [
      {
        "assignmentId": "101",
        "assignmentName": "Lab report",
        "availableFrom": "2026-11-19T15:00:00Z",
        "dueAt": "2026-11-20T23:00:00Z",
        "availableUntil": "2026-11-23T23:00:00Z",
        "lockedForUser": false,
        "outstanding": true,
        "estimatedMinutes": 75,
        "reportCount": 3
      }
    ]
  }
  ```
  `lockedForUser` is `null` if Canvas omits the lock status. `outstanding` uses the current student's Canvas submission state. The time estimate is the median of saved reports and is `null` when none exist.
- **Responses**:
  - `401 Unauthorized`: Missing or invalid authentication.
  - `403 Forbidden`: Canvas denies access to the course.
  - `404 Not Found`: Canvas cannot find the course.
  - `502 Bad Gateway`: The Canvas request fails.

---

### Course workload

- `GET /api/workload/courses` returns active Canvas courses and grades, alongside the signed-in student’s saved credit hours and `hidden` flag for each course.
- `PUT /api/workload/courses/:courseID/visibility` accepts `{"hidden": true}` to hide the course or `{"hidden": false}` to show it. This preference applies to the workload map.
- `PUT /api/workload/courses/:courseID/credits` accepts `{"creditHours": 3}` and saves that student's credit hours for the course.
- `PUT /api/workload/courses/:courseID/assignments/:assignmentID/time` accepts `{"minutes": 75}`. Saving again replaces the student's previous report and returns the updated estimate and report count.

---

### `GET /api/historical-impact`
- **Description**: Returns UNCC historical grade distribution data, course averages, and assignment weight hierarchy for the authenticated student's enrolled courses.
- **Authentication**: Signed-in session cookie or `X-API-Key` header.
- **Response**: `200 OK`
  ```json
  {
    "user": { "userID": "...", "firstName": "...", "lastName": "..." },
    "userCourses": [
      {
        "courseID": "264020",
        "courseName": "Intro to Computer Systems",
        "courseCode": "2181",
        "courseDepartment": "ITSC",
        "courseAverage": 2.74,
        "courseAveragePercent": 68.5,
        "historicalTotalStudents": 4450,
        "historicalDistribution": { "A": 1120, "B": 1450, "C": 840, "D": 410, "F": 300, "W": 330 },
        "highestWeightAssignment": { "assignmentID": "3015187", "name": "Checkpoint 3", "points": 120 }
      }
    ],
    "lowestAverageCourse": {
      "courseID": "264020",
      "courseName": "Intro to Computer Systems",
      "courseCode": "ITSC 2181",
      "historicalAverage": 2.74,
      "historicalAveragePercent": 68.5,
      "currentGrade": "88.2%"
    },
    "highestWeightAssignment": {
      "assignmentID": "2932864",
      "name": "Final Group Presentation",
      "points": 150,
      "type": "points",
      "courseID": "268763",
      "courseName": "Computing Professionals II",
      "courseCode": "ITSC 2600"
    }
  }
  ```

---

### `GET /api/historical-impact/course/:courseID`
- **Description**: Returns detailed historical grade distribution, professor breakdown with past student counts and GPA averages, and complete assignment rankings by weight for a single course.
- **Authentication**: Signed-in session cookie or `X-API-Key` header.

---

### `GET /api/historical-impact/assignments`
- **Description**: Queries the database for all loaded assignments and quizzes across enrolled courses, returning segmented lists for `highestWeightAssignments`, `dueSoonAssignments`, `recentlyDueAssignments`, and `allAssignments`.
- **Authentication**: Signed-in session cookie or `X-API-Key` header.
- **Response**: `200 OK`
  ```json
  {
    "allAssignments": [ ... ],
    "highestWeightAssignments": [ ... ],
    "dueSoonAssignments": [ ... ],
    "recentlyDueAssignments": [ ... ],
    "stats": {
      "totalAssignments": 24,
      "totalPoints": 1420,
      "upcomingCount": 5,
      "recentlyDueCount": 3
    }
  }
  ```

---

### `POST /api/historical-impact/sync-canvas`
- **Description**: Explicitly pulls all assignments and quizzes from Canvas via `canvasClient`, stores them into the database with `due_at` timestamps and points, and returns the updated queried assignment rankings.
- **Authentication**: Signed-in session cookie or `X-API-Key` header.
- **Response**: `200 OK`
  ```json
  {
    "message": "Canvas assignments and quizzes successfully loaded into database",
    "syncResult": {
      "coursesCount": 4,
      "assignmentsCount": 32,
      "quizzesCount": 6
    }
  }
  ```

---

### `POST /api/submissions`
- **Description**: Retrieves student assignment submissions and scores for a course.
- **Request Body**:
  ```json
  { "apiKey": "canvas_bearer_token", "courseID": "265289" }
  ```

---

### `POST /api/me`
- **Description**: Returns the student's personal profile (name, ID).
- **Request Body**:
  ```json
  { "apiKey": "canvas_bearer_token" }
  ```

---

### `POST /api/dashboard`
- **Description**: Unified aggregation endpoint returning user profile, enrolled courses, and grade info in one response.
- **Request Body**:
  ```json
  { "apiKey": "canvas_bearer_token" }
  ```
- **Response**: `200 OK`
  ```json
  {
    "firstname": "John",
    "lastname": "Doe",
    "courses": [ ... ],
    "gradeinfo": [ ... ]
  }
  ```

---

## Monte Carlo & Grade Weighting Endpoints

### `GET /api/monte-carlo`
- **Description**: Returns enrolled student courses, completed vs. remaining coursework weights, historical grade distribution parameters, resolved credit hours (via catalog/scraping/user preferences), and an initial baseline Monte Carlo simulation (5,000 iterations).
- **Headers**: Session cookie or \`Authorization: Bearer <api_key>\` or \`x-api-key\`
- **Response**: \`200 OK\`
  \`\`\`json
  {
    "user": { "userID": "...", "firstName": "John", "lastName": "Doe" },
    "courses": [
      {
        "courseID": "265289",
        "courseName": "Database Design and Implementation",
        "courseCode": "3160",
        "courseDepartment": "ITCS",
        "creditHours": 3.0,
        "creditSource": "catalog",
        "currentScore": 92.4,
        "completedWeight": 0.55,
        "remainingWeight": 0.45,
        "historicalAverageGpa": 2.92,
        "assignments": [ ... ]
      }
    ],
    "simulation": {
      "summary": {
        "expectedGpa": 3.42,
        "medianGpa": 3.45,
        "stdDevGpa": 0.18,
        "minGpa": 2.80,
        "maxGpa": 3.90,
        "confidenceInterval80": [3.20, 3.65],
        "confidenceInterval95": [3.05, 3.80],
        "totalCredits": 15.0,
        "completedWorkloadPercent": 52.0
      },
      "probabilities": {
        "p40": 0.05,
        "p38": 0.22,
        "p35": 0.68,
        "p30": 0.94,
        "p25": 0.99,
        "p20": 1.00,
        "pTarget": 0.68
      },
      "histogram": [ ... ],
      "courses": [ ... ],
      "assignmentLeverage": [ ... ]
    }
  }
  \`\`\`

---

### `POST /api/monte-carlo/simulate`
- **Description**: Executes a customized Monte Carlo simulation based on client-provided parameters (iterations, scenario bias, target GPA goal, and course overrides).
- **Request Body**:
  \`\`\`json
  {
    "iterations": 5000,
    "scenario": "optimistic",
    "effortOffset": 6.0,
    "targetGpa": 3.5,
    "courseOverrides": {
      "265289": { "creditHours": 3.0, "currentScore": 94.0, "effortOffset": 5.0 }
    }
  }
  \`\`\`
- **Response**: \`200 OK\` (Returns full \`SimulationResults\` object with histogram, percentiles, per-course letter grade probabilities, and assignment leverage).

---

### `PUT /api/monte-carlo/credits`
- **Description**: Updates and saves credit hours for a student's course in the database.
- **Request Body**:
  \`\`\`json
  {
    "courseID": "265289",
    "creditHours": 4.0
  }
  \`\`\`
- **Response**: \`200 OK\`
  \`\`\`json
  { "success": true, "courseID": "265289", "creditHours": 4.0 }
  \`\`\`

---

### `GET /api/monte-carlo/course-credits`
- **Description**: Queries or scrapes UNC Charlotte academic catalog for a course's official credit hours.
- **Query Parameters**: \`?department=ITCS&code=3160\` or \`?courseKey=ITCS-3160\`
- **Response**: \`200 OK\`
  \`\`\`json
  {
    "courseKey": "ITCS-3160",
    "department": "ITCS",
    "code": "3160",
    "creditHours": 3.0,
    "source": "catalog"
  }
  \`\`\`
