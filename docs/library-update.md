# Library update and migration safety

This update adds the Library and topics, arranges tasks as Now, Next and Someday, and removes the Today tab and Focus 3.

## Before updating

**Export a backup and keep it outside the browser.** The app keeps its own safety copy, but clearing browser data would remove that too. Close other WowGoals tabs so they don't block the upgrade. Don't go back to an older version afterwards: older versions refuse to open the upgraded data.

## What the upgrade changes

The schema 5 to 6 upgrade runs once, in a single transaction. If any step fails, nothing changes and you can try again.

| Before | After |
| --- | --- |
| Pinned notes | Library notes that are still pinned, listed under **All notes** |
| Converted notes that had been pinned | Still archived. Undoing the conversion restores the pin. |
| Other notes | The same status, with no topics and no pin |
| Active tasks / To do tasks | **Now** / **Next**. The saved values are still `doing` and `open`. |
| Open Focus tasks | **Now**, unless planned for later. This uses the app's day, including its start time and any date offset. |
| Focus list | Empty and no longer used |

Text, dates, priorities, links and history don't change. No topics are created. Saved task and note views that no longer exist are replaced by the defaults.

## Safety copies

- The original data is saved as `pre-v6`. To export it, go to **Settings → One-time transition and restore safety → Export pre-Library-upgrade data**.
- An existing `pre-v5` copy is never overwritten. Someone upgrading straight from schema 4 or earlier gets only `pre-v6` for this step, plus the older copies their upgrade already made.
- Repairing schema 6 data, such as a missing store, index, setting or version marker, never runs the upgrade again or replaces a safety copy.
- New pre-restore copies record their schema. For older copies without one, the app works it out from the data so the exported file can still be restored.

## Backups

Backups include topics and their colors, each note's topics and pin, Someday tasks, and links from tasks to their source notes. Backups from schemas 1–5 are still accepted and go through the same upgrade. Each backup is checked against the statuses its own schema allowed, before any data is replaced. Links to missing items are kept.

## How it behaves

- **Dates:** a deadline or planned date of today or earlier shows a task in Now. A later planned date keeps it out of Now until that day. This never changes the task's saved list.
- **Undo:** works after Done, after archiving a note, and after adding notes to a topic in bulk. It compares the saved items with what that action left behind. If anything has changed since, including in another tab, it stops without changing anything. The Undo message goes away when you dismiss it, switch tabs or do something else that can be undone.
- **Order:** notes in the Inbox and Library are sorted by created date, newest first. Pinned notes stay on top, and archived notes come last. Topics are sorted by recent activity everywhere: editing a topic, or adding or changing one of its notes, moves it to the top.
- **Choosing topics:** note editors, and **Add to topic** in the Inbox, offer the five most recently active topics on one line, shortening long names to fit. Other topics can be added by typing or choosing their name. The editor also shows any other topics the note already has. **Add to topic** in search still offers every topic.
- **Task links:** the task editor keeps Goal and Project under **More**, which starts closed. Closing it doesn't change them.
- **New items:** new topics, tasks, projects, goals and routines open with the cursor in the title or name.
- **Archived notes:** **All notes** includes notes with and without topics, and hides archived ones by default. Use its **View** filter to see Archived or All items. The choice is remembered, like in Tasks. Opening a note from search doesn't change it. Topic pages still list their own archived notes at the bottom.
- **Topic colors:** new topics get the least used of ten colors. Use **Edit** on the topic's page to change it. Colors are saved by name, and each theme has its own shades. A topic without a saved color gets a consistent one based on its ID, so no extra upgrade is needed.
- **Messages:** Undo and conversion messages appear at the bottom, and nothing is shown above the Inbox except errors.
- **Deleting a topic** asks for confirmation and can't be undone. It only removes that topic from its notes.
- **Unarchiving** returns a note to the Library if it has a topic or is pinned. Otherwise, it goes to the Inbox.
- **Note boxes:** the Inbox and each topic page keep their own unsent text for the browser session.
