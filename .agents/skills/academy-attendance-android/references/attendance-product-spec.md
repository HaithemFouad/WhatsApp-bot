# Human Resource Academy — Attendance Android Product Brief

## Product context
A dedicated Android application for employees of Human Resource Academy. It is not a public multi-tenant SaaS application. The system is developed independently first and may integrate with the academy's HR platform later through a documented, protected backend API.

## System components
- Backend/API: authentication, authorization, QR issuance/validation, location and schedule decisions, attendance persistence.
- Web App: a single web page where the employee selects the department and views a dynamic QR for the required operation (check-in or check-out), without an external shared kiosk screen.
- Android employee app: sign-in, scan QR, obtain current foreground location, submit attendance request, display server result.
- Admin dashboard: employee/department management, schedules, company locations/geofences, devices/sessions, attendance review, exceptions, audit logs.
- Employee portal: attendance history and employee-facing information, if enabled by product scope.

## Employee workflow
1. Admin creates and provisions the employee account.
2. Employee signs into the Android app.
3. Employee opens the official web attendance page.
4. Employee selects the department from the same page.
5. The page displays a dynamic QR for the department and operation (check-in or check-out) that rotates approximately every 30 seconds.
6. Employee scans the QR in the Android app.
7. App obtains a fresh foreground location fix and reports coordinates, accuracy, and fix time as required by the API contract.
8. Backend validates session, employee authorization, department, QR validity, operation, location, server time, schedule, and duplicate rules.
9. App displays the backend's authoritative success or rejection result.
10. Upon success, the operation is saved and the employee dashboard is allowed to open automatically through a short-lived, single-purpose, one-time server-issued handoff mechanism.

## QR rules
- QR is dynamic and short-lived (30 seconds is the initial product proposal).
- QR payload contains no employee password, access token, or sensitive personal data.
- QR is scoped to the selected department and operation.
- Expiry alone is not enough to prevent reuse; each QR token must be consumed atomically on the server after the first successful operation (Atomic One-Time Consumption).
- Prevent replay, concurrent reuse of the same QR, and duplicate attendance per employee/attendance period through atomic server-side rules and, where supported, idempotency.
- Check-in and check-out are distinct operations.
- Backend is authoritative for expiry, validity, department, operation, and consumption semantics.

## Location rules
- Admin configures academy/site coordinates and geofence radius.
- Android uses Fused Location Provider to obtain a current fix at scan/submission time.
- Report location accuracy and fix timestamp if API requires them.
- Backend calculates distance and decides acceptance.
- GPS alone cannot guarantee anti-spoofing. Mock-location detection and Play Integrity can be supplementary risk signals.
- Policy for denied, unavailable, stale, or inaccurate location must be configured and communicated.
- Initial discussion mentioned 100 m geofence and 50 m accuracy as provisional examples only; neither is final.

## Schedule and attendance rules
- Admin configures schedules by department or employee.
- Separate concepts must remain separate: shift start, grace period, late threshold, check-in QR close time, scheduled end, earliest check-out, and check-out QR close time.
- Example only: shift starts 11:00; grace through 11:10 inclusive; late begins 11:11; check-in QR closes 11:15. Behavior after 11:15 is still undecided.
- Example only: scheduled check-out at 19:00; check-out before 19:00 is not allowed by the example policy. QR closing time is undecided.
- Use server time for all acceptance and lateness decisions.
- Support future shift schedules, weekly rest days, holidays, employee-specific shifts, and overnight shifts in the backend contract.

## Attendance integrity
- No duplicate check-in in the same attendance period.
- No check-out without a valid check-in except an approved exception.
- No duplicate check-out.
- Employee must be authorized for the selected department.
- Rejected and exceptional attempts should be auditable.
- Corrections should be represented as approved, audited adjustments, not silent edits to original records.

## Security
- HTTPS for all traffic.
- Backend authorization on every operation.
- Revocable sessions/tokens and admin device unlinking.
- Rate limiting and server-side replay/duplicate protection.
- Audit sensitive administrative actions.
- Never treat the Android app itself as a trusted authority.
- Do not create a hidden API or backdoor.

## Android scope
The Android app should provide:
- Secure employee login and session restoration.
- Home screen showing current attendance state and next eligible action.
- CameraX + Google ML Kit QR scanner.
- Foreground GPS location acquisition and permission handling.
- Secure API submission and clear server result display.
- Attendance history.
- Profile/settings.
- Exception request workflow only if supported by backend.
- Arabic RTL and English localization.

## Decisions still open
- Post-QR-close check-in behavior.
- Check-out QR close time.
- Single-device versus multi-device policy.
- Final geofence radius and minimum accuracy.
- Behavior when location is unavailable or unreliable.
- Admin-approved exceptions and evidence requirements.
- Shift/holiday/overnight scheduling details.
- Exact browser handoff mechanism.
- Exact API routes, DTOs, response models, and authentication protocol.

## Integration constraint
The Android app must integrate only through the official documented backend API. Before implementing network calls, inspect OpenAPI/Swagger or backend source. Never invent endpoint paths or payload contracts.
