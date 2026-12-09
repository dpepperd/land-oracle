# 7-day free trial for individual realtors

Branch `feat/individual-trial`. Built 2026-12-08. Not merged. Off by default: nothing changes on the live site until `FREE_TRIAL_ENABLED=true` is set in Vercel.

## What it does
- Scout and Pro, monthly billing only. Statewide and annual are never trialled.
- Pricing page shows, under the normal Get button, an unticked box with the exact wording the person agrees to (plan, first charge date, monthly price, cancel any time) and a "Subscribe: first 7 days free" button that stays disabled until the box is ticked.
- Stripe Checkout shows "7 days free, then $X per month starting [date]", "Total due today $0.00", and the same wording (subscribing today, first 7 days free, first payment on the date shown) next to the Start trial button. Card is always required. If no card, the trial cancels instead of charging.
- The wording, its version (`trial-v1`) and the time are stored on the Stripe Checkout Session metadata.
- One trial per person: refused if the Stripe customer, or any Stripe customer with the same email, has ever had a subscription. Not caught: a different email address (such as a Gmail plus-address). Next step if abused: compare card fingerprints.
- Trial accounts are limited so the trial cannot be used to copy data and cancel: CSV export 100 rows for the trial (Scout normally 1,000 a month), search 1,000 rows a day (Scout 5,000).
- Entitlements already treated Stripe status `trialing` as active (lib/billing.ts), so no webhook change was needed. Plan, county allowance and the county picker work the same.
- FOUNDING40 still works with the trial.

## Tests (all passing)
- `npx tsx scripts/ai/test-trial.ts`: 19 rules checks (plans, flag, consent wording, limits, one trial per person).
- `npx tsx --require ./scripts/ai/clerk-stub-user.cjs scripts/ai/test-trial-checkout.ts start|finish`: real checkout handler against Stripe TEST mode: refuses when flag off, Statewide, annual, no consent; creates the session; paid with the 4242 test card; subscription `trialing`, 7 days, $0 due today; second attempt refused; cleaned up.
- Existing `scripts/ai/test-row-cap.ts` still passes (23).

## Before turning it on (owner steps)
1. Stripe Dashboard, Settings, Billing, Subscriptions and emails: Stripe's own trial reminder fires 7 days before the trial ends, which is useless for a 7-day trial, so ours replaces it (see "Trial reminder" below). Turn on the renewal, expiring-card and failed-payment emails. Confirm the receipt and invoice emails show Fortune Oracle Media LLC. DONE 2026-12-08: live webhook endpoint listens to six events (checkout.session.completed, customer.subscription.created/updated/deleted/trial_will_end, invoice.payment_failed).
2. Stripe live product descriptions: the Scout test product reads "1 Florida county, 1,000 exports/month". Check the live products and change them to 5 counties (Pro 15), because the description shows on the Stripe checkout page.
3. Terms of Service: add a free-trial section (draft below) and have a lawyer review it.
4. Vercel: add `FREE_TRIAL_ENABLED=true` (Production), redeploy.
5. Live stranger test: new Gmail plus-address, start the trial with a real card, confirm $0 charged today, then cancel in Manage Billing and confirm access ends.
6. Chatbot (lib/chat-knowledge.ts) and FAQ: add one line about the trial when it is live. Not changed yet so they stay true while the flag is off.

To turn it off again: remove the variable and redeploy. Existing trials keep running.

## Draft Terms section (lawyer to review)
Free trial. New customers may start one 7-day free trial of the Scout or Pro monthly plan. A card is required. If you do not cancel before the trial ends, your card is charged the then-current monthly price on the first day after the trial and every month after that until you cancel. Cancel any time in your account (Manage Billing); if you cancel before the trial ends you are not charged. One trial per person. During a trial, exports and search results are limited. We may end a trial that is being used to copy data in bulk. Refunds after the trial follow the Refund Policy.

## Not built (needs decisions)
- A funnel dashboard (signups, trials, conversions, utm_source). The Stripe dashboard shows trials and conversions today.
- utm tracking at signup.
- A checkbox on the Stripe page itself (needs a Terms URL set in the Stripe Dashboard); the consent box is on our pricing page and the wording is on the Stripe button.

## Trial reminder (built, live 2026-12-08)
Stripe fires customer.subscription.trial_will_end 3 days before a trial ends (day 4 of 7). The webhook (app/api/webhooks/stripe/route.ts, lib/trialReminder.ts) checks the subscription is still trialing, not cancelling, and has a valid email, then posts the plan, price and charge date to the n8n workflow "Land Oracle Trial reminder email" (webhook URL in the Vercel env var N8N_TRIAL_REMINDER_WEBHOOK_URL, secret). n8n emails the customer from alerts@fom.com with reply-to support@landoracle.ai. A failure is logged and never fails the Stripe webhook. Tests: scripts/ai/test-trial-reminder.ts (13 checks, --send does one real send to support@landoracle.ai). Not yet seen on a real live trial: it fires on day 4.

## Test cleanup checklist (do after the demo)
Live Stripe subscriptions to cancel and refund:
- [ ] Tat's realtor Pro test: tatjana.vargas@gmail.com, $1.58 payment (98%-off code).
- [ ] The Statewide subscription synced for production user id 8 on 2026-12-07 19:01 UTC. Whose is it? Check Stripe, decide if it is a test.
- [ ] Any live trial test run with a plus-address email (cancel in Manage billing, confirm status, confirm $0 was charged).

Live Stripe promo codes to archive:
- [ ] LAUNCHTEST99, LAUNCHTEST98, "Launch test 99". (LAUNCHTEST99 failed while 98 worked; likely a Stripe-side setting.)

Production database (app_prod):
- [ ] Cancelling in Stripe fires the webhook and drops each account to free automatically. Confirm each test account shows free afterwards.
- [ ] Any manual reset or deletion of test accounts in app_prod needs the owner's explicit OK first.
- [ ] If any brokerage grant was tried on the live admin page, check those accounts: grants show as status "granted" with an end date and expire to free on their own.

Not needed: Stripe test mode (separate, no real money); dev database test accounts (deleted when each test finished).

Safety net: to switch the trial off, remove FREE_TRIAL_ENABLED in Vercel and redeploy. Existing trials keep running.
