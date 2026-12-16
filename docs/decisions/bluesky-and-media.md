# Decisions: Bluesky and media

## Upload cap raised from 1MB to 5MB
- date: 2026-04-02 · status: superseded · commit: 0c00a74
- what: multer `fileSize` 5MB
- why (as stated): commit message — phone photos exceed 1MB; "Bluesky compresses at blob upload time"
- finding: wrong. The installed lexicon caps each image at 1,000,000 bytes; images of 1–5MB uploaded fine, then failed at send

> Superseded 2026-10-11 by "Images shrink in the browser; hard cap at Bluesky's 1,000,000 bytes" below.

## Links, mentions and hashtags detected at send time
- date: 2026-10-10 · status: active · commit: 97cb86c
- what: `RichText.detectFacets` before posting
- why: code comment — so they are clickable

## Image paths must resolve inside the upload dir
- date: 2026-10-10 · status: active · commit: 97cb86c
- what: `server/lib/validate.js` rejects any other path
- why: code comment — only files in that dir may ever be sent to Bluesky

## Images shrink in the browser; hard cap at Bluesky's 1,000,000 bytes
- date: 2026-10-11 · status: active
- what: browser re-encodes oversize photos to JPEG ≤950KB (≤2000px edge) before upload (`client/src/imageUtils.js`); server rejects >1,000,000 B at upload, at post save, and with a readable error at send. GIFs over 1MB are refused, not re-encoded; shrunk PNGs are flattened to white
- why: `app.bsky.embed.images` lexicon in installed `@atproto/api` 0.13.35 — `maxSize: 1000000` per image, max 4 images. Shrinking rather than reverting to a 1MB reject, because 0c00a74 recorded that phone photos exceed 1MB
- confidence: limit verified in the lexicon; live-tested: no

## Manager is DMed from the Clover Kiss account when a post needs approval
- date: 2026-10-15 · status: active
- what: `server/lib/notify.js` sends a chat DM (via `withProxy('bsky_chat', 'did:web:api.bsky.chat')`) to every `admin` User when a post newly becomes `pending` (create, or crew edit/resubmit from another status). Drafts and edits to an already-pending post send nothing. Failure is logged and never blocks the save
- why: user request — manager may not open the app before a post is due; DMs only for submissions
- confidence: `getConvoForMembers`/`sendMessage` present in installed `@atproto/api` 0.13.35; live-tested: no
- live-tested: no
- unverified: the app password needs "Allow access to your direct messages"; the manager's DM settings must allow messages from accounts they don't follow (else getConvoForMembers fails, logged only)

## Posted notices go to the "Clover Kiss Contributors" group chat
- date: 2026-12-16 · status: active (replaces the same-day plan to DM the manager)
- what: after the cron sender marks a post `sent`, `notifyPostSent` posts in the group chat named `NOTIFY_GROUP_NAME` (default "Clover Kiss Contributors") from the Clover Kiss account: "Posted to @cloverkisscinema.club (by @author)" + bsky.app link + the live post embedded as `app.bsky.embed.record`. The group is found by name in `chat.bsky.convo.listConvos` (convo `kind` = `chat.bsky.convo.defs#groupConvo`, `kind.name`), id cached, re-looked-up after a failure. Approval-needed DMs still go to the manager only. `sendPost`/`postSegments` return the first post's `{ uri, cid }`. Failure is logged only; the post stays `sent`. Retried posts notify again when they finally send
- why: user request — contributors see the final posted version, not just the manager
- confidence: group convos, `kind.name`, `listConvos` and DM limits (`maxGraphemes: 1000`, `embed` → `app.bsky.embed.record`) checked in the lexicons: group fields are only in `@atproto/api` 0.34.1 (checked via `npm pack`); installed 0.13.35 predates them but passes unknown fields through. live-tested: no
- live-tested: no
- unverified: that group messages from the Clover Kiss account are accepted (it must be a member, the group not locked); that 0.13.35 returns `kind` untouched; that the embedded post card renders in the group
