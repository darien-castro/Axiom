"use client";

import { useEffect, useState, useMemo, useRef, useCallback } from "react";
import {
  ChartHistogramIcon,
  GraduationCapIcon,
  SparklesIcon,
  Target01Icon,
  SlidersHorizontalIcon,
  Book02Icon,
  Task01Icon,
  Loading03Icon,
  InformationCircleIcon,
  Award01Icon,
  ScaleIcon,
  Calendar03Icon,
  Edit02Icon,
  ArrowUp01Icon,
  ArrowDown01Icon,
  ReloadIcon,
  CheckmarkCircle02Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Cell,
  CartesianGrid,
} from "recharts";
import {
  getMonteCarloInitialData,
  runMonteCarloSimulation,
  runLocalMonteCarloSimulation,
  saveMonteCarloProfile,
  saveCourseCreditHours,
  getMockMonteCarloInitialData,
  type MonteCarloInitialData,
  type SimulationOptions,
  type GradingScale,
  type HistoricalDistribution,
  MonteCarloError,
} from "@/lib/monte-carlo";

type CourseOverridesMap = NonNullable<SimulationOptions["courseOverrides"]>;

const LOCAL_STORAGE_KEY = "axiom_mc_personalization_v1";

function calcDistPercentages(dist: HistoricalDistribution | null | undefined) {
  if (!dist) return null;
  const total = dist.A + dist.B + dist.C + dist.D + dist.F + dist.W;
  if (total <= 0) return null;
  return {
    total,
    A: (dist.A / total) * 100,
    B: (dist.B / total) * 100,
    C: (dist.C / total) * 100,
    D: (dist.D / total) * 100,
    F: (dist.F / total) * 100,
    W: (dist.W / total) * 100,
  };
}

export default function MonteCarloPage() {
  const [data, setData] = useState<MonteCarloInitialData | null>(null);
  const [loading, setLoading] = useState(true);
  const [isSimulating, setIsSimulating] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [isSavingCredits, setIsSavingCredits] = useState<string | null>(null);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);

  // Simulation controls state
  const [scenario, setScenario] = useState<"baseline" | "pessimistic" | "optimistic" | "custom">("baseline");
  const [iterations, setIterations] = useState<number>(5000);
  const [targetGpa, setTargetGpa] = useState<number>(3.5);
  const [effortOffset, setEffortOffset] = useState<number>(0);
  const [priorCumulativeGpa, setPriorCumulativeGpa] = useState<number>(3.45);
  const [priorCredits, setPriorCredits] = useState<number>(45);
  const [showCumulativeTracker, setShowCumulativeTracker] = useState<boolean>(true);
  const [historicalPriorWeight, setHistoricalPriorWeight] = useState<number | null>(null);
  const [gradingScale, setGradingScale] = useState<GradingScale>("uncc");
  const [courseOverrides, setCourseOverrides] = useState<CourseOverridesMap>({});

  // Active view tab
  const [activeTab, setActiveTab] = useState<"overview" | "courses" | "assignments" | "methodology">("overview");

  // Inline credit editing state
  const [editingCreditCourseId, setEditingCreditCourseId] = useState<string | null>(null);
  const [tempCreditInput, setTempCreditInput] = useState<string>("");

  // Request sequencing & debounce refs
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const simAbortRef = useRef<AbortController | null>(null);
  const latestReqIdRef = useRef<number>(0);
  const coursesRef = useRef(data?.courses || []);
  useEffect(() => {
    coursesRef.current = data?.courses || [];
  }, [data?.courses]);

  const applyInitialPayload = useCallback((initial: MonteCarloInitialData, authenticated: boolean) => {
    setData(initial);
    setIsAuthenticated(authenticated);

    const profile = initial.profile;
    const detected = initial.detectedPrior;

    if (authenticated && profile) {
      if (profile.priorCumulativeGpa !== null && profile.priorCumulativeGpa !== undefined) {
        setPriorCumulativeGpa(profile.priorCumulativeGpa);
      } else if (detected?.gpa !== null && detected?.gpa !== undefined) {
        setPriorCumulativeGpa(detected.gpa);
      }
      if (profile.priorCredits !== null && profile.priorCredits !== undefined) {
        setPriorCredits(profile.priorCredits);
      } else if (detected?.credits !== null && detected?.credits !== undefined) {
        setPriorCredits(detected.credits);
      }
      if (profile.targetGpa !== null && profile.targetGpa !== undefined) {
        setTargetGpa(profile.targetGpa);
      }
      if (
        profile.preferredScenario === "baseline" ||
        profile.preferredScenario === "pessimistic" ||
        profile.preferredScenario === "optimistic" ||
        profile.preferredScenario === "custom"
      ) {
        setScenario(profile.preferredScenario);
        if (profile.preferredScenario === "optimistic") setEffortOffset(6);
        else if (profile.preferredScenario === "pessimistic") setEffortOffset(-8);
      }
      if (profile.historicalPriorWeight !== undefined) {
        setHistoricalPriorWeight(profile.historicalPriorWeight);
      }
      if (profile.gradingScale === "plus_minus" || profile.gradingScale === "uncc") {
        setGradingScale(profile.gradingScale);
      }
      if (profile.coursePreferences && Object.keys(profile.coursePreferences).length > 0) {
        setCourseOverrides(profile.coursePreferences);
      }
    } else if (authenticated && detected?.gpa !== null && detected?.gpa !== undefined) {
      setPriorCumulativeGpa(detected.gpa);
      if (detected.credits !== null && detected.credits !== undefined) {
        setPriorCredits(detected.credits);
      }
    } else if (!authenticated && typeof window !== "undefined") {
      try {
        const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (typeof parsed.priorCumulativeGpa === "number") setPriorCumulativeGpa(parsed.priorCumulativeGpa);
          if (typeof parsed.priorCredits === "number") setPriorCredits(parsed.priorCredits);
          if (typeof parsed.targetGpa === "number") setTargetGpa(parsed.targetGpa);
          if (typeof parsed.historicalPriorWeight === "number" || parsed.historicalPriorWeight === null) {
            setHistoricalPriorWeight(parsed.historicalPriorWeight);
          }
          if (parsed.gradingScale === "plus_minus" || parsed.gradingScale === "uncc") {
            setGradingScale(parsed.gradingScale);
          }
          if (parsed.courseOverrides && typeof parsed.courseOverrides === "object") {
            setCourseOverrides(parsed.courseOverrides);
          }
          const localSim = runLocalMonteCarloSimulation(initial.courses, {
            iterations: 2500,
            scenario: parsed.scenario || "baseline",
            targetGpa: parsed.targetGpa ?? 3.5,
            priorCumulativeGpa: parsed.priorCumulativeGpa ?? 3.45,
            priorCredits: parsed.priorCredits ?? 45,
            historicalPriorWeight: parsed.historicalPriorWeight ?? null,
            gradingScale: parsed.gradingScale || "uncc",
            courseOverrides: parsed.courseOverrides,
          });
          setData({ ...initial, simulation: localSim });
        }
      } catch {
        // Ignore invalid localStorage payload
      }
    }
  }, []);

  // Load initial data
  useEffect(() => {
    let isMounted = true;
    const controller = new AbortController();

    async function loadInitial() {
      setLoading(true);
      try {
        const initial = await getMonteCarloInitialData(controller.signal);
        if (!isMounted) return;
        applyInitialPayload(initial, true);
      } catch (err) {
        if (!isMounted) return;
        if (err instanceof MonteCarloError && err.status === 401) {
          setIsAuthenticated(false);
        } else {
          setIsAuthenticated(false);
        }
        applyInitialPayload(getMockMonteCarloInitialData(), false);
      } finally {
        if (isMounted) setLoading(false);
      }
    }

    loadInitial();
    return () => {
      isMounted = false;
      controller.abort();
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      if (simAbortRef.current) simAbortRef.current.abort();
    };
  }, [applyInitialPayload]);

  const simulation = data?.simulation;
  const courses = data?.courses || [];

  const executeSimulation = useCallback(
    async (opts: {
      scenario?: "baseline" | "pessimistic" | "optimistic" | "custom";
      effortOffset?: number;
      targetGpa?: number;
      iterations?: number;
      priorCumulativeGpa?: number;
      priorCredits?: number;
      showCumulativeTracker?: boolean;
      historicalPriorWeight?: number | null;
      gradingScale?: GradingScale;
      courseOverrides?: CourseOverridesMap;
    } = {}) => {
      const sc = opts.scenario ?? scenario;
      const eff = opts.effortOffset ?? effortOffset;
      const tg = opts.targetGpa ?? targetGpa;
      const it = opts.iterations ?? iterations;
      const showCum = opts.showCumulativeTracker ?? showCumulativeTracker;
      const pg = opts.priorCumulativeGpa ?? priorCumulativeGpa;
      const pc = opts.priorCredits ?? priorCredits;
      const pw = opts.historicalPriorWeight !== undefined ? opts.historicalPriorWeight : historicalPriorWeight;
      const gs = opts.gradingScale ?? gradingScale;
      const co = opts.courseOverrides ?? courseOverrides;

      const safePriorGpa = showCum && !isNaN(pg) ? pg : null;
      const safePriorCredits = showCum && !isNaN(pc) ? pc : null;

      const simOptions: SimulationOptions = {
        scenario: sc,
        iterations: it,
        targetGpa: tg,
        effortOffset: sc === "custom" ? eff : undefined,
        priorCumulativeGpa: safePriorGpa,
        priorCredits: safePriorCredits,
        historicalPriorWeight: pw,
        gradingScale: gs,
        courseOverrides: co,
      };

      const reqId = ++latestReqIdRef.current;

      // Always cancel previous in-flight request
      if (simAbortRef.current) {
        simAbortRef.current.abort();
      }

      if (!isAuthenticated) {
        // Local real-time Monte Carlo engine for demo / offline mode
        const currentCourses = coursesRef.current;
        if (currentCourses.length > 0) {
          const localRes = runLocalMonteCarloSimulation(currentCourses, simOptions);
          if (reqId === latestReqIdRef.current) {
            setData((prev) => (prev ? { ...prev, simulation: localRes } : null));
            setSaveFeedback(null);
          }
        }
        return;
      }

      const controller = new AbortController();
      simAbortRef.current = controller;
      setIsSimulating(true);

      try {
        const res = await runMonteCarloSimulation(simOptions, controller.signal);
        if (reqId === latestReqIdRef.current) {
          setData((prev) => (prev ? { ...prev, simulation: res } : null));
          setSaveFeedback(null);
        }
      } catch (err: unknown) {
        if (err instanceof Error && err.name === "AbortError") return;
        // Graceful fallback to local Monte Carlo so UI always responds
        const currentCourses = coursesRef.current;
        if (currentCourses.length > 0 && reqId === latestReqIdRef.current) {
          const fallbackRes = runLocalMonteCarloSimulation(currentCourses, simOptions);
          setData((prev) => (prev ? { ...prev, simulation: fallbackRes } : null));
          setSaveFeedback("Simulated locally (backend unreachable).");
        }
      } finally {
        if (reqId === latestReqIdRef.current) {
          setIsSimulating(false);
        }
      }
    },
    [
      scenario,
      effortOffset,
      targetGpa,
      iterations,
      showCumulativeTracker,
      priorCumulativeGpa,
      priorCredits,
      historicalPriorWeight,
      gradingScale,
      courseOverrides,
      isAuthenticated,
    ],
  );

  // Trigger simulation either immediately (button clicks) or debounced (sliders/inputs)
  const triggerSimulation = useCallback(
    (
      opts: Parameters<typeof executeSimulation>[0] = {},
      debounced: boolean = false,
    ) => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
      if (debounced) {
        debounceTimerRef.current = setTimeout(() => {
          executeSimulation(opts);
        }, 150);
      } else {
        executeSimulation(opts);
      }
    },
    [executeSimulation],
  );

  const handleScenarioChange = (newScenario: "baseline" | "pessimistic" | "optimistic" | "custom") => {
    setScenario(newScenario);
    let eff = 0;
    if (newScenario === "optimistic") eff = 6;
    else if (newScenario === "pessimistic") eff = -8;
    else if (newScenario === "custom") eff = effortOffset;
    setEffortOffset(eff);
    triggerSimulation({ scenario: newScenario, effortOffset: eff }, false);
  };

  const handleForceCanvasSync = async () => {
    setIsSyncing(true);
    try {
      const refreshed = await getMonteCarloInitialData(undefined, true);
      applyInitialPayload(refreshed, true);
      setSaveFeedback("Synchronized latest Canvas assignments and grades.");
    } catch {
      setSaveFeedback("Canvas sync unavailable in offline/demo mode.");
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSavePersonalization = async () => {
    setIsSavingProfile(true);
    try {
      if (typeof window !== "undefined") {
        window.localStorage.setItem(
          LOCAL_STORAGE_KEY,
          JSON.stringify({
            priorCumulativeGpa,
            priorCredits,
            targetGpa,
            scenario,
            historicalPriorWeight,
            gradingScale,
            courseOverrides,
          }),
        );
      }

      if (isAuthenticated) {
        const cleanedPrefs: Record<string, { professorName?: string; creditHours?: number; effortOffset?: number }> = {};
        for (const [cid, ov] of Object.entries(courseOverrides)) {
          cleanedPrefs[cid] = {
            ...(ov.professorName ? { professorName: ov.professorName } : {}),
            ...(typeof ov.creditHours === "number" ? { creditHours: ov.creditHours } : {}),
            ...(typeof ov.effortOffset === "number" ? { effortOffset: ov.effortOffset } : {}),
          };
        }
        await saveMonteCarloProfile({
          priorCumulativeGpa: isNaN(priorCumulativeGpa) ? null : priorCumulativeGpa,
          priorCredits: isNaN(priorCredits) ? null : priorCredits,
          targetGpa,
          preferredScenario: scenario,
          historicalPriorWeight,
          gradingScale,
          coursePreferences: cleanedPrefs,
        });
        setSaveFeedback("Personalization profile saved to your account.");
      } else {
        setSaveFeedback("Personalization saved locally in browser.");
      }
    } catch {
      setSaveFeedback("Failed to persist profile to server.");
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleSaveCreditHours = async (courseId: string, credits: number) => {
    setIsSavingCredits(courseId);
    try {
      if (isAuthenticated) {
        await saveCourseCreditHours(courseId, credits);
      }
      setData((prev) => {
        if (!prev) return null;
        const updatedCourses = prev.courses.map((c) =>
          c.courseID === courseId ? { ...c, creditHours: credits, creditSource: "user" as const } : c
        );
        return { ...prev, courses: updatedCourses };
      });
      const nextOverrides: CourseOverridesMap = {
        ...courseOverrides,
        [courseId]: { ...(courseOverrides[courseId] || {}), creditHours: credits },
      };
      setCourseOverrides(nextOverrides);
      setEditingCreditCourseId(null);
      setSaveFeedback("Credit hours updated.");
      triggerSimulation({ courseOverrides: nextOverrides }, false);
    } catch {
      setSaveFeedback("Failed to save credit hours to server.");
    } finally {
      setIsSavingCredits(null);
    }
  };

  const handleCourseProfessorChange = (courseId: string, professorName: string) => {
    const nextOverrides: CourseOverridesMap = {
      ...courseOverrides,
      [courseId]: {
        ...(courseOverrides[courseId] || {}),
        professorName: professorName || undefined,
      },
    };
    setCourseOverrides(nextOverrides);
    triggerSimulation({ courseOverrides: nextOverrides }, false);
  };

  const handleCourseEffortChange = (courseId: string, offset: number) => {
    const nextOverrides: CourseOverridesMap = {
      ...courseOverrides,
      [courseId]: {
        ...(courseOverrides[courseId] || {}),
        effortOffset: offset,
      },
    };
    setCourseOverrides(nextOverrides);
    triggerSimulation({ courseOverrides: nextOverrides }, true);
  };

  // Accurate target probability directly from simulation.probabilities.pTarget
  const targetProbabilityPercent = useMemo(() => {
    if (!simulation) return 0;
    if (simulation.probabilities.pTarget !== null && simulation.probabilities.pTarget !== undefined) {
      return Math.round(simulation.probabilities.pTarget * 100);
    }
    if (targetGpa >= 4.0) return Math.round(simulation.probabilities.p40 * 100);
    if (targetGpa >= 3.8) return Math.round(simulation.probabilities.p38 * 100);
    if (targetGpa >= 3.5) return Math.round(simulation.probabilities.p35 * 100);
    if (targetGpa >= 3.0) return Math.round(simulation.probabilities.p30 * 100);
    return Math.round(simulation.probabilities.p35 * 100);
  }, [simulation, targetGpa]);

  if (loading) {
    return (
      <div className="p-6 md:p-8 space-y-6 max-w-7xl mx-auto">
        <div className="flex items-center justify-between">
          <div className="space-y-2">
            <Skeleton className="h-8 w-64 rounded-lg" />
            <Skeleton className="h-4 w-96 rounded-md" />
          </div>
          <Skeleton className="h-10 w-32 rounded-xl" />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <Skeleton className="h-32 rounded-2xl" />
          <Skeleton className="h-32 rounded-2xl" />
          <Skeleton className="h-32 rounded-2xl" />
          <Skeleton className="h-32 rounded-2xl" />
        </div>
        <Skeleton className="h-96 rounded-2xl" />
      </div>
    );
  }

  const gpaDelta = simulation?.summary.gpaDelta ?? 0;
  const scenarioComp = simulation?.summary.scenarioComparison;

  return (
    <div className="min-h-screen bg-background text-foreground pb-16">
      {/* Top Banner / Header */}
      <header className="border-b border-border/60 bg-card/40 backdrop-blur-md sticky top-0 z-20 px-6 py-4">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400">
              <HugeiconsIcon icon={ChartHistogramIcon} className="size-6" strokeWidth={2} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl md:text-2xl font-extrabold tracking-tight">
                  Monte Carlo Simulator
                </h1>
                <Badge
                  variant="outline"
                  className="border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 text-[10px] font-semibold uppercase tracking-wider"
                >
                  <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse mr-1.5" />
                  {isAuthenticated ? "Canvas Sync Active" : "Interactive Demo Mode"}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">
                Correlated grade forecasting anchored to <strong className="text-foreground">UNCC Historical Distributions</strong>, your <strong className="text-foreground">Prior GPA</strong> &amp; <strong className="text-foreground">{simulation?.summary.totalAssignmentsLeft ?? 0} Remaining Assignments</strong>
              </p>
            </div>
          </div>

          {/* Quick Actions */}
          <div className="flex items-center gap-2 flex-wrap">
            {isAuthenticated && (
              <Button
                variant="outline"
                size="sm"
                onClick={handleForceCanvasSync}
                disabled={isSyncing}
                className="text-xs rounded-xl h-9 border-border/80"
              >
                <HugeiconsIcon icon={ReloadIcon} className={`size-3.5 mr-1.5 text-muted-foreground ${isSyncing ? "animate-spin" : ""}`} />
                {isSyncing ? "Syncing..." : "Sync Canvas"}
              </Button>
            )}

            <Button
              variant="outline"
              size="sm"
              onClick={handleSavePersonalization}
              disabled={isSavingProfile}
              className="text-xs rounded-xl h-9 border-emerald-500/40 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/10"
            >
              <HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-3.5 mr-1.5" />
              {isSavingProfile ? "Saving..." : "Save Profile"}
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setCourseOverrides({});
                setScenario("baseline");
                setEffortOffset(0);
                setHistoricalPriorWeight(null);
                setGradingScale("uncc");
                triggerSimulation({
                  courseOverrides: {},
                  scenario: "baseline",
                  effortOffset: 0,
                  historicalPriorWeight: null,
                  gradingScale: "uncc",
                }, false);
              }}
              className="text-xs rounded-xl h-9 border-border/80"
            >
              <HugeiconsIcon icon={ReloadIcon} className="size-3.5 mr-1.5 text-muted-foreground" />
              Reset Overrides
            </Button>

            <Button
              size="sm"
              onClick={() => triggerSimulation({}, false)}
              disabled={isSimulating}
              className="bg-emerald-600 hover:bg-emerald-700 text-white dark:bg-emerald-500 dark:hover:bg-emerald-600 rounded-xl h-9 text-xs font-semibold shadow-xs"
            >
              {isSimulating ? (
                <>
                  <HugeiconsIcon icon={Loading03Icon} className="size-3.5 mr-1.5 animate-spin" />
                  Simulating...
                </>
              ) : (
                <>
                  <HugeiconsIcon icon={SparklesIcon} className="size-3.5 mr-1.5" />
                  Run {iterations.toLocaleString()} Trials
                </>
              )}
            </Button>
          </div>
        </div>

        {saveFeedback && (
          <div className="max-w-7xl mx-auto mt-2">
            <p className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">
              {saveFeedback}
            </p>
          </div>
        )}
      </header>

      <div className="max-w-7xl mx-auto px-6 pt-6 space-y-6">
        {/* PRIMARY HERO: CURRENT GPA VS PROJECTED GPA BASED ON REMAINING ASSIGNMENTS */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Box 1: Current In-Progress GPA */}
          <Card className="p-6 border-border/80 bg-card/60 backdrop-blur-md rounded-2xl shadow-xs flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Current Semester GPA
                </span>
                <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
                  Locked In ({simulation?.summary.completedWorkloadPercent.toFixed(0)}%)
                </span>
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-4xl font-extrabold tracking-tight font-sans text-foreground">
                  {simulation?.summary.currentSemesterGpa.toFixed(2) ?? "3.40"}
                </span>
                <span className="text-xs text-muted-foreground font-mono">
                  from {simulation?.summary.totalAssignmentsCompleted} completed
                </span>
              </div>
              <p className="text-xs text-muted-foreground mt-2 leading-relaxed">
                Calculated from your verified in-progress grades across {courses.length} active classes ({gradingScale === "plus_minus" ? "+/- scale" : "UNCC 4.0 scale"}).
              </p>
            </div>

            <div className="pt-3 border-t border-border/60 mt-4 flex items-center justify-between text-xs text-muted-foreground">
              <span>Semester Credits: <strong className="text-foreground">{simulation?.summary.totalCredits ?? 15} cr</strong></span>
              <span>Floor GPA: <strong className="text-foreground">{simulation?.summary.minPossibleGpa.toFixed(2)}</strong></span>
            </div>
          </Card>

          {/* Box 2: Assignments Left (Uncertainty Driver) */}
          <Card className="p-6 border-border/80 bg-card/60 backdrop-blur-md rounded-2xl shadow-xs flex flex-col justify-between border-l-4 border-l-indigo-500">
            <div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                  Assignments Left To Decide
                </span>
                <span className="text-[10px] font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-500/10 px-2 py-0.5 rounded-full border border-indigo-500/20">
                  Pending ({simulation?.summary.remainingWorkloadPercent.toFixed(0)}%)
                </span>
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-4xl font-extrabold tracking-tight font-sans text-indigo-600 dark:text-indigo-400">
                  {simulation?.summary.totalAssignmentsLeft}
                </span>
                <span className="text-xs text-muted-foreground font-medium">
                  upcoming exams &amp; projects
                </span>
              </div>
              <p className="text-xs text-muted-foreground mt-2 leading-relaxed">
                <strong className="text-foreground">{simulation?.summary.remainingWorkloadPercent.toFixed(0)}%</strong> of your total semester grade is still to be determined by these remaining assignments.
              </p>
            </div>

            <div className="pt-3 border-t border-border/60 mt-4 flex items-center justify-between text-xs text-muted-foreground">
              <span>Max Ceiling (100% on left):</span>
              <span className="font-mono font-bold text-foreground">{simulation?.summary.maxPossibleGpa.toFixed(2)} Max GPA</span>
            </div>
          </Card>

          {/* Box 3: Projected Final GPA */}
          <Card className="p-6 border-border/80 bg-card/60 backdrop-blur-md rounded-2xl shadow-xs flex flex-col justify-between border-l-4 border-l-emerald-500">
            <div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                  Projected Final GPA
                </span>
                <div className="flex items-center gap-1 font-mono text-xs font-bold">
                  {gpaDelta > 0 ? (
                    <span className="text-emerald-600 dark:text-emerald-400 flex items-center">
                      <HugeiconsIcon icon={ArrowUp01Icon} className="size-3.5" />+{gpaDelta.toFixed(2)}
                    </span>
                  ) : gpaDelta < 0 ? (
                    <span className="text-amber-600 dark:text-amber-400 flex items-center">
                      <HugeiconsIcon icon={ArrowDown01Icon} className="size-3.5" />{gpaDelta.toFixed(2)}
                    </span>
                  ) : (
                    <span className="text-muted-foreground">±0.00</span>
                  )}
                </div>
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-4xl font-extrabold tracking-tight font-sans text-emerald-600 dark:text-emerald-400">
                  {simulation?.summary.expectedGpa.toFixed(2)}
                </span>
                <span className="text-xs text-muted-foreground font-mono">
                  ±{simulation?.summary.stdDevGpa.toFixed(2)} σ
                </span>
              </div>
              <p className="text-xs text-muted-foreground mt-2 leading-relaxed">
                Expected semester outcome across {iterations.toLocaleString()} correlated trials calibrated by course &amp; professor history.
              </p>
            </div>

            <div className="pt-3 border-t border-border/60 mt-4 flex items-center justify-between text-xs text-muted-foreground">
              <span>95% Confidence Band:</span>
              <span className="font-mono font-bold text-foreground">
                [{simulation?.summary.confidenceInterval95[0].toFixed(2)} - {simulation?.summary.confidenceInterval95[1].toFixed(2)}]
              </span>
            </div>
          </Card>
        </div>

        {/* SCENARIO SENSITIVITY STRIP */}
        {scenarioComp && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <button
              type="button"
              onClick={() => handleScenarioChange("pessimistic")}
              className={`p-3.5 rounded-xl border text-left transition-all flex items-center justify-between ${
                scenario === "pessimistic"
                  ? "border-rose-500/60 bg-rose-500/10"
                  : "border-border/70 bg-card/50 hover:bg-muted/30"
              }`}
            >
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400">
                  Rough Finals (-8%)
                </p>
                <p className="text-[11px] text-muted-foreground">Downside stress test</p>
              </div>
              <span className="text-xl font-extrabold font-mono text-rose-600 dark:text-rose-400">
                {scenarioComp.pessimistic.toFixed(2)}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleScenarioChange("baseline")}
              className={`p-3.5 rounded-xl border text-left transition-all flex items-center justify-between ${
                scenario === "baseline"
                  ? "border-emerald-500/60 bg-emerald-500/10"
                  : "border-border/70 bg-card/50 hover:bg-muted/30"
              }`}
            >
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                  Realistic Baseline (0%)
                </p>
                <p className="text-[11px] text-muted-foreground">Historical + Prior blend</p>
              </div>
              <span className="text-xl font-extrabold font-mono text-emerald-600 dark:text-emerald-400">
                {scenarioComp.baseline.toFixed(2)}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleScenarioChange("optimistic")}
              className={`p-3.5 rounded-xl border text-left transition-all flex items-center justify-between ${
                scenario === "optimistic"
                  ? "border-amber-500/60 bg-amber-500/10"
                  : "border-border/70 bg-card/50 hover:bg-muted/30"
              }`}
            >
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                  High Effort Sprint (+6%)
                </p>
                <p className="text-[11px] text-muted-foreground">Upside target sprint</p>
              </div>
              <span className="text-xl font-extrabold font-mono text-amber-600 dark:text-amber-400">
                {scenarioComp.optimistic.toFixed(2)}
              </span>
            </button>
          </div>
        )}

        {/* CUMULATIVE GPA & DEGREE IMPACT TRACKER */}
        <Card className="p-5 border-border/80 bg-card/60 backdrop-blur-md rounded-2xl shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 flex-wrap">
              <HugeiconsIcon icon={GraduationCapIcon} className="size-5 text-emerald-500" />
              <h3 className="text-sm font-bold tracking-tight">
                Cumulative Transcript GPA &amp; Personal Prior
              </h3>
              {simulation?.summary.detectedPriorGpa !== null && simulation?.summary.detectedPriorGpa !== undefined && (
                <Badge variant="outline" className="text-[10px] border-indigo-500/30 bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
                  Canvas Past Terms Detected: {simulation.summary.detectedPriorGpa.toFixed(2)} GPA ({simulation.summary.detectedPriorCredits} cr)
                </Badge>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                const nextShow = !showCumulativeTracker;
                setShowCumulativeTracker(nextShow);
                triggerSimulation({ showCumulativeTracker: nextShow }, false);
              }}
              className="text-xs text-muted-foreground hover:text-foreground font-medium underline text-left"
            >
              {showCumulativeTracker ? "Collapse Prior Settings" : "Configure Prior Cumulative Credits"}
            </button>
          </div>

          {showCumulativeTracker && (
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 pt-2">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-muted-foreground">
                  Prior Cumulative GPA (Before Term)
                </label>
                <input
                  type="number"
                  min="0.0"
                  max="4.0"
                  step="0.01"
                  value={isNaN(priorCumulativeGpa) ? "" : priorCumulativeGpa}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    setPriorCumulativeGpa(val);
                    if (!isNaN(val) && val >= 0 && val <= 4) {
                      triggerSimulation({ priorCumulativeGpa: val }, true);
                    }
                  }}
                  className="w-full px-3 py-1.5 text-xs font-mono rounded-lg border border-border bg-background"
                />
                <p className="text-[10px] text-muted-foreground">
                  Also calibrates your expected course performance prior
                </p>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-muted-foreground">
                  Prior Completed Credits
                </label>
                <input
                  type="number"
                  min="0"
                  max="180"
                  step="1"
                  value={isNaN(priorCredits) ? "" : priorCredits}
                  onChange={(e) => {
                    const val = parseInt(e.target.value, 10);
                    setPriorCredits(val);
                    if (!isNaN(val) && val >= 0) {
                      triggerSimulation({ priorCredits: val }, true);
                    }
                  }}
                  className="w-full px-3 py-1.5 text-xs font-mono rounded-lg border border-border bg-background"
                />
              </div>

              <div className="p-3 rounded-xl bg-muted/20 border border-border/60 text-xs">
                <span className="text-muted-foreground block text-[11px]">Current Cumulative GPA</span>
                <span className="text-lg font-bold font-mono text-foreground mt-0.5 block">
                  {simulation?.summary.currentCumulativeGpa?.toFixed(2) ?? "—"}
                </span>
                <span className="text-[10px] text-muted-foreground">
                  Includes past {isNaN(priorCredits) ? 0 : priorCredits} cr + {simulation?.summary.totalCredits ?? 15} cr in-progress
                </span>
              </div>

              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs">
                <span className="text-emerald-700 dark:text-emerald-400 font-semibold block text-[11px]">
                  Projected New Cumulative GPA
                </span>
                <span className="text-lg font-bold font-mono text-emerald-600 dark:text-emerald-400 mt-0.5 block">
                  {simulation?.summary.projectedCumulativeGpa?.toFixed(2) ?? "—"}
                </span>
                <span className="text-[10px] text-muted-foreground">
                  Estimated transcript standing after all remaining work
                </span>
              </div>
            </div>
          )}
        </Card>

        {/* Interactive Controls & Scenario Bar */}
        <Card className="p-5 border-border/80 bg-card/60 backdrop-blur-md rounded-2xl shadow-xs space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            {/* Scenario Buttons */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
                <HugeiconsIcon icon={SlidersHorizontalIcon} className="size-3.5 text-emerald-500" />
                Effort Bias On Assignments Left
              </label>
              <div className="inline-flex flex-wrap rounded-xl p-1 bg-muted/40 border border-border/60">
                <button
                  type="button"
                  onClick={() => handleScenarioChange("pessimistic")}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-all ${
                    scenario === "pessimistic"
                      ? "bg-rose-500/15 text-rose-700 dark:text-rose-400 font-semibold shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Rough Finals (-8%)
                </button>
                <button
                  type="button"
                  onClick={() => handleScenarioChange("baseline")}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-all ${
                    scenario === "baseline"
                      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 font-semibold shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Realistic Velocity
                </button>
                <button
                  type="button"
                  onClick={() => handleScenarioChange("optimistic")}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-all ${
                    scenario === "optimistic"
                      ? "bg-amber-500/15 text-amber-700 dark:text-amber-400 font-semibold shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  High Effort Sprint (+6%)
                </button>
                <button
                  type="button"
                  onClick={() => handleScenarioChange("custom")}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-all ${
                    scenario === "custom"
                      ? "bg-indigo-500/15 text-indigo-700 dark:text-indigo-400 font-semibold shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Custom Bias
                </button>
              </div>
            </div>

            {/* Target GPA Goal Slider */}
            <div className="space-y-1.5 min-w-[260px]">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
                  <HugeiconsIcon icon={Target01Icon} className="size-3.5 text-emerald-500" />
                  Target Goal GPA
                </span>
                <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400 text-sm">
                  {targetGpa.toFixed(2)} ({targetProbabilityPercent}% probability)
                </span>
              </div>
              <input
                type="range"
                min="2.0"
                max="4.0"
                step="0.05"
                value={targetGpa}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  setTargetGpa(val);
                  triggerSimulation({ targetGpa: val }, true);
                }}
                className="w-full accent-emerald-500 cursor-pointer h-2 bg-muted rounded-lg"
              />
              <div className="flex justify-between text-[10px] text-muted-foreground font-mono">
                <span onClick={() => { setTargetGpa(3.0); triggerSimulation({ targetGpa: 3.0 }, false); }} className="cursor-pointer hover:underline">
                  3.0 Good
                </span>
                <span onClick={() => { setTargetGpa(3.5); triggerSimulation({ targetGpa: 3.5 }, false); }} className="cursor-pointer hover:underline">
                  3.5 Dean&apos;s
                </span>
                <span onClick={() => { setTargetGpa(3.8); triggerSimulation({ targetGpa: 3.8 }, false); }} className="cursor-pointer hover:underline">
                  3.8 Honors
                </span>
                <span onClick={() => { setTargetGpa(4.0); triggerSimulation({ targetGpa: 4.0 }, false); }} className="cursor-pointer hover:underline">
                  4.0 Max
                </span>
              </div>
            </div>

            {/* Iterations Selector */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider block">
                Monte Carlo Iterations
              </label>
              <div className="flex items-center gap-1.5">
                {[1000, 5000, 10000].map((num) => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => {
                      setIterations(num);
                      triggerSimulation({ iterations: num }, false);
                    }}
                    className={`px-2.5 py-1.5 text-xs font-mono rounded-lg border transition-all ${
                      iterations === num
                        ? "border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 font-bold"
                        : "border-border/60 text-muted-foreground hover:bg-muted/40"
                    }`}
                  >
                    {num.toLocaleString()}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Historical Prior Weight + Grading Scale Controls */}
          <div className="pt-3 border-t border-border/60 grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-muted-foreground">
                  Historical + Prior GPA Weight
                </span>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">
                    {historicalPriorWeight === null
                      ? "Adaptive Auto"
                      : `${Math.round(historicalPriorWeight * 100)}% Prior`}
                  </span>
                  {historicalPriorWeight !== null && (
                    <button
                      type="button"
                      onClick={() => {
                        setHistoricalPriorWeight(null);
                        triggerSimulation({ historicalPriorWeight: null }, false);
                      }}
                      className="text-[10px] underline text-muted-foreground hover:text-foreground"
                    >
                      Auto
                    </button>
                  )}
                </div>
              </div>
              <input
                type="range"
                min="0"
                max="60"
                step="5"
                value={historicalPriorWeight === null ? 25 : Math.round(historicalPriorWeight * 100)}
                onChange={(e) => {
                  const pct = parseInt(e.target.value, 10);
                  const w = pct / 100;
                  setHistoricalPriorWeight(w);
                  triggerSimulation({ historicalPriorWeight: w }, true);
                }}
                className="w-full accent-indigo-500 cursor-pointer h-2 bg-muted rounded-lg"
              />
              <p className="text-[10px] text-muted-foreground">
                Controls how strongly UNCC historical difficulty &amp; your prior GPA pull against current Canvas scores.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <span className="text-xs font-semibold text-muted-foreground block">
                  University Grading Scale
                </span>
                <span className="text-[10px] text-muted-foreground">
                  UNCC uses whole letters (A/B/C/D/F) by default; toggle +/- if a department uses A-/B+.
                </span>
              </div>
              <div className="inline-flex rounded-xl p-1 bg-muted/40 border border-border/60 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setGradingScale("uncc");
                    triggerSimulation({ gradingScale: "uncc" }, false);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-all ${
                    gradingScale === "uncc"
                      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 font-semibold"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  UNCC Standard
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setGradingScale("plus_minus");
                    triggerSimulation({ gradingScale: "plus_minus" }, false);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-all ${
                    gradingScale === "plus_minus"
                      ? "bg-indigo-500/15 text-indigo-700 dark:text-indigo-400 font-semibold"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  +/- Scale
                </button>
              </div>
            </div>
          </div>

          {scenario === "custom" && (
            <div className="pt-3 border-t border-border/60 flex flex-col md:flex-row items-center gap-4">
              <span className="text-xs font-semibold text-muted-foreground whitespace-nowrap">
                Effort Bias: {effortOffset > 0 ? `+${effortOffset}%` : `${effortOffset}%`}
              </span>
              <input
                type="range"
                min="-20"
                max="20"
                step="1"
                value={effortOffset}
                onChange={(e) => {
                  const val = parseInt(e.target.value, 10);
                  setEffortOffset(val);
                  triggerSimulation({ scenario: "custom", effortOffset: val }, true);
                }}
                className="w-full accent-indigo-500 cursor-pointer h-2 bg-muted rounded-lg"
              />
              <span className="text-xs text-muted-foreground/80 font-mono text-right whitespace-nowrap">
                Simulates scoring higher/lower on all remaining coursework
              </span>
            </div>
          )}
        </Card>

        {/* Navigation Tabs */}
        <div className="border-b border-border/60 flex items-center gap-6 overflow-x-auto select-none pt-2">
          <button
            type="button"
            onClick={() => setActiveTab("overview")}
            className={`pb-3 text-xs font-semibold transition-colors relative whitespace-nowrap ${
              activeTab === "overview"
                ? "text-emerald-600 dark:text-emerald-400"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            GPA Probability Density Curve
            {activeTab === "overview" && (
              <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-emerald-500 rounded-full" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("courses")}
            className={`pb-3 text-xs font-semibold transition-colors relative whitespace-nowrap ${
              activeTab === "courses"
                ? "text-emerald-600 dark:text-emerald-400"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Classes, Professors &amp; Assignments ({courses.length})
            {activeTab === "courses" && (
              <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-emerald-500 rounded-full" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("assignments")}
            className={`pb-3 text-xs font-semibold transition-colors relative whitespace-nowrap ${
              activeTab === "assignments"
                ? "text-emerald-600 dark:text-emerald-400"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Remaining Assignment Leverage ({simulation?.assignmentLeverage.length ?? 0})
            {activeTab === "assignments" && (
              <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-emerald-500 rounded-full" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("methodology")}
            className={`pb-3 text-xs font-semibold transition-colors relative whitespace-nowrap ${
              activeTab === "methodology"
                ? "text-emerald-600 dark:text-emerald-400"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            UNCC Historical Data &amp; Formulation
            {activeTab === "methodology" && (
              <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-emerald-500 rounded-full" />
            )}
          </button>
        </div>

        {/* TAB 1: OVERVIEW & HISTOGRAM */}
        {activeTab === "overview" && (
          <div className="space-y-6">
            <Card className="p-6 border-border/80 bg-card/60 backdrop-blur-md rounded-2xl shadow-xs space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold tracking-tight">
                    Monte Carlo Probability Distribution ({iterations.toLocaleString()} Stochastic Trials)
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Projected outcomes showing the shift from your <strong className="text-foreground">Current GPA ({simulation?.summary.currentSemesterGpa.toFixed(2)})</strong> to your Final Semester GPA
                  </p>
                </div>
                <div className="flex items-center gap-3 text-xs">
                  <span className="flex items-center gap-1.5 text-foreground font-medium">
                    <span className="size-2 rounded-full bg-slate-400" />
                    Current: {simulation?.summary.currentSemesterGpa.toFixed(2)}
                  </span>
                  <span className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-medium">
                    <span className="size-2 rounded-full bg-emerald-500" />
                    Projected Mean: {simulation?.summary.expectedGpa.toFixed(2)}
                  </span>
                  <span className="flex items-center gap-1.5 text-indigo-500 font-medium">
                    <span className="size-2 rounded-full bg-indigo-500" />
                    Target: {targetGpa.toFixed(2)}
                  </span>
                </div>
              </div>

              {/* Recharts BarChart Histogram */}
              <div className="h-72 w-full pt-4">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={simulation?.histogram || []} margin={{ top: 10, right: 10, left: -20, bottom: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 10, fill: "currentColor" }}
                      interval={1}
                      stroke="currentColor"
                      opacity={0.5}
                    />
                    <YAxis
                      tick={{ fontSize: 10, fill: "currentColor" }}
                      stroke="currentColor"
                      opacity={0.5}
                      tickFormatter={(val) => `${val}`}
                    />
                    <Tooltip
                      content={({ active, payload }) => {
                        if (active && payload && payload.length) {
                          const item = payload[0].payload;
                          return (
                            <div className="p-3 bg-popover/95 backdrop-blur-md border border-border rounded-xl shadow-lg text-xs space-y-1">
                              <p className="font-bold text-foreground">GPA Range: {item.label}</p>
                              <p className="text-emerald-600 dark:text-emerald-400 font-medium">
                                Trials in Bin: {item.count.toLocaleString()} ({(item.frequency * 100).toFixed(1)}%)
                              </p>
                              <p className="text-muted-foreground font-mono">
                                Cumulative Probability: {(item.cumulative * 100).toFixed(1)}%
                              </p>
                            </div>
                          );
                        }
                        return null;
                      }}
                    />
                    <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                      {(simulation?.histogram || []).map((entry, index) => {
                        const isAboveTarget = entry.binStart >= targetGpa;
                        const isNearMean =
                          Math.abs(entry.binStart - (simulation?.summary.expectedGpa ?? 3.5)) < 0.15;
                        return (
                          <Cell
                            key={`cell-${index}`}
                            fill={
                              isAboveTarget
                                ? "rgba(16, 185, 129, 0.75)"
                                : isNearMean
                                ? "rgba(99, 102, 241, 0.75)"
                                : "rgba(100, 116, 139, 0.45)"
                            }
                          />
                        );
                      })}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="flex flex-wrap items-center justify-between pt-3 border-t border-border/60 text-xs text-muted-foreground gap-2">
                <div className="flex items-center gap-4">
                  <span>
                    Current GPA: <strong className="text-foreground font-mono">{simulation?.summary.currentSemesterGpa.toFixed(2)}</strong>
                  </span>
                  <span>
                    Projected: <strong className="text-emerald-600 dark:text-emerald-400 font-mono">{simulation?.summary.expectedGpa.toFixed(2)}</strong>
                  </span>
                  <span>
                    Max Ceiling: <strong className="text-foreground font-mono">{simulation?.summary.maxPossibleGpa.toFixed(2)}</strong>
                  </span>
                </div>
                <div className="font-mono text-[11px] text-muted-foreground/80">
                  Execution Time: {simulation?.metadata.executionTimeMs}ms
                </div>
              </div>
            </Card>

            {/* Grade Milestone Probability Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {[
                { label: "Perfect 4.0", prob: simulation?.probabilities.p40 ?? 0, color: "text-emerald-600 dark:text-emerald-400" },
                { label: "Summa (≥3.8)", prob: simulation?.probabilities.p38 ?? 0, color: "text-emerald-500" },
                { label: "Dean's List (≥3.5)", prob: simulation?.probabilities.p35 ?? 0, color: "text-indigo-500 font-bold" },
                { label: "Good (≥3.0)", prob: simulation?.probabilities.p30 ?? 0, color: "text-foreground font-semibold" },
                { label: "Passing (≥2.5)", prob: simulation?.probabilities.p25 ?? 0, color: "text-muted-foreground" },
                { label: "Standing (≥2.0)", prob: simulation?.probabilities.p20 ?? 0, color: "text-muted-foreground" },
              ].map((bracket, idx) => (
                <Card key={idx} className="p-3.5 border-border/70 bg-card/40 rounded-xl text-center space-y-1">
                  <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">
                    {bracket.label}
                  </p>
                  <p className={`text-xl font-extrabold font-mono ${bracket.color}`}>
                    {Math.round(bracket.prob * 100)}%
                  </p>
                </Card>
              ))}
            </div>
          </div>
        )}

        {/* TAB 2: CLASSES, PROFESSORS & ASSIGNMENTS LEFT */}
        {activeTab === "courses" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold tracking-tight">
                  Class-by-Class Breakdown, UNCC Professor Calibration &amp; Assignments Left
                </h3>
                <p className="text-xs text-muted-foreground">
                  Select your exact professor, tune per-course study effort offsets, edit credit hours, and see required scores.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {simulation?.courses.map((course) => {
                const isEditing = editingCreditCourseId === course.courseID;
                const riskColor =
                  course.riskLevel === "High"
                    ? "text-rose-600 bg-rose-500/10 border-rose-500/30"
                    : course.riskLevel === "Moderate"
                    ? "text-amber-600 bg-amber-500/10 border-amber-500/30"
                    : "text-emerald-600 bg-emerald-500/10 border-emerald-500/30";
                const histPctBreakdown = calcDistPercentages(course.historicalDistribution);
                const courseEffort = courseOverrides[course.courseID]?.effortOffset ?? 0;

                return (
                  <Card
                    key={course.courseID}
                    className="p-5 border-border/80 bg-card/60 backdrop-blur-md rounded-2xl shadow-xs space-y-4 flex flex-col justify-between"
                  >
                    <div>
                      {/* Course Header */}
                      <div className="flex items-start justify-between gap-3">
                        <div className="truncate">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-bold text-muted-foreground">
                              {course.courseCode}
                            </span>
                            <Badge variant="outline" className={`text-[10px] font-semibold uppercase ${riskColor}`}>
                              {course.riskLevel} Risk
                            </Badge>
                          </div>
                          <h4 className="text-sm font-bold text-foreground mt-0.5 truncate" title={course.courseName}>
                            {course.courseName}
                          </h4>
                        </div>

                        {/* Credits Editor */}
                        <div className="shrink-0 flex items-center gap-1.5">
                          {isEditing ? (
                            <div className="flex items-center gap-1">
                              <input
                                type="number"
                                min="0.5"
                                max="12"
                                step="0.5"
                                value={tempCreditInput}
                                onChange={(e) => setTempCreditInput(e.target.value)}
                                className="w-14 px-2 py-1 text-xs border border-emerald-500 rounded-lg bg-background font-mono"
                              />
                              <Button
                                size="sm"
                                onClick={() => {
                                  const val = parseFloat(tempCreditInput);
                                  if (!isNaN(val) && val > 0) {
                                    handleSaveCreditHours(course.courseID, val);
                                  }
                                }}
                                disabled={isSavingCredits === course.courseID}
                                className="h-7 px-2 text-[10px] bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg"
                              >
                                Save
                              </Button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingCreditCourseId(course.courseID);
                                setTempCreditInput(String(course.creditHours));
                              }}
                              className="px-2 py-1 rounded-lg border border-border/80 bg-muted/30 hover:bg-muted text-xs font-mono font-medium flex items-center gap-1 transition-colors"
                              title="Click to edit course credit hours"
                            >
                              <span>{course.creditHours} cr</span>
                              <HugeiconsIcon icon={Edit02Icon} className="size-3 text-muted-foreground" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Current Score vs Projected Score */}
                      <div className="grid grid-cols-2 gap-2 mt-4 p-3 rounded-xl bg-muted/20 border border-border/50 text-xs">
                        <div>
                          <p className="text-muted-foreground text-[11px]">Current Score (Locked In)</p>
                          <p className="font-bold text-foreground font-sans mt-0.5 text-sm">
                            {course.currentScore !== null ? `${course.currentScore.toFixed(1)}%` : "—"}{" "}
                            <span className="text-muted-foreground font-mono">({course.currentGrade ?? "N/A"})</span>
                          </p>
                          <p className="text-[10px] text-muted-foreground/80 mt-0.5">
                            {course.completedWeightPercent}% done ({course.assignmentsCompletedCount} items)
                          </p>
                        </div>
                        <div>
                          <p className="text-muted-foreground text-[11px]">Projected Outcome</p>
                          <p className="font-bold text-emerald-600 dark:text-emerald-400 font-sans mt-0.5 text-sm">
                            {course.projectedScore.toFixed(1)}%{" "}
                            <span className="font-mono">({course.projectedGrade})</span>
                          </p>
                          <p className="text-[10px] text-muted-foreground/80 mt-0.5">
                            95% CI: {course.scoreConfidenceInterval95[0]}%–{course.scoreConfidenceInterval95[1]}%
                          </p>
                        </div>
                      </div>

                      {/* UNCC Historical Context, Professor Selector & Per-Course Effort */}
                      <div className="mt-3 p-3 rounded-xl bg-indigo-500/5 border border-indigo-500/20 space-y-2.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-indigo-700 dark:text-indigo-300">
                            UNCC Historical: {course.historicalAverageGpa !== null ? `${course.historicalAverageGpa.toFixed(2)} GPA` : "N/A"}
                            {course.historicalAveragePercent ? ` (~${course.historicalAveragePercent}%)` : ""}
                          </span>
                          {course.historicalTotalStudents ? (
                            <span className="text-[10px] font-mono text-muted-foreground">
                              {course.historicalTotalStudents.toLocaleString()} students
                            </span>
                          ) : null}
                        </div>

                        {histPctBreakdown && (
                          <div className="space-y-1">
                            <div className="h-1.5 w-full rounded-full overflow-hidden flex bg-muted/60">
                              <div style={{ width: `${histPctBreakdown.A}%` }} className="bg-emerald-500" title={`A: ${histPctBreakdown.A.toFixed(0)}%`} />
                              <div style={{ width: `${histPctBreakdown.B}%` }} className="bg-sky-500" title={`B: ${histPctBreakdown.B.toFixed(0)}%`} />
                              <div style={{ width: `${histPctBreakdown.C}%` }} className="bg-amber-500" title={`C: ${histPctBreakdown.C.toFixed(0)}%`} />
                              <div style={{ width: `${histPctBreakdown.D}%` }} className="bg-orange-500" title={`D: ${histPctBreakdown.D.toFixed(0)}%`} />
                              <div style={{ width: `${histPctBreakdown.F}%` }} className="bg-rose-500" title={`F: ${histPctBreakdown.F.toFixed(0)}%`} />
                              <div style={{ width: `${histPctBreakdown.W}%` }} className="bg-slate-400" title={`W: ${histPctBreakdown.W.toFixed(0)}%`} />
                            </div>
                            <div className="flex justify-between text-[10px] text-muted-foreground font-mono">
                              <span>A {histPctBreakdown.A.toFixed(0)}%</span>
                              <span>B {histPctBreakdown.B.toFixed(0)}%</span>
                              <span>C {histPctBreakdown.C.toFixed(0)}%</span>
                              <span>D/F {(histPctBreakdown.D + histPctBreakdown.F).toFixed(0)}%</span>
                              <span>W {histPctBreakdown.W.toFixed(0)}%</span>
                            </div>
                          </div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                          {course.historicalProfessors && course.historicalProfessors.length > 0 && (
                            <div>
                              <label className="text-[10px] font-semibold text-muted-foreground block mb-1">
                                Instructor Curve
                              </label>
                              <select
                                value={course.selectedProfessor || ""}
                                onChange={(e) => handleCourseProfessorChange(course.courseID, e.target.value)}
                                className="w-full px-2 py-1 text-[11px] rounded-lg border border-border bg-background"
                              >
                                <option value="">All UNCC Sections ({course.historicalAverageGpa?.toFixed(2) ?? "—"})</option>
                                {course.historicalProfessors.slice(0, 15).map((p) => (
                                  <option key={p.name} value={p.name}>
                                    {p.name} ({p.avgGpa !== null ? `${p.avgGpa.toFixed(2)} GPA` : "N/A"}, n={p.total})
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}

                          <div>
                            <div className="flex items-center justify-between text-[10px] mb-1">
                              <span className="font-semibold text-muted-foreground">Course Effort Adjust</span>
                              <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">
                                {courseEffort > 0 ? `+${courseEffort}%` : `${courseEffort}%`}
                              </span>
                            </div>
                            <input
                              type="range"
                              min="-15"
                              max="15"
                              step="1"
                              value={courseEffort}
                              onChange={(e) => handleCourseEffortChange(course.courseID, parseInt(e.target.value, 10))}
                              className="w-full accent-indigo-500 cursor-pointer h-1.5 bg-muted rounded-lg"
                            />
                          </div>
                        </div>
                      </div>

                      {/* Assignments Left in Course */}
                      <div className="mt-4 space-y-2">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-foreground flex items-center gap-1.5">
                            <HugeiconsIcon icon={Task01Icon} className="size-3.5 text-indigo-500" />
                            Assignments Left ({course.assignmentsLeftCount})
                          </span>
                          <span className="font-mono text-[11px] text-indigo-600 dark:text-indigo-400 font-medium">
                            {course.remainingWeightPercent}% of course left
                          </span>
                        </div>

                        {course.assignmentsLeft.length > 0 ? (
                          <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                            {course.assignmentsLeft.map((asgn) => (
                              <div
                                key={asgn.assignmentID}
                                className="p-2 rounded-lg bg-card border border-border/60 flex items-center justify-between text-xs"
                              >
                                <div className="truncate mr-2">
                                  <p className="font-medium text-foreground truncate">{asgn.name}</p>
                                  {asgn.dueAt && (
                                    <span className="text-[10px] text-muted-foreground">
                                      Due {new Date(asgn.dueAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                                    </span>
                                  )}
                                </div>
                                <div className="text-right shrink-0 font-mono text-[11px]">
                                  <span className="font-bold text-indigo-600 dark:text-indigo-400 block">
                                    {asgn.weightInCoursePercent}% of course
                                  </span>
                                  <span className="text-muted-foreground text-[10px]">
                                    ({asgn.points} pts)
                                  </span>
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p className="text-xs text-muted-foreground italic p-2 bg-muted/20 rounded-lg">
                            No remaining assignments detected for this course.
                          </p>
                        )}
                      </div>

                      {/* Grade Probabilities Bar */}
                      <div className="mt-4 space-y-1.5">
                        <div className="flex justify-between text-xs text-muted-foreground">
                          <span>Simulated Grade Probabilities</span>
                          <span className="font-mono text-emerald-600 dark:text-emerald-400 font-bold">
                            P(A) = {Math.round(course.gradeProbabilities.A * 100)}%
                          </span>
                        </div>
                        <div className="h-2.5 w-full rounded-full overflow-hidden flex bg-muted/60">
                          <div
                            style={{ width: `${course.gradeProbabilities.A * 100}%` }}
                            className="bg-emerald-500"
                            title={`A: ${(course.gradeProbabilities.A * 100).toFixed(1)}%`}
                          />
                          <div
                            style={{ width: `${course.gradeProbabilities.B * 100}%` }}
                            className="bg-sky-500"
                            title={`B: ${(course.gradeProbabilities.B * 100).toFixed(1)}%`}
                          />
                          <div
                            style={{ width: `${course.gradeProbabilities.C * 100}%` }}
                            className="bg-amber-500"
                            title={`C: ${(course.gradeProbabilities.C * 100).toFixed(1)}%`}
                          />
                          <div
                            style={{ width: `${course.gradeProbabilities.D * 100}%` }}
                            className="bg-orange-500"
                            title={`D: ${(course.gradeProbabilities.D * 100).toFixed(1)}%`}
                          />
                          <div
                            style={{ width: `${course.gradeProbabilities.F * 100}%` }}
                            className="bg-rose-500"
                            title={`F: ${(course.gradeProbabilities.F * 100).toFixed(1)}%`}
                          />
                        </div>
                      </div>
                    </div>

                    {/* What-If Target Solver Footer */}
                    <div className="pt-3 border-t border-border/60">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-1.5 flex items-center gap-1">
                        <HugeiconsIcon icon={Target01Icon} className="size-3 text-emerald-500" />
                        Remaining Average Required For:
                      </p>
                      <div className="grid grid-cols-3 gap-1.5 text-center">
                        <div className="p-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20">
                          <p className="text-[10px] text-emerald-700 dark:text-emerald-400 font-semibold">For &apos;A&apos; (≥90%)</p>
                          <p className="text-xs font-bold font-mono text-foreground mt-0.5">
                            {course.targetThresholds.scoreNeededForA !== null
                              ? course.targetThresholds.scoreNeededForA > 100
                                ? "Impossible"
                                : course.targetThresholds.scoreNeededForA <= 0
                                ? "Secured"
                                : `${course.targetThresholds.scoreNeededForA}%`
                              : "N/A"}
                          </p>
                        </div>
                        <div className="p-1.5 rounded-lg bg-sky-500/10 border border-sky-500/20">
                          <p className="text-[10px] text-sky-700 dark:text-sky-400 font-semibold">For &apos;B&apos; (≥80%)</p>
                          <p className="text-xs font-bold font-mono text-foreground mt-0.5">
                            {course.targetThresholds.scoreNeededForB !== null
                              ? course.targetThresholds.scoreNeededForB > 100
                                ? "Impossible"
                                : course.targetThresholds.scoreNeededForB <= 0
                                ? "Secured"
                                : `${course.targetThresholds.scoreNeededForB}%`
                              : "N/A"}
                          </p>
                        </div>
                        <div className="p-1.5 rounded-lg bg-amber-500/10 border border-amber-500/20">
                          <p className="text-[10px] text-amber-700 dark:text-amber-400 font-semibold">For &apos;C&apos; (≥70%)</p>
                          <p className="text-xs font-bold font-mono text-foreground mt-0.5">
                            {course.targetThresholds.scoreNeededForC !== null
                              ? course.targetThresholds.scoreNeededForC > 100
                                ? "Impossible"
                                : course.targetThresholds.scoreNeededForC <= 0
                                ? "Secured"
                                : `${course.targetThresholds.scoreNeededForC}%`
                              : "N/A"}
                          </p>
                        </div>
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 3: REMAINING ASSIGNMENT LEVERAGE RANKING */}
        {activeTab === "assignments" && (
          <div className="space-y-4">
            <div>
              <h3 className="text-base font-bold tracking-tight">
                Remaining Assignments Ranked by Semester GPA Impact
              </h3>
              <p className="text-xs text-muted-foreground">
                These are the unsubmitted coursework items that control your final GPA. Higher leverage means studying here yields the highest return.
              </p>
            </div>

            <Card className="p-0 border-border/80 bg-card/60 backdrop-blur-md rounded-2xl shadow-xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-muted/40 border-b border-border text-muted-foreground uppercase text-[10px] tracking-wider font-semibold">
                    <tr>
                      <th className="py-3 px-4">Rank</th>
                      <th className="py-3 px-4">Assignment Left</th>
                      <th className="py-3 px-4">Course</th>
                      <th className="py-3 px-4">Points</th>
                      <th className="py-3 px-4">Course Weight</th>
                      <th className="py-3 px-4">Semester Weight</th>
                      <th className="py-3 px-4">GPA Sensitivity (+10%)</th>
                      <th className="py-3 px-4">Priority Advisory</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {simulation?.assignmentLeverage.map((item, idx) => (
                      <tr key={item.assignmentID} className="hover:bg-muted/30 transition-colors">
                        <td className="py-3 px-4 font-mono font-bold text-muted-foreground">
                          #{idx + 1}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-foreground">{item.name}</div>
                          {item.dueAt && (
                            <span className="text-[10px] text-muted-foreground flex items-center gap-1 mt-0.5">
                              <HugeiconsIcon icon={Calendar03Icon} className="size-3" />
                              Due {new Date(item.dueAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 font-medium text-foreground">
                          {item.courseCode}
                        </td>
                        <td className="py-3 px-4 font-mono">
                          {item.points} pts
                        </td>
                        <td className="py-3 px-4 font-mono font-medium text-foreground">
                          {item.weightInCoursePercent.toFixed(1)}%
                        </td>
                        <td className="py-3 px-4">
                          <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                            {item.weightInSemesterPercent.toFixed(1)}%
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono font-bold text-indigo-600 dark:text-indigo-400">
                          +{item.gpaImpactPer10Percent.toFixed(3)} GPA
                        </td>
                        <td className="py-3 px-4">
                          <span className="text-muted-foreground text-[11px]">
                            {item.recommendation}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        )}

        {/* TAB 4: LIVE UNCC HISTORICAL DATA & METHODOLOGY */}
        {activeTab === "methodology" && (
          <div className="space-y-4">
            {/* Live UNCC Historical Course & Professor Table */}
            <Card className="p-6 border-border/80 bg-card/60 backdrop-blur-md rounded-2xl shadow-xs space-y-4">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2">
                  <HugeiconsIcon icon={Book02Icon} className="size-5 text-indigo-500" />
                  <h3 className="text-base font-bold tracking-tight">
                    Your Enrolled Courses: Live UNCC Historical Grade Data
                  </h3>
                </div>
                <span className="text-xs text-muted-foreground">
                  Distribution-weighted centers calibrated against historical outcomes
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {simulation?.courses.map((course) => {
                  const pct = calcDistPercentages(course.historicalDistribution);
                  return (
                    <div key={course.courseID} className="p-4 rounded-xl bg-muted/20 border border-border/60 space-y-2.5 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">{course.courseCode}</span>
                          <h4 className="font-semibold text-foreground">{course.courseName}</h4>
                        </div>
                        <div className="text-right font-mono">
                          <span className="font-bold text-foreground block">
                            {course.historicalAverageGpa !== null ? `${course.historicalAverageGpa.toFixed(2)} GPA` : "No Record"}
                          </span>
                          <span className="text-[10px] text-muted-foreground">
                            {course.historicalAveragePercent ? `${course.historicalAveragePercent}% avg` : ""}
                            {course.historicalTotalStudents ? ` • n=${course.historicalTotalStudents.toLocaleString()}` : ""}
                          </span>
                        </div>
                      </div>

                      {pct && (
                        <div className="space-y-1">
                          <div className="h-2 w-full rounded-full overflow-hidden flex bg-muted/60">
                            <div style={{ width: `${pct.A}%` }} className="bg-emerald-500" />
                            <div style={{ width: `${pct.B}%` }} className="bg-sky-500" />
                            <div style={{ width: `${pct.C}%` }} className="bg-amber-500" />
                            <div style={{ width: `${pct.D}%` }} className="bg-orange-500" />
                            <div style={{ width: `${pct.F}%` }} className="bg-rose-500" />
                            <div style={{ width: `${pct.W}%` }} className="bg-slate-400" />
                          </div>
                          <div className="flex justify-between text-[10px] text-muted-foreground font-mono">
                            <span>A {pct.A.toFixed(1)}%</span>
                            <span>B {pct.B.toFixed(1)}%</span>
                            <span>C {pct.C.toFixed(1)}%</span>
                            <span>D {pct.D.toFixed(1)}%</span>
                            <span>F {pct.F.toFixed(1)}%</span>
                            <span>W {pct.W.toFixed(1)}%</span>
                          </div>
                        </div>
                      )}

                      {course.historicalProfessors && course.historicalProfessors.length > 0 && (
                        <div className="pt-2 border-t border-border/50 space-y-1">
                          <span className="text-[10px] uppercase tracking-wider font-semibold text-muted-foreground block">
                            Top Historical Instructors ({course.selectedProfessor ? `Selected: ${course.selectedProfessor}` : "All Sections"}):
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {course.historicalProfessors.slice(0, 5).map((prof) => (
                              <button
                                key={prof.name}
                                type="button"
                                onClick={() => handleCourseProfessorChange(
                                  course.courseID,
                                  course.selectedProfessor === prof.name ? "" : prof.name
                                )}
                                className={`px-2 py-0.5 rounded-md text-[10px] font-mono border transition-colors ${
                                  course.selectedProfessor === prof.name
                                    ? "border-indigo-500 bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 font-bold"
                                    : "border-border/70 bg-background hover:bg-muted"
                                }`}
                              >
                                {prof.name}: {prof.avgGpa?.toFixed(2) ?? "—"} ({prof.total})
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </Card>

            <Card className="p-6 border-border/80 bg-card/60 backdrop-blur-md rounded-2xl shadow-xs space-y-4">
              <div className="flex items-center gap-2">
                <HugeiconsIcon icon={InformationCircleIcon} className="size-5 text-emerald-500" />
                <h3 className="text-base font-bold tracking-tight">
                  How Axiom Projects GPA from Current Grades, Historical Curves &amp; Correlated Variance
                </h3>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
                <div className="p-4 rounded-xl bg-muted/20 border border-border/60 space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                    <HugeiconsIcon icon={Book02Icon} className="size-4" />
                    1. Bayesian Prior Anchor
                  </h4>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Course historical GPA (from UNCC&apos;s 5,473 historical courses &amp; professor curves) is mapped to realistic percentage centers (A=94.5%, B=84.5%, C=74.5%, D=64.5%, F=45%) and blended with your own prior cumulative GPA and live Canvas performance.
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-muted/20 border border-border/60 space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400 flex items-center gap-1.5">
                    <HugeiconsIcon icon={ScaleIcon} className="size-4" />
                    2. Hierarchical Correlated Sampling
                  </h4>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Instead of naive independent draws that collapse variance, each trial combines a shared semester shock (25% std), a course-level shock (65% std), and per-assignment noise (71.8% std) scaled by exam/project volatility.
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-muted/20 border border-border/60 space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
                    <HugeiconsIcon icon={Award01Icon} className="size-4" />
                    3. Exact Credit-Weighted GPA
                  </h4>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Final simulated course percentages are converted via UNCC whole-letter or +/- grade points, weighted by verified credit hours, and aggregated with your prior transcript credits.
                  </p>
                </div>
              </div>

              <div className="mt-4 p-4 rounded-xl bg-emerald-500/5 border border-emerald-500/20 text-xs text-muted-foreground space-y-2">
                <p className="font-semibold text-foreground">
                  Mathematical Formulations:
                </p>
                <p className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                  PriorAnchor_i = 0.55 × HistCoursePct_i + 0.45 × PersonalPriorPct (if prior GPA provided)
                </p>
                <p className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                  ExpectedBase_i = (1 - w_prior) × CurrentScore_i + w_prior × PriorAnchor_i + EffortOffset_i
                </p>
                <p className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                  Z_asgn = 0.25 × Z_semester + 0.65 × Z_course + 0.7176 × Z_assignment
                </p>
                <p className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                  Cumulative GPA = (PriorGPA × PriorCredits + SemesterGPA × SemesterCredits) / (PriorCredits + SemesterCredits)
                </p>
              </div>
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}
