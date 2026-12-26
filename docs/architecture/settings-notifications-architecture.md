# Settings & Notifications Architecture (Phase 2C.3.17)

**Status**: Implemented & Verified  
**Phase**: `2C.3.17` — Settings & Notifications Redesign  
**Primary Frontend Surface**: `/settings` (`SettingsPage`) & Application Shell Header (`Header`, `UserMenu`)

---

## 1. Settings Information Architecture & Role Matrix

| Section | `SUPER_ADMIN` | `ORGANIZATION_ADMIN` | `TEAM_LEADER` | `FIELD_AGENT` |
| :--- | :--- | :--- | :--- | :--- |
| **My Profile** (`/settings?tab=profile`) | Read/Update (`firstName`, `lastName`, `phone`) | Read/Update (`firstName`, `lastName`, `phone`) | Read/Update (`firstName`, `lastName`, `phone`) | Mobile-only (`/auth/me`) |
| **Account Security** (`/settings?tab=security`) | Change Password, Sign Out Other Sessions | Change Password, Sign Out Other Sessions | Change Password, Sign Out Other Sessions | Mobile-only |
| **Notifications** (`/settings?tab=notifications`) | Platform-scoped In-App Notification Center | Org-scoped In-App Notification Center | Org/User-scoped In-App Notification Center | Mobile-only (`/notifications`) |
| **Organization Settings** (`/settings?tab=organization`) | — | Org Name, Industry, IANA Timezone, Workday Hours | — (`403` blocked) | — |
| **AI Configuration & Quotas** (`/settings?tab=ai`) | Platform AI Administration (`AIAdminPanel`) | Org AI Usage & Quotas (`AIAdminPanel`) | — | — |
| **Audit Trail** (`/settings?tab=audit`) | Platform Audit Logs | Organization Audit Logs | — | — |

---

## 2. Backend & Security Architecture

- **Profile & Password (`apps/api/src/modules/auth/auth.controller.ts`, `auth.service.ts`)**:
  - `GET /auth/me` & `PATCH /auth/me`: Allowlisted updates (`firstName`, `lastName`, `phone`); `role`, `organizationId`, `email`, and `status` are immutable (`400 Bad Request` on unknown/forged properties).
  - `POST /auth/change-password`: Verifies `currentPassword` with `argon2.verify`, enforces password policy (`MinLength(10)`, upper/lower/digit), hashes with `argon2id`, and revokes all other active `RefreshToken` rows in a `$transaction`.
  - `POST /auth/logout-other-sessions`: Revokes all other `RefreshToken` rows for the authenticated user while preserving the current cookie session.
- **Organization Configuration (`apps/api/src/modules/organizations/organizations.service.ts`)**:
  - `PATCH /organizations/current`: Validates IANA timezone via `Intl.DateTimeFormat` (`400` on invalid) and enforces `workdayStartHour < workdayEndHour` (`400` on inverted). Historical attendance, visits, and frozen report snapshots are never retroactively modified.
- **Notifications (`apps/api/src/modules/notifications/notifications.module.ts`)**:
  - `GET /notifications`: Supports server-side pagination (`page`, `limit`), `status` (`all` | `unread` | `read`), and `search` (`title`/`body`). Always returns authoritative `unreadCount` across the user's full scope. Sanitizes `actionUrl` to allow only relative `/...` paths.
  - `GET /notifications/unread-count`: Lightweight unread count endpoint.
  - `PATCH /notifications/:id/read` & `PATCH /notifications/read-all`: Enforces `userId` and `organizationId` ownership (`404` on cross-user access).

---

## 3. Frontend & Skeletons

- [settings/page.tsx](../../apps/web/src/app/(dashboard)/settings/page.tsx): Neutral `#1E242B` `<h1>` (`UX-015`), desktop grouped sidebar, mobile/tablet horizontal tablist, and `SettingsSkeleton`.
- [profile-security-section.tsx](../../apps/web/src/features/settings/profile-security-section.tsx): `MyProfileSection` (dirty-state + shell sync) and `AccountSecuritySection` (`<PasswordInput />` + confirmation modal for `Sign Out Other Sessions`).
- [notification-center-section.tsx](../../apps/web/src/features/settings/notification-center-section.tsx): `All` / `Unread` / `Read` filters, debounced search, pagination, `Mark Read` / `Mark All Read`, safe entity navigation, and honest In-App delivery channel disclosure.
- [organization-settings-section.tsx](../../apps/web/src/features/settings/organization-settings-section.tsx): `<Select />` for IANA timezone (`UX-027`), dirty-form detection, and confirmation modal before saving.
- [header.tsx](../../apps/web/src/components/layout/header.tsx) & [user-menu.tsx](../../apps/web/src/components/layout/user-menu.tsx): Synchronized `['notifications']` React Query invalidation, `NotificationDropdownSkeleton`, `"View all notifications"` link, and `Settings` access for all web roles.
