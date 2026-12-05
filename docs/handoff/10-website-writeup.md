# 10 — Update the project page on seagers.co.za

**Goal**
Make the Cattleitics page on Toast's personal website true again.

**Why it matters**
The page links to a live app and describes offline behaviour that does not exist. It is the public face of the project.

**Current state**
- File: `content/projects/cattleitics.md` in the separate repo at `C:\Users\Toast Seagers\Documents\Seagers.co.za\personal-website` (read that repo's `AGENTS.md` first; it sets the writing style and the deploy steps).
- The page says "the primary experience is now cloud-first" and describes a local Node server mode and editing CSV offline. It links to `https://cattleitics.vercel.app`.
- The page uses em-dashes; the site's style guide says to use commas instead.
- `completedAt` is `2026-05-30`.

## Tasks

### WEB-01 Correct the page after the release
- **What to change:** Once brief 01 is done: confirm the live link works, rewrite "The Offline Question" to say what is true today (works online; export and import by CSV; proper offline use is being built), replace em-dashes with commas, keep Toast's voice. Add a short "What changed in December 2026" paragraph (security review, imports no longer overwrite, tasks fixed).
- **Files:** `content/projects/cattleitics.md` (personal-website repo)
- **Done when:** Every claim on the page can be demonstrated in the live app, and `npm run build` passes in the website repo.
- **Size:** S
- **Suggested model:** sonnet
- **Depends on:** REL-04

### WEB-02 Write a blog post about the review (optional)
- **What to change:** A post in Toast's voice on what a second look at a vibe-coded app turned up, and what was done about it. Owner decides whether to publish and how much security detail to share.
- **Files:** `content/blog/*.md` (personal-website repo)
- **Done when:** Draft approved by the owner.
- **Size:** M
- **Suggested model:** opus to draft
- **Depends on:** REL-04. Owner decision.

### WEB-03 Refresh screenshots after the UI work
- **What to change:** Replace `cattleitics1.webp` and `cattleitics2.webp` with current screenshots using generic demo data, and run `npm run compress-media`.
- **Files:** `public/images/projects/cattleitics*.webp` (personal-website repo)
- **Done when:** The page shows the current app and no real farm data.
- **Size:** S
- **Suggested model:** haiku
- **Depends on:** brief 06, brief 09 demo-data task

## Out of scope
Anything in the Cattleitics repo itself.

## How to verify the whole brief
Open the deployed project page and click through: the link works and nothing on the page is untrue.
