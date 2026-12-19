# Regular Life

Build habits at your own pace: flexible schedules, numeric logs, daily check-ins and streaks, all in one page with the last seven days in view.

## Features

- **Daily page**: today's date and week navigation. Each habit has a fixed round check icon and its name followed by “(Last done: 12-17, last status: Missed)”, then “Today x/y · Total N days · Streak N days”, and seven day dots you can tap to check in or backfill any day.
- **New / edit habit**: name, numeric habit (value, unit), schedule (daily / weekdays / every N days / N times a week / flexible) and start date (pick the date of the first record). The icon is always a check mark.
- **Weeks**: use ‹ › to look back, “Last 7 days” returns to the current week; future days cannot be checked.
- **Settings**: the week starts on Sunday or Monday.
- **Next panel**: habits still left for today (including flexible ones) show at the top of “Next”, with Complete and Skip right there.

Data lives in this plugin's own storage and syncs across your devices with your account. No network, no permissions.

## Notes

- Schedules: daily is due every day; weekdays only on the selected days; every N days restarts from the last check-in by default (or runs on a fixed interval); N times a week counts consecutive weeks that meet the goal; flexible has no schedule and no missed days.
- “Today x/y” shows whether a habit is done today (0/1 or 1/1); numeric habits show today's running total against the target. Tap the round icon or the day's dot and enter the amount for this time; it is added to today's record (target 20: first 10 logs 10, then 3 logs 13; the total may exceed the target, e.g. 64, and still counts as met). Met when at or above the target.
- “Total” counts days with a record; “Streak” counts consecutive met days going back from today (or yesterday when today is not done yet), in weeks for weekly habits. Skipping an occurrence counts as a failure and breaks the streak.
- “Skip” (放弃本次): for a pending occurrence today or earlier, tap it to show “Skipped” in red, dim the check-in icon and turn the day's dot into a red crossed circle (tap it again to undo). A skip is a failure: the occurrence stays in today's denominator without counting as done, and the streak breaks; “Total” is unchanged. For every-N-days habits, non-due days have no check-in and show a grey cross.
- Start date is a chosen first date (today by default); records from that day on are counted, while backfilling any day is always allowed.
- After a habit's name: “(Last done: 12-18, last status: Done)”. The date is the most recent real completion (target met), or “—” if none; the status is the latest check-in result: Done / Skipped / Missed.
- Tap a habit's name to edit or delete it and its records.

[中文](README.md)
