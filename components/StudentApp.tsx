"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import QuestionText from "@/components/QuestionText";

type Submission = {
  studentName: string; fatherName: string;
  questions: string[]; answers: string[]; startedAt: string; expiresAt: string;
  submittedAt: string | null; status: "in_progress" | "submitted" | "expired"; emailState: string;
};

const initialInfo = { studentName: "", fatherName: "" };

async function requestJson(url: string, options?: RequestInit) {
  const response = await fetch(url, { cache: "no-store", ...options });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Something went wrong.");
  return data;
}

export default function StudentApp() {
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [quiz, setQuiz] = useState<Submission | null>(null);
  const [info, setInfo] = useState(initialInfo);
  const [index, setIndex] = useState(0);
  const [screen, setScreen] = useState<"question" | "review" | "confirm">("question");
  const [secondsLeft, setSecondsLeft] = useState(40 * 60);
  const [saveState, setSaveState] = useState<"saved" | "saving" | "unsaved">("saved");
  const latest = useRef<Submission | null>(null);
  const dirty = useRef(new Set<number>());
  const saveChain = useRef(Promise.resolve());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const expiryTriggered = useRef(false);

  const setQuizBoth = (value: Submission | null) => { latest.current = value; setQuiz(value); };

  const refresh = useCallback(async () => {
    try {
      const data = await requestJson("/api/quiz/state");
      setQuizBoth(data.submission);
    } catch (err) { setError((err as Error).message); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const save = useCallback((targetIndex: number) => {
    if (!dirty.current.has(targetIndex)) return saveChain.current;
    const value = latest.current?.answers[targetIndex] ?? "";
    dirty.current.delete(targetIndex);
    setSaveState("saving");
    saveChain.current = saveChain.current.catch(() => {}).then(async () => {
      try {
        await requestJson("/api/quiz/answer", {
          method: "PUT", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ index: targetIndex, answer: value })
        });
        if (dirty.current.size === 0) setSaveState("saved");
      } catch (err) {
        dirty.current.add(targetIndex);
        setSaveState("unsaved");
        setError((err as Error).message);
        if ((err as Error).message.includes("closed")) await refresh();
        throw err;
      }
    });
    return saveChain.current;
  }, [refresh]);

  useEffect(() => {
    if (!quiz || quiz.status !== "in_progress") return;
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((new Date(quiz.expiresAt).getTime() - Date.now()) / 1000));
      setSecondsLeft(remaining);
      if (remaining === 0 && !expiryTriggered.current) {
        expiryTriggered.current = true;
        void requestJson("/api/quiz/submit", { method: "POST" }).then((data) => setQuizBoth(data.submission)).catch(() => refresh());
      }
    };
    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [quiz?.expiresAt, quiz?.status, refresh]);

  useEffect(() => {
    if (!dirty.current.has(index) || !quiz || quiz.status !== "in_progress") return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { void save(index); }, 750);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [quiz?.answers[index], index, quiz?.status, save]);

  const updateAnswer = (value: string) => {
    if (!quiz || quiz.status !== "in_progress") return;
    const next = { ...quiz, answers: quiz.answers.map((answer, i) => i === index ? value : answer) };
    setQuizBoth(next);
    dirty.current.add(index);
    setSaveState("unsaved");
    setError("");
  };

  const navigate = (next: number) => {
    void save(index);
    setIndex(next);
    setScreen("question");
    setError("");
  };

  const start = async (event: React.FormEvent) => {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const data = await requestJson("/api/quiz/start", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(info)
      });
      setQuizBoth(data); setScreen("question");
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  };

  const submit = async () => {
    if (!quiz) return;
    setBusy(true); setError("");
    try {
      await Promise.all([...dirty.current].map((i) => save(i)));
      await saveChain.current;
      const data = await requestJson("/api/quiz/submit", { method: "POST" });
      setQuizBoth(data.submission);
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  };

  const answered = quiz?.answers.filter((answer) => answer.trim()).length ?? 0;
  const total = quiz?.questions.length ?? 20;
  const timeLabel = `${String(Math.floor(secondsLeft / 60)).padStart(2, "0")}:${String(secondsLeft % 60).padStart(2, "0")}`;

  return <main className="site-shell">
    <header className="topbar"><strong className="quiz-title">Nasheed Recitation Quiz</strong><span className="topbar-right">20 questions · 40 minutes</span></header>
    {loading ? <div className="loading-panel">Loading your assessment…</div> : !quiz ?
      <div className="entry-grid">
        <section className="intro"><div className="eyebrow">Written quiz</div><h1>Nasheed Recitation<br/><em>Quiz</em></h1><p>Answer 20 questions based on the Nasheed lines studied in class. Write Arabic lines where asked.</p><div className="stat-row"><div><strong>20</strong><span>Questions</span></div><div><strong>40</strong><span>Minutes</span></div><div><strong>20</strong><span>Total marks</span></div></div><div className="intro-note"><span className="note-icon">✓</span><span>Your answers save as you go. The timer starts when you select <b>Start quiz</b>, and your work submits automatically when time ends.</span></div></section>
        <section className="form-card"><div className="eyebrow">Before you begin</div><h2>Student details</h2><p>Enter your name and father's name to start the quiz.</p><form onSubmit={start} className="student-form">
          {([ ["studentName", "Student Full Name"], ["fatherName", "Father's Name"] ] as const).map(([key, label]) => <label key={key}>{label}<input required maxLength={120} value={info[key]} onChange={(e) => setInfo({ ...info, [key]: e.target.value })} autoComplete={key === "studentName" ? "name" : "off"} /></label>)}
          {error && <div className="error" role="alert">{error}</div>}<button className="primary-button" disabled={busy}>{busy ? "Starting…" : "Start quiz"}<span aria-hidden="true">→</span></button>
        </form></section>
      </div>
      : quiz.status !== "in_progress" ?
      <section className="complete-card"><div className="complete-icon">✓</div><div className="eyebrow">Quiz complete</div><h1>{quiz.status === "expired" ? "Time has ended" : "Submission received"}</h1><p>{quiz.status === "expired" ? "Your available answers were submitted when the timer ended." : "Your written responses have been safely submitted."}</p><div className="receipt"><div><span>Student</span><strong>{quiz.studentName}</strong></div><div><span>Father's name</span><strong>{quiz.fatherName}</strong></div><div><span>Status</span><strong className="capitalize">{quiz.status}</strong></div><div><span>Submitted</span><strong>{quiz.submittedAt ? new Date(quiz.submittedAt).toLocaleString() : "Processing"}</strong></div></div><p className="subtle">A copy is queued for the assessor. You may close this page.</p></section>
      : <div className="quiz-layout">
        <section className="quiz-main">
          <div className="quiz-heading"><div><div className="eyebrow">Nasheed Recitation Quiz</div><h1>{screen === "question" ? "Your response" : screen === "review" ? "Review your answers" : "Ready to submit?"}</h1></div><div className={`timer-pill ${secondsLeft < 300 ? "timer-warning" : ""}`}><span>Time remaining</span><strong>{timeLabel}</strong></div></div>
          <div className="progress-track"><div style={{ width: `${(answered / total) * 100}%` }} /></div><div className="progress-caption"><span>{answered} of {total} answered</span><span>{Math.round((answered / total) * 100)}% complete</span></div>
          {screen === "question" ? <div className="question-card"><div className="question-label">QUESTION {String(index + 1).padStart(2, "0")} <span>• 1 MARK</span></div><h2><QuestionText text={quiz.questions[index]} /></h2><label className="answer-label" htmlFor="answer">Your written answer</label><textarea id="answer" dir="auto" value={quiz.answers[index] || ""} onChange={(e) => updateAnswer(e.target.value)} maxLength={10000} placeholder="Write your answer here…" /><div className="answer-meta"><span>{saveState === "saved" ? "✓ Saved" : saveState === "saving" ? "Saving…" : "Unsaved changes"}</span><span>{quiz.answers[index]?.length || 0} characters</span></div><div className="question-actions"><button className="secondary-button" disabled={index === 0} onClick={() => navigate(index - 1)}>← Previous</button>{index < total - 1 ? <button className="primary-button" onClick={() => navigate(index + 1)}>Next question <span>→</span></button> : <button className="primary-button" onClick={() => { void save(index); setScreen("review"); }}>Review answers <span>→</span></button>}</div></div>
          : screen === "review" ? <div className="review-card"><p className="review-intro">Check your responses before submitting. Select any question to make changes.</p><div className="review-list">{quiz.questions.map((question, i) => <button key={i} onClick={() => navigate(i)} className="review-item"><span className={`review-number ${quiz.answers[i]?.trim() ? "is-answered" : ""}`}>{String(i + 1).padStart(2, "0")}</span><span><strong><QuestionText text={question} /></strong><small dir="auto">{quiz.answers[i]?.trim() ? quiz.answers[i].trim().slice(0, 110) : "Unanswered"}</small></span><span className="review-arrow">↗</span></button>)}</div><div className="review-footer"><button className="secondary-button" onClick={() => setScreen("question")}>← Back to questions</button><button className="primary-button" onClick={() => setScreen("confirm")}>Continue to submit <span>→</span></button></div></div>
          : <div className="confirm-card"><div className="confirm-symbol">✓</div><h2>Confirm your submission</h2><p>You have answered <strong>{answered} of {total}</strong> questions. {total - answered > 0 && <><strong>{total - answered}</strong> will be marked unanswered.</>} After submitting, your answers cannot be changed.</p><div className="confirm-actions"><button className="secondary-button" onClick={() => setScreen("review")}>Review again</button><button className="primary-button" disabled={busy} onClick={submit}>{busy ? "Submitting…" : "Submit quiz"} <span>→</span></button></div></div>}
          {error && <div className="error quiz-error" role="alert">{error}</div>}
        </section>
        <aside className="quiz-sidebar"><div className="sidebar-top"><div className="eyebrow">Your progress</div><h2>Question map</h2><p>Jump to any question. Green indicates an answer has been entered.</p></div><div className="number-grid">{quiz.questions.map((_, i) => <button key={i} aria-label={`Question ${i + 1}${quiz.answers[i]?.trim() ? ", answered" : ", unanswered"}`} className={`${quiz.answers[i]?.trim() ? "answered" : ""} ${screen === "question" && i === index ? "current" : ""}`} onClick={() => navigate(i)}>{i + 1}</button>)}</div><div className="legend"><span><i className="legend-dot answered-dot"/>Answered</span><span><i className="legend-dot"/>Unanswered</span></div><button className="sidebar-review" onClick={() => { void save(index); setScreen("review"); }}>Review all answers <span>→</span></button></aside>
      </div>}
  </main>;
}
