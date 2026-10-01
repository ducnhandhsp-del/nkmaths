# Thi trực tuyến staging — implementation and activation

This is the first-stage LopToanNK ↔ NK EXAM integration. It adds a teacher-only exam entry, a short-lived SSO bridge, and class-scoped exam management. Student roster matching and score writeback are later phases and are not enabled here.

## Boundaries

- LopToanNK Firebase staging remains the source of teacher identity and assigned classes. Existing owner/admin access and the six-item mobile bottom navigation remain intact.
- NK EXAM must run on a separate **staging** Firebase project. Its standalone project `nk-exam-online` is not the integration target.
- NK EXAM continues to own exams, answer keys, attempts and results. LopToanNK does not copy the student roster or write exam results to its gradebook in this phase.
- Neither project is deployed or enabled by these source changes alone.

## Access and session flow

1. A user signs in to LopToanNK with a Google account. On staging, the server requires a verified Google email that uniquely matches an active `teachers` document and at least one active class assignment.
2. On first access, the server binds the Firebase UID to the teacher document ID in private `onlineExamTeacherBindings` documents. Future requests verify the current Auth user, teacher status, email, binding and class assignment. Teacher accounts do not receive the Admin app's data permissions.
3. The independent `settings/onlineExam.enabled` flag controls the menu and ticket issuance. Disabling it stops new tickets; the host hides the tab on its next access check. Existing exam sessions have at most a 60-second authorization window.
4. The host issues a signed ticket valid for at most 60 seconds. The parent sends it to the NK EXAM iframe with `postMessage` targeted at the configured exact HTTPS origin. No Firebase ID token or ticket appears in a URL.
5. NK EXAM checks the signature, issuer, audience, expiration, staging project and one-time nonce, then issues its own short-lived Firebase session. Every teacher callable checks session expiry and the current class scope. The parent refreshes the session while the tab is open.

## Configuration required before staging activation

On LopToanNK staging Functions, keep `LTN_FIREBASE_ENV=staging`, configure `ONLINE_EXAM_STAGING_ORIGIN` to the exact NK EXAM staging HTTPS origin, and bind `ONLINE_EXAM_SSO_SECRET` through Firebase Secret Manager. The secret must be the same in the NK EXAM staging Functions. The host also checks that its project ID is `ltnk-staging-20260715`.

On a dedicated NK EXAM staging project, set `NK_EXAM_ENV=staging`, `NK_EXAM_STAGING_PROJECT_ID` to that project's exact ID, `ONLINE_EXAM_SSO_SECRET` to the shared secret, and build the web app with `VITE_NK_EXAM_ENV=staging`, `VITE_NK_EXAM_STAGING_PROJECT_ID` equal to `VITE_FIREBASE_PROJECT_ID`, `VITE_LTNK_PARENT_ORIGIN=https://ltnk-staging-20260715.web.app`, and that staging project's `VITE_FIREBASE_*` Web SDK values. Do not use the existing standalone project's default `.firebaserc` target for staging. Use NK EXAM's `firebase.staging.json` for the staging Hosting frame policy, which permits only the LopToanNK staging origin.

Before setting `settings/onlineExam.enabled` to `true`, confirm each participating `teachers` document has the correct email and active status, and its active `classes.teacherId` assignments use that teacher document ID. A duplicate teacher email fails closed. If an account must be relinked, review both binding documents and the teacher record before changing them.

## Verification and fast disable

- Start with `settings/onlineExam.enabled=false` and confirm the tab and ticket callable are unavailable.
- After staging configuration and deployment are explicitly approved, enable one test teacher, open `/app/thi-truc-tuyen`, confirm the assigned class list and seamless NK EXAM session, and try a different teacher's class ID in both URL and callable requests.
- Test ticket expiration, replay, teacher deactivation, class reassignment, flag disable, iframe origin mismatch, network interruption and recovery. Confirm exam data stays in the isolated staging project.
- Disable immediately by setting `settings/onlineExam.enabled=false`; no routing or Hosting redeploy is required to stop ticket issuance.
- Test the existing 10-point publish rule, attempt limit, deadline/sync behavior and answer-release switch in NK EXAM staging before operational use.

No student roster lookup or gradebook writeback is performed by this stage. Student identity remains the existing unverified name/class/SBD flow until the roster phase is implemented.
