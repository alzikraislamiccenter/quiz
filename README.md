# Nasheed Recitation Quiz

A written, 20-question quiz built with Next.js, Postgres, and Resend. The questions use English instructions and Arabic lyric excerpts from the supplied class images. Questions live in [`config/questions.ts`](config/questions.ts); edit or reorder that array to change future quizzes. Each student's question set is copied into the database at the start, so an edit does not change an assessment already in progress.

Students enter only their full name and father's name before starting. Each submission receives an automatically generated reference in the admin view and email subject.

## Local setup

1. Install Node.js 24 or newer and run `npm install`.
2. Run `npm run dev`. Without `DATABASE_URL`, development uses a persistent SQLite database at `data/quiz-dev.sqlite`. Students can start and complete quizzes locally; this file is ignored by Git.
3. For hosted Postgres testing, create a database on Neon (or another provider), add its connection string as `DATABASE_URL` in `.env.local`, then run `npm run db:migrate`. The migration is safe to rerun.
4. In Resend, verify a domain and create a sending API key. Set `RESEND_API_KEY` and `RESEND_FROM` (for example, `Nasheed Assessment <quiz@yourdomain.com>`). Resend must permit this sender. Recipient is fixed to `arasim.official@gmail.com` on the server. Without these values, local submissions stay in the database with email queued for retry.
5. Set `ADMIN_PASSWORD` to a unique password of at least 16 characters and `ADMIN_SESSION_SECRET` to a different random value of at least 32 characters to use `/admin`. Set a separate random `CRON_SECRET` for the scheduled job.

Run `npm run verify:local` to check the local quiz, expiry, email retry, and admin flows. It uses its own temporary database and Next.js build directory, then removes them. If a development error screen persists after changing code, stop the running dev server and start it again with `npm run dev`.

Generate secrets with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` (run it separately for each secret). Do not commit `.env.local`.

## GitHub and Vercel

1. Push this project to a GitHub repository.
2. Import the repository into Vercel as a Next.js project.
3. Add `DATABASE_URL`, `RESEND_API_KEY`, `RESEND_FROM`, `ADMIN_PASSWORD`, `ADMIN_SESSION_SECRET`, and `CRON_SECRET` in Vercel Project Settings → Environment Variables for Production. Use the same `CRON_SECRET` name so Vercel sends it as a bearer token to the scheduled route.
4. Run `npm run db:migrate` locally once with the production `DATABASE_URL` in `.env.local` before opening the site to students.
5. Deploy and visit the site and `/admin`.

`vercel.json` runs the expiry and email retry job once per minute. Vercel's Hobby plan currently limits cron jobs to daily frequency, so this configuration requires a plan that supports minute scheduling. On Hobby, remove `vercel.json` and configure an external scheduler to call `GET https://YOUR-DOMAIN/api/jobs/process` every minute with `Authorization: Bearer YOUR_CRON_SECRET`. Keep the scheduled job active for timely expiry and email retries even when students close their browsers.

## How submission works

- The server stores every answer in Postgres in production and SQLite during local development without `DATABASE_URL`. A browser cookie identifies the student's assessment; no database or email secret is sent to the browser.
- The deadline is stored in Postgres. The browser displays a countdown, while every save and submission checks the deadline on the server. Expired answers cannot be changed. The browser and scheduled job both process expiry.
- Completed and expired submissions remain in Postgres. Email delivery is queued in the same record, attempted immediately, and retried with backoff by the scheduled job. Resend receives a stable idempotency key to reduce duplicate emails during retries.
- The admin dashboard shows submissions, unanswered responses, delivery status, and manual marks. Marks are only visible to the administrator.

The submission email uses the student's saved answers and records the actual time when the server processed submission or expiry. The scheduler may process a closed-browser expiry shortly after its deadline.
