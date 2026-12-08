"use client";

import { useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import ChartAreaInteractive from "@/components/custom/BubbleChart";
import PhysicsView from "./physicsview";
import {
  toHistoricalImpactSummary,
  toPhysicsCourses,
  toWorkloadCoursesAndAssignments,
  type MockStudentState,
} from "@/lib/mock-canvas";
import {
  formatWorkloadDate,
  summarizeWorkload,
  workloadHoursLabel,
} from "@/lib/course-workload";

interface Props {
  studentState: MockStudentState;
}

export default function MockHistoricalWorkloadPanel({ studentState }: Props) {
  const [nowMs] = useState<number>(() => Date.now());
  const impact = useMemo(
    () => toHistoricalImpactSummary(studentState),
    [studentState],
  );
  const physicsCourses = useMemo(
    () => toPhysicsCourses(studentState),
    [studentState],
  );
  const workload = useMemo(
    () => toWorkloadCoursesAndAssignments(studentState),
    [studentState],
  );

  const allWorkloadAssignments = useMemo(
    () => Object.values(workload.assignmentsByCourse).flat(),
    [workload.assignmentsByCourse],
  );
  const weekSummary = useMemo(
    () => summarizeWorkload(allWorkloadAssignments, nowMs),
    [allWorkloadAssignments, nowMs],
  );

  return (
    <div className="flex flex-col gap-6">
      {/* Highlights Strip */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card className="border-amber-500/30 bg-amber-500/5 p-5 shadow-xs">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">
            Lowest Historical UNCC Avg
          </span>
          <h3 className="mt-1.5 text-base font-bold text-foreground">
            {impact.lowestAverageCourse?.courseCode} ·{" "}
            {impact.lowestAverageCourse?.courseName}
          </h3>
          <div className="mt-2 flex items-center gap-2 text-xs">
            <Badge variant="outline" className="font-mono">
              Hist. {impact.lowestAverageCourse?.historicalAverage.toFixed(2)} GPA
            </Badge>
            <span className="text-muted-foreground">
              Current Canvas: {impact.lowestAverageCourse?.currentGrade ?? "—"}
            </span>
          </div>
        </Card>

        <Card className="border-emerald-500/30 bg-emerald-500/5 p-5 shadow-xs">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            Highest-Weight Assignment
          </span>
          <h3 className="mt-1.5 text-base font-bold text-foreground">
            {impact.highestWeightAssignment?.name}
          </h3>
          <div className="mt-2 flex items-center gap-2 text-xs">
            <Badge variant="default" className="font-mono">
              {impact.highestWeightAssignment?.courseCode}
            </Badge>
            <span className="text-muted-foreground">
              {impact.highestWeightAssignment?.points} pts (
              {impact.highestWeightAssignment?.percentageOfCourseTotal?.toFixed(1)}% of course)
            </span>
          </div>
        </Card>

        <Card className="border-border bg-card p-5 shadow-xs">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Weekly Workload Pressure
          </span>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-xl font-bold text-foreground">
              {weekSummary.pressure}
            </span>
            <Badge variant="secondary" className="font-mono text-[11px]">
              {workloadHoursLabel(weekSummary.week)}
            </Badge>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            {weekSummary.dueSoon} outstanding items due within 5 days
          </p>
        </Card>
      </div>

      {/* Course Historical Distributions */}
      <Card className="border-border bg-card p-5 shadow-xs">
        <div className="mb-4">
          <h3 className="text-sm font-semibold text-foreground">
            UNCC Historical Grade Distributions by Enrolled Course
          </h3>
          <p className="text-xs text-muted-foreground">
            Real Charlotte institutional grade outcomes alongside {studentState.user.first_name}&apos;s live Canvas standing
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {impact.userCourses.map((c) => {
            const dist = c.historicalDistribution;
            const total = dist
              ? dist.A + dist.B + dist.C + dist.D + dist.F + dist.W
              : 0;
            const pct = (n: number) => (total > 0 ? (n / total) * 100 : 0);
            return (
              <div
                key={c.courseID}
                className="rounded-xl border border-border/80 bg-background/60 p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-400">
                      {c.courseDepartment} {c.courseCode}
                    </span>
                    <h4 className="text-sm font-semibold text-foreground">
                      {c.courseName}
                    </h4>
                  </div>
                  <div className="text-right">
                    <Badge variant="outline" className="font-mono text-xs">
                      Canvas: {c.currentGrade ?? "—"}
                    </Badge>
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      Hist Avg: {c.courseAverage?.toFixed(2) ?? "—"} GPA (n=
                      {c.historicalTotalStudents.toLocaleString()})
                    </p>
                  </div>
                </div>

                {dist && total > 0 && (
                  <div className="mt-3">
                    <div className="flex h-3 w-full overflow-hidden rounded-full bg-muted">
                      <div style={{ width: `${pct(dist.A)}%` }} className="bg-emerald-500" title={`A: ${pct(dist.A).toFixed(1)}%`} />
                      <div style={{ width: `${pct(dist.B)}%` }} className="bg-sky-500" title={`B: ${pct(dist.B).toFixed(1)}%`} />
                      <div style={{ width: `${pct(dist.C)}%` }} className="bg-amber-400" title={`C: ${pct(dist.C).toFixed(1)}%`} />
                      <div style={{ width: `${pct(dist.D)}%` }} className="bg-orange-500" title={`D: ${pct(dist.D).toFixed(1)}%`} />
                      <div style={{ width: `${pct(dist.F)}%` }} className="bg-rose-500" title={`F: ${pct(dist.F).toFixed(1)}%`} />
                      <div style={{ width: `${pct(dist.W)}%` }} className="bg-slate-400" title={`W: ${pct(dist.W).toFixed(1)}%`} />
                    </div>
                    <div className="mt-1.5 flex flex-wrap justify-between gap-2 font-mono text-[10px] text-muted-foreground">
                      <span>A {pct(dist.A).toFixed(0)}%</span>
                      <span>B {pct(dist.B).toFixed(0)}%</span>
                      <span>C {pct(dist.C).toFixed(0)}%</span>
                      <span>D {pct(dist.D).toFixed(0)}%</span>
                      <span>F {pct(dist.F).toFixed(0)}%</span>
                      <span>W {pct(dist.W).toFixed(0)}%</span>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </Card>

      {/* Physics Gravity Map + GPA Trend Area Chart */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="flex flex-col overflow-hidden border-border bg-card shadow-xs lg:col-span-6">
          <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
            <div>
              <h3 className="text-sm font-semibold text-foreground">
                Interactive Course Gravity Map
              </h3>
              <p className="text-xs text-muted-foreground">
                Drag course bubbles · Red nodes flag grades &lt;85% or hard UNCC historical average
              </p>
            </div>
            <Badge variant="outline" className="text-[10px]">
              {physicsCourses.length} Nodes
            </Badge>
          </div>
          <div className="h-[340px] w-full">
            <PhysicsView courses={physicsCourses} className="h-full w-full" />
          </div>
        </Card>

        <div className="lg:col-span-6">
          <ChartAreaInteractive />
        </div>
      </div>

      {/* Upcoming Deadlines Queue */}
      <Card className="border-border bg-card p-5 shadow-xs">
        <h3 className="text-sm font-semibold text-foreground">
          Ranked Workload & Upcoming Deadlines
        </h3>
        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {workload.courses.map((course) => {
            const items = (workload.assignmentsByCourse[course.courseId] || [])
              .filter((a) => a.outstanding)
              .slice(0, 3);
            return (
              <div
                key={course.courseId}
                className="rounded-xl border border-border/70 bg-background/60 p-4"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-bold text-foreground">
                    {course.courseCode}
                  </span>
                  <span className="text-[11px] text-muted-foreground">
                    {course.creditHours} cr
                  </span>
                </div>
                <p className="truncate text-xs text-muted-foreground">
                  {course.courseName}
                </p>
                <div className="mt-3 flex flex-col gap-2">
                  {items.length === 0 ? (
                    <span className="text-xs text-emerald-600 dark:text-emerald-400">
                      All active work completed
                    </span>
                  ) : (
                    items.map((item) => (
                      <div
                        key={item.assignmentId}
                        className="rounded-lg border border-border/60 bg-muted/30 p-2 text-xs"
                      >
                        <div className="font-medium text-foreground">
                          {item.assignmentName}
                        </div>
                        <div className="mt-1 flex items-center justify-between text-[11px] text-muted-foreground">
                          <span>
                            {item.dueAt ? formatWorkloadDate(item.dueAt) : "No due date"}
                          </span>
                          <span className="font-mono">
                            ~{Math.round(((item.estimatedMinutes ?? 60) / 60) * 10) / 10}h
                          </span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}
