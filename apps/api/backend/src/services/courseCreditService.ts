import https from "node:https";
import http from "node:http";
import db from "./databaseService";

const SCRAPE_CACHE_TTL_MS = 10 * 60 * 1000;
const scrapeCache = new Map<string, { value: number | null; expiresAt: number }>();

/**
 * Standard UNCC course catalog credit hour mappings for common subjects and courses.
 * UNCC undergraduate lecture courses are predominantly 3.0 credit hours,
 * laboratories are 1.0 credit hour, and intensive introductory science/engineering
 * or foreign language sequences are 4.0 credit hours.
 */
export const UNCC_CATALOG_KNOWN_CREDITS: Record<string, number> = {
  // Computer Science & Informatics (CCI)
  "ITCS-1212": 4.0, // Intro to Computer Science I (includes lab)
  "ITCS-1213": 4.0, // Intro to Computer Science II (includes lab)
  "ITCS-1600": 3.0, // Computing Professionals
  "ITCS-2175": 3.0, // Logic and Algorithms
  "ITCS-2214": 3.0, // Data Structures and Algorithms
  "ITCS-3112": 3.0, // Design and Implementation of Object-Oriented Systems
  "ITCS-3145": 3.0, // Parallel and Distributed Computing
  "ITCS-3146": 3.0, // Intro to Operating Systems and Networking
  "ITCS-3153": 3.0, // Software Engineering
  "ITCS-3160": 3.0, // Database Design and Implementation
  "ITCS-3166": 3.0, // Computer Networks
  "ITCS-3181": 3.0, // Computer Architecture
  "ITCS-3688": 3.0, // Computers and Their Impact on Society
  "ITCS-4102": 3.0, // Programming Languages
  "ITCS-4152": 3.0, // Computer Vision
  "ITCS-4155": 3.0, // Software Development Projects
  "ITCS-4230": 3.0, // Game Design & Development
  "ITCS-4231": 3.0, // Advanced Game Development
  "ITCS-4990": 3.0, // Senior Project

  "ITSC-1212": 4.0,
  "ITSC-1213": 4.0,
  "ITSC-2175": 3.0,
  "ITSC-2181": 3.0, // Intro to Computer Systems
  "ITSC-2214": 3.0,
  "ITSC-3146": 3.0,
  "ITSC-3155": 3.0, // Software Development
  "ITSC-3181": 3.0,

  "ITIS-3130": 3.0, // Human-Centered Design
  "ITIS-3200": 3.0, // Intro to Info Security
  "ITIS-3300": 3.0, // Software System Design
  "ITIS-3310": 3.0, // Software Architecture

  // Mathematics & Statistics
  "MATH-1100": 3.0, // College Algebra
  "MATH-1103": 3.0, // Precalculus
  "MATH-1120": 3.0, // Calculus
  "MATH-1241": 3.0, // Calculus I
  "MATH-1242": 3.0, // Calculus II
  "MATH-2164": 3.0, // Matrices and Linear Algebra
  "MATH-2171": 4.0, // Differential Equations
  "MATH-2241": 3.0, // Calculus III
  "MATH-2242": 3.0, // Calculus IV
  "STAT-1220": 3.0, // Elements of Statistics I
  "STAT-1221": 3.0, // Elements of Statistics II
  "STAT-1222": 3.0, // Intro to Statistics
  "STAT-2122": 3.0, // Intro to Statistics with Applications
  "STAT-3110": 3.0, // Applied Regression

  // Physics & Chemistry
  "PHYS-1101": 3.0, // Physics for Science & Engineering I
  "PHYS-1101L": 1.0, // Physics Lab I
  "PHYS-1102": 3.0, // Physics for Science & Engineering II
  "PHYS-1102L": 1.0, // Physics Lab II
  "PHYS-2101": 3.0, // Physics for Science & Engineering I
  "PHYS-2101L": 1.0, // Physics Lab I
  "PHYS-2102": 3.0, // Physics for Science & Engineering II
  "PHYS-2102L": 1.0, // Physics Lab II
  "CHEM-1251": 3.0, // General Chemistry I
  "CHEM-1251L": 1.0, // General Chemistry Lab I
  "CHEM-1252": 3.0, // General Chemistry II
  "CHEM-1252L": 1.0, // General Chemistry Lab II
  "BIOL-1110": 3.0, // Principles of Biology I
  "BIOL-1110L": 1.0, // Principles of Biology Lab I
  "BIOL-2120": 3.0, // General Biology I
  "BIOL-2120L": 1.0, // General Biology Lab I

  // English & Communication
  "ENGL-1101": 3.0, // Writing and Inquiry in Academic Contexts I
  "ENGL-1102": 3.0, // Writing and Inquiry in Academic Contexts II
  "ENGL-1103": 3.0, // Accelerated Writing and Inquiry
  "ENGL-2116": 3.0, // Technical Communication
  "COMM-1101": 3.0, // Public Speaking
  "COMM-2100": 3.0, // Intro to Communication Theory
  "WRDS-1103": 3.0, // Writing and Rhetoric
  "WRDS-1104": 3.0,
  "WRDS-3102": 3.0,
  "WRDS-3211": 3.0,

  // Business & Economics
  "ECON-2101": 3.0, // Principles of Macroeconomics
  "ECON-2102": 3.0, // Principles of Microeconomics
  "ACCT-2121": 3.0, // Principles of Accounting I
  "ACCT-2122": 3.0, // Principles of Accounting II
  "MGMT-3140": 3.0, // Management and Organizational Behavior
  "MKTG-3110": 3.0, // Marketing Concepts
  "FINN-3120": 3.0, // Financial Management

  // Engineering
  "ENGR-1201": 2.0, // Intro to Engineering I
  "ENGR-1202": 2.0, // Intro to Engineering II
  "ECGR-2101": 3.0, // Circuit Analysis I
  "ECGR-2155": 3.0, // Instrumentation and Networks Lab
  "MEGR-2141": 3.0, // Engineering Mechanics I (Statics)
};

/**
 * Clean and standardize department and course code into "DEPT-CODE"
 */
export function normalizeCourseKey(department?: string | null, code?: string | null): string {
  const dept = (department || "").trim().toUpperCase();
  const rawCode = (code || "").trim().toUpperCase();
  if (dept && rawCode) {
    return dept + "-" + rawCode;
  }
  if (rawCode.includes("-")) return rawCode;
  if (rawCode.includes(" ")) {
    const parts = rawCode.split(/\s+/);
    if (parts.length >= 2) return parts[0] + "-" + parts[1];
  }
  return rawCode;
}

/**
 * Heuristically determine credit hours based on course code pattern.
 * E.g., labs ending with "L" are 1 credit hour;
 * standard lecture courses are 3 credit hours.
 */
export function inferDefaultCredits(courseKey: string): number {
  const normalized = courseKey.toUpperCase().trim();

  // If known in catalog dictionary
  if (UNCC_CATALOG_KNOWN_CREDITS[normalized]) {
    return UNCC_CATALOG_KNOWN_CREDITS[normalized];
  }

  // Check if course ends with "L" (e.g. PHYS-2101L, CHEM-1251L) -> 1 credit
  if (/[0-9]+L$/i.test(normalized) || normalized.endsWith("-L") || normalized.includes(" LAB")) {
    return 1.0;
  }

  // Check if course is known 4-credit intro sequence (e.g. 1212, 1213 in computer science)
  if (/(ITCS|ITSC)-121[23]/i.test(normalized)) {
    return 4.0;
  }

  // Check if course is a 1-credit or 2-credit intro seminar (e.g., ENGR 1201)
  if (/ENGR-120[12]/i.test(normalized)) {
    return 2.0;
  }

  // Standard undergraduate course default at UNC Charlotte
  return 3.0;
}

/**
 * Scrapes or queries UNCC catalog or course search for credit hours.
 * Bounded by a 2.5 second timeout and cached in memory so it never blocks repeated requests.
 */
export async function scrapeUnccCourseCredits(department: string, code: string): Promise<number | null> {
  const dept = department.trim().toUpperCase();
  const num = code.trim().toUpperCase().replace(/[^0-9A-Z]/g, "");
  if (!dept || !num) return null;

  const cacheKey = `${dept}-${num}`;
  const cached = scrapeCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const url = "https://catalog.charlotte.edu/search_advanced.php?cur_cat_oid=42&search_database=Search&search_db=Search&cpage=1&ecpage=1&ppage=1&spage=1&tpage=1&location=3&filter%5Bkeyword%5D=" + encodeURIComponent(dept + " " + num);

  let foundCredits: number | null = null;
  try {
    const html = await new Promise<string>((resolve, reject) => {
      const client = url.startsWith("https") ? https : http;
      const req = client.get(url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Axiom/1.0",
          "Accept": "text/html,application/xhtml+xml",
        },
        timeout: 2500,
      }, (res) => {
        let data = "";
        res.on("data", (chunk) => { data += chunk; });
        res.on("end", () => resolve(data));
      });
      req.on("error", reject);
      req.on("timeout", () => {
        req.destroy();
        reject(new Error("Scraping timeout"));
      });
    });

    const creditMatches = [
      /Credit\s*Hours[:\s]+([0-9]+(?:\.[0-9]+)?)/i,
      /\(([0-9]+(?:\.[0-9]+)?)\s*(?:credit|cr)\s*hours?\)/i,
      /([0-9]+(?:\.[0-9]+)?)\s*(?:credit|cr)\s*hours?/i,
      /\(([0-9]+(?:\.[0-9]+)?)\s*credits?\)/i,
    ];

    for (const regex of creditMatches) {
      const match = html.match(regex);
      if (match && match[1]) {
        const parsed = parseFloat(match[1]);
        if (!isNaN(parsed) && parsed > 0 && parsed <= 12) {
          foundCredits = parsed;
          break;
        }
      }
    }
  } catch {
    // Network or scraping failure - will fall back to catalog dictionary or heuristics
  }

  scrapeCache.set(cacheKey, { value: foundCredits, expiresAt: Date.now() + SCRAPE_CACHE_TTL_MS });
  return foundCredits;
}

/**
 * Resolves credit hours for a course with multi-tier resolution:
 * 1. Saved user preference in course_credit_hours database table
 * 2. Pre-indexed UNCC catalog dictionary
 * 3. Scraped / queried online UNCC catalog
 * 4. Pattern-based heuristic fallback (e.g. labs = 1 credit, lectures = 3 credits)
 */
export async function resolveCourseCredits(
  userID: string | null,
  courseID: string,
  department?: string | null,
  code?: string | null,
  courseName?: string | null,
): Promise<{ creditHours: number; source: "user" | "catalog" | "scraped" | "heuristic" }> {
  // 1. Check user override in database
  if (userID) {
    try {
      const userCreditRows = await db.getCourseCreditHours(userID);
      const match = userCreditRows.find((r) => String(r.courseId) === String(courseID));
      if (match && match.creditHours !== null && match.creditHours !== undefined && match.creditHours > 0) {
        return { creditHours: Number(match.creditHours), source: "user" };
      }
    } catch {
      // Database query failed, continue to catalog
    }
  }

  // Parse department and code from courseName if missing
  let dept = (department || "").trim();
  let cd = (code || "").trim();
  if ((!dept || !cd) && courseName) {
    const courseRegex = /([A-Z]{3,4})[\s-]+([0-9]{3,4}[A-Z]?)/i;
    const match = courseName.match(courseRegex);
    if (match) {
      if (!dept) dept = match[1].toUpperCase();
      if (!cd) cd = match[2].toUpperCase();
    }
  }

  const key = normalizeCourseKey(dept, cd);

  // 2. Check catalog dictionary
  if (key && UNCC_CATALOG_KNOWN_CREDITS[key]) {
    return { creditHours: UNCC_CATALOG_KNOWN_CREDITS[key], source: "catalog" };
  }

  // 3. Attempt scraping UNCC catalog if department and code are present
  if (dept && cd) {
    const scraped = await scrapeUnccCourseCredits(dept, cd);
    if (scraped !== null) {
      return { creditHours: scraped, source: "scraped" };
    }
  }

  // 4. Heuristic inference
  const heuristic = inferDefaultCredits(key || courseName || "");
  return { creditHours: heuristic, source: "heuristic" };
}

/**
 * Batch resolve credit hours across multiple courses
 */
export async function batchResolveCourseCredits(
  userID: string | null,
  courses: Array<{
    courseID: string;
    courseDepartment?: string | null;
    courseCode?: string | null;
    courseName?: string | null;
  }>,
): Promise<Map<string, { creditHours: number; source: "user" | "catalog" | "scraped" | "heuristic" }>> {
  const result = new Map<string, { creditHours: number; source: "user" | "catalog" | "scraped" | "heuristic" }>();

  const userCreditsMap = new Map<string, number>();
  if (userID) {
    try {
      const userRows = await db.getCourseCreditHours(userID);
      for (const row of userRows) {
        if (row.creditHours !== null && row.creditHours !== undefined && row.creditHours > 0) {
          userCreditsMap.set(String(row.courseId), Number(row.creditHours));
        }
      }
    } catch {
      // Ignore
    }
  }

  const resolvedEntries = await Promise.all(
    courses.map(async (c) => {
      const id = String(c.courseID);
      if (userCreditsMap.has(id)) {
        return [id, { creditHours: userCreditsMap.get(id)!, source: "user" as const }] as const;
      }
      const resolved = await resolveCourseCredits(
        null,
        id,
        c.courseDepartment,
        c.courseCode,
        c.courseName,
      );
      return [id, resolved] as const;
    })
  );

  for (const [id, resolved] of resolvedEntries) {
    result.set(id, resolved);
  }

  return result;
}

export default {
  resolveCourseCredits,
  batchResolveCourseCredits,
  scrapeUnccCourseCredits,
  inferDefaultCredits,
  normalizeCourseKey,
  UNCC_CATALOG_KNOWN_CREDITS,
};
