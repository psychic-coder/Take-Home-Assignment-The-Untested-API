# Submission Notes

## What I did

- **113 tests** across three files in `task-api/tests/` — unit tests for `taskService.js` and
  `validators.js`, integration tests for every route via Supertest.
- **11 bugs** documented in [BUGS.md](./BUGS.md), each with location, root cause, and a proposed
  fix.
- **Fixed bug #1** (pagination off-by-one).
- **Added `PATCH /tasks/:id/assign`** with validation and 15 tests.

## Coverage

```
-----------------|---------|----------|---------|---------|-------------------
File             | % Stmts | % Branch | % Funcs | % Lines | Uncovered Line #s
-----------------|---------|----------|---------|---------|-------------------
All files        |   98.74 |    97.75 |   96.66 |   98.62 |
 src             |   84.61 |       75 |      50 |   84.61 |
  app.js         |   84.61 |       75 |      50 |   84.61 | 17-18
 src/routes      |     100 |      100 |     100 |     100 |
  tasks.js       |     100 |      100 |     100 |     100 |
 src/services    |     100 |    94.73 |     100 |     100 |
  taskService.js |     100 |    94.73 |     100 |     100 | 22
 src/utils       |     100 |      100 |     100 |     100 |
-----------------|---------|----------|---------|---------|-------------------

Test Suites: 3 passed, 3 total
Tests:       113 passed, 113 total
```

The only uncovered lines are `app.listen` (guarded by `require.main === module`, so it never runs
under Jest) and the defensive `counts[t.status] !== undefined` branch in `getStats`, which is
unreachable while validation holds — bug #6 is what makes it reachable.

## How the unfixed bugs are recorded

Every bug I didn't fix has a test written against the **correct** behaviour and marked
`it.failing(...)`. Jest passes those tests because they fail, so the suite is green today — but
if someone fixes one of these bugs, its test starts failing and points them straight at the
report. The bug report and the test suite can't drift apart.

## Design decisions on `PATCH /tasks/:id/assign`

- **Validation** lives in `validators.js` next to the existing validators, and follows the same
  `return error string | null` convention rather than introducing a second error style.
- **Empty / whitespace-only assignee → 400.** Storing `""` would be a third state alongside
  "assigned" and `null`/unassigned, and clients would have to check for both. If unassigning is a
  real use case it deserves its own explicit route (`DELETE /tasks/:id/assign`) rather than being
  smuggled in as an empty string.
- **Missing vs. empty are different errors** — `assignee is required` vs. `assignee must be a
  non-empty string`. The client's mistake is different in each case.
- **The name is trimmed before storage** so `"Ada"` and `" Ada "` don't become two distinct
  assignees.
- **100-character cap.** An unbounded string on an unauthenticated write endpoint is a free
  memory-growth vector against an in-memory store.
- **Reassignment is allowed** and returns 200. `PATCH` should be idempotent, reassigning work is
  normal, and there's no requester identity in this API to decide who's *allowed* to reassign — so
  409 on an already-assigned task would block a legitimate operation to prevent a conflict the API
  can't actually detect. If the product wants "claiming" semantics instead, that's a different
  endpoint with an auth model behind it.
- **Validation runs before the existence check**, matching what `PUT` already does — a request
  with a bad body gets 400 whether or not the id exists.
- **`assignee: null` is set in `create`**, so the field is present on every task from the moment
  it's created rather than appearing only after the first assignment. Clients get a stable shape.
- I did **not** accept `assignee` on `POST /tasks` — the brief scopes assignment to this endpoint,
  and adding a second write path for the same field means two places to keep validation in sync.

## What I'd test next

- **Pagination response contract** — once #7/#8 are fixed, the metadata (`total`, `page`,
  `limit`, whether there's a next page) needs tests. Right now there's nothing to assert against
  because the endpoint returns a bare array.
- **Concurrency on the in-memory store.** Every service function does read-modify-write on a
  module-level array. Two overlapping requests to the same task will lose one write. Hard to test
  meaningfully in-process, but it's the first thing that breaks under real traffic.
- **Property-based tests on the validators** — throwing generated garbage (numbers, arrays,
  nested objects, `__proto__`, very long strings) at every field. Bug #6 is exactly the kind of
  hole that finds.
- **`getStats` around timezone and DST boundaries** — "overdue" is a `new Date()` comparison, and
  I only tested clearly past and clearly future dates. A dueDate at the current instant, or one
  stored without a timezone offset, is untested.
- **A `GET /tasks/:id` route** — there isn't one, which is a conspicuous gap for a REST API.
  Clients can only fetch a single task by listing everything and filtering client-side.

## What surprised me

- **`completeTask` silently resets `priority` to `medium`** (bug #3). It's tucked into a spread
  and reads like copy-paste from `create`'s defaults, but it destroys data on a routine
  operation. Nothing in the endpoint's name suggests it touches priority.
- **`update` spreads the raw request body** (bug #4), which means `PUT /tasks/:id` with an `id`
  in the body rewrites the primary key. The validator carefully checks `title`, `status`,
  `priority`, and `dueDate` — and then every other field goes straight through unchecked. The
  validation looks thorough right up until you notice what it isn't covering.
- **`getByStatus` uses `.includes()`** (bug #2). It's one character away from correct
  (`===`) and reads fine at a glance, but `?status=` returns the entire table.
- **The README documents statuses that don't exist in the code** (bug #11). Its sample curl uses
  `?status=pending`, which returns `[]` against a fully populated store.
- The `_reset` export in `taskService` was already there — someone anticipated tests, then
  shipped without writing any.

## Questions I'd ask before shipping

1. **Is `PUT` meant to replace or merge?** The README says "full update"; the code merges. Every
   client written against the current behaviour will break if that's later corrected.
2. **Should invalid filter values 400, or return an empty list?** Bug #9 is only a bug if the
   answer is 400. It's a real API-design choice, but the current behaviour makes a typo'd status
   indistinguishable from a genuinely empty result.
3. **What's the persistence plan?** The store is in-memory, so a restart or a second instance
   behind a load balancer loses or splits all data. This can't run more than one process as-is.
4. **Is `assignee` a free-text name or a reference to a user?** I stored a string per the brief,
   but if there's a user system coming, this should be a `userId` with a foreign key — and
   assignment should probably validate that the user exists.
5. **Who's allowed to call these endpoints?** There's no authentication or authorisation
   anywhere. Any caller can delete or reassign any task, which also makes questions like "can you
   reassign someone else's work?" unanswerable today.
6. **Should completed tasks be immutable?** Right now they can be edited, reassigned, and
   re-completed (which overwrites the original `completedAt`). If completion is an audit event,
   that's wrong.
7. **What's the expected scale of `GET /tasks`?** With no default limit on the unpaginated path,
   the endpoint serializes the entire dataset on every call.
