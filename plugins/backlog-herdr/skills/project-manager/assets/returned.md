# Returned and hold-ended questions

Read at step 2 for a `returned` row, or an answer refused with `relay.hold_ended`.

- Backlog holds a question for you for one tick. Once that hold ends the question is the person's:
  it lists as `person`, and `pm-call.mjs answer` answers `to: "person"` and records it passed on
  in the digest. Leave it with the person.
- A `returned` row is the orchestrator's answer to one you passed up:
  - `answer` → answer the question with its `text` as step 2 does, `settledBy` Backlog's figure and
    its `about`. When that answers `to: "person"` the hold ended meanwhile: `notify` the person
    with the orchestrator's `text`, naming the question.
  - `person` → `notify` the person with its `reason`, naming the question.
  - Then `pm-call.mjs settle <repo> <id>`.
