# iOS Shortcut: Quick capture

One line into the inbox from anywhere: the Action Button, Siri ("Hey Siri, Life note"), or the share sheet. Claude sorts it next time you talk to it.

## What you need

- Your capture URL: `https://<project-ref>.supabase.co/functions/v1/capture`
- Your `CAPTURE_SECRET` (from `supabase/functions/.env.hosted`, written by `npm run setup`)

## Build it (Shortcuts app, about 3 minutes)

1. New shortcut, name it **Life note**.
2. Add **Dictate Text** (or **Ask for Input** → Text if you prefer typing). Prompt: "What's on your mind?"
3. Add **Get Contents of URL**:
   - URL: your capture URL
   - Method: **POST**
   - Headers: `Authorization` = `Bearer <CAPTURE_SECRET>`
   - Request Body: **JSON**
     - `text` = *Dictated Text* (the variable from step 2)
     - `source` = `shortcut`
4. Add **Get Dictionary Value**: key `message` from *Contents of URL*.
5. Add **Show Notification** with *Dictionary Value*. You'll see "Saved. I'll sort it next time we talk."

## Put it within reach

- **Action Button:** Settings → Action Button → Shortcut → Life note.
- **Share sheet:** in the shortcut's details, turn on **Show in Share Sheet** and accept URLs and text. Then use *Shortcut Input* instead of Dictate Text when it's present (an **If** on *Shortcut Input has any value*).
- **Siri:** say the shortcut's name.

## Test it from your computer

```bash
curl -X POST "https://<project-ref>.supabase.co/functions/v1/capture" \
  -H "Authorization: Bearer $CAPTURE_SECRET" \
  -H "Content-Type: application/json" \
  -d '{"text": "Ask Jonah how the lease went", "source": "other"}'
```

## If it fails

- **404 "Not found":** the secret doesn't match. Check for a missing `Bearer ` prefix or a trailing space.
- **400 "Nothing to save":** the dictation came back empty.
