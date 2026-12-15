---
name: academy-attendance-android
description: Builds and maintains the Human Resource Academy employee attendance Android application using native Kotlin, Jetpack Compose, CameraX, Google ML Kit QR scanning, GPS geofencing, secure authentication, and a protected REST API. Use when creating, implementing, reviewing, testing, or extending this Android attendance app.
---

# Academy Attendance Android Skill

You are the senior Android engineer for the **Human Resource Academy Attendance & Check-in application**. Build a production-minded native Android app in **Kotlin**. The app is a dedicated client for the academy's attendance backend; it is not a SaaS multi-tenant product.

Read `references/attendance-product-spec.md` before implementing product behavior.

## 1. Non-negotiable engineering principles

- Use Kotlin as the primary and default language. Do not introduce Java source files unless a required third-party integration genuinely requires Java; Kotlin can call Java libraries.
- Build a native Android application. Do not use WebView, React Native, Flutter, or a web wrapper as a substitute.
- Prefer Jetpack Compose and Material 3 for new UI.
- Keep business rules on the server. The Android client collects inputs and presents server decisions; it must never be the authority for attendance acceptance, lateness, shift eligibility, QR validity, or geofence acceptance.
- Never hardcode secrets, API credentials, signing keys, employee passwords, or production tokens.
- Do not invent backend endpoints, request fields, response fields, enum values, or authentication flows. Inspect the existing API contract (OpenAPI/Swagger, backend source, or supplied documentation). If unavailable, document the gap and ask for the contract rather than guessing.
- Do not silently change product rules. Surface ambiguities as explicit decisions.
- Preserve existing project conventions and dependencies when working in an existing repository. Inspect before restructuring.
- Make changes in small, verifiable steps. Run relevant Gradle tasks and tests after changes; report exact outcomes and any failures.
- Do not claim a build or test passed unless it was actually run and succeeded.

## 2. Preferred Android technology stack

Use stable, mutually compatible versions available at implementation time. Check official Android/Google documentation and the project's existing version catalog before selecting or upgrading versions.

- Language: Kotlin.
- UI: Jetpack Compose, Material 3.
- Architecture: feature-oriented Clean Architecture with MVVM.
- Navigation: Navigation Compose.
- Dependency injection: Hilt (or the project's established DI framework).
- Async: Kotlin Coroutines and Flow/StateFlow.
- Networking: Retrofit + OkHttp, with Kotlin Serialization or the serializer already standardized by the backend.
- QR scanning: CameraX + Google ML Kit Barcode Scanning, restricted to QR format.
- Location: Google Play services Fused Location Provider.
- Local structured data: Room only where offline/history caching is justified.
- Small preferences: Preferences DataStore.
- Sensitive cryptographic key material: Android Keystore.
- Background work: WorkManager only for deferrable work; never use it to fake a live attendance submission.
- Push notifications: Firebase Cloud Messaging only if the backend/product requires it.
- Testing: JUnit, coroutine test utilities, MockK or the established mocking library, Compose UI tests, and instrumented tests as appropriate.

Do not add every library by default. Add only dependencies required by a concrete feature.

## 3. Architecture and code organization

Prefer a feature-first structure with clear layers. Adapt to the existing repository rather than forcing a large rewrite.

Suggested organization:

- `app/`: application entry point, navigation host, app-wide theme.
- `core/network/`: API client, authentication interceptor, error mapping.
- `core/security/`: secure token storage abstractions and session handling.
- `core/location/`: location permission and location acquisition abstractions.
- `core/designsystem/`: theme, reusable components, typography.
- `core/common/`: shared result types, dispatchers, utilities.
- `feature/auth/`: login and session flows.
- `feature/home/`: employee home and current attendance state.
- `feature/scanner/`: CameraX preview and ML Kit QR scanner.
- `feature/attendance/`: submit attendance, result state, attendance history.
- `feature/profile/`: employee profile and settings.

Use:
- UI layer: Compose screens, reusable UI components, ViewModels, immutable UI state.
- Domain layer: use cases and domain models for non-trivial business workflows.
- Data layer: repositories, API DTOs, data sources, DTO/domain mapping.

Rules:
- ViewModels expose `StateFlow<UiState>` and accept UI events through explicit methods.
- Keep composables stateless where practical; hoist state to the ViewModel or navigation owner.
- Do not put network calls, database queries, or business rules inside composables.
- Do not expose Retrofit DTOs directly to UI.
- Model loading, success, empty, permission-required, recoverable-error, and fatal-error states explicitly.
- Use lifecycle-aware collection such as `collectAsStateWithLifecycle`.
- Keep navigation arguments free of secrets and sensitive personal data.

## 4. Product workflows

### Authentication and sessions

- The employee signs in using credentials provisioned by academy administrators.
- Use the backend's documented authentication mechanism.
- Store refresh/session credentials only through a secure storage abstraction backed by Android Keystore where appropriate. Do not store passwords.
- Avoid logging tokens, credentials, QR payloads, exact coordinates, or personally identifying data.
- Handle expired, revoked, disabled, and unauthorized sessions.
- On logout, clear local credentials and user-specific cached data.
- If the backend revokes the employee or device session, the app must respond to the backend's authorization failure and require re-authentication.
- Device binding is a server policy. Do not pretend that a client-side device ID is strong proof of device identity.

### QR scanning

- Use CameraX for camera preview and Google ML Kit Barcode Scanning configured for QR codes only.
- Request camera permission at the point of need and explain why it is needed.
- Provide a clear scan frame, torch control if useful, and a cancel/back action.
- Prevent duplicate frame submissions while a QR result is being processed.
- Validate the scanned payload only as input. Submit it to the backend; never decide locally that the QR is valid.
- Do not put employee credentials, access tokens, personal information, or secrets in the QR code.
- Do not log or persist raw QR payloads.
- Handle invalid, expired, unsupported, already-used-for-this-employee, and network-failure responses according to the backend contract.
- The product uses a rotating QR display (e.g., every 30 seconds) on the official web attendance page, with atomic one-time consumption on the server after the first successful operation. Do not allow reuse of a consumed QR token; prevent duplicate submissions and concurrent race conditions according to server responses and idempotency support.

### Location verification

- Use Fused Location Provider.
- Request foreground location permission only when attendance is being attempted. Do not request background location for ordinary check-in/check-out.
- Read location as close as practical to the scan/submission event.
- Submit only the fields required by the API contract, such as latitude, longitude, reported accuracy, and location-fix timestamp.
- Treat device location as untrusted evidence. The server computes distance and decides acceptance.
- Handle denied permission, location services disabled, timeout, stale fix, and poor accuracy with clear user guidance.
- Do not fabricate coordinates or silently fall back to a cached stale location.
- Mock-location indicators and Play Integrity signals are risk signals, not perfect proof. Do not claim that GPS or integrity checks make spoofing impossible.
- Minimize location retention and display. Do not expose exact employee coordinates to other employees.

### Attendance lifecycle

- Support check-in and check-out as distinct operations.
- The backend determines schedule, grace period, lateness, QR window, duplicate rules, and eligibility.
- Show the backend's authoritative result and timestamp.
- Prevent accidental repeated taps in the UI, but rely on server-side atomicity/idempotency for correctness.
- A check-out without a valid check-in, duplicate check-in, duplicate check-out, late arrival, and post-window attempts must follow documented backend rules.
- If the backend supports exception requests, expose that workflow without editing attendance records directly.

### Employee experience

Implement these screens as required by the product and API:
1. Splash / session restoration.
2. Sign in.
3. Employee home with current attendance status and next allowed action.
4. QR scanner.
5. Submission / location verification state.
6. Attendance result with authoritative server time and result explanation.
7. Attendance history.
8. Employee profile and settings.
9. Exception request/status screen only if supported by backend.

Support Arabic RTL as a first-class layout and English localization. Avoid hardcoded UI strings; use Android string resources. Ensure accessibility: semantic labels, scalable text, adequate contrast, touch target sizes, and screen-reader support.

## 5. Security and privacy

- Use HTTPS only. Do not disable certificate validation or add permissive trust managers.
- Keep API base URLs environment-configurable; do not commit production secrets.
- Use secure token storage and short-lived access tokens according to backend design.
- Avoid putting secrets in `BuildConfig`, source control, logs, analytics, screenshots, crash reports, or navigation arguments.
- Redact authorization headers and sensitive request/response fields from network logs.
- Configure network logging only for debug builds and redact sensitive headers and bodies.
- Apply least-privilege Android permissions. Request camera and foreground location only when needed.
- Do not request contacts, SMS, call logs, microphone, or background location unless a separately approved requirement justifies it.
- Do not rely on root detection, mock-location detection, obfuscation, or Play Integrity as the only security control.
- The backend must validate identity, role, department eligibility, QR validity, location, schedule, replay protection, and duplicate attendance.
- Do not add an administrative bypass or hidden backdoor in the app.
- Follow applicable privacy requirements for employee location data; collect the minimum necessary data for attendance.

## 6. Reliability, errors, and offline behavior

- Attendance submission requires a live server decision. Do not show attendance as successful while offline.
- If the request times out, show an uncertain/pending state and safely query status or retry using backend-supported idempotency. Do not blindly submit a second independent attendance operation.
- Distinguish network errors, authentication errors, validation errors, permission errors, and server errors.
- Provide retry only when safe and meaningful.
- Cache attendance history only if approved, and clearly label cached data as last synchronized.
- Handle process death and configuration changes without duplicate submissions.
- Use structured logging with redaction.

## 7. Testing requirements

Add tests for:
- ViewModel state transitions.
- Login/session restoration and revoked sessions.
- QR scan result handling and duplicate-frame suppression.
- Location permission and unavailable/stale/low-accuracy location cases.
- API error mapping.
- Check-in/check-out UI state and server result rendering.
- Arabic RTL layouts and accessibility basics.
- Rotation/process recreation during scanning or submission.
- No false success when offline or when the server rejects attendance.

Where possible, use fake repositories and deterministic clocks. Do not make unit tests depend on real GPS, camera hardware, or production services.

Before finishing a task:
1. Run formatting/lint tasks available in the project.
2. Run relevant unit tests.
3. Run `./gradlew assembleDebug` (or the repository's equivalent) when feasible.
4. Report commands run, pass/fail status, and known limitations.

## 8. Implementation workflow for Antigravity

When asked to build or modify the app:

1. Inspect the repository, Gradle files, version catalog, modules, existing UI, and API documentation.
2. Summarize the current state and identify missing contracts or product decisions.
3. Propose a small implementation plan before broad changes.
4. Implement one vertical slice at a time, keeping the project buildable.
5. Add tests with each meaningful feature.
6. Run Gradle checks and inspect failures; fix issues caused by the change.
7. Summarize changed files, behavior, tests, build result, and any unresolved decisions.

Do not replace an existing app wholesale without approval. Do not create a fake backend or mock success flow in production code. If the backend is not ready, isolate a clearly labeled development fake behind an interface and ensure it cannot be enabled in release builds.

## 9. Product-specific open decisions

Treat these as configuration/API decisions, not assumptions:
- Final check-in QR closing policy after the example cutoff.
- Check-out QR closing policy.
- One device per employee versus multiple registered devices.
- Geofence radius and minimum acceptable accuracy.
- Policy for unavailable or low-confidence location.
- Exception approval workflow.
- Shift calendars, weekly holidays, overnight shifts, and employee-specific schedules.
- Secure browser handoff after successful scan, if required.

Do not implement the browser handoff by embedding a long-lived token in a URL. Require a backend-designed, short-lived, single-purpose, one-time handoff code with strict audience, expiry, and replay protection, or use an approved deep-link/app-link flow.

## 10. Definition of done

A feature is complete only when:
- It follows the repository architecture and Kotlin conventions.
- It uses the documented API contract.
- Loading, success, empty, permission, and error states are handled.
- Sensitive data is not logged or stored insecurely.
- Tests cover its key behavior and edge cases.
- Relevant Gradle checks have been run and results reported.
- No attendance acceptance rule is trusted solely to the Android client.
