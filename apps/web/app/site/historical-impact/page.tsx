"use client";

import { useEffect, useState, useMemo } from "react";
import Link from "next/link";
import {
  Analytics01Icon,
  GraduationCapIcon,
  Award01Icon,
  AlertCircleIcon,
  ArrowRight01Icon,
  Task01Icon,
  Folder01Icon,
  FilterIcon,
  UserGroupIcon,
  SparklesIcon,
  Clock01Icon,
  Calendar03Icon,
  Loading03Icon,
  CheckmarkCircle02Icon,
  Quiz01Icon,
  ReloadIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  getHistoricalImpactSummary,
  getCourseHistoricalDetails,
  syncCanvasAssignments,
  type HistoricalImpactSummary,
  type CourseHistoricalDetail,
  type RankedOverviewAssignment,
  type HistoricalCourseSummary,
  HistoricalImpactError,
} from "@/lib/historical-impact";

export default function HistoricalImpactPage() {
  const [data, setData] = useState<HistoricalImpactSummary | null>(null);
  // selectedTab can be "overview" or courseID (e.g. "264020")
  const [selectedTab, setSelectedTab] = useState<string>("overview");
  const [courseDetailsMap, setCourseDetailsMap] = useState<Record<string, CourseHistoricalDetail>>({});
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [syncingCanvas, setSyncingCanvas] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState<string | null>(null);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null);
  const [assignmentTimelineView, setAssignmentTimelineView] = useState<
    "recent" | "dueSoon" | "recentlyDue" | "weight" | "all"
  >("recent");
  const [showAllAssignments, setShowAllAssignments] = useState<boolean>(false);
  const [showAllCourseAssignments, setShowAllCourseAssignments] = useState<boolean>(false);
  const [assignmentCategoryFilter, setAssignmentCategoryFilter] = useState<string>("all");

  // Load user courses historical impact summary from database
  useEffect(() => {
    let isMounted = true;
    const controller = new AbortController();

    async function loadData() {
      setLoading(true);
      try {
        const summary = await getHistoricalImpactSummary(controller.signal);
        if (!isMounted) return;
        setData(summary);
        setIsAuthenticated(true);
      } catch (err) {
        if (!isMounted) return;
        if (err instanceof HistoricalImpactError && err.status === 401) {
          setIsAuthenticated(false);
        }
        setData(null);
      } finally {
        if (isMounted) setLoading(false);
      }
    }

    loadData();
    return () => {
      isMounted = false;
      controller.abort();
    };
  }, []);

  // Compute fallback detail synchronously from summary
  const fallbackCourseDetail = useMemo<CourseHistoricalDetail | null>(() => {
    if (!data || selectedTab === "overview") return null;
    const selected = data.userCourses.find((c) => c.courseID === selectedTab);
    if (!selected) return null;
    return {
      course: {
        courseID: selected.courseID,
        courseName: selected.courseName,
        courseDepartment: selected.courseDepartment,
        courseCode: selected.courseCode,
        courseSection: "001",
        courseTerm: selected.courseTerm,
        courseAverage: selected.courseAverage,
        courseAveragePercent: selected.courseAveragePercent,
      },
      currentGrade: selected.currentGrade,
      historical: selected.historicalDistribution
        ? {
            courseKey: `${selected.courseDepartment || ""}-${selected.courseCode || ""}`,
            averageGpa: selected.courseAverage,
            averagePercent: selected.courseAveragePercent,
            totalStudents: selected.historicalTotalStudents,
            totalGraded: selected.historicalGradedStudents,
            distribution: selected.historicalDistribution,
            professors: [],
          }
        : null,
      assignments: selected.highestWeightAssignment
        ? [
            {
              assignmentID: selected.highestWeightAssignment.assignmentID,
              name: selected.highestWeightAssignment.name,
              type: selected.highestWeightAssignment.type,
              points: selected.highestWeightAssignment.points || 0,
              grade: null,
              rank: 1,
              isHighestWeight: true,
              weightPercentage: selected.highestWeightAssignment.percentageOfCourseTotal || null,
            },
          ]
        : [],
      highestWeightAssignment: selected.highestWeightAssignment
        ? {
            assignmentID: selected.highestWeightAssignment.assignmentID,
            name: selected.highestWeightAssignment.name,
            type: selected.highestWeightAssignment.type,
            points: selected.highestWeightAssignment.points || 0,
            grade: null,
            rank: 1,
            isHighestWeight: true,
            weightPercentage: selected.highestWeightAssignment.percentageOfCourseTotal || null,
          }
        : null,
      totalPoints: selected.highestWeightAssignment?.points || 100,
    };
  }, [data, selectedTab]);

  // Fetch full course details if active course selected and not cached yet
  useEffect(() => {
    if (selectedTab === "overview" || courseDetailsMap[selectedTab]) {
      return;
    }

    let isMounted = true;
    const controller = new AbortController();

    async function loadDetail() {
      setDetailLoading(true);
      try {
        const detail = await getCourseHistoricalDetails(selectedTab, controller.signal);
        if (isMounted && detail) {
          setCourseDetailsMap((prev) => ({ ...prev, [selectedTab]: detail }));
        }
      } catch {
        // Fallback detail will be used
      } finally {
        if (isMounted) setDetailLoading(false);
      }
    }

    loadDetail();
    return () => {
      isMounted = false;
      controller.abort();
    };
  }, [selectedTab, courseDetailsMap]);

  // Trigger explicit Canvas sync for assignments & quizzes into DB
  const handleSyncCanvas = async () => {
    setSyncingCanvas(true);
    setSyncFeedback(null);
    try {
      const res = await syncCanvasAssignments();
      if (res && res.userCourses) {
        setData(res as unknown as HistoricalImpactSummary);
      } else {
        const updated = await getHistoricalImpactSummary();
        setData(updated);
      }
      setIsAuthenticated(true);
      setSyncFeedback(
        `Canvas sync complete: ${res.syncResult?.assignmentsCount || 0} assignments & ${res.syncResult?.quizzesCount || 0} quizzes loaded into database.`
      );
    } catch (err) {
      if (err instanceof HistoricalImpactError && err.status === 401) {
        setIsAuthenticated(false);
        setSyncFeedback("Session expired or unauthenticated. Please connect your Canvas API key to sync.");
      } else {
        setSyncFeedback(
          err instanceof Error ? err.message : "Failed to sync assignments from Canvas"
        );
      }
    } finally {
      setSyncingCanvas(false);
    }
  };

  // Selected course object from summary
  const activeCourse: HistoricalCourseSummary | null = useMemo(() => {
    if (!data || selectedTab === "overview") return null;
    return data.userCourses.find((c) => c.courseID === selectedTab) || null;
  }, [data, selectedTab]);

  const courseDetail = courseDetailsMap[selectedTab] || fallbackCourseDetail;

  const mostRecentAssignments = data?.mostRecentAssignments;
  const allAssignments = data?.allAssignments;
  const highestWeightAssignments = data?.highestWeightAssignments;
  const dueSoonAssignments = data?.dueSoonAssignments;
  const recentlyDueAssignments = data?.recentlyDueAssignments;

  // Filtered assignments for overview mode based on timeline & category
  const filteredAssignments: RankedOverviewAssignment[] = useMemo(() => {
    let baseList: RankedOverviewAssignment[] = [];
    if (assignmentTimelineView === "recent") {
      baseList =
        mostRecentAssignments && mostRecentAssignments.length > 0
          ? mostRecentAssignments
          : dueSoonAssignments && dueSoonAssignments.length > 0
          ? dueSoonAssignments
          : (allAssignments?.slice(0, 15) || []);
    } else if (assignmentTimelineView === "dueSoon" && dueSoonAssignments) {
      baseList = dueSoonAssignments;
    } else if (assignmentTimelineView === "recentlyDue" && recentlyDueAssignments) {
      baseList = recentlyDueAssignments;
    } else if (assignmentTimelineView === "weight" && highestWeightAssignments) {
      baseList = highestWeightAssignments.slice(0, 15);
    } else if (assignmentTimelineView === "all" && allAssignments) {
      baseList = allAssignments;
    } else {
      baseList = mostRecentAssignments || dueSoonAssignments || allAssignments || [];
    }

    if (assignmentCategoryFilter === "all") return baseList;

    return baseList.filter((a) => {
      const type = (a.type || "").toLowerCase();
      const name = a.name.toLowerCase();
      if (assignmentCategoryFilter === "quizzes") {
        return a.isQuiz || type.includes("quiz") || name.includes("quiz");
      }
      if (assignmentCategoryFilter === "exams") {
        return (
          a.isExam ||
          type.includes("exam") ||
          type.includes("test") ||
          type.includes("checkpoint") ||
          name.includes("exam") ||
          name.includes("test") ||
          name.includes("midterm") ||
          name.includes("final")
        );
      }
      if (assignmentCategoryFilter === "projects") {
        return (
          a.isProject ||
          type.includes("project") ||
          type.includes("capstone") ||
          type.includes("milestone") ||
          name.includes("project") ||
          name.includes("phase") ||
          name.includes("presentation")
        );
      }
      if (assignmentCategoryFilter === "homework") {
        return (
          type.includes("homework") ||
          type.includes("lab") ||
          type.includes("assignment") ||
          name.includes("lab") ||
          name.includes("hw") ||
          name.includes("exercise")
        );
      }
      return true;
    });
  }, [
    mostRecentAssignments,
    allAssignments,
    highestWeightAssignments,
    dueSoonAssignments,
    recentlyDueAssignments,
    assignmentTimelineView,
    assignmentCategoryFilter,
  ]);

  // Personal Grade Pointer Calculation on Distribution Bar
  const pointerInfo = useMemo(() => {
    if (!activeCourse || !activeCourse.currentGrade) return null;
    const raw = activeCourse.currentGrade.replace("%", "").trim();
    const score = parseFloat(raw);
    if (isNaN(score)) return null;

    let letter = "A";
    if (score >= 90) letter = "A";
    else if (score >= 80) letter = "B";
    else if (score >= 70) letter = "C";
    else if (score >= 60) letter = "D";
    else letter = "F";

    const dist = activeCourse.historicalDistribution;
    const total = dist ? dist.A + dist.B + dist.C + dist.D + dist.F + dist.W : 100;

    let leftPercent = 50;
    if (dist && total > 0) {
      const aPct = (dist.A / total) * 100;
      const bPct = (dist.B / total) * 100;
      const cPct = (dist.C / total) * 100;
      const dPct = (dist.D / total) * 100;
      const fPct = (dist.F / total) * 100;

      if (score >= 90) {
        const frac = Math.min(Math.max((100 - score) / 10, 0), 1);
        leftPercent = frac * aPct;
      } else if (score >= 80) {
        const frac = (90 - score) / 10;
        leftPercent = aPct + frac * bPct;
      } else if (score >= 70) {
        const frac = (80 - score) / 10;
        leftPercent = aPct + bPct + frac * cPct;
      } else if (score >= 60) {
        const frac = (70 - score) / 10;
        leftPercent = aPct + bPct + cPct + frac * dPct;
      } else {
        const frac = (60 - Math.max(0, score)) / 60;
        leftPercent = aPct + bPct + cPct + dPct + frac * fPct;
      }
    } else {
      leftPercent = Math.min(Math.max(100 - score, 5), 95);
    }

    const clampedPercent = Math.min(Math.max(leftPercent, 4), 94);

    return {
      leftPercent: clampedPercent,
      scoreText: activeCourse.currentGrade || `${score.toFixed(1)}%`,
      scoreNumber: score,
      letter,
    };
  }, [activeCourse]);

  // Formatter for due date badge
  const formatDueDate = (assignment: RankedOverviewAssignment) => {
    if (!assignment.dueAt) {
      return { text: "No Due Date", variant: "outline" as const, color: "text-muted-foreground" };
    }
    const d = new Date(assignment.dueAt);
    const dateFormatted = d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
    const timeFormatted = d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

    if (assignment.daysUntilDue !== null && assignment.daysUntilDue !== undefined) {
      if (assignment.daysUntilDue === 0) {
        return { text: `Due Today at ${timeFormatted}`, variant: "outline" as const, color: "text-amber-600 dark:text-amber-400 font-semibold" };
      }
      if (assignment.daysUntilDue === 1) {
        return { text: `Due Tomorrow (${timeFormatted})`, variant: "outline" as const, color: "text-amber-600 dark:text-amber-400 font-semibold" };
      }
      if (assignment.daysUntilDue > 1 && assignment.daysUntilDue <= 14) {
        return { text: `Due in ${assignment.daysUntilDue} days (${dateFormatted})`, variant: "outline" as const, color: "text-emerald-600 dark:text-emerald-400 font-medium" };
      }
      if (assignment.daysUntilDue === -1) {
        return { text: "Due Yesterday", variant: "secondary" as const, color: "text-slate-500" };
      }
      if (assignment.daysUntilDue < -1 && assignment.daysUntilDue >= -14) {
        return { text: `Due ${Math.abs(assignment.daysUntilDue)} days ago`, variant: "secondary" as const, color: "text-slate-500" };
      }
    }

    return { text: `Due ${dateFormatted}`, variant: "outline" as const, color: "text-muted-foreground" };
  };

  return (
    <div className="flex flex-col gap-6 p-4 sm:p-6 md:p-10 max-w-6xl mx-auto">
      {/* Page Header */}
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                <HugeiconsIcon icon={Analytics01Icon} strokeWidth={2} className="size-6" />
              </div>
              <h1 className="font-sans font-bold text-3xl md:text-4xl tracking-tight text-foreground">
                Historical Impact & Course Analytics
              </h1>
            </div>
            <p className="text-sm text-muted-foreground mt-2 max-w-2xl">
              Real-time database queries of enrolled courses, Canvas assignments, and quizzes. Identify which assignments hold the most weight, and monitor upcoming or recently passed due dates.
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <Button
              size="sm"
              variant="outline"
              onClick={handleSyncCanvas}
              disabled={syncingCanvas}
              className="text-xs gap-1.5 cursor-pointer shadow-2xs"
            >
              <HugeiconsIcon
                icon={syncingCanvas ? Loading03Icon : ReloadIcon}
                strokeWidth={2}
                className={`size-3.5 ${syncingCanvas ? "animate-spin text-emerald-600" : ""}`}
              />
              {syncingCanvas ? "Syncing Canvas…" : "Sync Canvas & Quizzes"}
            </Button>

            {isAuthenticated === false && (
              <Link href="/">
                <Button size="sm" variant="default" className="text-xs gap-1.5">
                  Sign In with Canvas
                  <HugeiconsIcon icon={ArrowRight01Icon} strokeWidth={2} className="size-3.5" />
                </Button>
              </Link>
            )}
          </div>
        </div>

        {/* Sync feedback notification */}
        {syncFeedback && (
          <div className="mt-1 p-2.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs flex items-center justify-between">
            <span className="flex items-center gap-1.5 font-medium">
              <HugeiconsIcon icon={CheckmarkCircle02Icon} strokeWidth={2} className="size-4 shrink-0" />
              {syncFeedback}
            </span>
            <button
              type="button"
              onClick={() => setSyncFeedback(null)}
              className="text-xs text-muted-foreground hover:text-foreground cursor-pointer px-1"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Unauthenticated / No Data Alert */}
        {!loading && isAuthenticated === false && (
          <div className="mt-2 p-3.5 rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-xs flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <HugeiconsIcon icon={AlertCircleIcon} strokeWidth={2} className="size-4 shrink-0" />
              <span>
                You are currently not signed in with a Canvas session. Connect your Canvas API key to load your real assignments, quizzes, and historical course standing into the database.
              </span>
            </div>
            <Link href="/" className="shrink-0 font-semibold underline">
              Connect Now
            </Link>
          </div>
        )}
      </div>

      {/* TOP FOLDER TABS RAIL */}
      <div className="flex flex-col">
        <div className="flex items-end gap-1 overflow-x-auto pb-0 pt-2 border-b-2 border-border/80 scrollbar-none">
          {/* Overview Folder Tab */}
          <button
            type="button"
            onClick={() => setSelectedTab("overview")}
            className={`group relative flex items-center gap-2 px-4 py-2.5 rounded-t-xl text-xs sm:text-sm font-semibold transition-all border-t border-x -mb-[2px] cursor-pointer whitespace-nowrap ${
              selectedTab === "overview"
                ? "bg-card border-border/80 border-b-2 border-b-card text-foreground shadow-sm z-10"
                : "bg-muted/40 hover:bg-muted/70 border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <HugeiconsIcon
              icon={Folder01Icon}
              strokeWidth={2}
              className={`size-4 transition-transform group-hover:scale-110 ${
                selectedTab === "overview"
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-muted-foreground"
              }`}
            />
            <span>All Courses (Overview)</span>
            {data?.userCourses && (
              <span className="text-[11px] font-mono px-1.5 py-0.5 rounded-md bg-muted text-muted-foreground">
                {data.userCourses.length}
              </span>
            )}
          </button>

          {/* Individual Course Folder Tabs */}
          {loading ? (
            <div className="flex items-center gap-1.5">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-9 w-28 rounded-t-xl" />
              ))}
            </div>
          ) : (
            data?.userCourses.map((course) => {
              const isSelected = selectedTab === course.courseID;
              const isLowest = data.lowestAverageCourse?.courseID === course.courseID;
              const codeDisplay =
                course.courseDepartment && course.courseCode
                  ? `${course.courseDepartment} ${course.courseCode}`
                  : course.courseCode || course.courseName;

              return (
                <button
                  key={course.courseID}
                  type="button"
                  onClick={() => setSelectedTab(course.courseID)}
                  className={`group relative flex items-center gap-2 px-4 py-2.5 rounded-t-xl text-xs sm:text-sm font-semibold transition-all border-t border-x -mb-[2px] cursor-pointer whitespace-nowrap ${
                    isSelected
                      ? "bg-card border-border/80 border-b-2 border-b-card text-foreground shadow-sm z-10"
                      : "bg-muted/40 hover:bg-muted/70 border-transparent text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <HugeiconsIcon
                    icon={Folder01Icon}
                    strokeWidth={2}
                    className={`size-4 transition-transform group-hover:scale-110 ${
                      isSelected
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-muted-foreground"
                    }`}
                  />
                  <span>{codeDisplay}</span>
                  {course.currentGrade && (
                    <span
                      className={`text-[11px] font-mono px-1.5 py-0.5 rounded-md font-medium ${
                        isSelected
                          ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                          : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {course.currentGrade}
                    </span>
                  )}
                  {isLowest && (
                    <span
                      title="Lowest Historical Average Course in Semester"
                      className="size-2 rounded-full bg-amber-500 ring-2 ring-background animate-pulse"
                    />
                  )}
                </button>
              );
            })
          )}
        </div>

        {/* MAIN CONTENT FOLDER BODY */}
        <div className="bg-card border border-border/80 rounded-b-2xl p-5 sm:p-7 flex flex-col gap-8 shadow-sm">
          {/* THE TWO BIG HIGHLIGHT BOXES */}
          {selectedTab === "overview" ? (
            /* OVERVIEW TWO BIG BOXES */
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 lg:gap-6">
              {/* BIG BOX 1: LOWEST AVERAGE COURSE */}
              <Card className="relative overflow-hidden border border-amber-500/30 bg-gradient-to-br from-amber-500/5 via-transparent to-transparent p-6 flex flex-col justify-between gap-5 shadow-xs">
                <div className="flex flex-col gap-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="outline" className="border-amber-500/40 text-amber-600 dark:text-amber-400 bg-amber-500/10 px-2.5 py-0.5 text-xs font-semibold flex items-center gap-1.5">
                      <HugeiconsIcon icon={AlertCircleIcon} strokeWidth={2} className="size-3.5" />
                      Lowest Semester Average
                    </Badge>
                    <span className="text-xs text-muted-foreground font-mono">Database Query</span>
                  </div>

                  {loading ? (
                    <div className="space-y-2 mt-2">
                      <Skeleton className="h-6 w-3/4" />
                      <Skeleton className="h-4 w-1/2" />
                    </div>
                  ) : data?.lowestAverageCourse ? (
                    <div>
                      <h3 className="text-xl font-bold tracking-tight text-foreground">
                        {data.lowestAverageCourse.courseCode}
                      </h3>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {data.lowestAverageCourse.courseName}
                      </p>

                      <div className="grid grid-cols-2 gap-3 mt-4 pt-3 border-t border-border/50">
                        <div>
                          <span className="text-[11px] font-medium text-muted-foreground block uppercase tracking-wider">
                            Historical GPA
                          </span>
                          <span className="text-2xl font-mono font-extrabold text-amber-600 dark:text-amber-400">
                            {data.lowestAverageCourse.historicalAverage.toFixed(2)}{" "}
                            <span className="text-xs font-normal text-muted-foreground">/ 4.0</span>
                          </span>
                        </div>
                        <div>
                          <span className="text-[11px] font-medium text-muted-foreground block uppercase tracking-wider">
                            Your Current Grade
                          </span>
                          <span className="text-2xl font-mono font-extrabold text-foreground">
                            {data.lowestAverageCourse.currentGrade || "In Progress"}
                          </span>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground mt-2">
                      {isAuthenticated === false
                        ? "Connect your Canvas account to evaluate historical averages for your courses."
                        : "No course historical averages matched in database yet."}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-border/40 text-xs text-muted-foreground">
                  <span>Steepest curve in your active semester schedule</span>
                  {data?.lowestAverageCourse && (
                    <button
                      type="button"
                      onClick={() => setSelectedTab(data.lowestAverageCourse!.courseID)}
                      className="text-amber-600 dark:text-amber-400 hover:underline font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      Inspect Course
                      <HugeiconsIcon icon={ArrowRight01Icon} strokeWidth={2} className="size-3.5" />
                    </button>
                  )}
                </div>
              </Card>

              {/* BIG BOX 2: OVERALL HIGHEST WEIGHT ASSIGNMENT */}
              <Card className="relative overflow-hidden border border-emerald-500/30 bg-gradient-to-br from-emerald-500/5 via-transparent to-transparent p-6 flex flex-col justify-between gap-5 shadow-xs">
                <div className="flex flex-col gap-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="outline" className="border-emerald-500/40 text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-semibold flex items-center gap-1.5">
                      <HugeiconsIcon icon={Award01Icon} strokeWidth={2} className="size-3.5" />
                      #1 Highest Weight Milestone
                    </Badge>
                    <span className="text-xs text-muted-foreground font-mono">Queried from DB</span>
                  </div>

                  {loading ? (
                    <div className="space-y-2 mt-2">
                      <Skeleton className="h-6 w-3/4" />
                      <Skeleton className="h-4 w-1/2" />
                    </div>
                  ) : data?.highestWeightAssignment ? (
                    <div>
                      <h3 className="text-xl font-bold tracking-tight text-foreground line-clamp-1">
                        {data.highestWeightAssignment.name}
                      </h3>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {data.highestWeightAssignment.courseCode || data.highestWeightAssignment.courseName || "Current Course"}
                      </p>

                      <div className="grid grid-cols-2 gap-3 mt-4 pt-3 border-t border-border/50">
                        <div>
                          <span className="text-[11px] font-medium text-muted-foreground block uppercase tracking-wider">
                            Points Possible
                          </span>
                          <span className="text-2xl font-mono font-extrabold text-emerald-600 dark:text-emerald-400">
                            {data.highestWeightAssignment.points !== null
                              ? `${data.highestWeightAssignment.points} pts`
                              : "Ungraded"}
                          </span>
                        </div>
                        <div>
                          <span className="text-[11px] font-medium text-muted-foreground block uppercase tracking-wider">
                            Class Weight Share
                          </span>
                          <span className="text-2xl font-mono font-extrabold text-foreground">
                            {data.highestWeightAssignment.percentageOfCourseTotal
                              ? `${data.highestWeightAssignment.percentageOfCourseTotal}%`
                              : "#1 in Semester"}
                          </span>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground mt-2">
                      {isAuthenticated === false
                        ? "Connect your Canvas account to query assignments and quizzes from the database."
                        : "No assignments recorded in database. Click 'Sync Canvas & Quizzes' above."}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-border/40 text-xs text-muted-foreground">
                  <span>Has the largest point impact on your overall semester GPA</span>
                  {data?.highestWeightAssignment?.courseID && (
                    <button
                      type="button"
                      onClick={() => setSelectedTab(data.highestWeightAssignment!.courseID!)}
                      className="text-emerald-600 dark:text-emerald-400 hover:underline font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      View in Course
                      <HugeiconsIcon icon={ArrowRight01Icon} strokeWidth={2} className="size-3.5" />
                    </button>
                  )}
                </div>
              </Card>
            </div>
          ) : (
            /* CLASS-SPECIFIC TWO BIG BOXES */
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 lg:gap-6">
              {/* BIG BOX 1: CLASS-SPECIFIC HISTORICAL DIFFICULTY */}
              <Card className="relative overflow-hidden border border-border/80 bg-gradient-to-br from-blue-500/5 via-transparent to-transparent p-6 flex flex-col justify-between gap-5 shadow-xs">
                <div className="flex flex-col gap-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="outline" className="border-blue-500/40 text-blue-600 dark:text-blue-400 bg-blue-500/10 px-2.5 py-0.5 text-xs font-semibold flex items-center gap-1.5">
                      <HugeiconsIcon icon={GraduationCapIcon} strokeWidth={2} className="size-3.5" />
                      Class Historical Standing
                    </Badge>
                    <span className="text-xs text-muted-foreground font-mono">
                      {activeCourse?.courseDepartment} {activeCourse?.courseCode}
                    </span>
                  </div>

                  <div>
                    <h3 className="text-xl font-bold tracking-tight text-foreground">
                      {activeCourse?.courseName}
                    </h3>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {activeCourse?.historicalTotalStudents
                        ? `${activeCourse.historicalTotalStudents.toLocaleString()} total UNCC students evaluated historically`
                        : "Historical distribution dataset"}
                    </p>

                    <div className="grid grid-cols-2 gap-3 mt-4 pt-3 border-t border-border/50">
                      <div>
                        <span className="text-[11px] font-medium text-muted-foreground block uppercase tracking-wider">
                          Historical UNCC GPA
                        </span>
                        <span className="text-2xl font-mono font-extrabold text-blue-600 dark:text-blue-400">
                          {activeCourse?.courseAverage !== null && activeCourse?.courseAverage !== undefined
                            ? `${activeCourse.courseAverage.toFixed(2)}`
                            : "N/A"}{" "}
                          <span className="text-xs font-normal text-muted-foreground">/ 4.0</span>
                        </span>
                      </div>
                      <div>
                        <span className="text-[11px] font-medium text-muted-foreground block uppercase tracking-wider">
                          Your Current Grade
                        </span>
                        <span className="text-2xl font-mono font-extrabold text-foreground">
                          {activeCourse?.currentGrade || "In Progress"}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-border/40 text-xs text-muted-foreground">
                  <span>
                    {activeCourse?.courseAveragePercent
                      ? `Average historical student score: ~${activeCourse.courseAveragePercent}%`
                      : "Department historical grade database"}
                  </span>
                  <span className="font-mono text-[11px] font-medium text-foreground">
                    Section 001
                  </span>
                </div>
              </Card>

              {/* BIG BOX 2: CLASS-SPECIFIC TOP WEIGHTED ASSIGNMENT */}
              <Card className="relative overflow-hidden border border-emerald-500/30 bg-gradient-to-br from-emerald-500/5 via-transparent to-transparent p-6 flex flex-col justify-between gap-5 shadow-xs">
                <div className="flex flex-col gap-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="outline" className="border-emerald-500/40 text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-semibold flex items-center gap-1.5">
                      <HugeiconsIcon icon={Award01Icon} strokeWidth={2} className="size-3.5" />
                      Highest Weight in {activeCourse?.courseCode || "Class"}
                    </Badge>
                    <span className="text-xs text-muted-foreground font-mono">Course Milestone</span>
                  </div>

                  {activeCourse?.highestWeightAssignment ? (
                    <div>
                      <h3 className="text-xl font-bold tracking-tight text-foreground line-clamp-1">
                        {activeCourse.highestWeightAssignment.name}
                      </h3>
                      <p className="text-xs text-muted-foreground mt-0.5 capitalize">
                        {activeCourse.highestWeightAssignment.type || "Assignment"} · Top points milestone
                      </p>

                      <div className="grid grid-cols-2 gap-3 mt-4 pt-3 border-t border-border/50">
                        <div>
                          <span className="text-[11px] font-medium text-muted-foreground block uppercase tracking-wider">
                            Points Possible
                          </span>
                          <span className="text-2xl font-mono font-extrabold text-emerald-600 dark:text-emerald-400">
                            {activeCourse.highestWeightAssignment.points !== null
                              ? `${activeCourse.highestWeightAssignment.points} pts`
                              : "Ungraded"}
                          </span>
                        </div>
                        <div>
                          <span className="text-[11px] font-medium text-muted-foreground block uppercase tracking-wider">
                            Course Share
                          </span>
                          <span className="text-2xl font-mono font-extrabold text-foreground">
                            {activeCourse.highestWeightAssignment.percentageOfCourseTotal
                              ? `${activeCourse.highestWeightAssignment.percentageOfCourseTotal}%`
                              : "#1 in course"}
                          </span>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground mt-2">
                      No assignment weights uploaded yet for this course.
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-border/40 text-xs text-muted-foreground">
                  <span>Dominates your final letter grade trajectory</span>
                  <span className="font-mono text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                    Highest Priority
                  </span>
                </div>
              </Card>
            </div>
          )}

          {/* LOWER SECTION: DEPENDENT ON TAB */}
          {selectedTab === "overview" ? (
            /* OVERVIEW TAB: BOXES OF ASSIGNMENTS GRID WITH TIMELINE & WEIGHT FILTERS */
            <div className="flex flex-col gap-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <HugeiconsIcon icon={Task01Icon} strokeWidth={2} className="size-5 text-emerald-600 dark:text-emerald-400" />
                  <h2 className="text-lg font-bold text-foreground">
                    Enrolled Course Assignments & Quizzes
                  </h2>
                  <Badge variant="secondary" className="font-mono text-xs">
                    {filteredAssignments.length}
                  </Badge>
                </div>

                {/* TIMELINE / RECENT / WEIGHT TOGGLE BUTTONS */}
                <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-muted/60 border border-border/60">
                  <button
                    type="button"
                    onClick={() => {
                      setAssignmentTimelineView("recent");
                      setShowAllAssignments(false);
                    }}
                    className={`px-3 py-1 rounded-lg text-xs font-medium transition-all flex items-center gap-1.5 cursor-pointer ${
                      assignmentTimelineView === "recent"
                        ? "bg-background text-foreground shadow-xs font-bold"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <HugeiconsIcon icon={SparklesIcon} strokeWidth={2} className="size-3.5 text-emerald-500" />
                    Most Recent
                    {mostRecentAssignments && (
                      <span className="text-[10px] font-mono px-1 py-0.2 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 rounded font-semibold">
                        {mostRecentAssignments.length}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setAssignmentTimelineView("dueSoon");
                      setShowAllAssignments(false);
                    }}
                    className={`px-3 py-1 rounded-lg text-xs font-medium transition-all flex items-center gap-1.5 cursor-pointer ${
                      assignmentTimelineView === "dueSoon"
                        ? "bg-background text-foreground shadow-xs font-bold"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <HugeiconsIcon icon={Clock01Icon} strokeWidth={2} className="size-3.5 text-amber-500" />
                    Due Soon
                    {dueSoonAssignments && (
                      <span className="text-[10px] font-mono px-1 py-0.2 bg-muted rounded">
                        {dueSoonAssignments.length}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setAssignmentTimelineView("recentlyDue");
                      setShowAllAssignments(false);
                    }}
                    className={`px-3 py-1 rounded-lg text-xs font-medium transition-all flex items-center gap-1.5 cursor-pointer ${
                      assignmentTimelineView === "recentlyDue"
                        ? "bg-background text-foreground shadow-xs font-bold"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <HugeiconsIcon icon={Calendar03Icon} strokeWidth={2} className="size-3.5 text-blue-500" />
                    Recently Due
                    {recentlyDueAssignments && (
                      <span className="text-[10px] font-mono px-1 py-0.2 bg-muted rounded">
                        {recentlyDueAssignments.length}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setAssignmentTimelineView("weight");
                      setShowAllAssignments(false);
                    }}
                    className={`px-3 py-1 rounded-lg text-xs font-medium transition-all flex items-center gap-1.5 cursor-pointer ${
                      assignmentTimelineView === "weight"
                        ? "bg-background text-foreground shadow-xs font-bold"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <HugeiconsIcon icon={Award01Icon} strokeWidth={2} className="size-3.5 text-amber-500" />
                    Hold Most Weight
                    {highestWeightAssignments && (
                      <span className="text-[10px] font-mono px-1 py-0.2 bg-muted rounded">
                        {highestWeightAssignments.length}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setAssignmentTimelineView("all");
                      setShowAllAssignments(false);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                      assignmentTimelineView === "all"
                        ? "bg-background text-foreground shadow-xs font-bold"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    All Loaded
                  </button>
                </div>
              </div>

              {/* CATEGORY FILTER PILLS */}
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-xs text-muted-foreground flex items-center gap-1 mr-1">
                  <HugeiconsIcon icon={FilterIcon} strokeWidth={2} className="size-3" />
                  Category:
                </span>
                {(
                  [
                    { id: "all", label: "All Types" },
                    { id: "quizzes", label: "Quizzes & Surveys", icon: Quiz01Icon },
                    { id: "exams", label: "Exams & Midterms", icon: GraduationCapIcon },
                    { id: "projects", label: "Projects & Capstones", icon: Award01Icon },
                    { id: "homework", label: "Homework & Labs", icon: Task01Icon },
                  ] as const
                ).map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setAssignmentCategoryFilter(cat.id)}
                    className={`px-2.5 py-0.5 rounded-md text-xs font-medium transition-colors cursor-pointer border ${
                      assignmentCategoryFilter === cat.id
                        ? "bg-foreground text-background border-foreground font-semibold"
                        : "border-border/60 bg-muted/30 text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>

              {/* BOXES OF ASSIGNMENTS GRID */}
              {loading ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {[0, 1, 2, 3, 4, 5].map((i) => (
                    <Skeleton key={i} className="h-36 rounded-xl" />
                  ))}
                </div>
              ) : filteredAssignments.length > 0 ? (
                (() => {
                  const visibleAssignments = showAllAssignments
                    ? filteredAssignments
                    : filteredAssignments.slice(0, 12);
                  return (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                        {visibleAssignments.map((assignment) => {
                    const isTopThree = assignment.rank <= 3;
                    const dueInfo = formatDueDate(assignment);

                    return (
                      <Card
                        key={`${assignment.courseID}-${assignment.assignmentID}`}
                        className={`p-4 flex flex-col justify-between gap-3 border transition-all hover:border-border hover:shadow-xs ${
                          assignment.rank === 1 && assignmentTimelineView === "weight"
                            ? "border-emerald-500/40 bg-emerald-500/[0.03]"
                            : assignment.dueSoon
                            ? "border-emerald-500/30 bg-emerald-500/[0.02]"
                            : "border-border/60 bg-card"
                        }`}
                      >
                        <div className="flex flex-col gap-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <Badge
                              variant="outline"
                              className="text-[10px] font-mono px-2 py-0 border-border/80 bg-muted/40"
                            >
                              {assignment.courseCode}
                            </Badge>

                            <div className="flex items-center gap-1.5">
                              {assignment.isQuiz && (
                                <Badge variant="secondary" className="text-[10px] px-1.5 py-0 bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 font-medium">
                                  Quiz
                                </Badge>
                              )}
                              {isTopThree && assignmentTimelineView === "weight" && (
                                <HugeiconsIcon
                                  icon={Award01Icon}
                                  strokeWidth={2}
                                  className={`size-3.5 ${
                                    assignment.rank === 1
                                      ? "text-amber-500"
                                      : assignment.rank === 2
                                      ? "text-slate-400"
                                      : "text-amber-700"
                                  }`}
                                />
                              )}
                              <span
                                className={`font-mono text-xs font-extrabold ${
                                  assignment.rank === 1
                                    ? "text-emerald-600 dark:text-emerald-400"
                                    : "text-muted-foreground"
                                }`}
                              >
                                #{assignment.rank}
                              </span>
                            </div>
                          </div>

                          <h4 className="text-sm font-semibold text-foreground line-clamp-2 mt-1">
                            {assignment.name}
                          </h4>
                          <span className="text-[11px] text-muted-foreground capitalize">
                            {assignment.type || (assignment.isQuiz ? "Quiz" : "Assignment")} · {assignment.courseName}
                          </span>
                        </div>

                        {/* Due Date & Points Row */}
                        <div className="flex flex-col gap-1.5 pt-2 border-t border-border/40">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-muted-foreground text-[11px] flex items-center gap-1">
                              <HugeiconsIcon icon={Clock01Icon} strokeWidth={2} className="size-3" />
                              <span className={dueInfo.color}>{dueInfo.text}</span>
                            </span>
                            <span className="font-mono font-bold text-sm text-foreground">
                              {assignment.points !== null ? `${assignment.points} pts` : "Ungraded"}
                            </span>
                          </div>

                          {assignment.weightPercentage && (
                            <span className="text-[10px] text-muted-foreground font-mono">
                              {assignment.weightPercentage}% of {assignment.courseCode} grade
                            </span>
                          )}
                        </div>
                      </Card>
                    );
                  })}
                </div>

                {filteredAssignments.length > 12 && (
                  <div className="flex justify-center pt-3">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setShowAllAssignments((prev) => !prev)}
                      className="text-xs font-semibold gap-2 border-border/80 cursor-pointer"
                    >
                      {showAllAssignments ? (
                        <>Show Top 12 Only</>
                      ) : (
                        <>Show All {filteredAssignments.length} Assignments (+{filteredAssignments.length - 12} more)</>
                      )}
                    </Button>
                  </div>
                )}
              </>
            );
          })()
        ) : (
                <div className="text-center py-12 border border-dashed border-border rounded-xl flex flex-col items-center gap-2">
                  <p className="text-sm text-muted-foreground">
                    No assignments found for timeline &quot;{assignmentTimelineView}&quot; and category &quot;{assignmentCategoryFilter}&quot;.
                  </p>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={handleSyncCanvas}
                    disabled={syncingCanvas}
                    className="text-xs mt-1"
                  >
                    {syncingCanvas ? "Syncing…" : "Sync from Canvas now"}
                  </Button>
                </div>
              )}
            </div>
          ) : (
            /* CLASS-SPECIFIC TAB: PERSONAL GRADE POINTER & HISTORICAL DISTRIBUTION */
            <div className="flex flex-col gap-6">
              {/* HISTORICAL GRADE DISTRIBUTION WITH PERSONAL POINTER */}
              <div className="flex flex-col gap-3 p-5 rounded-xl border border-border/80 bg-muted/20">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                      <HugeiconsIcon icon={SparklesIcon} strokeWidth={2} className="size-4 text-emerald-600 dark:text-emerald-400" />
                      Historical UNCC Grade Curve & Personal Placement
                    </h3>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Visualizing your personal standing relative to {activeCourse?.courseDepartment} {activeCourse?.courseCode} all-time grades
                    </p>
                  </div>

                  {pointerInfo && (
                    <Badge variant="outline" className="border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 px-3 py-1 text-xs font-semibold flex items-center gap-1.5">
                      <span className="size-2 rounded-full bg-emerald-500 animate-pulse" />
                      Your Standing: {pointerInfo.scoreText} ({pointerInfo.letter})
                    </Badge>
                  )}
                </div>

                {/* DISTRIBUTION BAR CONTAINER */}
                {activeCourse?.historicalDistribution ? (
                  (() => {
                    const dist = activeCourse.historicalDistribution;
                    const total = dist.A + dist.B + dist.C + dist.D + dist.F + dist.W;
                    if (total === 0) return <p className="text-xs text-muted-foreground">No graded records available.</p>;

                    const pA = ((dist.A / total) * 100);
                    const pB = ((dist.B / total) * 100);
                    const pC = ((dist.C / total) * 100);
                    const pD = ((dist.D / total) * 100);
                    const pF = ((dist.F / total) * 100);
                    const pW = ((dist.W / total) * 100);

                    return (
                      <div className="flex flex-col gap-4 mt-2">
                        {/* THE BAR WITH PERSONAL POINTER PIN */}
                        <div className="relative pt-8 pb-2">
                          {/* PERSONAL POINTER PIN */}
                          {pointerInfo && (
                            <div
                              style={{ left: `${pointerInfo.leftPercent}%` }}
                              className="absolute top-0 -translate-x-1/2 flex flex-col items-center pointer-events-none transition-all duration-300 z-20"
                            >
                              <div className="px-2 py-0.5 rounded-md bg-emerald-600 text-white font-mono text-[10px] font-bold shadow-md whitespace-nowrap flex items-center gap-1">
                                <span>You are here: {pointerInfo.scoreText}</span>
                              </div>
                              <div className="w-0 h-0 border-l-[5px] border-l-transparent border-r-[5px] border-r-transparent border-t-[6px] border-t-emerald-600" />
                            </div>
                          )}

                          {/* PROPORTIONAL GRADE SEGMENT BAR */}
                          <div className="h-7 w-full rounded-xl overflow-hidden flex border border-border/80 shadow-inner">
                            {pA > 0 && (
                              <div
                                style={{ width: `${pA}%` }}
                                className={`bg-emerald-500 flex items-center justify-center text-[11px] font-bold text-white transition-opacity ${
                                  pointerInfo?.letter === "A" ? "ring-2 ring-emerald-300 ring-inset" : "opacity-90"
                                }`}
                                title={`Grade A: ${dist.A.toLocaleString()} students (${pA.toFixed(1)}%)`}
                              >
                                {pA >= 7 && "A"}
                              </div>
                            )}
                            {pB > 0 && (
                              <div
                                style={{ width: `${pB}%` }}
                                className={`bg-teal-500 flex items-center justify-center text-[11px] font-bold text-white transition-opacity ${
                                  pointerInfo?.letter === "B" ? "ring-2 ring-teal-300 ring-inset" : "opacity-90"
                                }`}
                                title={`Grade B: ${dist.B.toLocaleString()} students (${pB.toFixed(1)}%)`}
                              >
                                {pB >= 7 && "B"}
                              </div>
                            )}
                            {pC > 0 && (
                              <div
                                style={{ width: `${pC}%` }}
                                className={`bg-amber-500 flex items-center justify-center text-[11px] font-bold text-white transition-opacity ${
                                  pointerInfo?.letter === "C" ? "ring-2 ring-amber-300 ring-inset" : "opacity-90"
                                }`}
                                title={`Grade C: ${dist.C.toLocaleString()} students (${pC.toFixed(1)}%)`}
                              >
                                {pC >= 7 && "C"}
                              </div>
                            )}
                            {pD > 0 && (
                              <div
                                style={{ width: `${pD}%` }}
                                className={`bg-orange-500 flex items-center justify-center text-[11px] font-bold text-white transition-opacity ${
                                  pointerInfo?.letter === "D" ? "ring-2 ring-orange-300 ring-inset" : "opacity-90"
                                }`}
                                title={`Grade D: ${dist.D.toLocaleString()} students (${pD.toFixed(1)}%)`}
                              >
                                {pD >= 7 && "D"}
                              </div>
                            )}
                            {pF > 0 && (
                              <div
                                style={{ width: `${pF}%` }}
                                className={`bg-rose-500 flex items-center justify-center text-[11px] font-bold text-white transition-opacity ${
                                  pointerInfo?.letter === "F" ? "ring-2 ring-rose-300 ring-inset" : "opacity-90"
                                }`}
                                title={`Grade F: ${dist.F.toLocaleString()} students (${pF.toFixed(1)}%)`}
                              >
                                {pF >= 7 && "F"}
                              </div>
                            )}
                            {pW > 0 && (
                              <div
                                style={{ width: `${pW}%` }}
                                className="bg-slate-400 flex items-center justify-center text-[11px] font-bold text-white opacity-80"
                                title={`Withdrawals (W): ${dist.W.toLocaleString()} students (${pW.toFixed(1)}%)`}
                              >
                                {pW >= 7 && "W"}
                              </div>
                            )}
                          </div>
                        </div>

                        {/* GRADE LEGEND METRICS */}
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2 pt-1 text-center">
                          {[
                            { letter: "A", count: dist.A, pct: pA, color: "text-emerald-600 dark:text-emerald-400" },
                            { letter: "B", count: dist.B, pct: pB, color: "text-teal-600 dark:text-teal-400" },
                            { letter: "C", count: dist.C, pct: pC, color: "text-amber-600 dark:text-amber-400" },
                            { letter: "D", count: dist.D, pct: pD, color: "text-orange-600 dark:text-orange-400" },
                            { letter: "F", count: dist.F, pct: pF, color: "text-rose-600 dark:text-rose-400" },
                            { letter: "W", count: dist.W, pct: pW, color: "text-slate-500" },
                          ].map((item) => (
                            <div
                              key={item.letter}
                              className={`p-2 rounded-lg border text-xs flex flex-col items-center ${
                                pointerInfo?.letter === item.letter
                                  ? "border-emerald-500/50 bg-emerald-500/10 font-bold"
                                  : "border-border/60 bg-card/60"
                              }`}
                            >
                              <span className={`font-mono font-bold ${item.color}`}>
                                {item.letter}: {item.pct.toFixed(1)}%
                              </span>
                              <span className="text-[11px] text-muted-foreground font-mono">
                                {item.count.toLocaleString()} students
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })()
                ) : (
                  <p className="text-xs text-muted-foreground mt-2">
                    No historical grade distribution stored for this course in UNCC grades.json database.
                  </p>
                )}
              </div>

              {/* COURSE ASSIGNMENTS RANKED HIERARCHY */}
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-bold text-foreground flex items-center gap-2">
                    <HugeiconsIcon icon={Task01Icon} strokeWidth={2} className="size-4 text-emerald-600 dark:text-emerald-400" />
                    Course Assignments Hierarchy (Ranked by Weight)
                  </h3>
                  <span className="text-xs text-muted-foreground font-mono">
                    {courseDetail?.assignments.length || 0} assignments recorded
                  </span>
                </div>

                {detailLoading ? (
                  <div className="space-y-2">
                    {[0, 1, 2].map((i) => (
                      <Skeleton key={i} className="h-14 rounded-xl" />
                    ))}
                  </div>
                ) : courseDetail?.assignments && courseDetail.assignments.length > 0 ? (
                  (() => {
                    const visibleCourseAssignments = showAllCourseAssignments
                      ? courseDetail.assignments
                      : courseDetail.assignments.slice(0, 8);
                    return (
                      <div className="flex flex-col gap-2">
                        {visibleCourseAssignments.map((assignment) => (
                      <div
                        key={assignment.assignmentID}
                        className={`p-3.5 rounded-xl border flex items-center justify-between gap-4 transition-all ${
                          assignment.isHighestWeight
                            ? "border-emerald-500/40 bg-emerald-500/5"
                            : "border-border/60 bg-card"
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <span
                            className={`font-mono text-xs font-extrabold size-6 rounded-md flex items-center justify-center ${
                              assignment.isHighestWeight
                                ? "bg-emerald-500 text-white"
                                : "bg-muted text-muted-foreground"
                            }`}
                          >
                            #{assignment.rank}
                          </span>
                          <div className="flex flex-col">
                            <span className="text-sm font-semibold text-foreground">
                              {assignment.name}
                            </span>
                            <span className="text-xs text-muted-foreground capitalize">
                              {assignment.type || "Assignment"}
                              {assignment.weightPercentage
                                ? ` · ${assignment.weightPercentage}% of course points`
                                : ""}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-4">
                          <span className="font-mono text-sm font-bold text-foreground">
                            {assignment.points} pts
                          </span>
                        </div>
                      </div>
                    ))}

                    {courseDetail.assignments.length > 8 && (
                      <div className="flex justify-center pt-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setShowAllCourseAssignments((prev) => !prev)}
                          className="text-xs font-semibold gap-2 border-border/80 cursor-pointer"
                        >
                          {showAllCourseAssignments ? (
                            <>Show Top 8 Only</>
                          ) : (
                            <>Show All {courseDetail.assignments.length} Course Assignments (+{courseDetail.assignments.length - 8} more)</>
                          )}
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })()
            ) : (
                  <p className="text-sm text-muted-foreground py-4 text-center border border-dashed rounded-xl">
                    No graded assignments loaded for this course yet.
                  </p>
                )}
              </div>

              {/* PROFESSOR HISTORICAL RECORDS */}
              {courseDetail?.historical?.professors && courseDetail.historical.professors.length > 0 && (
                <div className="flex flex-col gap-3 pt-4 border-t border-border/60">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                      <HugeiconsIcon icon={UserGroupIcon} strokeWidth={2} className="size-4 text-blue-600 dark:text-blue-400" />
                      UNCC Faculty Teaching History ({courseDetail.historical.professors.length} instructors on record)
                    </h3>
                    <span className="text-xs text-muted-foreground font-mono">
                      Historical Averages
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                    {courseDetail.historical.professors.slice(0, 6).map((prof) => (
                      <div
                        key={prof.name}
                        className="p-3 rounded-lg border border-border/60 bg-muted/20 flex flex-col justify-between gap-1"
                      >
                        <span className="text-xs font-semibold text-foreground truncate">
                          {prof.name}
                        </span>
                        <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                          <span>{prof.total.toLocaleString()} students</span>
                          <span className="font-semibold text-foreground font-mono">
                            {prof.avgGpa ? `${prof.avgGpa.toFixed(2)} GPA` : "N/A"}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
