# Role workspaces

The dashboard now uses a shared light theme with a task-focused overview for every role. These screenshots use the isolated synthetic demo, not real student records.

| Role | Overview | Primary actions |
|---|---|---|
| Admin | Institution coverage, missing academics, review signals, support deadlines | Import records, open reports, review follow-ups |
| Counselor | Assigned students and owned interventions, overdue follow-ups, owned/unassigned inbox count | Open shared inbox, manage sessions, review follow-ups |
| Faculty | Entire assigned class, missing observations, attendance and assessment-drop alerts | Upload records, open academic support |
| Student | Recorded attendance/marks, weekly observations, requests and upcoming sessions | Ask for support, read conversations |

The counselor overview is a personal caseload; existing high-risk and intervention pages remain institution-wide for counselors. Faculty follow-ups contain only academic interventions for their assigned class. Student responses contain only their linked record. Directory search covers the first 100 records sorted by review signals; the interface labels truncation.

## Desktop

### Admin
![Admin workspace](screenshots/admin-desktop.png)

### Counselor
![Counselor workspace](screenshots/counselor-desktop.png)

### Faculty
![Faculty workspace](screenshots/faculty-desktop.png)

### Student
![Student workspace](screenshots/student-desktop.png)

## Mobile

| Admin | Counselor |
|---|---|
| ![Admin mobile](screenshots/admin-mobile.png) | ![Counselor mobile](screenshots/counselor-mobile.png) |

| Faculty | Student |
|---|---|
| ![Faculty mobile](screenshots/faculty-mobile.png) | ![Student mobile](screenshots/student-mobile.png) |

## Connected policy and reports

Saved high-risk thresholds apply to student lists, analytics, exports, the workspace, prediction-detail labels and new Copilot action selection. A policy change does not retrain models or rewrite historical predictions/tickets. Attendance alert thresholds apply to current indicator labels. Marks-drop alerts compare the latest two nonmissing internal assessments after normalisation, in percentage points; absent assessments do not become zero.

The analytics PDF contains institution totals, missing academics, indicators, recorded outcomes and six calendar months of risk history. The monthly PDF focuses on distinct students above the current threshold per month. Neither report claims calibrated probabilities or causal intervention effectiveness.

Charts are served locally using Chart.js 4.4.1 (MIT license in `frontend/vendor`). External icons and fonts are optional; critical controls have text labels. Unknown values, empty scopes and unavailable services have different UI states. Email/SMS remain unavailable.

## Verification

- 27 backend tests cover complete support workflows, role scopes, live threshold changes, missing values, overdue follow-ups and distinct report content.
- `node frontend/tests/workflows.cjs` checks uploads and support persistence/error handling.
- Browser checks use real password authentication against a temporary demo database. All four roles are checked at 1440×1000 and 390×844, including navigation, search/help, sidebar controls, page errors, workspace failure/retry and horizontal overflow. Third-party network requests are blocked during the test.
- Screenshots were inspected during development. Browser checks are Chromium only; this is not a comprehensive accessibility or cross-browser audit.

Run from the repository root after installing backend dependencies:

```bash
npm ci --prefix frontend
npx --prefix frontend playwright install --with-deps chromium
python backend/tests/run_browser.py
```

The runner starts temporary backend/frontend servers on ports 8001/5501 and deletes its database afterward. Screenshots default to `/tmp/eduguard-browser-artifacts`; set `BROWSER_ARTIFACTS` to choose another directory. CI runs the same checks and uploads screenshots.

Existing research limitations remain: models use synthetic training data, calibration and real-world validation are pending, and shared demo passwords are unsuitable for real student onboarding.
