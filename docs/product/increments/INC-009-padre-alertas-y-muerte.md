# INC-009 — Padre, alertas del dueño y causa de muerte

Status:
DRAFT. Becomes READY when David merges it.

## Problem

On 2026-11-29 the app went live on Render and Neon and David's father started trying it. His first questions:

- When a calf is born, the app only lets him choose the dam. The sire can only be chosen when exactly one bull is registered; with none, several, or a bull from outside the ranch, the sire is forced to «No sé».
- He wants alerts such as «this calf has had no record for a week». David framed it as a general alert: X days without any record.
- He asked whether deaths are covered. They are (an exit with reason «Muerte»), but there is no place for the cause.

He also asked about milk. That needs answers first (who milks, how it is measured, how it is sold) and is not in this increment. Photos that persist on the free host are INC-010; David has ideas for it.

## Why now

The father is using the app now. These are the first gaps he hit.

## User outcome

1. The sire can always be chosen: any active male, a bull from outside the ranch by name, or «No sé», each with its certainty.
2. The owner sets his own limit of days without any record. Animals over it show at the top of Inicio. No limit is set by default.
3. A death can carry an optional cause in the owner's words.

## Domain rules involved

- Never invent ranch truth: no preselected sire certainty, no default alert limit, no list of causes of death.
- An outside bull is a sire in the parentage record, not an animal of the herd.
- «Without any record» counts any recorded fact about the animal; «Días sin verse» still counts only observations. Both stay.
- Corrections keep history.

## Explicitly out of scope

Milk, persistent photos (INC-010), push notifications, insemination, disease catalogs.

## Acceptance criteria

- With 0, 1 or several bulls a sire can be chosen; an outside bull is stored as text.
- With a limit of 7 days, an animal last recorded 10 days ago shows in Inicio; with no limit, nothing is listed.
- A death with and without a cause is stored, shown and exported.
- Lint, types, unit, persistence, API and end-to-end tests and CI pass.

## Note for publishing

INC-009 adds migrations. Before `integracion` is merged into `main`, run `npm run db:migrate -w @rancho/api` against the Neon database ([publicar.md](../../development/publicar.md)), because Render deploys `main` on every push.

## PR mapping

Tasks `fabrica/tareas/R-44.md` to `R-46.md`.

## Learning after validation

(empty)
