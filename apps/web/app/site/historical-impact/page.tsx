"use client";

import Link from "next/link";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { LoadingState } from "@/components/ui/loading-state";
import { canvasWorkload, WorkloadRequestError, type RankableAssignment } from "@/lib/course-workload";
import { demoWorkload } from "@/lib/demo-workload";
import { historicalImpact } from "@/lib/historical-impact";
import PageInfo from "../page-info";
import PageHeader from "../page-header";

type Workspace = Awaited<ReturnType<typeof canvasWorkload.getAssignmentWorkspace>>;
const panel = "rounded-2xl border border-border bg-card p-5";
function useLoad<T>(load: (signal: AbortSignal) => Promise<T>) {
  const [result, setResult] = useState<{data: T} | {error: unknown}>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal).then(data => {
      if (!controller.signal.aborted) setResult({data});
    }).catch(error => {
      if (!controller.signal.aborted) setResult({error});
    });
    return () => controller.abort();
  }, [load, attempt]);
  return { result, retry: () => { setResult(undefined); setAttempt(n => n + 1); } };
}

function Failure({ error, retry }: { error: unknown; retry: () => void }) {
  if (error instanceof WorkloadRequestError && error.status === 401)
    return <p className={panel}><Link href="/" className="underline">Connect Canvas</Link> to see your grade history.</p>;
  return <p role="alert" className={panel}>Couldn’t load grade history. <button className="underline" onClick={retry}>Retry</button></p>;
}

function Course({ id, demo, workspace, onFocus }: { id: string; demo: boolean; workspace: Workspace; onFocus: (assignmentId: string) => void }) {
  const api = demo ? demoWorkload : canvasWorkload;
  const load = useCallback(async (signal: AbortSignal) => {
    const { assignments } = await api.getRankableAssignments(id, signal);
    const sample = assignments[0];
    if (demo && sample) {
      const posted: RankableAssignment = { ...sample, assignmentId: "history-sample", assignmentName: `Previous ${sample.groupName?.toLowerCase()}`,
        outstanding: false, gradeImpactPercent: 5, pointsPossible: 10, submissionGrade: { score: 6, label: "60%" } };
      return [...assignments, posted];
    }
    return assignments;
  }, [api, id, demo]);
  const { result, retry } = useLoad(load);
  const [save, setSave] = useState("idle");
  if (!result) return <LoadingState>Loading posted scores…</LoadingState>;
  if ("error" in result) return <Failure error={result.error} retry={retry}/>;
  const { rows, largest, next } = historicalImpact(result.data, api.now());
  if (!rows.length) return <p className={panel}>Your breakdown will appear when Canvas posts a grade for this course.</p>;
  const focused = save === "saved" || workspace.focusedAssignments.some(a => a.courseId === id && a.assignmentId === next?.assignmentId);
  async function addToFocus() {
    if (!next) return;
    setSave("saving");
    try { await api.saveAssignmentFocus(id, next.assignmentId, true); onFocus(next.assignmentId); setSave("saved"); }
    catch { setSave("error"); }
  }
  return <>
    {largest && largest.missed > 0 && <section className={panel}>
      <h2 className="text-sm font-medium">Largest estimated loss by grading group</h2>
      <p className="my-2 text-3xl font-semibold">{largest.name}</p>
      <p>{largest.missed.toFixed(1)} course percentage points missed across {largest.count} graded {largest.count === 1 ? "assignment" : "assignments"} with available estimates.</p>
    </section>}
    <section className={panel}><h2 className="text-xl font-semibold">Graded assignments</h2>
      <p className="my-3 text-sm text-muted-foreground">Missed points estimate each assignment’s share of the final course grade left unearned. Estimates require a numeric score and supported grading rules.</p>
      <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{["Assignment", "Score", "Course weight", "Missed points"].map(h => <th key={h} className="p-2">{h}</th>)}</tr></thead>
      <tbody>{rows.map(({ assignment: a, missed }) => <tr key={a.assignmentId} className="border-t border-border">
        <th scope="row" className="p-2 font-medium">{a.assignmentName}<small className="block text-muted-foreground">{a.groupName}</small></th>
        <td className="p-2">{a.submissionGrade?.score != null && a.pointsPossible != null ? `${a.submissionGrade.score} / ${a.pointsPossible}` : a.submissionGrade?.label ?? "Unavailable"}</td>
        <td className="p-2">{a.gradeImpactPercent == null ? "Unavailable" : a.gradeImpactPercent.toFixed(1) + "%"}</td>
        <td className="p-2">{missed?.toFixed(1) ?? "Unavailable"}</td></tr>)}</tbody></table></div></section>
    <section className={panel}><h2 className="text-xl font-semibold">Related upcoming work</h2>
      {next && <div className="my-3"><p>{next.assignmentName} · Due {new Date(next.dueAt!).toLocaleDateString()}</p>
        <Button className="mt-3" disabled={focused || save === "saving"} onClick={addToFocus}>{focused ? "Added to My Focus List" : save === "saving" ? "Saving…" : "Add to Focus"}</Button>
        {save === "error" && <p role="alert">Couldn’t save this assignment. Try again.</p>}</div>}
      <Link className="underline" href={`/site/assignments?course=${encodeURIComponent(id)}${demo ? "&demo=1" : ""}`}>View course assignments</Link>
    </section>
  </>;
}

function WorkspaceView({ demo }: { demo: boolean }) {
  const api = demo ? demoWorkload : canvasWorkload;
  const { result, retry } = useLoad<Workspace>(api.getAssignmentWorkspace);
  const [selected, select] = useState("");
  const [added, setAdded] = useState<Workspace["focusedAssignments"]>([]);
  if (!result) return <LoadingState>Loading courses…</LoadingState>;
  if ("error" in result) return <Failure error={result.error} retry={retry}/>;
  const courses = result.data.courses;
  if (!courses.length) return <p>No active Canvas courses.</p>;
  const id = selected || courses[0].courseId;
  return <>{demo && <p className="text-sm text-muted-foreground">Sample coursework</p>}
    <label className="block font-medium">Course<select className="mt-2 block w-full rounded-lg border border-border bg-card p-3" value={id} onChange={e => select(e.target.value)}>
      {courses.map(c => <option key={c.courseId} value={c.courseId}>{c.courseName}</option>)}</select></label>
    <Course key={id} id={id} demo={demo} workspace={{ ...result.data, focusedAssignments: [...result.data.focusedAssignments, ...added] }} onFocus={assignmentId => setAdded(items => [...items, { courseId: id, assignmentId }])}/></>;
}
function Mode() {
  const demo = useSearchParams().get("demo") === "1";
  return <WorkspaceView key={String(demo)} demo={demo}/>;
}
export default function HistoricalImpactPage() {
  return <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-8"><PageHeader title="Historical Impact" info={
      <PageInfo title="How Historical Impact works"
        description="Pick a course to see where you missed the most points. Axiom uses your posted scores and how much each assignment counts toward your final grade."
        example="A quiz is worth 5% of your final grade. If you score 6 out of 10, you earn 3 of those 5 percentage points and miss 2." />
    }/>
    <Suspense fallback={<LoadingState>Loading courses…</LoadingState>}><Mode/></Suspense></main>;
}
