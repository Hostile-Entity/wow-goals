# Routines removal and migration safety

This update removes routines from Tasks, More, Review, search, goal details and note conversion. More now has Review and Goals.

**Export a backup before updating, and close other WowGoals tabs.** Versions before this one refuse to open the upgraded data.

## What the upgrade changes

The schema 6 to 7 upgrade runs once, in a single transaction. If any step fails, nothing changes and you can try again.

| Before | After |
| --- | --- |
| Routines | Their store is deleted |
| Routine completions | Deleted. **Task completions stay**, so Review still counts them. |
| Notes converted to routines | Still archived, with the same text and topics, but without the link to the routine |
| Index of completions by date | Deleted. It was only used to show which routines were done today. |

Everything else stays the same. Complete log keeps its old entries about routines. Data from schemas 1–5 goes through the earlier upgrade first.

## Safety copies and backups

- If schema 6 data has any routines, routine completions or notes converted to routines, all of the data is first saved as `pre-v7`. To export it, go to **Settings → One-time transition and restore safety → Export pre-routine-removal data**. If there is nothing to lose, no copy is made.
- Data from schemas 1–5 is saved as `pre-v6`, including any routines. An existing `pre-v6` copy is never replaced.
- Backups from schemas 1–6 can still be restored, but without their routines. Backups from schema 7 don't include routines.
- A database without its version marker is recognized by its stores: schema 6 has both topics and routines, and schema 7 has only topics. This prevents earlier upgrades from running again.
