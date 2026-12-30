# Nimbus

## Keep the PRD current

`docs/PRD.md` describes what Nimbus must do and the state of each part. Read the sections you are about to change before you start.

When you add, change, fix, or remove a feature, a behavior, a limit, or a product decision, update `docs/PRD.md` in the same piece of work, before you report it as finished:

1. Change the affected rows and their status. Take the facts from the code, not from the plan.
2. Update "Known problems", "Roadmap", and "Decisions" if the change touches them.
3. Add a row at the top of the "Change log", and update "Last updated" and the commit it was checked against.

Mark something "Done" only when it is finished in the code and checked, and "In progress" until then. It doesn't have to be committed, because jackqqq commits. Your own ideas are "Proposed" until jackqqq approves them. If a request goes against the PRD, follow the request and update the PRD.

A refactor, formatting, or a test that changes no behavior needs no PRD update. Visual changes go in `design-system.md`; add them to the PRD only if a feature or behavior changes too.
