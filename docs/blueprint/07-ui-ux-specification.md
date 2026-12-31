# 7. UI/UX specification

**Status:** proposed. The direction follows the reference image you supplied: deep navy, one lemon balance card, soft rounded surfaces, a floating bottom bar. The owner asked for it to be followed closely, so its layout, category ring and round navigation are adopted. Clarivo departs from it only where a detail would mislead or needs a feature that does not exist.

## Idea

**One lit surface.** The screen is dark and quiet, and the only large area of lemon is the answer to "how much do I have?". The Add button is the only other solid lemon control. Lemon may also appear as a small icon or one category colour.

## What to change from the reference

| In the image | Problem | Clarivo |
|---|---|---|
| Green plus on Add Expense, red plus on Add Income | Colours are reversed | Quick actions with an up arrow in red for expense and a down arrow in green for income |
| "Synced 2 min ago" and a Sync button | Clarivo does not connect to banks | "Checked 2 days ago", from the last balance check, and a Transfer action |
| "Tax: $0.00" on each row | Not recorded by Clarivo | The date |
| "$1560" beside "$3,540.60" | Inconsistent number format | One formatter everywhere |
| "$1,560" labelled as monthly average and as the August total | One figure, two meanings | Every figure states its period |
| Falling spending in red, rising in green | Suggests spending more is good | Words with colour: "31% less" in green, "11% more" in orange, over equal lengths of time |
| Axis reads 15k, 10k, 05k, 02k, 00k | Uneven steps mislead | Even scale from zero |
| Lines fade at the edges | Hides data | Full strength throughout |
| Bank logos | Need permission | Initials in a tinted circle |
| Red and small grey text on cards | Below 4.5:1 (3.75 and 4.01, measured on sampled approximations) | Lighter values below |

## Colour

Contrast measured against the card colour, the harder case.

| Token | Value | Use | On card |
|---|---|---|---|
| `canvas` | `#121B2E` | Page | |
| `surface` | `#222A47` | Cards | |
| `lemon` | `#FDFD7C` | Balance card, Add button | 13.10 |
| `ink` | `#121B2E` | Text on lemon | 15.97 on lemon |
| `text` | `#FFFFFF` | Primary text | 14.09 |
| `muted` | `#A3ABC2` | Secondary text | 6.15 |
| `in` | `#5FD07A` | Money in | 7.24 |
| `out` | `#FF8A94` | Errors, overspent | 6.25 |
| `line` | `#6B7596` | Input borders | 3.09 |
| Chart | `#4DA3FF` `#D07BC4` `#FF9142` `#5FD07A` | Categories, in fixed order | 4.91 or more |

Ordinary expenses are white with a minus sign. Red is for problems, so a normal week of spending does not look like a failure. Chart colours need a colour-blind check, and charts always carry labels. Components use semantic tokens, so a light theme can follow without rewriting.

## Type, space, motion

- Plus Jakarta Sans, self-hosted, with tabular figures turned on. Its font file was checked for the cedi sign ₵ and tabular figures; Figtree, Outfit and Poppins, among others, lack the sign.
- Sizes: 12, 14, 16, 20, 28, 40. Balance is 40 semibold. Inputs are at least 16 so phones do not zoom.
- Spacing in steps of 4. Radius: 28 for the balance card, 20 for cards, 12 for inputs, full for buttons.
- Motion under 200 ms and only to explain a change. Honour reduced motion. Figures never count up.

## Navigation

| Width | Layout |
|---|---|
| Under 768 | One rounded bar: Home, Transactions, **Add** (larger, raised, in the middle), Statistics, Settings. The current screen has a white circle and a filled icon. Every icon has its name underneath, at 12 px. Accounts and budgets from their cards on Home |
| 768 to 1199 | Icon rail, two columns |
| 1200 and up | Labelled sidebar, dashboard in a wide and a narrow column; `N` opens Add, `/` searches |

Reports, categories and privacy sit in Settings. Goals, debts and bills need a home when they arrive in phase 3; decide it then, with testers. Features not yet built are absent, not greyed out, so the bell shown in the mock-ups appears only when notifications ship.

## Dashboard, top to bottom

1. Greeting, month, search and (phase 3) notifications.
2. Lemon card, centred: total balance, change this month, income and expenses. An eye button hides amounts.
3. Accounts as solid coloured cards that scroll sideways.
4. Quick actions: Add expense, Add income, Transfer.
5. Spending in the last 7 days: one bar a day, stacked by category, with the total and the categories below. Tapping a day shows that day only. Seven days rather than the month, so one large payment such as rent rarely flattens the rest. Hidden until there is spending.
6. Recent transactions as cards with a solid category icon.
7. Budgets.

"Free to spend" appears once savings goals exist (phase 3); until then it would only repeat the total.

## Statistics

- **Categories:** a ring with the total in the centre, then a card for each category with its amount, share and change. Tapping a card highlights its part of the ring.
- **Monthly spending:** average, income and expense lines, a month picker, 3 months, 6 months or 1 year, and two written insights. The current month is drawn but never counted in averages or records.

Mock-ups, awaiting approval: https://claude.ai/artifact/EX2TU4wXrLic7M1o2q5GvQ (private to the owner)

Tapping any figure opens its transactions. Transfers have no plus or minus.

## Adding a transaction

A sheet on phones, a dialog on desktop.

1. Amount is focused with the number pad open. Expense is selected; Income and Transfer are one tap away.
2. Recent categories appear as chips. Account and date are prefilled with the last used and today.
3. Save is always visible above the keyboard and names the action: "Save expense".
4. Note, payee, split, reference and receipt sit under "More details".
5. After saving: "Expense saved" with Undo for 10 seconds. Undo is a real reversal.

Target: amount, category, save. Three actions.

## First use

1. **Sign up:** email and password. The page says Clarivo never asks for a MoMo or bank PIN.
2. **Confirm email.**
3. **Name, country and main currency,** with a reminder that the currency is fixed after the first transaction.
4. **First account:** cash, mobile money or bank, the provider, and what is in it now. The starting balance is labelled as not income. Can be skipped; Home then offers the same three choices.

Adding a transaction before any account exists opens step 4 with the reason.

## Budgets

What is left across all limits, then each category with its bar and its pace. Categories without a limit are listed below with what has been spent. Pace is spending so far divided by days passed, times days in the month. Copying last month's limits is not drawn yet.

## Transactions

- **List:** one month by day, with search, type and account filters, and a count with money in and out for whatever is showing. "Reversed" lists what no longer counts. Date and amount filters are not drawn yet.
- **Detail:** Amount, details, an editable note, Correct, Reverse, and the history of changes with reasons.

## Confirmation

| Action | Treatment |
|---|---|
| Income, expense, transfer | No dialog; Undo |
| Correct | The entry form, then before and after side by side, the effect on accounts and the month, and a required reason. The type (expense, income, transfer) cannot change; reverse and add again instead |
| Reverse | Dialog stating the effect: "GCB goes up by GH₵120.00. December expenses go down by GH₵120.00." |
| Account goes below zero | Inline warning, still allowed |
| Delete account | Fresh sign-in, type DELETE, 7-day wait |

## States

| Screen | Empty | Error |
|---|---|---|
| Dashboard | "Add your first account" with cash, MoMo and bank choices | Each card fails alone with Retry; never shows 0.00 when a figure failed to load |
| Activity | "Nothing recorded yet" and Add; with filters, "No matches" and Clear filters | Retry, filters kept |
| Budgets | "Set your first limit" and a list of categories. Suggested limits from the last 3 months, once available | Retry |
| Statistics | Categories: "No spending this month" and Add expense. Monthly spending: names the first full month and the date it fills in | Retry |
| Entry form | – | Beside the field, in plain words; the form keeps its content |

Loading uses skeletons with the final layout. Offline shows a banner and keeps the draft on the device.

## Charts

- Category ring: up to 5 segments plus Other, total in the centre, cards below with amounts. Under 3 categories, use bars.
- Income and expenses: two lines by month. Net worth: one line.
- Axes start at zero with even steps. No dual axes. A tooltip never covers a line.
- Every chart has a table view and a one-sentence text summary for screen readers.

## Words

"Money in" and "Money out" rather than credit and debit. "Mark as paid", because Clarivo does not pay. Errors say what happened and what to do: "That is more than this loan has left (GH₵150.00). Lower the amount."

## Accessibility

WCAG 2.2 AA. Visible focus ring, labels on all inputs, errors tied to fields, hidden amounts read as "amount hidden", minus signs read as "minus".
