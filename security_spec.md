# Firestore Security Specification — Threads Studio Pro

## 1. Data Invariants
1. **Strict Ownership & Verified Identity**: All cloud data lives under `/users/{userId}`. Only the verified owner (`request.auth != null && request.auth.uid == userId && request.auth.token.email_verified == true`) may read or write their own workspace, presets, and projects.
2. **No Cross-User Listing**: Listing `/users` is strictly denied (`allow list: if false`). Listing `/users/{userId}/presets` and `/users/{userId}/projects` additionally enforces `resource.data.ownerId == request.auth.uid` on every queried document.
3. **Master Gate Parent Integrity**: Creating a preset or project requires the parent `/users/{userId}` document to exist and match `ownerId == request.auth.uid`.
4. **Immutable Ownership & Timestamps**: `ownerId`, document IDs (`id` / `jobId`), and `createdAt` are immutable after creation; `createdAt` and `updatedAt` must equal `request.time`.
5. **Terminal State Locking**: Once a `VideoProject` reaches `stage == 'completed'`, subsequent state mutations are blocked to preserve finished render history (deletion remains owner-allowed).
6. **Bounded Payloads**: All strings, lists, and map keys are strictly bounded in size and key allowlists to prevent shadow fields and resource exhaustion.

## 2. The "Dirty Dozen" Attack Payloads (Expected: `PERMISSION_DENIED`)
1. Unauthenticated read of `/users/userA`.
2. Authenticated `userB` attempting `get` on `/users/userA` (PII leak).
3. Authenticated `userA` with `email_verified == false` attempting `create` on `/users/userA`.
4. `userA` attempting `create` on `/users/userA` with shadow field `isAdmin: true`.
5. `userA` attempting `create` on `/users/userA` with spoofed `ownerId: "userB"`.
6. `userA` attempting `create` on `/users/userA` with backdated client `createdAt` (`!= request.time`).
7. `userA` attempting `update` on `/users/userA` changing immutable `ownerId` or `createdAt`.
8. `userA` attempting `create` on `/users/userA/projects/bad..id` (invalid path variable).
9. `userA` attempting `create` on `/users/userA/projects/proj1` with `manualScript` exceeding `50000` chars.
10. `userA` attempting `update` on a `completed` project (`/users/userA/projects/projDone`) to mutate `stage` back to `queued`.
11. `userA` attempting `update` on `/users/userA/projects/proj1` with invalid `priority: "critical"` or ghost key `extraFlag: true`.
12. `userB` attempting `list` on `/users/userA/projects` (cross-tenant query).
