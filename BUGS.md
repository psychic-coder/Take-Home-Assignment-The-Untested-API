# Bug Report

Eleven issues found while writing the test suite. Bug #1 is **fixed**; the rest are documented
here and pinned by `it.failing(...)` tests in `task-api/tests/`. Jest treats those tests as
passing *because* they fail — so `npm test` is green today, and the moment someone fixes one of
these bugs the corresponding test starts failing loudly and tells them to flip it back to a
normal `it(...)`. That keeps the report executable instead of letting it rot.

---

## #1 — Pagination skips the first page — **FIXED**

**Where:** `src/services/taskService.js:11` (`getPaginated`)

**Expected:** `GET /tasks?page=1&limit=10` returns tasks 1–10.

**Actual:** It returned tasks 11–20. With 10 or fewer tasks in the store it returned `[]`, so a
small dataset made the list endpoint look completely empty.

**Why:** The offset was `page * limit`. The route defaults `page` to `1`
(`src/routes/tasks.js:20`), so pages are 1-indexed, but the offset arithmetic is 0-indexed —
every request was shifted forward by exactly one page.

**How I found it:** Seeded 25 tasks and asserted `getPaginated(1, 10)[0]` was `task 1`. It came
back `task 11`.

**Fix applied:**

```js
const offset = Math.max(0, (page - 1) * limit);
```

The `Math.max` guard is deliberate: with the corrected formula a `page` of `0` or a negative
`page` would produce a negative offset, and `Array.prototype.slice` reads negative indices from
the *end* of the array — so `?page=-1` would have quietly served the last page instead of an
empty one. Clamping keeps out-of-range pages degrading to the first page rather than to
nonsense. Validating those params properly is bug #8, which I left open.

---

## #2 — Status filter does a substring match

**Where:** `src/services/taskService.js:9` (`getByStatus`)

**Expected:** `?status=done` returns only tasks whose status *is* `done`.

**Actual:** `t.status.includes(status)` matches substrings, so `?status=do` returns both `todo`
and `done`, `?status=o` returns all three statuses, and `?status=` (empty) returns every task —
`''.includes('')` is `true`.

**How I found it:** Seeded one task per status and filtered by `do`; got two results back.

**Fix:** `tasks.filter((t) => t.status === status)`.

---

## #3 — Completing a task silently resets its priority

**Where:** `src/services/taskService.js:70` (`completeTask`)

**Expected:** `PATCH /tasks/:id/complete` changes `status` and `completedAt` and nothing else.

**Actual:** It also hardcodes `priority: 'medium'`. A `high`-priority task loses that fact the
moment it's completed — silent data loss, and it corrupts any priority-based reporting over
completed work.

**How I found it:** Asserted priority was preserved through `completeTask`. It wasn't. This one
looks like copy-paste from `create`'s defaults rather than an intentional rule.

**Fix:** Drop `priority: 'medium'` from the spread.

---

## #4 — `update` lets the client overwrite any field, including `id`

**Where:** `src/services/taskService.js:50` (`update`)

**Expected:** `PUT /tasks/:id` updates the fields the API owns (`title`, `description`, `status`,
`priority`, `dueDate`).

**Actual:** `{ ...tasks[index], ...fields }` spreads the raw request body. `PUT /tasks/:id` with
`{"id": "hijacked"}` rewrites the task's primary key — the task is now unreachable at its old
URL and two tasks can be given the same id. `createdAt` and `completedAt` are equally writable,
and arbitrary junk keys get persisted onto the task. The validator never looks at these fields,
so nothing stops it.

**How I found it:** `update(id, { id: 'hijacked' })` followed by `findById(id)` returned
`undefined`.

**Fix:** Whitelist the mutable fields before merging:

```js
const ALLOWED = ['title', 'description', 'status', 'priority', 'dueDate'];
const patch = Object.fromEntries(
  Object.entries(fields).filter(([k]) => ALLOWED.includes(k))
);
```

---

## #5 — `completedAt` survives a task moving back off `done`

**Where:** `src/services/taskService.js:46` (`update`)

**Expected:** Reopening a task (`PUT` with `{"status": "todo"}`) clears `completedAt`.

**Actual:** `completedAt` keeps its old timestamp, so the task reads as both not-done and
completed-at-a-date. `getStats` then counts it as overdue while it still carries a completion
time.

**How I found it:** Completed a task, updated it back to `todo`, asserted `completedAt` was
`null`.

**Fix:** In `update`, set `completedAt` to `null` when the incoming status is anything other
than `done`, and stamp it when the status becomes `done` — i.e. make `completedAt` derived from
status in one place rather than settable from two.

---

## #6 — Empty strings bypass validation

**Where:** `src/utils/validators.js:8`, `:11`, `:14` (and the same three lines in
`validateUpdateTask`)

**Expected:** `{"status": ""}` is rejected — it isn't one of the valid statuses.

**Actual:** The guards read `if (body.status && !VALID_STATUSES.includes(body.status))`. An
empty string is falsy, so the check is skipped entirely and `""` is written to the task. Same
for `priority: ""` and `dueDate: ""`. A task with `status: ""` then disappears from `getStats`
(the `counts[t.status] !== undefined` guard skips it) while still showing up in `GET /tasks` —
the totals silently stop adding up.

**How I found it:** Unit tests on the validators with empty-string values; all three returned
`null` (no error).

**Fix:** Test for presence rather than truthiness — `if (body.status !== undefined && ...)`.
Note this needs to be paired with a decision on `null`: if clearing `dueDate` via
`{"dueDate": null}` should stay legal, that case needs an explicit allowance.

---

## #7 — Status filter and pagination can't be combined

**Where:** `src/routes/tasks.js:14-24`

**Expected:** `?status=todo&page=2&limit=10` returns the second page of todo tasks.

**Actual:** The `if (status)` branch returns early, so `page` and `limit` are silently ignored
and the client gets *every* matching task. It fails open — a client paginating a large filtered
list receives the whole thing and has no way to tell.

**How I found it:** Seeded 15 todo tasks, requested page 2 with limit 10, got 15 back instead
of 5.

**Fix:** Filter first, then paginate the filtered array, instead of treating the two as
mutually exclusive branches. Worth doing alongside #8 since both are about this handler's
contract.

---

## #8 — Pagination params are never validated

**Where:** `src/routes/tasks.js:20-21`

**Expected:** `?page=-1` or `?limit=0` is a client error (400).

**Actual:** `parseInt(page) || 1` swallows everything. `page=abc` becomes 1 (a typo'd param
silently returns the wrong page rather than an error), `limit=0` becomes 10, and `page=-1`
produced a negative slice offset before the #1 fix clamped it. There's also no upper bound on
`limit`, so `?limit=999999999` is accepted.

**How I found it:** Asserted a 400 for `?page=-1`; got 200 with a normal page of results.

**Fix:** Parse explicitly and 400 on anything that isn't a positive integer, plus cap `limit`
(e.g. 100). Related: the response is a bare array with no `total` / `page` / `limit` metadata,
so a client can't tell how many pages exist or whether it has reached the end.

---

## #9 — Unknown status values return an empty list instead of an error

**Where:** `src/routes/tasks.js:14`

**Expected:** `?status=banana` returns 400 — `banana` is not a valid status.

**Actual:** 200 with `[]`. Indistinguishable from "no tasks match", which is exactly the failure
mode that hides a typo'd or renamed status in a client for weeks.

**How I found it:** Asserted a 400 for `?status=banana`; got 200.

**Fix:** Validate `status` against `VALID_STATUSES` in the route and 400 otherwise. The
validator module already exports the list — it just isn't consulted on reads.

---

## #10 — Malformed JSON returns 500 instead of 400

**Where:** `src/app.js:9-12`

**Expected:** A body that isn't valid JSON is the client's fault — 400.

**Actual:** `express.json()` throws a `SyntaxError`, which falls through to the catch-all error
middleware and comes back as `500 {"error": "Internal server error"}`. That misreports a client
error as a server error, and it will pollute error-rate alerting in production with traffic the
server handled correctly.

**How I found it:** Posted `{"title": ` with a JSON content-type and asserted a 400.

**Fix:** Branch in the error handler:

```js
if (err.type === 'entity.parse.failed') {
  return res.status(400).json({ error: 'Invalid JSON body' });
}
```

Related, same file: there's no 404 handler, so an unknown path returns Express's default HTML
error page from a JSON API.

---

## #11 — README documents a different task shape than the code implements

**Where:** `README.md:77` and `README.md:96`

**Expected:** Docs match the implementation.

**Actual:** The README's task shape says `"status": "pending | in-progress | completed"` and its
sample curl calls `?status=pending`. The code — and `ASSIGNMENT.md` — use
`todo | in_progress | done`. Following the README's sample request returns `[]` on a populated
store, which combined with #9 gives the reader no hint that they used a status that doesn't
exist.

**How I found it:** Cross-read the README against `VALID_STATUSES` while mapping the endpoints.

**Fix:** Correct the README. Not a code bug, but it's the first thing a new consumer of this API
reads, and it's wrong.

---

## Note on `PUT` semantics

Not counted as a bug because it's a spec question rather than a defect. The README calls
`PUT /tasks/:id` a "full update", but `update` merges — `PUT` with `{"title": "x"}` leaves every
other field intact, which is `PATCH` behaviour. Either the docs should say partial update, or
the handler should replace the resource and require the full body. I'd want that answered before
this goes out, since clients will be written against whichever behaviour they observe first.
