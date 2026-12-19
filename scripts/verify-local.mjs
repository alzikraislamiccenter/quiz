import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { rm } from "node:fs/promises";
import { join, resolve, sep } from "node:path";
import { randomBytes } from "node:crypto";

const suffix = randomBytes(4).toString("hex");
const distName = ".next-test-verify";
const dbName = `quiz-test-${suffix}.sqlite`;
const root = resolve(process.cwd());
const dbPath = join(root, "data", dbName);
const portProbe = createServer();
await new Promise((done) => portProbe.listen(0, "127.0.0.1", done));
const port = portProbe.address().port;
await new Promise((done) => portProbe.close(done));
const emails = [];
let failFirstEmail = true;
const resend = createServer((request, response) => {
  let body = "";
  request.on("data", (chunk) => { body += chunk; });
  request.on("end", () => {
    if (request.method !== "POST" || request.url !== "/emails") {
      response.writeHead(404).end(); return;
    }
    emails.push({ payload: JSON.parse(body), key: request.headers["idempotency-key"] });
    if (failFirstEmail) {
      failFirstEmail = false;
      response.writeHead(503).end("Temporary test failure");
    } else response.writeHead(200, { "Content-Type": "application/json" }).end('{"id":"test-email"}');
  });
});
await new Promise((done) => resend.listen(0, "127.0.0.1", done));
const resendPort = resend.address().port;
const serverEnv = {
    ...process.env, NODE_ENV: "development", DATABASE_URL: "",
    QUIZ_TEST_DIST_DIR: distName, QUIZ_TEST_DB_NAME: dbName,
    QUIZ_TEST_RESEND_URL: `http://127.0.0.1:${resendPort}/emails`,
    RESEND_API_KEY: "re_local_test", RESEND_FROM: "Test <test@example.com>",
    ADMIN_PASSWORD: "local-test-password-123456789", ADMIN_SESSION_SECRET: "local-test-session-secret-12345678901234567890",
    CRON_SECRET: "local-test-cron-secret-123456789"
};
let output = "";
function launch() {
  output = "";
  const processHandle = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-p", String(port)], {
    cwd: root, stdio: ["ignore", "pipe", "pipe"], env: serverEnv
  });
  processHandle.stdout.on("data", (chunk) => { output += chunk.toString(); });
  processHandle.stderr.on("data", (chunk) => { output += chunk.toString(); });
  return processHandle;
}
let child = launch();
async function waitReady() {
  for (let i = 0; i < 100 && !output.includes("Ready"); i++) await new Promise((done) => setTimeout(done, 200));
  assert(output.includes("Ready"), `Dev server failed: ${output}`);
}
async function stopServer() {
  child.kill();
  await new Promise((done) => { if (child.exitCode !== null) done(); else child.once("exit", done); });
}
const base = `http://127.0.0.1:${port}`;

async function call(path, options = {}, expected = 200) {
  const response = await fetch(base + path, options);
  const contentType = response.headers.get("content-type") || "";
  const body = contentType.includes("application/json") ? await response.json() : await response.text();
  if (response.status !== expected) {
    throw new Error(`${path}: expected ${expected}, got ${response.status}: ${JSON.stringify(body).slice(0, 500)}\n${output.slice(-1000)}`);
  }
  return { response, body };
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

try {
  await waitReady();
  const home = await call("/");
  assert(home.body.includes("Nasheed Recitation Quiz"), "Student page did not render");
  assert(!home.body.includes("brand-mark"), "A logo is still rendered");
  await call("/admin");
  await call("/api/quiz/start", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ studentName: "Missing Father" })
  }, 400);

  const start = async (name) => {
    const { response, body } = await call("/api/quiz/start", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ studentName: name, fatherName: "Parent Test" })
    });
    const cookie = response.headers.get("set-cookie")?.split(";")[0];
    assert(cookie && body.status === "in_progress" && body.questions.length === 20, "Start failed");
    assert(body.questions[0].includes("رقت عيناي") && body.questions[19].includes("السلام عليك"), "Lyric questions were not loaded");
    return { cookie, body };
  };
  const a = await start("Student A");
  assert(new Date(a.body.expiresAt).getTime() - new Date(a.body.startedAt).getTime() === 40 * 60000, "Timer duration is incorrect");
  const headersA = { "Content-Type": "application/json", Cookie: a.cookie };
  const resumed = await call("/api/quiz/start", { method: "POST", headers: headersA,
    body: JSON.stringify({ studentName: "Duplicate", fatherName: "Parent Test" }) });
  assert(resumed.body.studentName === "Student A", "Existing session was duplicated");
  await call("/api/quiz/answer", { method: "PUT", headers: headersA,
    body: JSON.stringify({ index: 0, answer: "A test Nasheed" }) });
  await call("/api/quiz/answer", { method: "PUT", headers: headersA,
    body: JSON.stringify({ index: 19, answer: "A final summary" }) });
  await call("/api/quiz/answer", { method: "PUT", headers: headersA,
    body: JSON.stringify({ index: 20, answer: "Invalid" }) }, 400);
  const reloaded = await call("/api/quiz/state", { headers: headersA });
  assert(reloaded.body.submission.answers[0] === "A test Nasheed", "Answer did not persist");
  assert(reloaded.body.submission.answers[19] === "A final summary", "Last answer did not persist");

  const submit = await call("/api/quiz/submit", { method: "POST", headers: headersA });
  assert(submit.body.submission.status === "submitted", "Submit did not close quiz");
  await call("/api/quiz/answer", { method: "PUT", headers: headersA,
    body: JSON.stringify({ index: 0, answer: "Too late" }) }, 409);
  const duplicate = await call("/api/quiz/submit", { method: "POST", headers: headersA });
  assert(duplicate.body.submission.status === "submitted", "Repeat submit changed status");

  const sqlite = new DatabaseSync(dbPath);
  const rowA = sqlite.prepare("SELECT * FROM quiz_submissions WHERE student_name = 'Student A'").get();
  assert(rowA.email_state === "pending" && rowA.email_attempts === 1, "Failed email was not queued");
  sqlite.prepare("UPDATE quiz_submissions SET email_next_attempt_at = ? WHERE id = ?")
    .run(new Date(Date.now() - 1000).toISOString(), rowA.id);
  await call("/api/jobs/process", { headers: { Authorization: "Bearer local-test-cron-secret-123456789" } });
  assert(sqlite.prepare("SELECT email_state FROM quiz_submissions WHERE id = ?").get(rowA.id).email_state === "sent", "Email retry failed");
  assert(emails[0].key === emails[1].key, "Email idempotency key changed");
  assert(emails[1].payload.to[0] === "arasim.official@gmail.com", "Wrong email recipient");
  assert(emails[1].payload.text.includes("20. For the chorus line") && emails[1].payload.text.includes("[UNANSWERED]"), "Email omitted answers or questions");

  const b = await start("Student B");
  const rowB = sqlite.prepare("SELECT id FROM quiz_submissions WHERE student_name = 'Student B'").get();
  sqlite.prepare("UPDATE quiz_submissions SET expires_at = ? WHERE id = ?")
    .run(new Date(Date.now() - 1000).toISOString(), rowB.id);
  const expired = await call("/api/jobs/process", { headers: { Authorization: "Bearer local-test-cron-secret-123456789" } });
  assert(expired.body.expired >= 1, "Scheduler did not expire quiz");
  const headersB = { "Content-Type": "application/json", Cookie: b.cookie };
  const expiredState = await call("/api/quiz/state", { headers: headersB });
  assert(expiredState.body.submission.status === "expired", "Expired state was not reported");
  await call("/api/quiz/answer", { method: "PUT", headers: headersB,
    body: JSON.stringify({ index: 0, answer: "Too late" }) }, 409);
  assert(sqlite.prepare("SELECT email_state FROM quiz_submissions WHERE id = ?").get(rowB.id).email_state === "sent", "Expired email not sent");

  const c = await start("Student C");
  const rowC = sqlite.prepare("SELECT id FROM quiz_submissions WHERE student_name = 'Student C'").get();
  sqlite.prepare("UPDATE quiz_submissions SET expires_at = ? WHERE id = ?")
    .run(new Date(Date.now() - 1000).toISOString(), rowC.id);
  const headersC = { "Content-Type": "application/json", Cookie: c.cookie };
  await call("/api/quiz/answer", { method: "PUT", headers: headersC,
    body: JSON.stringify({ index: 0, answer: "Too late" }) }, 409);
  const directExpiry = await call("/api/quiz/state", { headers: headersC });
  assert(directExpiry.body.submission.status === "expired", "Direct server deadline check failed");

  const login = await call("/api/admin/login", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password: "local-test-password-123456789" }) });
  const adminCookie = login.response.headers.get("set-cookie")?.split(";")[0];
  assert(adminCookie, "Admin login cookie missing");
  const dashboard = await call("/admin", { headers: { Cookie: adminCookie } });
  assert(dashboard.body.includes("Student A") && dashboard.body.includes("Student B"), "Admin list missing submissions");
  await call("/api/admin/grade", { method: "POST", headers: { "Content-Type": "application/json", Cookie: adminCookie },
    body: JSON.stringify({ id: rowA.id, marks: 17 }) });
  assert(sqlite.prepare("SELECT marks FROM quiz_submissions WHERE id = ?").get(rowA.id).marks === 17, "Marks did not persist");
  await call("/api/admin/grade", { method: "POST", headers: { "Content-Type": "application/json", Cookie: adminCookie },
    body: JSON.stringify({ id: rowA.id, marks: 21 }) }, 400);
  await call("/api/jobs/process", {}, 401);
  sqlite.close();
  await stopServer();
  child = launch();
  await waitReady();
  const afterRestart = await call("/api/quiz/state", { headers: headersA });
  assert(afterRestart.body.submission.answers[0] === "A test Nasheed" && afterRestart.body.submission.status === "submitted", "Quiz did not persist across server restart");
  console.log("PASS: pages, validation, start, save, refresh, restart persistence, submit, duplicate prevention, both expiry paths, email retry, admin grading, authorization");
} finally {
  await stopServer();
  await new Promise((done) => resend.close(done));
  const safeDist = resolve(root, distName);
  const safeDb = resolve(root, "data", dbName);
  if (safeDist.startsWith(root + sep) && safeDb.startsWith(root + sep)) {
    await rm(safeDist, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 });
    for (const path of [safeDb, `${safeDb}-wal`, `${safeDb}-shm`]) await rm(path, { force: true, maxRetries: 3, retryDelay: 200 });
  }
}
