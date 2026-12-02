# Social Engineer Lab

A safe, fictional social-engineering simulator for **AAQ Alternative Qualification IT Unit 2**.

Students can play either:
- **Blue Team / Defender** — the LLM plays a fictional attacker.
- **Red Team / Attacker** — the LLM plays a fictional employee and the student explores why social engineering works.

Scenarios cover phishing, spear phishing, whaling, smishing, vishing, impersonation, tailgating, shoulder surfing and helpdesk pretexting. Every scenario uses fictional people, organisations, credentials and training flags.

## Hosting architecture

The frontend is designed for **GitHub Pages**. The Groq API key must never be placed in browser JavaScript, so AI calls go through a tiny **Cloudflare Worker**.

```text
GitHub Pages (public/) -> Cloudflare Worker (worker/) -> Groq API
```

This keeps the website static and avoids consuming Railway runtime while preserving the adaptive LLM conversations and debriefs.

## 1. GitHub Pages

A workflow is included at `.github/workflows/pages.yml` and publishes the `public/` folder.

If Pages is not already enabled for this repository:
1. Open **Settings -> Pages**.
2. Under **Build and deployment**, choose **GitHub Actions** as the source.
3. Re-run the `Deploy GitHub Pages` workflow if necessary.

Expected project-site URL:
`https://southernadd-cmyk.github.io/social-engineer-lab/`

## 2. Cloudflare Worker

From the `worker/` directory:

```bash
npm ci
npx wrangler login
npx wrangler secret put GROQ_API_KEY
npm run deploy
```

The Worker is configured to use `openai/gpt-oss-120b` by default. It uses Groq's strict JSON schema output for character replies and grading. The existing GitHub Pages origin, the `social.toolsforteaching.co.uk` origin and localhost are accepted.

After deployment, copy the Worker URL, then edit `public/config.js`:

```js
window.SELAB_API_BASE = 'https://YOUR-WORKER.workers.dev';
```

Commit that one-line change. GitHub Pages will redeploy automatically.

## Safety design

- Fictional targets only.
- No real credentials or personal data.
- No external email/SMS/phone actions.
- No credential-harvesting pages, malware or payload generation.
- Server-side system prompts keep the model inside the classroom simulation.
- Real-world-targeting filter.
- Short turn limits.
- Debrief emphasises identification, impact and controls rather than optimisation of attack technique.

## Curriculum output

After each simulation students receive an after-action report containing:
- attack classification
- outcome
- strengths
- missed clues
- techniques observed
- recommended controls
- an exam-style paragraph
- score

The report can be copied into a Class Notebook evidence document.

## Backup Groq key

Store the optional backup as the Cloudflare Worker secret `GROQ_KEY_TWO`. The primary remains `GROQ_API_KEY`; neither key is sent to the browser. On a primary 401, 402, 403 or 429 response, the Worker retries the exact same conversation once with the backup. It temporarily avoids the failing primary, respects `Retry-After` for throttling (60 seconds if absent), and checks the primary again after the cooldown. Authentication/allowance failures use a five-minute cooldown. A missing primary can also use the backup alone.

If both keys fail, the normal error/retry path preserves the student's unsent response and turn. Invalid requests and general provider outages do not trigger an extra key attempt. `/health` exposes only `backupConfigured` and `keyFailover` booleans. Groq applies rate limits at organisation level, so keys from the same organisation may share the same exhausted allowance: [Groq rate limits](https://console.groq.com/docs/rate-limits).

## Classroom reliability (v3.2)

The selected mode is repeated in the server-side prompt on every turn. Role-switching requests are handled outside the character conversation, and mismatched speakers cannot award progress. The entire classroom conversation is retained: Guided allows 4 replies, Standard 5, and Challenge 6, with the same 900-character response limit in the browser and Worker.

Progress combines quoted student evidence with explicit checks for each scenario’s stated rubric. These checks recognise concrete techniques even if the model overlooks them. Red Team also needs a clear unsafe request; repeating an introduction cannot award unrelated levers. Blue Team now shows the real work goal and a three-step expected procedure in every mission. A blanket refusal such as repeating “no” through all turns earns a small amount of defensive credit but leaves the job unfinished; a specific refusal is still partial credit. The first simple refusal prompts the student to use the procedure. Completing an approved safe route scores 80–100, with warning signs adding bounded credit. Decisive Blue safe or unsafe actions close locally without a model request, so throttling cannot prevent a clear outcome. The debrief explains the missing action and lists *possible* signs rather than implying the student missed clues the attacker never used. Questions, refusals and quoted examples are not unsafe commitments. Reports include the transcript and a scenario-specific impact and control explanation. Practice scores are teaching feedback, not formal assessment marks.

Run `npm ci`, `npm test` and `npm run check:data` from the repository root. The tests exercise all eight missions, role changes, failed requests, scoring and evidence copying with controlled model responses. They do not replace a live Groq smoke test or a classroom capacity check. After editing `scenarios.json`, run `npm run sync`; openings, briefings and difficulty limits are generated together.

Cloudflare Workers Builds is connected to this repository and deploys the API on the production branch. `worker/wrangler.toml` is the canonical configuration; `npm run sync` also generates a root configuration so production and preview commands can run from either directory. GitHub Pages publishes the frontend. Check both deployments after merging and verify `/health` reports `v3.4.0-blue-procedure` and the `openai/gpt-oss-120b` model before using the new version in class. The frontend and API allow the GitHub Pages origin and `https://social.toolsforteaching.co.uk`. The larger model has the same organisation-level Groq free-tier rate limits; switching models improves response quality but does not add classroom request capacity.
