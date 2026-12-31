# Enforce admin roles and deal access on the server

Deliver in three stages, role-escalation fix first. **Until stage 3 is live, do not approve anyone else.**

## What I confirmed

All your findings hold. The live database rules and functions are identical to this draft's.

- Live has 3 accounts: 1 approved master admin (you) and 2 pending. There are no syndicate admins, so nobody can use these holes today and stage 1 disrupts no one.
- Live has 3 deals, all tagged "Self Employed". There are no address-book contacts, distribution lists, vendor addresses, guest passcodes or deal team members.

## Further holes found

| Hole | Effect |
|---|---|
| Any approved user can save a message naming any deal, with themselves as sender | They then count as having access to that deal's documents, releases and Co-Pilot |
| Users can edit the email on their own profile, and address-book identity is matched on it | They can take over another person's messages, chats and deals |
| Adding someone to a deal team also gives them that role across the whole app, including Syndicate Admin | A second escalation route |
| Admin checks ignore account status | A rejected or disabled admin keeps admin power |
| A user can insert their own profile row with any status | Self-approval if their row is ever missing |
| Every approved user can read every chat message, and post in any chat | Leaks across banks |
| Message attachments get links valid for one year | They still work after access is removed |
| A syndicate admin can create a guest passcode for any bank's deal | Shares across banks |
| Send update skips its bank check when a deal has no bank | Any syndicate admin can send for that deal |
| One hidden "sees all deals" email exception exists on screen | Contradicts your rule; it isn't the email you sent this from |
| An approved user with no role is shown the screens as a sample master admin | The server refuses their admin actions, but the screens are wrong |
| Role and approval entries are written by the browser, some as "admin" | The audit log can be missing or misattributed |

## Access model

```text
master admin                 everything, as today
bank's syndicate admin       manage own bank's users and deals
bank's other approved users  read own bank's deals
bookrunner bank              read (owning bank or master confirms the bank)
deal team member             read, plus today's setup/DCM edit rights
explicit share               read, revocable, optional end date
no role or no trusted bank   no bank deals
pending / rejected           nothing
```

"No role or no trusted bank" overrides everything, including shares and team places. External counsel and issuers therefore need a trusted organisation too, so organisations are typed: bank, issuer, law firm or vendor.
