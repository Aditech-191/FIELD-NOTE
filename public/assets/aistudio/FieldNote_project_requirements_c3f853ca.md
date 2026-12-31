# FieldNote project requirements

Dec 31, 2026 · @ADITECH

## The idea

FieldNote turns spoken field observations into a clean dataset, so nobody has to retype paper notes later.

It is for students and field researchers who record the same measurements many times, such as checks on water points or crop plots.

1. Describe the study in a sentence or two.
2. Gemini drafts the form: fields, units and allowed ranges. You edit and approve it.
3. Speak an observation, and Gemini fills in a row.
4. The app flags missing or odd values. You fix them and confirm.
5. Export the rows as a spreadsheet file (CSV).

**Pitch:** Describe your study, then just talk: FieldNote turns spoken observations into a clean, checked dataset.

## Scope and features

The first version does one job well: one person collecting data for one study on a phone.

### Must have

| ID | Feature | Done when |
| --- | --- | --- |
| F1 | Build a form from a study description | Each field has a name, a type, and a unit or allowed values where relevant |
| F2 | Edit the form | You can add, rename or delete fields and change ranges |
| F3 | Record or type an observation | Recording works in a phone browser, up to 60 seconds |
| F4 | Fill a row from the recording | Values land in the right fields, and anything not said stays blank |
| F5 | Check values | Missing, out-of-range and unlisted values are flagged |
| F6 | Review and confirm | You see what was heard and can fix any cell before saving |
| F7 | View saved rows | You can edit or delete a row |
| F8 | Export CSV | The file opens correctly in a spreadsheet |
| F9 | Demo study for judges | One tap loads a water point study, with sample recordings processed live by Gemini |

### If time allows

- Record offline and process when the phone reconnects.
- Correct by voice, for example “change pH to 7.1”.
- Add the time and GPS location to each row.
- Accept Swahili recordings.

### Not in this version

- User accounts or team sharing
- Charts or analysis dashboards
- Photo capture
- A native mobile app

## Quality requirements

- **Phone first:** works in Chrome on a mid-range Android phone, with large buttons readable outdoors.
- **Speed:** a 30-second recording becomes a row in about 10 seconds (a target to test).
- **No lost data:** each recording stays on the device until its row is confirmed.
- **No guessing:** unsaid values stay blank, and your code does the value checks, not the model.
- **Protected key:** the Gemini API key stays on the server, never in browser code or GitHub.
- **Open to judges:** no login and no paywall.
- **Protected quota:** limit requests per visitor and show a clear retry message when a limit is hit.
- **Privacy:** Google uses free-tier data to improve its products ([pricing](https://aistudio.google.com/docs/pricing)). Record no names or sensitive details, and say so on the recording screen.

## Tools, Gemini use and data

One web app with a small server side is enough, and the Gemini free tier covers the model below ([pricing](https://aistudio.google.com/docs/pricing)).

| Part | Choice |
| --- | --- |
| Web app | Next.js and Tailwind CSS |
| Hosting | Vercel |
| AI | Gemini API through the `@google/genai` library, model [`gemini-3.8-flash`](https://ai.google.dev/gemini-api/docs/models/gemini-3.8-flash) |
| Storage | In the browser (IndexedDB), with no database in version 1 |
| Google tools | AI Studio for the API key and prompt tests |

### Gemini calls

| Call | Sends | Gets back |
| --- | --- | --- |
| Build form | Study description | List of fields, as structured output |
| Fill row | Audio and the field list | Transcript and values, as structured output |
| Correct by voice (optional) | Audio and the current row | A function call that updates one field |

Example result for one observation:

```json
{
  "transcript": "Borehole three, pH six point eight, water is clear",
  "values": { "site": "Borehole 3", "ph": 6.8, "colour": "clear", "flow_rate": null }
}
```

### Audio

Gemini accepts WebM audio, which Android Chrome records, and inline requests can be up to 20 MB ([audio guide](https://ai.google.dev/gemini-api/docs/audio?lang=python)). Test the format an iPhone records separately.

### Data stored

- **Study:** title, description and fields.
- **Field:** name, type, unit, minimum, maximum, choices, required.
- **Row:** values, transcript, flags, time confirmed.

## Hackathon submission requirements

The participant guide sets the deadline at 10:59 AM Kampala time on Jan 11, 2027 (11:59 PM PT on January 10).

- [ ] Registered, joined the [Discord](https://discord.gg/eEGP6m5h3) and verified with Cerebral Valley
- [ ] Event Waiver agreed
- [ ] Project title and pitch (150 characters maximum)
- [ ] Description: the problem, who it helps and how it works
- [ ] Public live app link with no paywall
- [ ] Public GitHub repo or remixable AI Studio link
- [ ] Public 1–2 minute demo video on YouTube, Vimeo or Loom, not slides only
- [ ] 150–300 words on Gemini and Google tool use, including third-party and starter code
- [ ] Team members listed (up to 4)
- [ ] Eligibility and official rules confirmed
- [ ] All materials in English or subtitled
- [ ] Project built entirely within the hackathon window

| Judged on | Weight | How FieldNote can earn it |
| --- | --- | --- |
| Technical execution | 40% | Audio input, structured output, checks in code, clear error handling |
| Potential impact | 25% | Cuts retyping and catches entry errors in field data |
| Innovation and wow factor | 20% | A form from one sentence, a row from one voice note |
| Presentation and demo | 15% | One clear field story in under 2 minutes |

## Build plan

This plan assumes you work alone and submit the evening before the deadline.

- [ ] Jan 1, 2027 · New repo, API key, blank app live on Vercel, speech and audio tests
- [ ] Jan 2, 2027 · Build and edit the form (F1, F2)
- [ ] Jan 4, 2027 · Record audio and fill a row (F3, F4)
- [ ] Jan 5, 2027 · Value checks and review screen (F5, F6)
- [ ] Jan 6, 2027 · Saved rows, CSV export and demo study (F7–F9)
- [ ] Jan 7, 2027 · Offline recording, only if F1–F9 work
- [ ] Jan 8, 2027 · Test with one real user and fix what fails
- [ ] Jan 9, 2027 · Record the video and write the submission text
- [ ] Jan 10, 2027 · Submit

## Risks and first tests

Test speech accuracy first, because the whole app depends on it.

| Risk | Test or fallback |
| --- | --- |
| Numbers or names are misheard | Record 10 real observations on day one and count wrong values |
| Luganda may not work well | Launch in English. Luganda is not on the language list for Google’s [dedicated transcription model](https://ai.google.dev/gemini-api/docs/transcribe.md.txt) |
| Outdoor noise | Record beside a road, and keep typing as a backup |
| Free-tier limits run out during judging | Check your limits in AI Studio and cap requests per visitor |
| Data-collection tools already exist | Open the demo with the form built from one sentence |

### Still to decide

- Solo or a team of up to 4?
- Which study does the demo use? This plan assumes water point checks.
