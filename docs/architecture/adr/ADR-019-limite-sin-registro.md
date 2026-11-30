# ADR-019: El límite de días sin registro vive en `journal`

## Status

Proposed

Proposed with R-45, inside INC-009. Accepted when David merges it into `main`. Until then the five-module logical baseline stays as in [domain-boundaries.md](../domain-boundaries.md), and [ADR-018](ADR-018-bitacora.md) stays the proposed place for the ranch log and the owner's reminders. This ADR adds one ranch-level preference to that same module. It does not add Feeding, Inventory, or Finance, and it does not invent a default number of days.

## Context

INC-009 asks for an alert the owner sets himself: tell me when an animal has gone more than N days without any record. N is an integer he chooses, or empty. Empty is the default. The app does not pick a number, does not suggest one, and does not notify outside itself.

The list of animals over that limit is derived. It is a read of Herd and Growth facts (registration, weights, births, health notes, weaning, pregnancy checks, paddock moves, photos, and corrections). A read model can compute it. A read model cannot own the limit: the owner changes it, and the change has to keep who did it and when.

Identity stores the account and the session. A product preference is not a credential. Herd owns facts about animals. This limit is not one of those facts, and it is not a column on `Animal`. Growth owns weights. The limit is not a weight.

## Decision

`journal` owns one row per ranch: the owner's limit of days without any record.

- `days` is a nonnegative integer, or null. Null means no alert. There is no default number.
- The current row stores who changed it (`changed_by`, the account, because only an account can change it) and when (`changed_at`).
- Each change also keeps the previous number, who, and when. Clearing the limit is a change to null, not a deleted fact.
- The command is idempotent. A stale `version` changes nothing.

Inicio and the weekly summary read the row. They do not write it. With no limit, they do not list animals for this alert. «Días sin verse» stays a separate reading: it still counts only facts that say the animal was seen, and it still has no threshold.

## Why not the other approaches

- **Inside Herd.** The limit is an instruction the owner writes for himself. It is not a fact about an animal. Herd would start owning a preference.
- **Inside Identity.** Identity is the account and the session. Mixing a ranch alert into the credential schema couples product behavior to authentication.
- **A read model only.** The limit is stored and changed. Read models do not own that write.
- **A new module.** One row does not justify another schema. Journal already holds the other instructions the owner writes for himself, and Inicio already reads it for «Para revisar».

## Consequences

- The animals over the limit are computed when Inicio or the weekly summary is read. Nothing stores «last record» on the animal.
- A later accepted ADR can move this row. Until David accepts this one, the five-module logical text is unchanged.
