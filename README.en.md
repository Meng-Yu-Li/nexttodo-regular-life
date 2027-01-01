# Regular Life

[简体中文](README.md)

Track walks, reading, water intake and other habits in one weekly view. Check off a habit, add small amounts throughout the day or use Quick check-in on your phone or computer. Today’s pending habits are mirrored into NextTodo, can be postponed by a chosen number of days, and can be dragged into order, with an optional star-to-pin switch.

## How to use

1. Open **Regular Life** in NextTodo and select **New**. Enter a name, schedule and start date, then save. You can add a group, description, icon and colour. A filter appears above the week when you have two or more groups, including ungrouped habits.
2. Tap the icon on the left or today’s dot to check in. Tap again to undo a regular check-in. For numeric habits, enter the amount to add. If you have logged 2 cups, adding 1 makes 3. **Fill to goal** brings the total up to the target. **Clear** removes the entire entry for the selected day.
3. Use the arrows to browse weeks and tap an available past date to log it. Tap the date range to return to this week. Future dates and dates before the start are disabled. Tap a habit’s name to edit or delete it.
4. Complete, log, postpone or skip habits in the **Up next** panel. Open **Quick check-in** from the main page, the phone app icon’s long-press menu or the desktop tray menu. Use **Log more** to add to numeric habits even after reaching the goal.
5. Today’s pending habits are synced into the plugin’s own **规律生活** folder in NextTodo, where they appear in the folder and in **Up next**. Ticking a synced task counts as today’s check-in; checking in or skipping inside Regular Life ticks or removes the task. Unticking it in NextTodo undoes that check-in (for a numeric habit filled automatically, the value before the fill is restored). Unfinished synced tasks disappear the next day, and a task you delete in NextTodo is not recreated that day.
6. A habit still pending today can be **postponed** by 1–365 days (with 1, 2, 3 and 7-day shortcuts). While postponed it is not due, not missed and does not break the streak; it comes back in today’s list, the panel and NextTodo on the target day, where it can be postponed again. Tapping **Postponed** on the habit cancels the postponement and makes it pending today again.
7. Turn on **Pin habits with a star** in Settings → Features (off by default) to show a star beside each habit; tapping it pins the habit above the rest, and tapping again puts it back in its original position. Turning the switch off hides the star; habits already pinned stay on top. Long-press (or drag with a mouse) to reorder within the pinned or unpinned group; the order is saved on release.

## Settings

- **Week starts on** sets Sunday or Monday for the week view and weekly goals. Open settings beside the page title or in the plugin details.
- **Sync today's habits to NextTodo** can be switched on under **Features** in settings (off by default). When on, today's pending habits are mirrored into NextTodo both ways; turning it off stops syncing and removes the tasks the plugin mirrored; the **规律生活** folder stays and today's tasks come back when you turn it on again.
- **Postpone** can be switched on under **Features** in settings (off by default). When on, the Postpone button appears on the main page and in **Up next**; turning it off hides the button; postponements already set still apply until their target day.
- Choose **Daily**, **Weekdays**, **Every N days**, **N times a week** or **Flexible** when editing a habit. Intervals can follow a fixed schedule or restart after each completion. Schedule changes apply from today.

## FAQ

- **What does Scheduled today count?** It shows goals met out of all habits scheduled today across all groups. Skipped habits stay in the total. Flexible habits appear in the panel and shortcut without counting toward scheduled goals.
- **How do Total and Streak differ?** Total counts days with any record, including partial amounts. Streak counts consecutive goals met, or consecutive successful weeks for weekly goals. The date beside a habit is the last time you met its goal.
- **Can I undo a skip?** Tap the red cross in the week view. A grey cross marks an unavailable interval day.
- **Where is the shortcut?** This version requires NextTodo plugin API 1.10. On the web and HarmonyOS, open the shortcut from the Regular Life page.
- **How is postponing different from skipping?** Skipping ends this occurrence and breaks the streak; postponing moves it to a later day without counting as due or missed, so the streak is kept.
- **Where do synced NextTodo tasks go?** Into the plugin-managed **规律生活** folder, shown in the folder and in **Up next** but not in the calendar or reminders. Deleting a task in NextTodo keeps it from coming back that day; archiving the folder pauses syncing until you unarchive it. A task’s title is the habit name and its description comes from the habit description.
- **Where are my records kept?** Habits, check-ins and deferrals live in the plugin’s own storage and sync with your account. To write completions and un-completions made in NextTodo back into check-ins promptly, the plugin checks in the background while NextTodo is open (about once a minute) and immediately when it comes back to the foreground. No extra permissions or direct network requests are needed.
