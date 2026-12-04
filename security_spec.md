# SentenceBloom Security Specification

## 1. Data Invariants
1. **Strict Ownership**: Every document in `user_settings`, `sentences`, `essay_records`, `corrections`, `mistakes`, `mistake_groups`, `quiz_attempts`, `review_schedules`, `study_sessions`, `notifications`, and `pattern_practices` belongs strictly to `user_id == request.auth.uid`.
2. **Verified Identity**: All authenticated writes require `request.auth != null && request.auth.token.email_verified == true`.
3. **Immutable Original Text & Creation Metadata**: `user_id` and `created_at` are immutable once created. `sentences.original_answer` and `essay_records.original_essay` are immutable after creation so original student answers are never overwritten.
4. **PII Isolation**: User email is isolated into `/users/{userId}/private/profile` and readable/writable only by the owning user.
5. **No Self-Assigned Privileges**: `/users/{userId}.role` is strictly constrained to `'student'` on creation and immutable on update.
6. **Temporal Integrity**: `created_at` must equal `request.time` on create; `updated_at` must equal `request.time` on create and update.
7. **Relational Integrity**: `corrections` and `mistakes` referencing `source_sentence_id` require an existing sentence or essay owned by the caller when applicable, and path IDs must match `^[a-zA-Z0-9_\-]+$` with length <= 128.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Cross-User Read/List Spoof**: User B queries `mistakes` without `where('user_id', '==', uidB)` -> `PERMISSION_DENIED`.
2. **Owner Spoofing on Create**: User A writes a `mistakes` doc with `user_id: "userB"` -> `PERMISSION_DENIED`.
3. **Shadow Ghost Field Injection**: User A creates a `user_settings` doc including extra field `isAdmin: true` -> `PERMISSION_DENIED`.
4. **Unverified Email Write**: Token with `email_verified: false` attempts to create `sentences` -> `PERMISSION_DENIED`.
5. **Path ID Poisoning**: Document ID contains `../admin` or 500-char junk string -> `PERMISSION_DENIED`.
6. **Privilege Escalation on User Profile**: User A sets `role: "admin"` during `/users/{uid}` creation -> `PERMISSION_DENIED`.
7. **Original Answer Overwrite**: User A attempts to mutate `original_answer` on an existing `sentences` doc -> `PERMISSION_DENIED`.
8. **Client Timestamp Forgery**: User A supplies a backdated `created_at` != `request.time` -> `PERMISSION_DENIED`.
9. **Unbounded Array / String DoS**: Payload contains `example_sentences` list with 50 items or 20KB string in `original_segment` -> `PERMISSION_DENIED`.
10. **PII Blanket Read**: User B attempts `get` on `/users/{uidA}/private/profile` -> `PERMISSION_DENIED`.
11. **Value Poisoning on Update**: User A updates `mistakes.mastery_level` to `"hacked"` (string instead of number) -> `PERMISSION_DENIED`.
12. **Terminal Audit Log Mutation**: User A attempts to update or delete an immutable `quiz_attempts` or `pattern_practices` record owned by another user, or tamper with `attempted_at` -> `PERMISSION_DENIED`.
