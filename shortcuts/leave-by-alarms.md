# iOS Shortcut: Leave-by alarms

A web app can't set phone alarms, so a Shortcut does it: every morning it asks Momo OS for today's leave-by times and sets an alarm for each. Momo OS then shows "Alarm set ✓" on the leave-by card.

## What you need

- The alarms URL: `https://<project-ref>.supabase.co/functions/v1/alarms`
- The same token as the Life note Shortcut (`CAPTURE_SECRET`)

## Build it (Shortcuts app on the iPhone, about 3 minutes)

Alarms only exist on the iPhone, so build this one there, not on the Mac.

1. New shortcut, name it **Momo OS alarms**.
2. **Get Contents of URL**
   - URL: the alarms URL
   - Method: **GET**
   - Headers: `Authorization` = `Bearer <token>` (tip: duplicate the action from your Life note Shortcut and change the URL and method)
3. **Get Dictionary Value**: key `alarms` from *Contents of URL*.
4. **Repeat with Each** item in *Dictionary Value*. Inside the repeat:
   1. **Get Dictionary Value**: key `time_12h` from *Repeat Item*.
   2. **Get Dictionary Value**: key `label` from *Repeat Item*.
   3. **Create Alarm** (Clock): Time = the `time_12h` value, Label = the `label` value. Turn off **Show When Run**.
5. After the repeat, optional: **Show Notification** with the `message` value from *Contents of URL* ("2 leave-by alarms for today").

## Run it every morning

Shortcuts → **Automation** → **+** → **Time of Day** → 6:30 AM (before your earliest leave), **Daily** → **Run Immediately** → choose **Momo OS alarms**.

If you often add events during the day, add a second automation at noon.

## Keeping alarms tidy

Each alarm is labelled `Momo OS · Leave for …`. They don't repeat, so after ringing they stay in the Clock app switched off. If your iOS version has **Find Alarms** and **Delete Alarm**, add them at the start of the Shortcut: find alarms whose label contains `Momo OS`, then delete them.

## Check it

Run the Shortcut by hand. Settings in Momo OS shows **Last ran** and how many alarms it set. Events at a saved place (Settings → Places) get exact times; other locations use the default travel time.
