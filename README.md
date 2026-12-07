# Proctored Assessment Portal

A Next.js app for screening interview candidates with multiple-choice tests. It runs on Vercel.

**Admin (`/admin`):** create tests, add or bulk-import questions (CSV, paste from Excel/Sheets, or JSON), share a test code or link, see scores, warnings with the candidate's reasons, and screen recordings. You can filter or shortlist by score and export to CSV.

**Candidate (`/`):** logs in with a test code, name and email. Before the test starts the candidate must:
1. Share their **entire screen**. Sharing a window or tab is rejected.
2. Turn on their **camera and microphone**. A live mic-level meter shows the mic works. Admins can switch this off per test with **Require camera & microphone**.
3. Accept **recording**. Two recordings are made: **screen + voice** and **camera + voice**. Each is cut into 2-minute parts that upload to Vercel Blob during the test. During the test the candidate sees a small self-view of their camera.
4. Enter **full-screen mode**. The timer starts at this point.

During the test, each of these events counts as a **warning**: leaving full-screen, switching tabs or apps, the window losing focus, stopping screen sharing, or reloading the page. A full-screen overlay then shows a **20-second countdown**. The candidate must type a reason and go back to full-screen before it ends, or the test is submitted automatically. Each test sets how many warnings are allowed (default **3**). The next warning after that submits the test automatically. The test also submits itself when time runs out. Copy, paste and right-click are blocked. Answers are autosaved, and the server grades them. Correct answers never reach the browser.

## Deploy to Vercel

1. Push this folder to a GitHub repo, then go to **vercel.com → Add New → Project** and import it. Keep the default settings.
2. In the project, open **Storage → Create Database → Upstash (Redis)**. Choose the free plan and **connect it to the project**. This sets `KV_REST_API_URL` and `KV_REST_API_TOKEN`.
3. Open **Storage → Create → Blob**, choose **Public** access, and connect it to the project. This sets `BLOB_READ_WRITE_TOKEN`. This is where screen recordings are stored. Without it, screen sharing is still required but nothing is recorded, and the admin pages show a red warning.
4. Open **Settings → Environment Variables** and add `ADMIN_PASSWORD`.
5. Go to **Deployments → Redeploy**.
6. Open `https://<your-app>.vercel.app/admin`, create a test, add questions, then send candidates the link: **Copy candidate link**.

## Run locally

```bash
npm install
npm run dev
```

Open http://localhost:3000/admin. The password is `admin123` unless `ADMIN_PASSWORD` is set. Without Redis variables, data is saved in `.data/db.json`. Recordings upload only when `BLOB_READ_WRITE_TOKEN` is set, for example after `vercel env pull .env.local`.

## Question import format

One question per row. The answer can be a letter (A–H), a number (1 is the first option), or the exact text of an option. A header row is optional.

```csv
question,option A,option B,option C,option D,answer
What does HTML stand for?,Hyper Text Markup Language,High Tech Modern Language,Home Tool Markup Language,Hyperlinks Text Mark Language,A
```

JSON is also accepted: `[{"question": "...", "options": ["...", "..."], "answer": "B"}]`.

## Limits

- Browsers do not let a web page **prevent** a user from leaving full-screen, opening other apps, or using a second device. This app **detects** those events, makes the candidate explain each one, records the screen, and auto-submits after the limit. Watch the recordings of shortlisted candidates.
- Candidates need a desktop or laptop with Chrome, Edge or Firefox. Mobile browsers can't share the screen.
- Recording parts upload every ~2 minutes during the test. If the candidate closes the tab, at most the last ~2 minutes are lost. The free Blob tier has limited storage (about 6 MB per 2 minutes of recording), so delete old attempts or upgrade if you run many tests.
- Recording files are stored as unlisted Vercel Blob URLs with random names. Delete an attempt to remove its recording.
- One attempt per email per test. To let someone retake a test, open **Results → Details → Delete attempt & allow retake**.
