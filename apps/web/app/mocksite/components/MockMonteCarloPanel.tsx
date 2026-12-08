"use client";

import { useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
  runLocalMonteCarloSimulation,
  type GradingScale,
  type SimulationOptions,
} from "@/lib/monte-carlo";
import {
  toMonteCarloCourseData,
  type MockStudentState,
} from "@/lib/mock-canvas";

interface Props {
  studentState: MockStudentState;
}

type CourseOverrides = NonNullable<SimulationOptions["courseOverrides"]>;

export default function MockMonteCarloPanel({ studentState }: Props) {
  const courses = useMemo(
    () => toMonteCarloCourseData(studentState),
    [studentState],
  );

  const [scenario, setScenario] = useState<"baseline" | "pessimistic" | "optimistic" | "custom">("baseline");
  const [targetGpa, setTargetGpa] = useState<number>(studentState.targetGpa);
  const [priorGpa, setPriorGpa] = useState<number>(studentState.priorGpa);
  const [priorCredits, setPriorCredits] = useState<number>(studentState.priorCredits);
  const [gradingScale, setGradingScale] = useState<GradingScale>("uncc");
  const [historicalPriorWeight, setHistoricalPriorWeight] = useState<number | null>(null);
  const [effortOffset, setEffortOffset] = useState<number>(0);
  const [courseOverrides, setCourseOverrides] = useState<CourseOverrides>({});

  const simulation = useMemo(() => {
    return runLocalMonteCarloSimulation(courses, {
      iterations: 4000,
      scenario,
      effortOffset,
      targetGpa,
      priorCumulativeGpa: priorGpa,
      priorCredits,
      historicalPriorWeight,
      gradingScale,
      courseOverrides,
    });
  }, [
    courses,
    scenario,
    effortOffset,
    targetGpa,
    priorGpa,
    priorCredits,
    historicalPriorWeight,
    gradingScale,
    courseOverrides,
  ]);

  const updateCourseOverride = (
    courseID: string,
    patch: NonNullable<CourseOverrides[string]>,
  ) => {
    setCourseOverrides((prev) => ({
      ...prev,
      [courseID]: {
        ...(prev[courseID] || {}),
        ...patch,
      },
    }));
  };

  const { summary, probabilities, histogram, courses: simCourses, assignmentLeverage } =
    simulation;

  return (
    <div className="flex flex-col gap-6">
      {/* Top Scenario & Metric Strip */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
        <Card className="border-border bg-card p-5 shadow-xs">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Expected Semester GPA
          </span>
          <div className="mt-2 flex items-baseline gap-2.5">
            <span className="text-3xl font-extrabold tracking-tight text-foreground">
              {summary.expectedGpa.toFixed(2)}
            </span>
            <Badge
              variant={summary.gpaDelta >= 0 ? "default" : "destructive"}
              className="font-mono text-[11px]"
            >
              {summary.gpaDelta >= 0 ? "+" : ""}
              {summary.gpaDelta.toFixed(2)} vs current ({summary.currentSemesterGpa.toFixed(2)})
            </Badge>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            95% CI: [{summary.confidenceInterval95[0].toFixed(2)} –{" "}
            {summary.confidenceInterval95[1].toFixed(2)}]
          </p>
        </Card>

        <Card className="border-border bg-card p-5 shadow-xs">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Projected Cumulative GPA
          </span>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold tracking-tight text-foreground">
              {(summary.projectedCumulativeGpa ?? priorGpa).toFixed(2)}
            </span>
            <span className="text-xs text-muted-foreground">
              from {priorGpa.toFixed(2)} ({priorCredits} cr)
            </span>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            {summary.totalCredits} active credits this term · {summary.totalAssignmentsLeft} graded items left
          </p>
        </Card>

        <Card className="border-border bg-card p-5 shadow-xs">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            P(GPA ≥ {targetGpa.toFixed(2)})
          </span>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold tracking-tight text-emerald-600 dark:text-emerald-400">
              {probabilities.pTarget !== null ? `${probabilities.pTarget.toFixed(1)}%` : "—"}
            </span>
            <Badge variant="outline" className="text-[10px]">
              Median {summary.medianGpa.toFixed(2)}
            </Badge>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            P(≥3.50): {probabilities.p35.toFixed(0)}% · P(≥3.00): {probabilities.p30.toFixed(0)}%
          </p>
        </Card>

        <Card className="border-border bg-card p-5 shadow-xs">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Scenario Spread
          </span>
          <div className="mt-2 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg border border-border/60 bg-muted/30 p-2">
              <div className="text-[10px] text-muted-foreground">Pess.</div>
              <div className="font-mono text-sm font-bold">
                {summary.scenarioComparison?.pessimistic.toFixed(2) ?? "—"}
              </div>
            </div>
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2">
              <div className="text-[10px] text-emerald-700 dark:text-emerald-300">Base</div>
              <div className="font-mono text-sm font-bold text-emerald-700 dark:text-emerald-300">
                {summary.scenarioComparison?.baseline.toFixed(2) ?? "—"}
              </div>
            </div>
            <div className="rounded-lg border border-border/60 bg-muted/30 p-2">
              <div className="text-[10px] text-muted-foreground">Opt.</div>
              <div className="font-mono text-sm font-bold">
                {summary.scenarioComparison?.optimistic.toFixed(2) ?? "—"}
              </div>
            </div>
          </div>
          <p className="mt-2 text-[11px] text-muted-foreground">
            Computed in {simulation.metadata.executionTimeMs}ms ({simulation.metadata.iterations.toLocaleString()} runs)
          </p>
        </Card>
      </div>

      {/* Controls + Histogram */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="border-border bg-card p-5 shadow-xs lg:col-span-4">
          <h3 className="text-sm font-semibold text-foreground">
            Simulation Controls
          </h3>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {(["pessimistic", "baseline", "optimistic"] as const).map((sc) => (
              <Button
                key={sc}
                size="sm"
                variant={scenario === sc ? "default" : "outline"}
                onClick={() => {
                  setScenario(sc);
                  setEffortOffset(sc === "pessimistic" ? -5 : sc === "optimistic" ? 5 : 0);
                }}
                className="h-8 flex-1 text-xs capitalize"
              >
                {sc}
              </Button>
            ))}
          </div>

          <div className="mt-4 flex flex-col gap-4 text-xs">
            <div>
              <div className="mb-1 flex justify-between">
                <span className="text-muted-foreground">Target Semester GPA</span>
                <span className="font-mono font-semibold">{targetGpa.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={2.0}
                max={4.0}
                step={0.05}
                value={targetGpa}
                onChange={(e) => setTargetGpa(Number(e.target.value))}
                className="w-full accent-emerald-600"
              />
            </div>

            <div>
              <div className="mb-1 flex justify-between">
                <span className="text-muted-foreground">Global Study Effort Offset</span>
                <span className="font-mono font-semibold">
                  {effortOffset > 0 ? "+" : ""}
                  {effortOffset}%
                </span>
              </div>
              <input
                type="range"
                min={-12}
                max={12}
                step={1}
                value={effortOffset}
                onChange={(e) => {
                  setEffortOffset(Number(e.target.value));
                  setScenario("custom");
                }}
                className="w-full accent-emerald-600"
              />
            </div>

            <div>
              <div className="mb-1 flex justify-between">
                <span className="text-muted-foreground">UNCC Historical Prior Weight</span>
                <span className="font-mono font-semibold">
                  {historicalPriorWeight === null
                    ? "Auto"
                    : `${Math.round(historicalPriorWeight * 100)}%`}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="range"
                  min={0}
                  max={0.8}
                  step={0.05}
                  value={historicalPriorWeight ?? 0.35}
                  onChange={(e) => setHistoricalPriorWeight(Number(e.target.value))}
                  className="w-full accent-emerald-600"
                />
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-6 px-2 text-[10px]"
                  onClick={() => setHistoricalPriorWeight(null)}
                >
                  Auto
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-muted-foreground">Prior GPA</label>
                <input
                  type="number"
                  min={0}
                  max={4}
                  step={0.01}
                  value={priorGpa}
                  onChange={(e) => setPriorGpa(Number(e.target.value) || 0)}
                  className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 font-mono text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-muted-foreground">Prior Credits</label>
                <input
                  type="number"
                  min={0}
                  max={200}
                  step={1}
                  value={priorCredits}
                  onChange={(e) => setPriorCredits(Number(e.target.value) || 0)}
                  className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 font-mono text-xs"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-muted-foreground">Grading Scale</label>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  size="sm"
                  variant={gradingScale === "uncc" ? "default" : "outline"}
                  onClick={() => setGradingScale("uncc")}
                  className="h-8 text-xs"
                >
                  UNCC (A/B/C/D/F)
                </Button>
                <Button
                  size="sm"
                  variant={gradingScale === "plus_minus" ? "default" : "outline"}
                  onClick={() => setGradingScale("plus_minus")}
                  className="h-8 text-xs"
                >
                  +/- Scale
                </Button>
              </div>
            </div>
          </div>
        </Card>

        <Card className="flex flex-col border-border bg-card p-5 shadow-xs lg:col-span-8">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-foreground">
                Semester GPA Probability Distribution
              </h3>
              <p className="text-xs text-muted-foreground">
                Correlated hierarchical simulation combining completed Canvas work with UNCC professor historical distributions
              </p>
            </div>
            <Badge variant="outline" className="text-[11px]">
              Range {summary.minPossibleGpa.toFixed(2)} – {summary.maxPossibleGpa.toFixed(2)}
            </Badge>
          </div>

          <div className="h-[290px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={histogram} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.18} />
                <XAxis dataKey="label" tick={{ fontSize: 10 }} interval={1} />
                <YAxis
                  tick={{ fontSize: 10 }}
                  tickFormatter={(val) => `${Number(val).toFixed(0)}%`}
                />
                <Tooltip
                  formatter={(value) => [`${Number(value).toFixed(1)}%`, "Probability"]}
                  labelFormatter={(label) => `GPA Bucket: ${label}`}
                />
                <Bar dataKey="frequency" radius={[4, 4, 0, 0]}>
                  {histogram.map((bin, idx) => (
                    <Cell
                      key={idx}
                      fill={
                        bin.binEnd >= targetGpa
                          ? "#10b981"
                          : bin.binEnd >= 3.0
                          ? "#3b82f6"
                          : "#f59e0b"
                      }
                      fillOpacity={0.85}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Per-Course Stochastic Projections + Professor Curves */}
      <Card className="border-border bg-card p-5 shadow-xs">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-foreground">
              Per-Course Monte Carlo & UNCC Professor Overrides
            </h3>
            <p className="text-xs text-muted-foreground">
              Select an instructor from UNCC historical grade records or nudge effort per course to see projected letter odds shift live
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {simCourses.map((c) => {
            const ov = courseOverrides[c.courseID] || {};
            return (
              <div
                key={c.courseID}
                className="flex flex-col justify-between rounded-xl border border-border/80 bg-background/60 p-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-400">
                        {c.courseDepartment} {c.courseCode}
                      </span>
                      <h4 className="text-sm font-semibold text-foreground leading-snug">
                        {c.courseName}
                      </h4>
                    </div>
                    <Badge
                      variant={
                        c.riskLevel === "High"
                          ? "destructive"
                          : c.riskLevel === "Moderate"
                          ? "secondary"
                          : "default"
                      }
                      className="text-[10px]"
                    >
                      {c.riskLevel} Risk
                    </Badge>
                  </div>

                  <div className="mt-3 grid grid-cols-3 gap-2 rounded-lg bg-muted/40 p-2.5 text-center text-xs">
                    <div>
                      <div className="text-[10px] text-muted-foreground">Current</div>
                      <div className="font-mono font-semibold">
                        {c.currentScore?.toFixed(1)}% ({c.currentGrade})
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-muted-foreground">Projected</div>
                      <div className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                        {c.projectedScore.toFixed(1)}% ({c.projectedGrade})
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-muted-foreground">P(A)</div>
                      <div className="font-mono font-semibold">
                        {c.gradeProbabilities.A.toFixed(0)}%
                      </div>
                    </div>
                  </div>

                  {c.historicalProfessors && c.historicalProfessors.length > 0 && (
                    <div className="mt-3">
                      <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                        UNCC Professor Curve
                      </label>
                      <select
                        value={ov.professorName ?? c.selectedProfessor ?? ""}
                        onChange={(e) =>
                          updateCourseOverride(c.courseID, {
                            professorName: e.target.value,
                          })
                        }
                        className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-xs"
                      >
                        {c.historicalProfessors.map((p) => (
                          <option key={p.name} value={p.name}>
                            {p.name} (avg {p.avgGpa?.toFixed(2) ?? "—"} GPA · n={p.total})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="mt-3">
                    <div className="mb-1 flex justify-between text-[11px]">
                      <span className="text-muted-foreground">Course Effort</span>
                      <span className="font-mono font-semibold">
                        {(ov.effortOffset ?? 0) > 0 ? "+" : ""}
                        {ov.effortOffset ?? 0}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-15}
                      max={15}
                      step={1}
                      value={ov.effortOffset ?? 0}
                      onChange={(e) =>
                        updateCourseOverride(c.courseID, {
                          effortOffset: Number(e.target.value),
                        })
                      }
                      className="w-full accent-emerald-600"
                    />
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-border/60 pt-2.5 text-[11px] text-muted-foreground">
                  <span>
                    Need for A:{" "}
                    <strong className="font-mono text-foreground">
                      {c.targetThresholds.scoreNeededForA !== null
                        ? `${c.targetThresholds.scoreNeededForA.toFixed(1)}%`
                        : "Locked / >100%"}
                    </strong>
                  </span>
                  <span>{c.remainingWeightPercent.toFixed(0)}% left</span>
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      {/* Top Assignment Leverage Table */}
      <Card className="border-border bg-card p-5 shadow-xs">
        <h3 className="text-sm font-semibold text-foreground">
          Highest-Leverage Remaining Canvas Assignments
        </h3>
        <p className="mt-1 text-xs text-muted-foreground">
          Ranked by semester GPA sensitivity per +10% score improvement
        </p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-border text-[11px] uppercase tracking-wider text-muted-foreground">
                <th className="py-2 pr-4">Course</th>
                <th className="py-2 pr-4">Assignment</th>
                <th className="py-2 pr-4">Points</th>
                <th className="py-2 pr-4">Semester Weight</th>
                <th className="py-2 pr-4">GPA Impact (+10%)</th>
                <th className="py-2">Guidance</th>
              </tr>
            </thead>
            <tbody>
              {assignmentLeverage.slice(0, 8).map((item) => (
                <tr key={item.assignmentID} className="border-b border-border/50 last:border-0">
                  <td className="py-2.5 pr-4 font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                    {item.courseCode}
                  </td>
                  <td className="py-2.5 pr-4 font-medium text-foreground">{item.name}</td>
                  <td className="py-2.5 pr-4 font-mono">{item.points}</td>
                  <td className="py-2.5 pr-4 font-mono">{item.weightInSemesterPercent.toFixed(1)}%</td>
                  <td className="py-2.5 pr-4 font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                    +{item.gpaImpactPer10Percent.toFixed(3)} GPA
                  </td>
                  <td className="py-2.5 text-muted-foreground">{item.recommendation}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
