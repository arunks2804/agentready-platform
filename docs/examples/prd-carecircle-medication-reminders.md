# PRD: Medication reminders a caregiver can follow

| | |
|---|---|
| **Product** | CareCircle, a mobile app for families who look after someone's health |
| **Kind** | New product: no code yet |
| **Owner** | Product manager, CareCircle |
| **Status** | Ready for review |

## Problem
Older adults who take several medicines a day often miss or double up doses. A family member (usually a daughter or son) tries to help from a distance by phoning to ask "did you take your tablets?". The person taking the medicines finds this tiring and the caregiver still doesn't really know.

Evidence:
- In our interviews with 14 caregivers, 11 phone at least once a day to check on medicines. 9 said they had found a missed dose more than a day after it happened.
- 6 of the 8 older adults we interviewed use a paper chart or a pill box. None of them tell anyone when they miss a dose.
- Caregivers told us what they want: "I don't want to nag, I just want to know if something's wrong."

The cost today: missed doses noticed late, daily check-in calls that strain relationships, and no shared record to show a doctor.

## Users
- **Person taking the medicines** ("the member"): usually 65 or older, uses a phone for calls and messages, may have weak eyesight or shaky hands. Owns their data.
- **Caregiver**: a family member or friend the member invites. Usually lives elsewhere and checks the app a few times a day on their phone.

### Top tasks
1. The member sees what to take now and marks it as taken in one tap.
2. The member adds a medicine with its times, once.
3. The caregiver sees at a glance whether today's doses were taken.
4. The caregiver is told when a dose is missed, so they can call only when it matters.
5. The member invites a caregiver, and can stop sharing at any time.

## Goals
| Goal | Metric | Baseline | Target | By |
|---|---|---|---|---|
| Fewer missed doses | Share of scheduled doses marked taken within 2 hours | Unknown (paper charts) | 85% | 60 days after launch |
| Caregivers worry less | Caregivers who say they phone less to check on medicines (in-app survey) | 0% | 50% | 60 days after launch |
| Members keep using it | Members who mark at least one dose a day, 4 weeks after signing up | n/a | 60% | 90 days after launch |
| Missed doses are noticed fast | Median time from a missed dose to the caregiver opening the alert | More than a day (interviews) | Under 1 hour | 60 days after launch |

## Non-goals
- No medical advice: the app never suggests a dose, a change or what to do about a missed dose beyond "follow your doctor's or pharmacist's instructions".
- No connection to pharmacies, prescriptions or doctors' systems in this version.
- No smart pill boxes or other devices.
- No more than one member per caregiver group in this version (a caregiver can follow several members, each separately).
- No web app. Phones only (iOS and Android).

## Requirements
1. **Today's doses.** The member's home screen lists today's doses in time order, grouped as *Now*, *Later today* and *Earlier today*, each with the medicine name, the amount (for example "1 tablet") and the time.
   - Acceptance: Given a member with doses at 8:00, 13:00 and 20:00, when they open the app at 12:55, then the 13:00 dose shows under *Now* and the 8:00 dose shows under *Earlier today* with its status.
2. **Mark a dose.** The member can mark a dose as *Taken* or *Skipped* with one tap. They can add an optional reason when skipping (for example "Doctor said to stop"). They can undo within 10 minutes.
   - Acceptance: Given the 13:00 dose, when the member taps *Taken*, then it moves to *Earlier today* marked "Taken at 13:02", and the caregiver's view updates within 1 minute.
3. **Reminders.** At each dose time the member gets a notification. If the dose isn't marked within 30 minutes, they get one more reminder.
   - Acceptance: Given notifications are on, when a dose time arrives, then a notification shows "Time for your 1 o'clock medicines" with *Taken* and *Snooze 10 minutes* buttons.
   - The lock screen never shows medicine names unless the member turns that on.
4. **Missed dose.** A dose not marked 2 hours after its time becomes *Missed*. The caregiver gets one alert per missed dose.
   - Acceptance: Given a 13:00 dose not marked by 15:00, when it becomes *Missed*, then the caregiver gets "Mum hasn't marked her 1 o'clock medicines" with *Call* and *View* buttons.
   - The member can still mark it *Taken* later; it then shows "Taken late at 15:40" and the caregiver's alert updates.
5. **Add a medicine.** The member (or a caregiver they allow) adds a medicine: name, amount, times of day, which days, a start date and an optional end date and note.
   - Acceptance: Given the add form, when the member saves "Metformin, 1 tablet, 08:00 and 20:00, every day", then tomorrow's list shows two Metformin doses.
   - Name, amount and at least one time are required. The form says what's missing in plain words next to the field.
6. **Change or stop a medicine.** Editing a medicine changes future doses only. Stopping it keeps its history.
   - Acceptance: Given Metformin was taken this morning, when the member changes its evening time from 20:00 to 21:00, then this morning's record is unchanged and tonight's dose shows at 21:00.
7. **Invite a caregiver.** The member invites a caregiver by phone number or email. The caregiver sees nothing until they accept.
   - The member chooses what the caregiver can do: *See doses* (default) or *See and edit medicines*.
   - Acceptance: Given an invite was accepted, when the caregiver opens CareCircle, then they see the member's name, today's doses with their statuses, and the last 7 days.
8. **Stop sharing.** The member can remove a caregiver at any time. The caregiver loses access immediately and is told "Sharing has stopped".
   - Acceptance: Given a caregiver is removed, when they next open the app, then they see no doses or history for that member.
9. **Caregiver's view.** The caregiver's home shows, for each member they follow: today's progress (for example "2 of 3 taken"), any missed dose highlighted, and the time of the last dose taken.
   - Acceptance: Given one missed dose today, when the caregiver opens the app, then that member's card shows "1 missed" as text with a warning icon, not by colour alone.
10. **History.** Member and caregiver can see a calendar of the last 90 days, each day showing taken, skipped and missed counts, and can open any day for detail.
    - Acceptance: Given a past day with one skipped dose, when they open that day, then they see the dose, "Skipped" and the reason if one was given.
11. **Share with a doctor.** The member can create a PDF of the last 30 days to show or send to a doctor.
    - Acceptance: Given 30 days of records, when the member taps *Share with my doctor*, then a PDF opens with each medicine, its schedule and each day's taken, skipped and missed doses.

### What people see when things go wrong
- **No doses yet:** the member's home says "Add your first medicine" with one button, and a caregiver sees "Nothing to show yet".
- **Offline:** marking a dose works offline and syncs later. The screen says "Saved on this phone. It will sync when you're online."
- **Notifications are off:** the home screen shows a banner explaining that reminders need notifications, with a button to open the phone's settings.
- **Travel across time zones:** doses follow the phone's local time. When the time zone changes, the app asks once: "Keep your usual times in local time?"
- **Duplicate mark:** a dose can't be marked twice. The second tap shows when it was already marked.
- **Invite expired or wrong person:** invites expire after 7 days and can be resent. An accepted invite is tied to that caregiver's account.

## Services touched (optional)
New product. Expected parts: a mobile app, an API for medicines, doses and sharing, a notification service and a database. The Architect proposes the details at the Design stage.

## Constraints
- **Health data:** treat all medicine and dose data as sensitive health data. Encrypt it in transit and at rest. Collect only what the requirements need.
- **Consent:** the member owns their data. Nobody sees it without the member's invite, and the member can remove access and delete their account and data at any time.
- **Privacy on screen:** notifications and the lock screen hide medicine names by default.
- **Accessibility:** WCAG 2.2 AA. Text can grow to 200% without breaking layouts. Tap targets at least 48 by 48 points. Status is never shown by colour alone.
- **Plain words:** reading age of about 11. Say "medicine", not "medication" or "drug"; say "dose", not "administration".
- **Reliability:** reminders arrive within 1 minute of the dose time for 99% of doses.
- **Audit:** keep a record of who marked, edited or deleted each dose or medicine, and when.
- **Regions:** launch in English, for the UK and US. Times and dates follow the phone's settings.

## Open questions
| Question | Who decides | By |
|---|---|---|
| Should a caregiver be able to mark a dose as taken for the member (for example when they're together)? | Product manager, after 5 more member interviews | Before design is approved |
| Is 2 hours the right time before a dose counts as missed, or should the member choose it per medicine? | Product manager with a pharmacist adviser | Before design is approved |
| Do we need a separate legal review for the US (HIPAA) before launch, given members invite caregivers themselves? | Legal | Before build starts |
