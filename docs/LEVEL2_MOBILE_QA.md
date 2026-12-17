# FitCrew responsive QA

Use a production build with a disposable demo workspace and mock payments. Run `pnpm build`, then `pnpm --filter @fitcrew/web start`. Test at 320, 390, 640, 820, 1060, 1061 and 1440 CSS pixels. Include a short landscape viewport and an iPhone with Safari’s on-screen keyboard.

## Role navigation

| Role | Primary phone tabs | Other destinations |
| --- | --- | --- |
| OwnerAdmin | Overview, Clients, Training, Nutrition, More | More opens Coaches, Organizations, Payments and Earnings |
| Coach | Clients, Training, Nutrition, More | More opens Payments and Earnings |
| OrgAdmin | Organizations, Clients, Account | Only assigned organizations and their members |
| Client | My progress, Nutrition, Account | Personal workout plan, progress and meal log |

- Open Account and Workspaces from the avatar. Verify tenant context survives section changes.
- Check the active tab on a client record and on each destination under More. Dismiss More with Escape, the close button and a backdrop tap. Focus should return to the trigger.
- Resize with More open. Above 1060px the dialog should close and desktop links should fit without overlapping the avatar.
- Check that a coach sees only assigned clients and an organization administrator cannot view private measurement or payment details.

## Workflow checks

1. On Overview, switch the chart between 7, 14 and 30 days. Use Add client and Log session at phone and desktop widths, and open Record payment from More. Follow an evaluation due to its open capture form. Follow a payout to the coach and reporting month selected in Earnings. Test a direct link to `#earnings`.
2. Search Clients, change stage, show and hide details, then open a client. Check the baseline and check-in shortcuts after manually collapsing their forms. Leave an optional measurement blank and confirm it stays absent. Verify photo consent controls.
3. Start a session from the client roster. Check that the exercise picker opens for the selected client. Save a draft and reopen the shortcut to verify the draft is restored. Enter and complete a set, check the rest timer, then open workout history and monthly progress.
4. Log a meal with and without exact macros from My progress and confirm both entries in the nutrition journal. Check that meal type carries over to the next entry. Switch days and use the calendar to verify the selected date and totals.
5. Open coach terms and organization assignment. Check that controls stay with the correct row after a search.
6. Compare an empty, blocked and collectible month in Payments. Confirm a mock checkout, inspect the receipt, filter records and open payment details.
7. In Earnings, prepare a payout and follow Review transfer. Check the selected coach and period, payslips and additional payment rows.

## Layout and accessibility

- Verify that the document fits the viewport and that the bottom tabs, status area and keyboard leave important actions reachable.
- Check 44px touch targets, visible keyboard focus, reduced motion and readable text at increased browser zoom.
- Check that secondary sections can be opened with the keyboard and that forms preserve entered values when collapsed and reopened.
