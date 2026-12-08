"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import AssignmentCard from "@/components/custom/AssignmentCard";
import MockMonteCarloPanel from "./components/MockMonteCarloPanel";
import MockHistoricalWorkloadPanel from "./components/MockHistoricalWorkloadPanel";
import MockCanvasResponderPanel from "./components/MockCanvasResponderPanel";
import {
  applyCanvasGradeMutation,
  createMockStudentState,
  loginMockStudentInBackend,
  toHistoricalImpactSummary,
  toMonteCarloInitialData,
  type MockStudentKey,
  type MockStudentState,
} from "@/lib/mock-canvas";

type SandboxTab = "overview" | "monte-carlo" | "historical" | "canvas-api";

export default function MocksitePage() {
  const router = useRouter();
  const [selectedKey, setSelectedKey] = useState<MockStudentKey>("mock_marcus");
  const [studentStates, setStudentStates] = useState<
    Record<MockStudentKey, MockStudentState>
  >(() => ({
    mock_marcus: createMockStudentState("mock_marcus"),
    mock_elena: createMockStudentState("mock_elena"),
  }));
  const [activeTab, setActiveTab] = useState<SandboxTab>("overview");
  const [syncingToLive, setSyncingToLive] = useState(false);
  const [liveSyncMsg, setLiveSyncMsg] = useState<string | null>(null);

  const activeState = studentStates[selectedKey];

  const mcData = useMemo(
    () => toMonteCarloInitialData(activeState),
    [activeState],
  );
  const historicalData = useMemo(
    () => toHistoricalImpactSummary(activeState),
    [activeState],
  );

  const handleMutateGrade = (
    courseID: string,
    assignmentID: string,
    score: number | null,
    submitted: boolean,
  ) => {
    setStudentStates((prev) => ({
      ...prev,
      [selectedKey]: applyCanvasGradeMutation(
        prev[selectedKey],
        courseID,
        assignmentID,
        score,
        submitted,
      ),
    }));
  };

  const handleResetStudent = () => {
    setStudentStates((prev) => ({
      ...prev,
      [selectedKey]: createMockStudentState(selectedKey),
    }));
  };

  const handleOpenInLiveApp = async () => {
    setSyncingToLive(true);
    setLiveSyncMsg(null);
    const ok = await loginMockStudentInBackend(selectedKey);
    setSyncingToLive(false);
    if (ok) {
      router.push("/site/dashboard");
    } else {
      setLiveSyncMsg(
        "Express backend not reachable on localhost:5000 — continuing seamlessly in standalone Mock Sandbox mode.",
      );
    }
  };

  const upcomingCards = useMemo(() => {
    return (historicalData.allAssignments || [])
      .filter((a) => !a.isOverdue || a.dueSoon)
      .slice(0, 6)
      .map((a) => {
        const badgeText =
          (a.weightPercentage ?? 0) >= 20
            ? "High Impact"
            : (a.weightPercentage ?? 0) >= 12
            ? "Medium Impact"
            : "Standard";
        const badgeVariant: "destructive" | "default" | "secondary" =
          badgeText === "High Impact"
            ? "destructive"
            : badgeText === "Medium Impact"
            ? "default"
            : "secondary";
        const estHrs = a.isQuiz ? "45 Mins" : a.points >= 120 ? "4 Hours" : "2 Hours";
        return {
          id: a.assignmentID,
          classID: a.courseCode,
          description: a.name,
          affect: `${(a.weightPercentage ?? 10).toFixed(1)}%`,
          time: estHrs,
          badgeText,
          badgeVariant,
          duedate:
            a.daysUntilDue !== null && a.daysUntilDue !== undefined
              ? a.daysUntilDue >= 0
                ? `in ${a.daysUntilDue}d`
                : `${Math.abs(a.daysUntilDue)}d ago`
              : "Upcoming",
        };
      });
  }, [historicalData.allAssignments]);

  const { summary } = mcData.simulation;

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-6 md:px-8">
      {/* Persona Switcher Hero Banner */}
      <Card className="border-border bg-card/80 p-5 shadow-sm backdrop-blur-sm">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="default" className="bg-emerald-600 text-[10px]">
                Mock Canvas Service Active
              </Badge>
              <Badge variant="outline" className="font-mono text-[10px]">
                Token: {activeState.apiKey}
              </Badge>
              <Badge variant="secondary" className="text-[10px] capitalize">
                {activeState.gender} Student Persona
              </Badge>
            </div>
            <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-foreground">
              {activeState.user.name}{" "}
              <span className="text-base font-medium text-muted-foreground">
                · {activeState.year} · {activeState.major}
              </span>
            </h1>
            <p className="mt-1 max-w-2xl text-xs text-muted-foreground">
              {activeState.bio}
            </p>
          </div>

          <div className="flex flex-col items-stretch gap-2.5 sm:items-end">
            <div className="flex flex-wrap gap-2">
              {(["mock_marcus", "mock_elena"] as const).map((key) => {
                const st = studentStates[key];
                const isSelected = selectedKey === key;
                return (
                  <Button
                    key={key}
                    variant={isSelected ? "default" : "outline"}
                    size="sm"
                    onClick={() => setSelectedKey(key)}
                    className={
                      isSelected
                        ? "bg-emerald-600 text-white hover:bg-emerald-700"
                        : ""
                    }
                  >
                    {st.user.first_name} ({st.gender === "male" ? "Male · CS" : "Female · Data Sci"})
                  </Button>
                );
              })}
              <Button
                variant="outline"
                size="sm"
                onClick={handleOpenInLiveApp}
                disabled={syncingToLive}
              >
                {syncingToLive ? "Connecting..." : "Open in Full /site App"}
              </Button>
            </div>
            {liveSyncMsg && (
              <p className="text-[11px] text-amber-700 dark:text-amber-400">
                {liveSyncMsg}
              </p>
            )}
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="mt-5 flex flex-wrap gap-2 border-t border-border/70 pt-4">
          {[
            { id: "overview", label: "Overview Dashboard" },
            { id: "monte-carlo", label: "Monte Carlo Simulator" },
            { id: "historical", label: "Historical Impact & Physics Map" },
            { id: "canvas-api", label: "Canvas API Responder (Live JSON)" },
          ].map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as SandboxTab)}
                className={`rounded-xl px-4 py-2 text-xs font-semibold transition-all ${
                  active
                    ? "border border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                    : "border border-transparent bg-muted/40 text-muted-foreground hover:bg-muted/70 hover:text-foreground"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </Card>

      {/* TAB 1: Overview Dashboard */}
      {activeTab === "overview" && (
        <div className="flex flex-col gap-6">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
            <Card className="border-border bg-card p-5 shadow-xs">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Current Semester GPA
              </span>
              <div className="mt-2 text-3xl font-extrabold text-foreground">
                {summary.currentSemesterGpa.toFixed(2)}
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {summary.totalCredits} active Fall 2026 credits
              </p>
            </Card>

            <Card className="border-emerald-500/30 bg-emerald-500/5 p-5 shadow-xs">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                Monte Carlo Projected GPA
              </span>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-3xl font-extrabold text-foreground">
                  {summary.expectedGpa.toFixed(2)}
                </span>
                <Badge
                  variant={summary.gpaDelta >= 0 ? "default" : "destructive"}
                  className="font-mono text-[10px]"
                >
                  {summary.gpaDelta >= 0 ? "+" : ""}
                  {summary.gpaDelta.toFixed(2)}
                </Badge>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                95% CI [{summary.confidenceInterval95[0].toFixed(2)} –{" "}
                {summary.confidenceInterval95[1].toFixed(2)}]
              </p>
            </Card>

            <Card className="border-border bg-card p-5 shadow-xs">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Projected Cumulative GPA
              </span>
              <div className="mt-2 text-3xl font-extrabold text-foreground">
                {(summary.projectedCumulativeGpa ?? activeState.priorGpa).toFixed(2)}
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                Prior {activeState.priorGpa.toFixed(2)} across {activeState.priorCredits} credits
              </p>
            </Card>

            <Card className="border-border bg-card p-5 shadow-xs">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Remaining Coursework
              </span>
              <div className="mt-2 text-3xl font-extrabold text-foreground">
                {summary.totalAssignmentsLeft}
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {summary.remainingWorkloadPercent.toFixed(0)}% of term points remaining
              </p>
            </Card>
          </div>

          {/* Active Courses Grid */}
          <div>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-bold text-foreground">
                Active Fall 2026 Canvas Enrollments
              </h2>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setActiveTab("canvas-api")}
                className="h-8 text-xs"
              >
                Simulate Grading an Exam →
              </Button>
            </div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {mcData.simulation.courses.map((course) => (
                <Card
                  key={course.courseID}
                  className="flex flex-col justify-between border-border bg-card p-5 shadow-xs"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-400">
                          {course.courseDepartment} {course.courseCode}
                        </span>
                        <h3 className="mt-0.5 text-sm font-semibold text-foreground">
                          {course.courseName}
                        </h3>
                      </div>
                      <Badge
                        variant={
                          (course.currentScore ?? 0) >= 90
                            ? "default"
                            : (course.currentScore ?? 0) >= 80
                            ? "secondary"
                            : "destructive"
                        }
                        className="font-mono text-xs"
                      >
                        {course.currentScore?.toFixed(1)}% ({course.currentGrade})
                      </Badge>
                    </div>

                    <div className="mt-3 grid grid-cols-2 gap-2 rounded-lg bg-muted/40 p-2.5 text-xs">
                      <div>
                        <span className="block text-[10px] text-muted-foreground">
                          Projected Outcome
                        </span>
                        <span className="font-mono font-semibold text-foreground">
                          {course.projectedScore.toFixed(1)}% ({course.projectedGrade})
                        </span>
                      </div>
                      <div>
                        <span className="block text-[10px] text-muted-foreground">
                          UNCC Hist. Avg
                        </span>
                        <span className="font-mono font-semibold text-foreground">
                          {course.historicalAverageGpa?.toFixed(2) ?? "—"} GPA
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-between text-[11px] text-muted-foreground">
                    <span>{course.creditHours} credits</span>
                    <span>
                      {course.assignmentsLeftCount} left ·{" "}
                      {course.completedWeightPercent.toFixed(0)}% graded
                    </span>
                  </div>
                </Card>
              ))}
            </div>
          </div>

          {/* Upcoming High-Leverage Cards */}
          <div>
            <h2 className="mb-3 text-base font-bold text-foreground">
              High-Impact Coursework Queue
            </h2>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {upcomingCards.map((card) => (
                <AssignmentCard
                  key={card.id}
                  classID={card.classID}
                  description={card.description}
                  affect={card.affect}
                  time={card.time}
                  badgeText={card.badgeText}
                  badgeVariant={card.badgeVariant}
                  duedate={card.duedate}
                  className="shadow-xs transition-transform hover:-translate-y-0.5"
                />
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Full Monte Carlo Simulator */}
      {activeTab === "monte-carlo" && (
        <MockMonteCarloPanel key={selectedKey} studentState={activeState} />
      )}

      {/* TAB 3: Historical Impact + Physics Map */}
      {activeTab === "historical" && (
        <MockHistoricalWorkloadPanel studentState={activeState} />
      )}

      {/* TAB 4: Live Canvas Responder */}
      {activeTab === "canvas-api" && (
        <MockCanvasResponderPanel
          key={selectedKey}
          studentState={activeState}
          onMutateGrade={handleMutateGrade}
          onResetState={handleResetStudent}
        />
      )}
    </div>
  );
}
