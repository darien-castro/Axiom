"use client";

import { useState, useEffect, useCallback } from "react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  simulateCanvasHttpRequest,
  gradeMockCanvasAssignment,
  type MockStudentState,
  type SimulatedCanvasResponse,
} from "@/lib/mock-canvas";

interface Props {
  studentState: MockStudentState;
  onMutateGrade: (
    courseID: string,
    assignmentID: string,
    score: number | null,
    submitted: boolean,
  ) => void;
  onResetState: () => void;
}

export default function MockCanvasResponderPanel({
  studentState,
  onMutateGrade,
  onResetState,
}: Props) {
  const activeCourses = studentState.courses.filter((c) =>
    c.enrollments.some((e) => e.enrollment_state === "active"),
  );

  const [selectedCourseId, setSelectedCourseId] = useState<string>(
    activeCourses[0] ? String(activeCourses[0].id) : "",
  );
  const [endpoint, setEndpoint] = useState<string>(
    "/api/v1/courses?enrollment_state=active&include[]=total_scores",
  );
  const [preferLiveBackend, setPreferLiveBackend] = useState<boolean>(true);
  const [response, setResponse] = useState<SimulatedCanvasResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);

  const effectiveCourseId = activeCourses.some(
    (c) => String(c.id) === selectedCourseId,
  )
    ? selectedCourseId
    : activeCourses[0]
    ? String(activeCourses[0].id)
    : "";

  const courseAssignments =
    studentState.assignmentsByCourse[effectiveCourseId] || [];
  const defaultTargetAssignment =
    courseAssignments.find((a) => a.submission.workflow_state === "unsubmitted") ||
    courseAssignments[0];

  const [selectedAssignmentId, setSelectedAssignmentId] = useState<string>(
    defaultTargetAssignment ? String(defaultTargetAssignment.id) : "",
  );
  const effectiveAssignmentId = courseAssignments.some(
    (a) => String(a.id) === selectedAssignmentId,
  )
    ? selectedAssignmentId
    : defaultTargetAssignment
    ? String(defaultTargetAssignment.id)
    : "";

  const [scoreInput, setScoreInput] = useState<string>(
    defaultTargetAssignment
      ? String(Math.round(defaultTargetAssignment.points_possible * 0.92))
      : "95",
  );
  const [mutationNotice, setMutationNotice] = useState<string | null>(null);

  const executeRequest = useCallback(
    async (targetEndpoint: string) => {
      setIsLoading(true);
      const res = await simulateCanvasHttpRequest(
        studentState,
        targetEndpoint,
        preferLiveBackend,
      );
      setResponse(res);
      setIsLoading(false);
    },
    [studentState, preferLiveBackend],
  );

  useEffect(() => {
    let cancelled = false;
    simulateCanvasHttpRequest(studentState, endpoint, preferLiveBackend).then(
      (res) => {
        if (!cancelled) {
          setResponse(res);
          setIsLoading(false);
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, [studentState, endpoint, preferLiveBackend]);

  const selectedAssignment = courseAssignments.find(
    (a) => String(a.id) === effectiveAssignmentId,
  );

  const presetEndpoints = [
    {
      label: "GET /users/self",
      path: "/api/v1/users/self",
    },
    {
      label: "GET /courses (Active)",
      path: "/api/v1/courses?enrollment_state=active&include[]=total_scores",
    },
    {
      label: "GET /courses (All Terms)",
      path: "/api/v1/courses?include[]=total_scores",
    },
    {
      label: "GET /assignments?include[]=submission",
      path: `/api/v1/courses/${effectiveCourseId}/assignments?include[]=submission`,
    },
    {
      label: "GET /quizzes",
      path: `/api/v1/courses/${effectiveCourseId}/quizzes`,
    },
    {
      label: "GET /students/submissions",
      path: `/api/v1/courses/${effectiveCourseId}/students/submissions`,
    },
  ];

  const handleCourseChange = (cid: string) => {
    setSelectedCourseId(cid);
    const list = studentState.assignmentsByCourse[cid] || [];
    const target =
      list.find((a) => a.submission.workflow_state === "unsubmitted") || list[0];
    setSelectedAssignmentId(target ? String(target.id) : "");
    if (target) {
      setScoreInput(
        target.submission.score !== null
          ? String(target.submission.score)
          : String(Math.round(target.points_possible * 0.9)),
      );
    }
    if (endpoint.includes("/courses/")) {
      setEndpoint(`/api/v1/courses/${cid}/assignments?include[]=submission`);
    }
  };

  const handleAssignmentChange = (aid: string) => {
    setSelectedAssignmentId(aid);
    const found = courseAssignments.find((a) => String(a.id) === aid);
    if (found) {
      setScoreInput(
        found.submission.score !== null
          ? String(found.submission.score)
          : String(Math.round(found.points_possible * 0.9)),
      );
    }
  };

  const handleRespondWithGrade = async (clearToUnsubmitted = false) => {
    if (!effectiveCourseId || !effectiveAssignmentId) return;
    const numericScore = clearToUnsubmitted ? null : Number(scoreInput);
    if (
      !clearToUnsubmitted &&
      (!Number.isFinite(numericScore) || (numericScore ?? 0) < 0)
    ) {
      return;
    }

    onMutateGrade(
      effectiveCourseId,
      effectiveAssignmentId,
      numericScore,
      !clearToUnsubmitted,
    );

    const syncedBackend = preferLiveBackend
      ? await gradeMockCanvasAssignment(
          studentState.apiKey,
          effectiveCourseId,
          effectiveAssignmentId,
          numericScore,
          !clearToUnsubmitted,
        )
      : false;

    const inspectPath = `/api/v1/courses/${effectiveCourseId}/assignments?include[]=submission`;
    setEndpoint(inspectPath);
    setMutationNotice(
      clearToUnsubmitted
        ? `Reset "${selectedAssignment?.name}" back to unsubmitted${syncedBackend ? " (synced to Express + client)" : " (client mock)"}.`
        : `Canvas responded with graded score ${numericScore}/${selectedAssignment?.points_possible ?? 100} on "${selectedAssignment?.name}"${syncedBackend ? " (Express + client)" : " (client mock)"}.`,
    );
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left: Canvas Mutation & Endpoint Controls */}
      <div className="flex flex-col gap-5 lg:col-span-5">
        <Card className="border-border bg-card p-5 shadow-xs">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-foreground">
                Mock Canvas LMS Server
              </h3>
              <p className="mt-1 text-xs text-muted-foreground">
                Pretends to be Instructure Canvas responding to Axiom REST API
                calls for{" "}
                <span className="font-semibold text-foreground">
                  {studentState.user.name}
                </span>
                .
              </p>
            </div>
            <Badge variant="outline" className="font-mono text-[10px]">
              Bearer {studentState.apiKey}
            </Badge>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/70 bg-muted/30 p-3 text-xs">
            <label className="flex cursor-pointer items-center gap-2 font-medium">
              <input
                type="checkbox"
                checked={preferLiveBackend}
                onChange={(e) => setPreferLiveBackend(e.target.checked)}
                className="accent-emerald-600"
              />
              <span>Try Express `/mock-canvas` server first</span>
            </label>
            <Button
              variant="outline"
              size="sm"
              onClick={onResetState}
              className="h-7 text-[11px]"
            >
              Reset All Grades
            </Button>
          </div>

          <div className="mt-4">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Canvas REST Endpoints
            </p>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-1">
              {presetEndpoints.map((preset) => {
                const active = endpoint === preset.path;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setEndpoint(preset.path)}
                    className={`flex items-center justify-between rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                      active
                        ? "border-emerald-500/40 bg-emerald-500/10 font-semibold text-emerald-700 dark:text-emerald-300"
                        : "border-border/70 bg-background/60 text-muted-foreground hover:bg-muted/40 hover:text-foreground"
                    }`}
                  >
                    <span>{preset.label}</span>
                    <span className="font-mono text-[10px] opacity-75">200</span>
                  </button>
                );
              })}
            </div>
          </div>
        </Card>

        {/* Live Assignment Grade Responder */}
        <Card className="border-border bg-card p-5 shadow-xs">
          <h3 className="text-sm font-semibold text-foreground">
            Simulate Live Canvas Grade / Submission Update
          </h3>
          <p className="mt-1 text-xs text-muted-foreground">
            Grade or reset any assignment below. Course percentage grades,
            Dashboard GPA, and Monte Carlo probabilities recalculate immediately.
          </p>

          <div className="mt-4 flex flex-col gap-3">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-muted-foreground">
                Active Course
              </label>
              <select
                value={effectiveCourseId}
                onChange={(e) => handleCourseChange(e.target.value)}
                className="w-full rounded-lg border border-input bg-background px-3 py-2 text-xs text-foreground"
              >
                {activeCourses.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.course_code} — {c.enrollments[0]?.computed_current_score?.toFixed(1)}% ({c.enrollments[0]?.computed_current_grade})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-muted-foreground">
                Assignment / Exam / Quiz
              </label>
              <select
                value={effectiveAssignmentId}
                onChange={(e) => handleAssignmentChange(e.target.value)}
                className="w-full rounded-lg border border-input bg-background px-3 py-2 text-xs text-foreground"
              >
                {courseAssignments.map((a) => (
                  <option key={a.id} value={String(a.id)}>
                    {a.name} ({a.points_possible} pts ·{" "}
                    {a.submission.score !== null
                      ? `${a.submission.score} scored`
                      : "unsubmitted"}
                    )
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-end gap-2">
              <div className="flex-1">
                <label className="mb-1 block text-[11px] font-medium text-muted-foreground">
                  Score (out of {selectedAssignment?.points_possible ?? 100} pts)
                </label>
                <Input
                  type="number"
                  min={0}
                  max={(selectedAssignment?.points_possible ?? 100) * 1.1}
                  value={scoreInput}
                  onChange={(e) => setScoreInput(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
              <Button
                size="sm"
                onClick={() => handleRespondWithGrade(false)}
                className="h-9 bg-emerald-600 text-xs text-white hover:bg-emerald-700"
              >
                Post Grade
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => handleRespondWithGrade(true)}
                className="h-9 text-xs"
              >
                Unsubmitted
              </Button>
            </div>

            {mutationNotice && (
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-[11px] text-emerald-800 dark:text-emerald-300">
                {mutationNotice}
              </div>
            )}
          </div>
        </Card>
      </div>

      {/* Right: Raw Canvas HTTP Inspector */}
      <Card className="flex flex-col border-border bg-card p-5 shadow-xs lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <Badge
                variant={response?.status === 200 ? "default" : "destructive"}
                className="font-mono text-[10px]"
              >
                {response ? `HTTP ${response.status} ${response.statusText}` : "Loading"}
              </Badge>
              <Badge variant="secondary" className="text-[10px]">
                {response?.source === "express-backend"
                  ? "Live Express Mock Responder"
                  : "Client Mock Canvas Service"}
              </Badge>
              {response && (
                <span className="font-mono text-[10px] text-muted-foreground">
                  {response.latencyMs}ms
                </span>
              )}
            </div>
            <p className="mt-1.5 truncate font-mono text-xs text-foreground">
              GET {response?.endpoint || `/mock-canvas${endpoint}`}
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => executeRequest(endpoint)}
            disabled={isLoading}
            className="h-8 text-xs"
          >
            {isLoading ? "Fetching..." : "Re-send"}
          </Button>
        </div>

        {response && (
          <div className="mt-3 grid grid-cols-1 gap-2 rounded-lg border border-border/60 bg-muted/30 p-3 font-mono text-[11px] text-muted-foreground sm:grid-cols-3">
            {Object.entries(response.headers).map(([k, v]) => (
              <div key={k} className="truncate">
                <span className="font-semibold text-foreground">{k}:</span> {v}
              </div>
            ))}
          </div>
        )}

        <div className="mt-3 flex-1 overflow-hidden rounded-xl border border-border bg-slate-950 text-slate-100">
          <pre className="max-h-[540px] overflow-auto p-4 font-mono text-[11.5px] leading-relaxed">
            {response ? JSON.stringify(response.body, null, 2) : "// Waiting for Canvas response..."}
          </pre>
        </div>
      </Card>
    </div>
  );
}
