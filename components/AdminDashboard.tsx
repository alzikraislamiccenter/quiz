"use client";

import { useState } from "react";
import QuestionText from "@/components/QuestionText";

type Submission = {
  id: string; studentName: string; fatherName: string;
  questions: string[]; answers: string[]; startedAt: string;
  submittedAt: string | null; status: string; marks: number | null; emailState: string;
  emailAttempts: number; emailLastError: string | null;
};

export default function AdminDashboard({ submissions: initial }: { submissions: Submission[] }) {
  const [submissions, setSubmissions] = useState(initial);
  const [selected, setSelected] = useState<string | null>(null);
  const [marks, setMarks] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const active = submissions.find((item) => item.id === selected);

  const select = (item: Submission) => { setSelected(item.id); setMarks(item.marks?.toString() ?? ""); setError(""); setNotice(""); };
  const saveMarks = async () => {
    if (!active) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/admin/grade", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: active.id, marks: Number(marks) })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to save marks.");
      setSubmissions((items) => items.map((item) => item.id === active.id ? { ...item, marks: Number(marks) } : item));
      setNotice("Marks saved.");
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  };
  const logout = async () => { await fetch("/api/admin/logout", { method: "POST" }); window.location.reload(); };
  const graded = submissions.filter((item) => item.marks !== null).length;
  const expired = submissions.filter((item) => item.status === "expired").length;

  return <main className="admin-shell"><header className="admin-topbar"><strong className="quiz-title">Nasheed Recitation Quiz · Admin</strong><button className="text-button" onClick={logout}>Sign out ↗</button></header><div className="admin-content"><div className="admin-heading"><div><div className="eyebrow">Quiz review</div><h1>Submissions</h1><p>Review written responses and record marks out of 20.</p></div><div className="admin-count">{submissions.length} <span>total</span></div></div><div className="admin-stats"><div><strong>{submissions.length}</strong><span>Submitted</span></div><div><strong>{graded}</strong><span>Graded</span></div><div><strong>{expired}</strong><span>Expired</span></div></div>
    <div className="admin-panel"><div className="admin-panel-title"><h2>Student submissions</h2><span>Most recent first</span></div>{submissions.length === 0 ? <div className="empty-state">No submissions yet. Completed assessments will appear here.</div> : <div className="table-wrap"><table><thead><tr><th>Student</th><th>Father's name</th><th>Reference</th><th>Submitted</th><th>Status</th><th>Marks</th><th></th></tr></thead><tbody>{submissions.map((item) => <tr key={item.id}><td><strong>{item.studentName}</strong></td><td>{item.fatherName}</td><td>{item.id.slice(0, 8).toUpperCase()}</td><td>{item.submittedAt ? new Date(item.submittedAt).toLocaleString() : "—"}</td><td><span className={`status-badge ${item.status}`}>{item.status}</span></td><td>{item.marks === null ? "—" : `${item.marks}/20`}</td><td><button className="table-link" onClick={() => select(item)}>Review →</button></td></tr>)}</tbody></table></div>}</div>
  </div>{active && <div className="modal-backdrop" onClick={() => setSelected(null)}><section className="admin-detail" role="dialog" aria-modal="true" aria-label={`Submission by ${active.studentName}`} onClick={(event) => event.stopPropagation()}><div className="detail-header"><div><div className="eyebrow">Student submission</div><h2>{active.studentName}</h2><span className={`status-badge ${active.status}`}>{active.status}</span></div><button className="close-button" aria-label="Close" onClick={() => setSelected(null)}>×</button></div><div className="detail-body"><div className="detail-info"><div><span>Father's name</span><strong>{active.fatherName}</strong></div><div><span>Reference</span><strong>{active.id.slice(0, 8).toUpperCase()}</strong></div><div><span>Started</span><strong>{new Date(active.startedAt).toLocaleString()}</strong></div><div><span>Submitted</span><strong>{active.submittedAt ? new Date(active.submittedAt).toLocaleString() : "—"}</strong></div><div><span>Email delivery</span><strong>{active.emailState === "sent" ? "Sent" : "Queued for retry"}</strong></div><div><span>Unanswered</span><strong>{active.answers.filter((answer) => !answer?.trim()).length} of {active.questions.length}</strong></div></div>{active.emailLastError && active.emailState !== "sent" && <p className="email-error">Last email error: {active.emailLastError}</p>}<h3>Written answers</h3><div className="detail-answers">{active.questions.map((question, i) => <div className="detail-answer" key={i}><span>QUESTION {String(i + 1).padStart(2, "0")}</span><h4><QuestionText text={question} /></h4><p className={active.answers[i]?.trim() ? "" : "unanswered-text"} dir="auto">{active.answers[i]?.trim() || "Unanswered"}</p></div>)}</div></div><div className="detail-footer"><label>Marks awarded <span>(out of 20)</span><input type="number" min="0" max="20" step="1" value={marks} onChange={(e) => setMarks(e.target.value)} placeholder="0–20" /></label><button className="primary-button" onClick={saveMarks} disabled={busy || marks === "" || !Number.isInteger(Number(marks)) || Number(marks) < 0 || Number(marks) > 20}>{busy ? "Saving…" : "Save marks"}</button>{error && <span className="error-inline">{error}</span>}{notice && <span className="success-inline">{notice}</span>}</div></section></div>}</main>;
}
