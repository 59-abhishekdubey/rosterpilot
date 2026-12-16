# Recorded decisions & corrections

Format: `YYYY-MM-DD · area · decision · source`

2026-12-09 · weeks · Weeks run Mon–Sun; partial weeks at month edges get round(days × offs ÷ 7) weekly offs · assumption (prototype)
2026-12-09 · streak · Leading working streak in a partial first week is not flagged (previous month unknown) · assumption (prototype)
2026-12-09 · holidays · Process with `phOff=false` operates on public holidays; staff working them earn comp-off credit (display only in MVP) · assumption
2026-12-09 · shifts · Shifts: Day, Evening, Night. Night is incompatible with any other shift for one person on the same day · assumption
2026-12-09 · backup · Backup cover prefers same brand, then same pod, then other pods; max 4 concurrent processes per person per day · assumption
2026-12-09 · priority · Mandatory (coverage, allocation, shift clash) > rule (weekly-off quota, consecutive days, load) > preference (preferred off days) · brief
2026-12-10 · shifts · Day + Evening on the same day is allowed (within maxLoad); Night followed by next-day Day is flagged as a rule warning (not mandatory) · user
2026-12-10 · comp-off · CO is an extra approved off day and does NOT consume the Mon–Sun WO quota; earned PH credits are a non-expiring display-only balance in MVP (taking CO is not blocked by zero credit) · user
2026-12-10 · fairness · Preference tier: balance monthly backup-cover count and PH work across eligible staff (tie-break by fewest this month + deterministic month-seeded ID rotation), without overriding mandatory or rule tiers · user
2026-12-10 · authority · Single-user Ops Manager may force-publish past mandatory issues via explicit confirmation modal (recorded on roster); approved L/CO leaves are immutable against auto-gen and locked cells until explicitly removed via RemoveLeave · user
2026-12-10 · schema · Canonical TypeScript AppState uses docs/03-architecture.md field names; src/domain/schema.ts normalizes prototype JSON aliases (lead, pod, cal, prefOff, assign, e/d, crossPod, missing schemaVersion) on parse · user
