# M3 Triad — Open Questions and Decisions Log

These questions are intentionally visible. Claude must not silently invent answers.

## Product and terminology
- [ ] Is the consumer-facing product name **M3 Triad**, **LIFE RPG**, or another name?
- [ ] Is “Mission” the canonical term, with “Quest” as flavour copy, or vice versa?
- [ ] Is Character/Profile one destination or two?
- [ ] Are Mind, Money and Muscle always the only vectors?

## XP and progression
- [ ] What earns XP in each vector?
- [ ] What is the formula for overall character XP?
- [ ] Are vector levels independent from overall level?
- [ ] What are the exact level thresholds and rank names?
- [ ] Are XP awards reversible? What happens when a task is reopened?
- [ ] How are duplicate events and imported records prevented from awarding XP twice?
- [ ] Can users manually assign vector attribution, and what prevents abuse?

## Missions and tasks
- [ ] Can one mission span multiple vectors?
- [ ] How is mission progress calculated?
- [ ] Can tasks recur?
- [ ] Are milestones mandatory?
- [ ] What happens when a deadline passes?

## Habits
- [ ] How are streaks calculated across timezone changes?
- [ ] Are grace days, rest days or pause windows supported?
- [ ] What exactly does “Momentum Protection” / “Counter-Action” do?

## Workout
- [ ] Exercise catalogue and custom exercise support?
- [ ] Which set types are supported?
- [ ] How is tonnage calculated for bodyweight, unilateral and assisted exercises?
- [ ] How are PRs detected?
- [ ] Is workout data manually entered or synced from another service?

## Nutrition
- [ ] What is the food data source?
- [ ] Is barcode scanning required?
- [ ] Are calories/macros manually entered, imported or both?
- [ ] Which micronutrients are in scope?
- [ ] What disclaimers and privacy requirements apply?

## Money
- [ ] Is Money a task/revenue milestone tracker, a financial dashboard, or both?
- [ ] Will users enter financial values manually?
- [ ] Are bank/account integrations planned?
- [ ] Which currencies and regions must be supported?
- [ ] What data is private by default?

## Integrations and technology
- [ ] Which frontend framework and package manager?
- [ ] Which backend/database/auth provider?
- [ ] Is the app desktop-first, responsive web, PWA or native mobile?
- [ ] Which external providers are officially supported?
- [ ] Is there an approved design font and logo asset?

## UX and navigation
- [ ] Should Nutrition be a primary navigation destination?
- [ ] Should Notifications be a global inbox or primary destination?
- [ ] What should mobile navigation contain?
- [ ] Which dashboard widgets are configurable?

## Notifications
- [ ] Which product events create notification records, and which feature owns the write path?
- [ ] Which delivery channels are officially supported (in-app, foreground browser alerts, background push, email), and what consent or provider verification does each require?
- [ ] Should subscription categories be stored per account in the database? The current schema has no category-preference column, so the Notifications screen keeps them device-local and says so.
- [ ] What is the retention policy for archived notifications, and can users delete notification records permanently?
- [ ] Should critical security alerts bypass quiet hours, and is that a fixed policy or a user preference? The current control is device-local because the schema has no column for it.
- [ ] Is a daily email brief in scope, and if so which provider delivers it?
- [ ] Should notification categories be a controlled enum, or continue to be derived from free-form `type` / `source_entity_type` values?

## Data, privacy and commercial
- [ ] Data retention, export and account deletion policy?
- [ ] Is there a subscription model?
- [ ] What is the minimum viable release scope?
- [ ] Which user data is considered sensitive and how is it protected?

## Decision log template

| Date | Decision | Rationale | Owner |
|---|---|---|---|
| TBD | TBD | TBD | TBD |
