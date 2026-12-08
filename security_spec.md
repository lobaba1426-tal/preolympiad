# Security Specification — Hasanah Hadith Olympiad 2027

## 1. Data Invariants
1. **Identity & Role Integrity**: A student cannot register with `role: "admin"` or promote themselves to `admin` via `/users/{userId}` or `/admins/{userId}`. Only the bootstrapped admin (`lobaba1426@gmail.com` with `email_verified == true`) or an existing `admins/{uid}` document can hold or grant admin privileges.
2. **PII Isolation**: User email addresses reside exclusively in `/users/{userId}`, readable only by `userId == request.auth.uid` or `isAdmin()`. Public merit lists and leaderboards read non-PII `/student_profiles/{userId}` and finalized `/attempts/{attemptId}`.
3. **Answer Key Confidentiality**: `/exam_keys/{examId}` is completely unreadable to students before they have transitioned their `/attempts/{uid}_{examId}` document to `submitted` or `finalized`.
4. **Attempt State Machine & Anti-Tampering**: Attempts use deterministic IDs (`${uid}_${examId}`), preventing duplicate attempts. Transitions are strictly `in_progress` -> `submitted` -> `finalized`. Once `submitted`, `answers` cannot be altered; once `finalized`, the document is terminally locked for students.
5. **Draft Exam Isolation**: Exams with `status != 'published'` cannot be listed or read by non-admins, and their questions cannot be read while the parent exam is unpublished.
6. **Temporal & Payload Bounds**: All `createdAt`/`updatedAt`/`startedAt`/`submittedAt` fields validate against `request.time`, all document IDs match `^[a-zA-Z0-9_-]+$`, and all strings/maps have strict size caps.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Self-Promotion on Create**: Student creates `/users/{uid}` with `role: "admin"`.
2. **Role Escalation on Update**: Student updates `/users/{uid}` changing `role` from `"student"` to `"admin"`.
3. **Admin Allowlist Injection**: Non-admin writes `/admins/{uid}` to make themselves admin.
4. **Email Spoofing Admin Access**: Unverified auth token (`email_verified: false`) with `email: "lobaba1426@gmail.com"` attempts admin write.
5. **Cross-User PII Read**: Student A reads `/users/{studentB_uid}` to harvest Student B's email.
6. **Pre-Submission Answer Key Peek**: Student reads `/exam_keys/{examId}` while having no attempt or an `in_progress` attempt.
7. **Draft Exam Scraping**: Student lists `/exams` without filtering for `status == 'published'` or gets a draft exam.
8. **Score Tampering After Finalization**: Student updates finalized `/attempts/{uid}_{examId}` to increase `score` or `percentage`.
9. **Answer Modification After Submission**: Student updates `answers` during the `submitted` -> `finalized` transition.
10. **Duplicate Attempt Forgery**: Student creates `/attempts/fake_id_123` not matching `${uid}_${examId}`, or sets `studentId` to another user's UID.
11. **Shadow Field Injection**: Student creates `/student_profiles/{uid}` with an extra ghost field `isVerified: true`.
12. **Resource Exhaustion / ID Poisoning**: Client writes an exam or question with a 200-char ID or 50KB title string.
