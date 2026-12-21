#!/usr/bin/env node
// Runs before every build (package.json "prebuild"). Fails the build if a
// feature an academy relies on has been removed or overwritten by a later
// change to the same page. It can't tell whether a feature WORKS (the tests
// and the daily live check do that); it catches the quieter failure, where a
// page is edited and something that used to be there simply isn't any more.
//
// One line per thing a person would miss. To retire a feature on purpose,
// remove its line here in the same change, so it is a decision and not an accident.
import { existsSync, readFileSync, readdirSync } from 'node:fs'

const A = 'src/app', D = `${A}/dashboard`, O = `${D}/one-to-one`
const FEATURES = [
  // ── calm academy pages (Oct 2026)
  ['Payments: memberships list', `${D}/payments/MembershipsList.tsx`, ['data-testid="memberships-list"']],
  ['Payments: change-plan picker', `${D}/payments/SubscriptionActions.tsx`, ['plan-switcher', 'plan-change-preview']],
  ['Parents: family cards', `${D}/parents/ParentsTable.tsx`, ['parents-cards']],
  ['Players: class sheets', `${D}/players/PlayersTable.tsx`, ['players-squads']],
  // Two classes with the same name are two sheets, not one (No.1 GK, 3 Nov 2026).
  ['Players: same-named classes kept apart', `${D}/players/page.tsx`, ['classLabels(', 'deriveActiveClassNames(p.enrolments, labels)', 'group:training_groups(id, name)']],
  ['Players: who has paid on each class sheet', `${D}/players/PlayersTable.tsx`, ['data-testid="squad-pay"', 'function squadPay(']],
  ['Plans & Pricing: plans by type', `${D}/plans/PlanManager.tsx`, ['plans-type-list']],
  ['Classes: quick filters', `${D}/groups/page.tsx`, ['classes-quick-filters']],
  // A backup contact on every camp booking (13 Oct 2026). See src/lib/camp-backup-contact.ts.
  ['Camps: the whole-camp form asks for a backup contact', `${A}/book/[slug]/camps/[campId]/CampBookingForm.tsx`, ['camp-backup-name', 'camp-backup-phone', 'backupContactProblem({ name: backupName, phone: backupPhone, parentPhone })', 'backupName,\n        backupPhone,']],
  ['Camps: the by-the-day form asks for a backup contact', `${A}/book/[slug]/camps/[campId]/CampFlexibleDayPicker.tsx`, ['camp-backup-name', 'camp-backup-phone', 'backupProblem === null', 'backupName,\n        backupPhone,']],
  ['Camps: whole-camp checkout checks and records the backup contact', `${A}/api/stripe/camp-checkout/route.ts`, ['backupContactProblem({ name: backupName, phone: backupPhone, parentPhone })', 'bookingId: booking.id, name: backupName']],
  ['Camps: by-the-day checkout checks and records the backup contact', `${A}/api/stripe/flexible-camp-checkout/route.ts`, ['backupContactProblem({ name: backupName, phone: backupPhone, parentPhone })', 'bookingId, name: backupName']],
  ['Camps: the register shows the backup contact and a link to ask for one', `${D}/camps/[campId]/RosterClient.tsx`, ['camp-perday-backup', 'camp-backup-copy-link', 'camp-no-backup-count', "'Backup contact', 'Backup phone'"]],
  ['Camps: the Edit box is drawn on the page body (the card badge blur hid it, WLFA 26 Nov)', `${D}/camps/CampActions.tsx`, ['{canEdit && editOpen && camp && typeof document !== \'undefined\' && createPortal(']],
  ['Camps: price and dates editable until the first booking, re-checked on save', `${D}/camps/CampEditForm.tsx`, ['const freeEdit = unbooked && isWholeCamp', "supabase.from('camp_bookings').select('*', { count: 'exact', head: true }).eq('camp_id', camp.id)"]],
  ['Camps: the camps page tells the edit form when nothing is booked', `${D}/camps/page.tsx`, ['unbooked={stats.anyRows === 0}', 'anyRows: campBookings.length']],
  ['Camps: the camp page reads each booking\'s backup contact', `${D}/camps/[campId]/page.tsx`, ['latestBackups(', 'CAMP_BACKUP_ACTION', 'backup_phone: backups.get(b.id)']],
  ['Camps: a booked family can add a backup contact from a link', `${A}/api/camps/backup-contact/route.ts`, ['backupContactProblem(', "source: 'link'", 'parentPhone: booking.parent_phone']],
  ['Camps: the add-a-backup page', `${A}/book/[slug]/camps/backup/[bookingId]/page.tsx`, ['camp-backup-page', '<BackupContactForm']],
  // More than one coach on a class (23 Academy, 18 Dec 2026). Migration 131 extra_coach_ids.
  ['Classes: tick other coaches on a class', `${D}/groups/GroupForm.tsx`, ['data-testid="class-extra-coaches"', 'extra_coach_ids: extraCoachIds.filter(']],
  ['Classes: the class list shows every coach', `${D}/groups/page.tsx`, ['classCoachNames(', 'extra_coach_ids: (g as unknown']],
  ['Class page: shows every coach', `${D}/groups/[id]/page.tsx`, ['data-testid="class-coaches"', 'classCoachNames(']],
  ['Coach home: classes where they are lead or another coach', `${D}/page.tsx`, ['.or(coachesClassFilter(userId))']],
  ['Coach tab bar: next class counts every coach on it', `${D}/layout.tsx`, ['.or(coachesClassFilter(user.id))']],
  // A near-black brand colour made Join Now and the places bars invisible (23 Academy, 18 Dec 2026).
  ['Booking page: a too-dark brand colour is drawn white', `${A}/book/[slug]/page.tsx`, ['const primaryColor = brandOnDark(org.primary_color', 'const primary = brandOnDark(org.primary_color']],
  // Academies can correct a child's name; the Edit profile button is a real button (WLFA, 18 Dec 2026).
  ['Player page: academy can edit the child\'s first and last name', `${D}/players/[id]/PlayerProfileEditor.tsx`, ['data-testid="player-first-name"', 'data-testid="player-last-name"', 'first_name: firstName.trim()', 'data-testid="player-edit-profile"']],
  // Plans say which classes they land on, by the booking page's rule (23 Academy, 18 Dec 2026).
  ['Plans & Pricing: each plan shows which classes it lands on', `${D}/plans/PlanManager.tsx`, ['data-testid="plan-shows-on"', 'data-testid="new-plan-shows-on"', 'pricesForClass(priceRows, c)', 'Which classes get this price?']],
  // Parent polish (18 Dec 2026): readable sibling card, notification banner stacks on a phone, invite = booking page, UK dates.
  ['Parent home: offer cards are dark so their heading shows', 'src/components/UpsellBanner.tsx', ["bgColor: 'bg-[#0f1a2b]'", 'data-testid="upsell-heading"']],
  ['Parent: notification banner stacks on a phone', 'src/components/PushNotificationPrompt.tsx', ['data-testid="push-prompt"', 'flex flex-col gap-3 sm:flex-row']],
  ['Parent account: invite a friend shares the booking page, UK dates', `${D}/account/page.tsx`, ['data-testid="invite-booking-link"', "/book/{org.slug}", "toLocaleDateString('en-GB'"]],
  // Banner video on the booking page (9 Nov 2026, John's go). Migration 128 hero_video_url.
  ['Booking page: optional banner video over the hero photo, skipped on data saver / reduced motion', 'src/components/BookingPageHero.tsx', ['function HeroVideo(', 'conn.saveData === true', 'prefers-reduced-motion: reduce', 'orgHeroVideo && <HeroVideo src={orgHeroVideo} />']],
  ['Booking page: passes the banner video to the hero', `${A}/book/[slug]/page.tsx`, ['orgHeroVideo={']],
  // 9 Nov 2026: the register box had overflow-hidden, which hid the Move or remove (⋮) menu on small classes (Jamie, Rhys Blaney).
  ['Class register: the Move or remove menu is not cut off by the register box', `${D}/groups/[id]/ClassRegister.tsx`, ['<div className="rounded-2xl border border-[#1d2c42] bg-[#0f1a2b]" data-testid="class-register">']],
  // 10 Nov 2026 (No.1 GK, Tim Shek): the Statement said "£0.00 outstanding" while his membership was never set up. See src/lib/parent-unconfirmed.ts.
  ['Parents: a membership not set up yet is shown as owed, with the button to pay (Payments)', `${D}/payments/page.tsx`, ['loadUnconfirmedMemberships(supabase, userId)', '+ unconfirmedDueToday(unconfirmed)', '<UnconfirmedMembershipCards items={unconfirmed} />']],
  ['Parents: a membership not set up yet is shown as owed (Statement)', `${D}/payments/statement/StatementClient.tsx`, ['+ unconfirmedDue', 'data-testid="statement-unconfirmed"']],
  ['Parents: a membership not set up yet is passed to the Statement', `${D}/payments/statement/page.tsx`, ['loadUnconfirmedMemberships(supabase, user.id)', 'unconfirmed={unconfirmed}']],
  ['Parents: a membership not set up yet is on the parent home (owed + passed to the hub)', `${D}/page.tsx`, ['loadUnconfirmedMemberships(supabase, userId)', '+ unconfirmedDueToday(unconfirmed)', 'unconfirmed.length === 0', '    unconfirmed,\n']],
  ['Parents: the parent home shows the not-set-up card', 'src/components/parent/ParentHub.tsx', ['<UnconfirmedMembershipCards items={props.unconfirmed || []} />']],
  ['Parents: the not-set-up rule uses the one billing rule and links to the confirm page', 'src/lib/parent-unconfirmed.ts', ['firstChargeFor(', ".eq('status', 'pending_migration')", '`/confirm-subscription/${row.invite_token}`']],
  ['Settings: academies can upload a banner video', `${D}/settings/SettingsForm.tsx`, ['folder="hero-videos"', 'hero_video_url: form.hero_video_url', 'maxMB={20}']],
  // Booking door check (5 Nov 2026: fake "A / a@gmail.com" trial at Pro Football Coaching). See src/lib/booking-guard.ts.
  ['Bookings: free trials pass the door check, then the parent is emailed a confirm link', `${A}/api/trials/book/route.ts`, ['checkBookingDetails(body)', 'checkLeadEmail(body.email', 'checkParentIp(ip)', "action: 'trial.refused'", 'action: AWAITING_ACTION', 'trialConfirmLinkEmail({', 'if (!sent.success)']],
  // Free trial sessions (16 Nov 2026, John: "a"): 1 or 2 per child per class, one setting for every academy.
  ['Free trials: the academy setting decides 1 or 2, default 1', 'src/lib/free-trials.ts', ["return Number(v) === 2 ? 2 : 1", 'existing + requested <= allowed']],
  ['Free trials: the booking route checks the count against the setting', `${A}/api/trials/book/route.ts`, ['await freeTrialsFor(sb, orgId)', 'canBook(count ?? 0, secondDate ? 2 : 1, allowed)']],
  ['Free trials: confirming books the second session only when allowed', `${A}/api/trials/confirm/route.ts`, ['await freeTrialsFor(sb, t.orgId)', 'insert(trialRow(t.secondSessionDate))']],
  ['Free trials: the form offers a second date only for academies on 2', 'src/app/book/[slug]/trial/quick/TrialForm.tsx', ["freeTrials === 2 && !!groupId", 'secondSessionDate: (offerSecond && secondDate) || null']],
  ['Bookings: a free trial is only booked when the parent presses Confirm (POST, never on opening the link)', `${A}/api/trials/confirm/route.ts`, ['findPending(sb, token)', 'linkExpired(pending.createdAt)', "state: 'already'", 'await alertAcademyOfTrial(sb, row.id as string)', 'await alertAcademyOfTrial(sb, secondId)', 'trialConfirmationEmail({']],
  ['Bookings: the confirm page only shows a button; opening it changes nothing', `${A}/book/[slug]/trial/confirm/[token]/page.tsx`, ['<ConfirmTrialButton', 'findPending(sb, token)']],
  ['Bookings: the trial form says check your email, with Send it again', `${A}/book/[slug]/trial/quick/TrialForm.tsx`, ['trial-check-email', 'Send it again', 'Wrong email? Change it']],
  ['Bookings: the free trial form books through the server, phone required, never straight into the database', `${A}/book/[slug]/trial/quick/TrialForm.tsx`, ["fetch('/api/trials/book'", 'website: honeypot', '!phone.trim()']],
  ['Bookings: invisible marks and Arabic digits in a phone/email are cleaned before the door check (Rosa Sports 21 Nov)', 'src/lib/booking-guard.ts', ['export function cleanTyped(', '\\p{Cf}', 'cleanTyped(phone)', 'export function cleanContactFields']],
  ['Bookings: trial, Enquire, paid trial and both camp checkouts clean phone/email first', `${A}/api/trials/book/route.ts`, ['cleanTyped(s(raw.phone']],
  ['Bookings: Enquire cleans phone/email first', `${A}/api/leads/create/route.ts`, ['cleanContactFields(await request.json())']],
  ['Bookings: paid trial cleans phone/email first', `${A}/api/trial-bookings/paid/route.ts`, ['cleanContactFields(await request.json())']],
  ['Bookings: whole-camp checkout cleans phone/email first', `${A}/api/stripe/camp-checkout/route.ts`, ['cleanContactFields(await request.json())']],
  ['Bookings: by-the-day camp checkout cleans phone/email first', `${A}/api/stripe/flexible-camp-checkout/route.ts`, ['cleanContactFields(await request.json())']],
  ['Bookings: the free-trial form shows the required mobile box up front, not under optional (Rosa Sports 21 Nov)', 'src/app/book/[slug]/trial/quick/TrialForm.tsx', ['data-testid="trial-phone"', 'Mobile is required, so it is always on show']],
  ['Bookings: the free-trial form asks the child\'s age and level up front like a class booking', 'src/app/book/[slug]/trial/quick/TrialForm.tsx', ['data-testid="trial-age"', 'data-testid="trial-level"', 'childLevel: childLevel || null']],
  ['Bookings: the trial route saves the level at the top of the notes', `${A}/api/trials/book/route.ts`, ['notes: trialNotes(s(raw.childLevel, 20)']],
  ['Bookings: every free trial is for a real class (form + server)', 'src/app/book/[slug]/trial/quick/TrialForm.tsx', ['data-testid="trial-class"', "setError('Please choose a class for the trial.')"]],
  ['Bookings: the trial route refuses a trial with no class', `${A}/api/trials/book/route.ts`, ["if (!groupId) {\n    return NextResponse.json({ error: 'Please choose a class for the trial.' }"]],
  ['Attendance: every upcoming trial shows, no 60-day-ahead cut-off', `${D}/attendance/page.tsx`, ["No upper limit: every upcoming trial shows"]],
  ['Bookings: a parent whose email already has an account gets a login link, never the raw "already registered" dead end (Ollie, 22 Nov)', 'src/app/book/[slug]/class/[groupId]/quick-book/QuickBookForm.tsx', ['isAlreadyRegistered(signUpError, signUpData?.user)', 'data-testid="quickbook-email-login-link"', "kind: 'signin', returnTo", 'me.organisation_id !== orgId']],
  ['Sign-up: an email that already has an account is sent to sign in, not left on an error (22 Nov)', 'src/app/auth/signup/page.tsx', ['isAlreadyRegistered(signUpError, signUpData?.user)', 'data-testid="signup-existing-account-signin"']],
  ['Login links: may only return to a booking page; everything else lands on the dashboard', 'src/lib/auth-email-links.ts', ['safeBookingReturn(returnTo) || \'/dashboard\'']],
  ['Classes: places by date (members + trials of the limit) on the class page', `${D}/groups/[id]/page.tsx`, ['<PlacesByDate days={placesByDate} />', 'upcomingClassDates(todayUk', 'dayPlaces(pl, d)']],
  ['Bookings: the public Enquire endpoint runs the door check', `${A}/api/leads/create/route.ts`, ['checkBookingDetails({', 'checkLeadEmail(em', 'checkParentIp(ip)', "source !== 'website' || status !== 'new'"]],
  ['Bookings: paid trials run the door check', `${A}/api/trial-bookings/paid/route.ts`, ['checkBookingDetails({', 'checkLeadEmail(String(parentEmail)']],
  ['Bookings: whole-camp checkout runs the door check', `${A}/api/stripe/camp-checkout/route.ts`, ['checkBookingDetails({ parentName', 'checkLeadEmail(String(parentEmail)']],
  ['Bookings: by-the-day camp checkout runs the door check', `${A}/api/stripe/flexible-camp-checkout/route.ts`, ['checkBookingDetails({ parentName', 'checkLeadEmail(String(parentEmail)']],
  // Kit shop (17 Nov 2026, John: 'improve it and make it stand out'): one basket, prices set on the server, academy told.
  ['Shop: parents fill a basket and order everything at once', `${D}/shop/ShopClient.tsx`, ["fetch('/api/shop/order'", 'View basket', 'Add to basket', 'Place order']],
  ['Shop: kids\' age sizes for the academy to pick', `${D}/shop/manage/ManageShopClient.tsx`, ["'5–6', '7–8', '9–10'"]],
  // 19 Nov 2026, John: product photos uploaded from the phone or laptop, not a pasted web address.
  ['Shop: academy uploads a product photo', `${D}/shop/manage/ManageShopClient.tsx`, ['<PhotoTile', 'folder="shop-products"', 'Upload a photo of this product']],
  // 19 Nov 2026, John: "make it look unreal": live parent preview, one-tap starters, orders board.
  ['Shop: academy sees the parent card update live while editing', `${D}/shop/manage/ManageShopClient.tsx`, ['What parents see', '<ParentCard p={preview}', 'Updates as you type']],
  ['Shop: one-tap starter products', `${D}/shop/manage/ManageShopClient.tsx`, ['const STARTERS', 'Stock your shop in a minute']],
  ['Shop: orders board New → Paid → Ordered → Ready → Collected', `${D}/shop/manage/ManageShopClient.tsx`, ["label: 'Ready to collect'", "label: 'Collected'", 'updateOrderStatus(o.id, col.next!)']],
  // 19 Nov 2026, John: shop header = the academy's own photo, not a drawn shirt.
  ['Shop: parent shop header shows the academy photo', `${D}/shop/ShopClient.tsx`, ['src={heroUrl}', 'heroUrl = null']],
  ['Shop: academy uploads its shop header photo', `${D}/shop/manage/ManageShopClient.tsx`, ['Shop header photo', 'folder="shop-hero"', "update({ shop_hero_url: url || null })"]],
  ['Shop: parent and academy share one product picture', `${D}/shop/ShopArt.tsx`, ['export function ProductImage', 'export function KitArt']],
  ['Shop: the order price comes from the shop, not the browser, and the academy is told', `${A}/api/shop/order/route.ts`, ['Number(m.price) * qty', "type: 'shop_order'", 'email: true']],
  // Welcome packs: the PDF an academy gives a new family, per class (13 Oct 2026). See src/lib/welcome-pack.ts.
  ['Welcome packs: the academy adds a pack and sees who has opened it', `${D}/welcome-packs/WelcomePackManager.tsx`, ['welcome-pack-form', 'uploadToSignedUrl(', 'welcome-pack-coverage', 'Not opened yet:', 'welcome-pack-remove']],
  ['Welcome packs: the academy can email a pack to parents who have not opened it', `${D}/welcome-packs/WelcomePackManager.tsx`, ['welcome-pack-email', "action: 'email', packId: p.packId", 'window.confirm(`Email', 'welcome-pack-emailed']],
  ['Welcome packs: saving a pack emails the families already in its classes; the button reminds', `${A}/api/admin/welcome-packs/route.ts`, ["body.action === 'email'", "mode: 'on_save'", "mode: 'button'", 'body.emailNow !== false']],
  ['Welcome packs: one send routine, nobody emailed twice by the system, never after opening', 'src/lib/welcome-pack-server.ts', ['export async function emailPack(', 'packEmailRecipients(', 'PACK_EMAILED_TO_ACTION', "opts.mode === 'new_joiners'", 's.enrolled_at >= pack.createdAt', "via: 'welcome_email'"]],
  ['Welcome packs: the morning job emails families who joined since', `${A}/api/cron/welcome-packs/route.ts`, ["mode: 'new_joiners'", 'CRON_SECRET', 'loadAllPacks(']],
  ['Welcome packs: the morning job is scheduled', 'vercel.json', ['"/api/cron/welcome-packs"']],
  ['Welcome packs: the form says it will email, and lets the academy choose not to', `${D}/welcome-packs/WelcomePackManager.tsx`, ['welcome-pack-email-now', 'emailNow }) })', 'Save and email parents']],
  ['Welcome packs: one page for the academy and for the parent', `${D}/welcome-packs/page.tsx`, ['loadFamilyPacks(', 'loadAcademyPacks(', 'packCoverage(', 'welcome-packs-parent']],
  ['Welcome packs: on the parent home page until opened', 'src/components/WelcomePackCard.tsx', ['welcome-pack-card', '!r.opened.has(p.packId)', '/api/welcome-pack/${p.packId}']],
  ['Welcome packs: the card is on the parent home page', `${D}/page.tsx`, ['<WelcomePackCard userId={userId} />}']],
  ['Welcome packs: opening checks the family is entitled and writes it down', `${A}/api/welcome-pack/[id]/route.ts`, ['packsForFamily(', 'PACK_OPENED_ACTION', 'createSignedUrl(', 'pathBelongsTo(']],
  ['Welcome packs: only an admin adds or removes, only inside their own academy', `${A}/api/admin/welcome-packs/route.ts`, ["me.role !== 'admin'", 'pathBelongsTo(path, orgId)', 'createSignedUploadUrl(', ".eq('organisation_id', orgId).in('id', classIds)"]],
  ['Welcome packs: the welcome email carries the button', 'src/lib/email-templates.ts', ['params.welcomePackUrl ?', 'Open your welcome pack']],
  ['Welcome packs: both welcome emails ask for the link', `${A}/api/stripe/webhooks/route.ts`, ['welcomePackLink(supabase, ctx.userId, appUrl)', 'welcomePackLink(supabase, userId, appUrl)']],
  ['Welcome packs: in both menus', 'src/components/Navigation.tsx', ["label: 'Welcome Pack'", "label: 'Welcome Packs'"]],
  ['Welcome packs: kept off the ordinary Documents list', `${D}/documents/page.tsx`, [".or('doc_type.is.null,doc_type.neq.welcome_pack')"]],
  // Player Reports one class at a time (13 Oct 2026). See src/lib/report-class-filter.ts.
  ['Player Reports: filter by class, and who still needs a report', `${D}/reviews/page.tsx`, ['<ReportClassFilter', 'playersInClass(', 'reportCoverage(', 'report-class-coverage', 'report-class-missing']],
  // The academy is told whether the parent was emailed a report and whether they opened it (13 Oct 2026). See src/lib/report-status.ts.
  ['Player Reports: each report says emailed / seen, with a send button', `${D}/reviews/PlayerFirstReports.tsx`, ['<ReportStatusLine review={latest}', 'reportStatus(', '<ReportResendButton']],
  ['Player Reports: the status line and its send button', `${D}/reviews/ReportResendButton.tsx`, ['report-status-sent', 'report-status-seen', 'report-resend', 'json.emailed']],
  ['Player Reports: the coach is told whether the email went', `${D}/reviews/ReviewForm.tsx`, ['savedReportMessage(childName, { emailed: res.ok && !!j.emailed']],
  ['Player Reports: the email route reports the truth and can re-send a saved report', `${A}/api/email/progress-report/route.ts`, ['body.reviewId', "success: true, emailed })", "'No parent email', emailed: false"]],
  ['Player Reports: the list is given the parent and both times', `${D}/reviews/page.tsx`, ['parent:profiles!players_parent_id_fkey(full_name, email)']],
  ['Player Reports: the class dropdown', `${D}/reviews/ReportClassFilter.tsx`, ['report-class-select', 'All classes', "next.set('class', id)"]],
  // After a trial: one joining link, sent in one tap, that opens sign-up filled in (13 Oct 2026). See src/lib/trial-join.ts.
  ['Trials: the academy sends a joining link in one tap', `${D}/trials/TrialJoinActions.tsx`, ['trial-send-join-link', "'send-join-link'", 'trial-date-picker', 'type="date"', 'trial-not-joining']],
  ['Trials: an attended trial offers the joining link, and Copy link copies it', `${D}/trials/TrialManager.tsx`, ['<TrialJoinActions', 'trialJoinPath(academySlug, trial.id)', "t.status === 'attended' && !t.converted && ("]],
  ['Trials: the page shows when the link was sent', `${D}/trials/page.tsx`, ['TRIAL_JOIN_SENT_ACTION', 'joinLinkSentAt']],
  ['Trials: the joining link ties the payment to the trial and opens sign-up', `${A}/book/[slug]/join/[trialId]/route.ts`, ['trial_signup_attributions', 'trialSignupPath(', 'to(fallback)']],
  ['Trials: sending the link emails the parent and is written down', `${A}/api/admin/trials/[id]/send-join-link/route.ts`, ['trialJoinLinkEmail(', 'TRIAL_JOIN_SENT_ACTION', 'joinLinkProblem(', 'conversion_offer_sent: true']],
  ['Trials: sign-up fills in a trial family\'s details', `${A}/auth/signup/page.tsx`, ["searchParams.get('tj')", '/api/trials/join-details', 'signup-from-trial']],
  ['Trials: the pre-fill gives nothing once a family has joined', `${A}/api/trials/join-details/route.ts`, ['t.converted', 'splitChildName(']],
  ['Trials: the day-1 follow-up email uses the joining link', `${A}/api/cron/trial-followup/route.ts`, ['trialJoinPath(org.slug, trial.id)']],
  ['Trials: the day-3 offer email uses the joining link', `${A}/api/cron/trial-conversion/route.ts`, ['trialJoinPath(org.slug, trial.id)']],
  ['Trials: the day-1 follow-up never goes to a family who has already joined', `${A}/api/cron/trial-followup/route.ts`, ["import { trialFamilyHasJoined } from '@/lib/trial-joined'", 'await trialFamilyHasJoined(supabase, trial)', ".not('converted', 'is', true)"]],
  ['Trials: the day-3 offer never goes to a family who has already joined', `${A}/api/cron/trial-conversion/route.ts`, ["import { trialFamilyHasJoined } from '@/lib/trial-joined'", 'await trialFamilyHasJoined(supabase, trial)', ".not('converted', 'is', true)"]],
  ['Classes: filter by day, age group, venue and coach', `${D}/groups/page.tsx`, ['<ClassFilters', 'matchesClassFilters(', 'classFilterOptions(']],
  ['Classes: the filter row', `${D}/groups/ClassFilters.tsx`, ['class-filter-${key}', 'class-filters-clear', 'Any age group']],
  ['Terms: calm page', `${D}/terms/TermManager.tsx`, ['terms-headline', 'term-card']],
  ['Enrol: offers the payment link straight after', `${D}/enrolments/EnrolmentForm.tsx`, ['enrol-done', '<RequestPaymentButton']],
  ['Camps: card layout', `${D}/camps/page.tsx`, ['camp-card', 'camps-headline']],
  ['Camps: day register is a day picker and one list', `${D}/camps/[campId]/RosterClient.tsx`, ['camp-perday-register', 'camp-perday-tab', 'function PerDayRegister(']],
  ['Camps: tap a name on the day register for the child\'s details', `${D}/camps/[campId]/RosterClient.tsx`, ['camp-perday-name', 'camp-perday-details', 'tel:']],
  ['Camps: sort by name or age and show one age, on the bookings table and the day register', `${D}/camps/[campId]/RosterClient.tsx`, ['<SortBar', 'camp-roster-sort', 'camp-perday-sort', 'sortRoster(', 'onlyAge(']],
  ['Registers: the shared sort and age control', 'src/components/SortBar.tsx', ['export default function SortBar(', 'All ages']],
  ['Camps: the sort rule', 'src/lib/roster-sort.ts', ['export function sortRoster', 'export function agesPresent']],
  ['Camps: tick a child in on the day register', `${D}/camps/[campId]/RosterClient.tsx`, ['camp-perday-tick', '/check-in']],
  ['Camps: a tick is saved', `${A}/api/admin/camps/[campId]/check-in/route.ts`, ['CHECKED_IN_ACTION', "['admin', 'coach']"]],
  ['Camps: ticks are read back on the camp page', `${D}/camps/[campId]/page.tsx`, ['checkedInNow(']],
  ['Camps: a whole-week camp has the same tick-in register, kept by date', `${D}/camps/[campId]/page.tsx`, ['datesBetween(', 'dateDayId(', 'perDayGroups={perDayGroups}']],
  ['Camps: the tick route accepts a date for a whole-week camp', `${A}/api/admin/camps/[campId]/check-in/route.ts`, ['byDate', 'datesBetween(']],
  ['Booking page: tidy layout', `${A}/book/[slug]/TidyClassList.tsx`, ['tidy-class-list']],
  ['Booking page: tidy layout is switched on by the shared rule', `${A}/book/[slug]/page.tsx`, ['isTidyBookingOrg(']],
  // A link that shows one programme only, for ads (13 Oct 2026). See src/lib/programme-filter.ts.
  ['Booking page: a link for one programme only (?programme=)', `${A}/book/[slug]/page.tsx`, ['classesForProgramme(allSortedGroups, sp.programme)', 'data-testid="programme-only"', 'See all our classes']],

  // ── request payment offers the class's plans
  ['Request payment: plan-matching rule', 'src/lib/plans-for-class.ts', ['export function plansForClasses']],
  ['Request payment: Enrolments list narrows the plans', `${D}/enrolments/page.tsx`, ['plansForClasses(', 'chaseFor(']],
  ['Request payment: the Enrol step narrows the plans', `${D}/enrolments/EnrolmentForm.tsx`, ['plansForClasses(']],
  ['Request payment: the player page narrows the plans', `${D}/players/[id]/page.tsx`, ['plansForClasses(', 'morePlans=']],
  ['Request payment: Show all plans', `${D}/players/[id]/RequestPaymentButton.tsx`, ['morePlans', 'show-all-plans']],

  // ── parents signing up
  ['Sign-up: refusals are recorded', `${A}/api/stripe/subscribe/route.ts`, ['recordSignupRefusal(', "'existing_membership'", "'start_date_not_a_class_day'", "'checkout_error'"]],
  ['Sign-up: refusal record', 'src/lib/signup-refusals.ts', ["action: 'signup.refused'"]],
  ['Sign-up: the two-class refusal says what to do next', `${A}/api/stripe/subscribe/route.ts`, ['already has a membership here', 'please contact the academy']],
  ['Sign-up: sibling discount counts a child who signed up this month', `${A}/api/stripe/subscribe/route.ts`, ['SIBLING_QUALIFYING_STATUSES']],
  ['Sign-up: sibling rule', 'src/lib/billing/sibling.ts', ["'trialing'", "'active'"]],

  // ── parents: My Children (Oct 2026)
  ['My Children: a card per child with age, membership, classes and details for the coach', `${D}/children/page.tsx`, ['data-testid="child-card"', 'data-testid="child-membership"', 'data-testid="child-stats"', 'data-testid="child-next"', 'data-testid="child-missing"', 'ageOn(', 'nextClassDate(', "'en-GB'"]],
  ['My Children: add and edit are still there', `${D}/children/page.tsx`, ['<AddChildForm', '<ChildEditor', '<PhotoUpload']],

  // ── the child's profile (Oct 2026): same card language as My Children
  ['Profile: header with membership, stats and four matching actions', `${D}/players/[id]/page.tsx`, ['data-testid="player-header"', 'data-testid="player-header-stats"', 'data-testid="player-header-actions"', 'data-testid="photo-consent-badge"', '<PlayerLevelEditor', '/passport', '/highlights', '/report/print']],
  ['Profile: the timeline uses line icons', 'src/components/PlayerTimeline.tsx', ['TIMELINE_ICON', 'data-testid="timeline-icon"']],

  // ── the class register (Oct 2026): one list to run a session from
  ['Class register: on the class page', `${D}/groups/[id]/page.tsx`, ['<ClassRegister', 'membershipPill(', 'latestClassDate(']],
  ['Class register: mark here or away, age, flags, details, sort, export', `${D}/groups/[id]/ClassRegister.tsx`, ['data-testid="register-mark"', 'data-testid="register-details"', 'data-testid="register-age"', '<SortBar', 'register-all-here', 'register-export', "onConflict: 'player_id,group_id,session_date'", 'tel:']],
  ['Class register: move and remove are still reachable', `${D}/groups/[id]/ClassRegister.tsx`, ['<ClassRosterRow menuOnly']],
  ['Class register: the rules', 'src/lib/class-register.ts', ['export function nextMark', 'export function ageOn', 'export function latestClassDate']],

  // ── a camp booking must give a date of birth, a phone number and a medical answer (12 Oct 2026)
  ['Camp booking: the rule', 'src/lib/camp-booking-details.ts', ['export function campDetailsProblem', 'NOTHING_TO_REPORT', 'export function validChildDob']],
  ['Camp booking: whole-camp form asks for them', `${A}/book/[slug]/camps/[campId]/CampBookingForm.tsx`, ['campDetailsProblem(', 'data-testid="camp-dob"', 'data-testid="camp-phone"', 'data-testid="camp-medical-none"']],
  ['Camp booking: by-the-day form asks for them', `${A}/book/[slug]/camps/[campId]/CampFlexibleDayPicker.tsx`, ['campDetailsProblem(', 'data-testid="camp-dob"', 'data-testid="camp-phone"', 'data-testid="camp-medical-none"']],
  ['Camp booking: the whole-camp route refuses a booking without them', `${A}/api/stripe/camp-checkout/route.ts`, ['campDetailsProblem(', "'camp_details_missing'"]],
  ['Camp booking: the by-the-day route refuses a booking without them', `${A}/api/stripe/flexible-camp-checkout/route.ts`, ['campDetailsProblem(', "'camp_details_missing'"]],

  // ── released 12 Oct 2026
  // 24 Nov 2026, John: "theres no login". The top bar of theplayerportal.net shows Log in on every screen size (the menu hides on phones).
  ['Homepage: Log in in the top bar', 'public/home/index.html', ['<a class="login" href="/auth/signin">Log in</a>']],
  ['Dashboard: the calm academy home', 'src/components/CommandCentre.tsx', ['data-testid="calm-dashboard"', 'data-testid="dash-todo"', 'data-testid="dash-figures"']],
  ['Request payment: the academy must choose when the parent starts paying', `${D}/players/[id]/RequestPaymentButton.tsx`, ["useState<'today' | 'next_month' | null>(null)", 'Choose when they start paying.', '!firstBilling']],
  ['1-2-1 timetable: the phone agenda', `${D}/one-to-one/timetable/page.tsx`, ['data-testid="timetable-agenda"', 'timetable-block-time', 'timetable-roll']],

  // ── trials (Oct 2026: paid trials told nobody for four months)
  ['Trials: on a phone each trial is a card with its class, date, phone and every button', `${D}/trials/TrialManager.tsx`, ['data-testid="trial-cards"', 'data-testid="trial-card-actions"', 'rowActions(t, true)', 'trial-next-step', 'md:hidden', 'tel:']],
  ['Trials: a paid trial shows as paid', `${D}/trials/TrialManager.tsx`, ['data-testid="trial-paid"', 'paidTrialPence(']],
  ['Trials: the parent of a paid trial gets a confirmation', 'src/lib/email-templates.ts', ['export function paidTrialConfirmationEmail']],
  ['Trials: one booking per child, class and date', `${A}/api/trial-bookings/paid/route.ts`, ['sameTrial(', "'trial_already_booked'"]],

  // ── a membership is always for a class (John, 8 Oct 2026)
  ['Class required: the rule', 'src/lib/class-for-payment.ts', ['export function classForPayment', 'export function classesForPlan', 'CLASS_REQUIRED_MESSAGE']],
  ['Class required: the payment route refuses a payment with no class', `${A}/api/stripe/subscribe/route.ts`, ['classForPayment(', "'class_required'", 'CLASS_REQUIRED_MESSAGE', '!alreadyInClass']],
  ['Class required: the Membership page asks which class', `${D}/payments/AvailableUpgrades.tsx`, ['classesForPlan(', 'upgrade-class-select', 'classId={chosen?.id}', 'upgrade-today']],
  ['Class required: the Subscribe button sends the class', `${D}/payments/SubscribeButton.tsx`, ['billingOption, classId, promoCode']],
  ['Class required: the Membership page is given the classes', `${D}/payments/page.tsx`, ['classes={joinableClasses}']],
  ['Class required: the sign-up page asks which class', `${A}/auth/signup/page.tsx`, ['classesForPlan(', 'signup-class-select', 'classId: classForThisPayment']],
  ['How-to videos: linked on the sign-up page', `${A}/auth/signup/page.tsx`, ['how-to-videos-link', '/help/parents']],
  ['How-to videos: linked on the class page', `${A}/book/[slug]/class/[groupId]/page.tsx`, ['how-to-videos-link', '/help/parents']],
  ['How-to videos: linked on the parent home', 'src/components/parent/ParentHub.tsx', ['how-to-videos-link', '/help/parents']],
  // Parent home in the premium look, 14 Oct 2026. Greeted without a name (accounts are often "X Family"). See src/lib/parent-greeting.ts.
  ['Parent home: greeting with no surname, and a line about today', 'src/components/parent/ParentHub.tsx', ['greetingFor()', 'todayLine(nextSession)', 'parent-greeting', 'parent-next-session', '{props.welcomePack}', 'MembershipOverview activeSubs={activeSubs}']],
  ['Parent home: the welcome pack sits inside the home page', `${D}/page.tsx`, ['welcomePack={<WelcomePackCard userId={userId} />}']],
  ['How-to videos: the page itself', `${A}/help/parents/page.tsx`, ['<video']],
  ['How-to videos for academies: the page', `${A}/help/academies/page.tsx`, ['<video', 'academy-who-has-paid', 'academy-one-to-ones', 'academy-camps', 'academy-class-and-plan', 'academy-first-ten-minutes', 'academy-refund', 'academy-who-owes', 'academy-class-start-date', 'academy-class-prices', 'academy-camp-owed', 'academy-one-to-one-setup', 'academy-one-to-one-month', 'academy-one-to-one-first', 'academy-one-to-one-stop', 'academy-one-to-one-change', 'academy-one-to-one-credit', 'academy-one-to-one-pause', 'academy-one-to-one-coaches', 'academy-class-signups', 'academy-discounts']],
  ['How-to videos for academies: in the academy menu', 'src/components/Navigation.tsx', ["href: '/help/academies'", "href: '/help/parents'"]],

  // ── camp waiting list
  ['Camp waiting list: a full camp offers it', `${A}/book/[slug]/camps/[campId]/CampBookingForm.tsx`, ['<CampWaitlistForm']],
  ['Camp waiting list: the join form', `${A}/book/[slug]/camps/[campId]/CampWaitlistForm.tsx`, ['camp-waitlist-form', 'camp-waitlist-join', '/api/camps/waitlist']],
  ['Camp waiting list: public join route', `${A}/api/camps/waitlist/route.ts`, ['CAMP_WAITLIST_SOURCE', 'parseWaitlistInput(']],
  ['Camp waiting list: the academy list', `${D}/camps/[campId]/page.tsx`, ['<CampWaitingList']],
  ['Camp waiting list: Invite to book', `${D}/camps/[campId]/CampWaitingList.tsx`, ['Invite to book', 'waitlist-invite']],
  ['Camp waiting list: invite route', `${A}/api/admin/camps/[campId]/waitlist-invite/route.ts`, ['sendEmail(']],
  ['Camp waiting list: count on the camp card', `${D}/camps/page.tsx`, ['camp-waiting-count']],
  ['Camp waiting list: shown on Leads', `${D}/leads/LeadsPipeline.tsx`, ['camp_waitlist']],

  // ── ASCEND dashboard link (2 Nov 2026): trials, joins and monthly numbers for the member's own academy only
  ['ASCEND link: the feed answers only the academy owner, with a shared secret', `${A}/api/ascend/academy-feed/route.ts`, ['timingSafeEqual(', 'owners.has(owner)', 'matchFamilies(', 'moneyMonths(']],
  ['Paid another way: bank/cash for an unconfirmed invite marks the months paid and moves the first card charge (Cammy, 5 Nov 2026)', 'src/lib/never-confirmed.ts', ['export async function markPaidAnotherWay(', 'paid another way (', 'migration_billing_starts_at: billingFrom']],
  ['Paid another way: the button sits next to every invite/owed chase button', 'src/app/dashboard/players/[id]/ChaseMembershipButton.tsx', ["(kind === 'owed' || kind === 'invite') && <PaidAnotherWayButton"]],
  ['Register red box: an invite prepaid to a later month is not outstanding', 'src/lib/class-outstanding.ts', ['const prepaid = ', '!prepaid(s)']],
  ['Open my account after confirming an invite: no email needed (WhatsApp families, 5 Nov 2026)', 'src/app/confirm-subscription/[token]/success/page.tsx', ['<OpenAccountButton token={token}']],
  ['Open my account: only within a day, never-signed-in, once', 'src/app/api/invite/open-account/route.ts', ['WINDOW_MS', 'last_sign_in_at', "const USED = 'invite.open_account'"]],
  ['Exports: players and enrolments carry the class day, time and venue', 'src/app/api/export/[type]/route.ts', ["'Class', 'Day', 'Time', 'Venue'"]],
  ['ASCEND link: families are matched by hash, never listed', 'src/lib/ascend-feed.ts', ['export function contactHashes(', "sha('e:' + e)", "sha('p:' + d.slice(-9))", 'if (!asked.has(h)) continue']],
  // ── Chase buttons (2 Nov 2026, John: "build the buttons why are they not there?"): the academy can always chase
  //    an unconfirmed invite (Resend invite) or a failed card (Send payment link) on the child page, the register and Enrolments.
  ['Chase: child page shows Resend invite / Send payment link', `${A}/dashboard/players/[id]/page.tsx`, ['<ChaseMembershipButton playerId={id} kind={kind} />', 'chaseKind(']],
  ['Chase: class register shows the button', `${A}/dashboard/groups/[id]/ClassRegister.tsx`, ['<ChaseMembershipButton playerId={c.playerId} kind={c.chase} compact />']],
  ['Chase: class register works out what to chase', `${A}/dashboard/groups/[id]/page.tsx`, ["chase: role === 'admin' ? chaseKind("]],
  ['Chase: Enrolments not-paying list sends a link for a failed card', `${A}/dashboard/enrolments/page.tsx`, ['<ChaseMembershipButton playerId={e.player_id} kind="card" compact />']],
  ['Chase: a failed membership has a pay link that never runs out', 'src/lib/membership-pay-link.ts', ["status: 'open'", 'hosted_invoice_url', "save_default_payment_method: 'on_subscription'", '/pay/membership/']],
  ['1-2-1 Send pay link emails today\'s amount', `${A}/api/one-to-one/admin/route.ts`, ['// The email says today\'s amount', 'await refreshFamilyBills(admin, orgId, owner.parent_id']],
  // ── 2 Nov 2026 (John: "build"): the three missing academy buttons
  ['Never confirmed: months owed worked out (this month excluded)', 'src/lib/never-confirmed.ts', ['export function backMonths(', 'ym(d) < thisMonth', "like('notes', 'back-months:%')", 'Pay ${gbp} now', 'Set up monthly payment']],
  ['Never confirmed: child page red box + button', `${A}/dashboard/players/[id]/page.tsx`, ['data-testid="never-confirmed"', 'kind="owed"']],
  // Remove from class on an invited, never-confirmed child withdraws the invite and keeps what's owed (John, 3 Nov 2026).
  ['Never confirmed: Remove keeps the bill and withdraws the invite', 'src/lib/never-confirmed.ts', ['export async function removeInvitedChild(', "update({ status: 'canceled'", "eq('status', 'pending_migration').is('invite_confirmed_at', null)", 'emailBackMonthsBill(bill, false)']],
  ['Never confirmed: Remove pop-up says invite withdrawn + still owed', `${D}/groups/[id]/ClassRosterRow.tsx`, ['roster-remove-invite-note', 'roster-remove-still-owed', 'roster-remove-send-bill', '/remove-invited`']],
  ['Never confirmed: register passes the invite to Remove', `${D}/groups/[id]/ClassRegister.tsx`, ["invitePending={canCancelMembership && c.chase === 'invite'}"]],
  ['Never confirmed: withdrawn invite link says so + pay link', `${A}/confirm-subscription/[token]/page.tsx`, ['data-testid="invite-withdrawn"', 'openBackMonthsBill(']],
  ['Never confirmed: register box shows the same figure as the button', `${A}/dashboard/groups/[id]/page.tsx`, ['outstanding: owedByPlayer.get(p.id) ?']],
  ['Never confirmed: daily academy email uses the same figure', 'src/lib/not-paying-alert.ts', ['loadNeverConfirmed(', 'back.amount']],
  ['Never confirmed: register + Enrolments button', `${A}/dashboard/enrolments/page.tsx`, ['kind="owed" amount={owedByPlayer.get(e.player_id)!.amount}']],
  ['Never confirmed: register button', `${A}/dashboard/groups/[id]/ClassRegister.tsx`, ['kind="owed" amount={c.owedAmount}']],
  ['Send login link: child page and parent page', `${A}/dashboard/players/[id]/page.tsx`, ['<SendLoginLinkButton parentId=']],
  ['Send login link: parent page', `${A}/dashboard/parents/[id]/page.tsx`, ['<SendLoginLinkButton parentId=']],
  ['Send login link: route uses the any-device link', `${A}/api/admin/parents/[parentId]/login-link/route.ts`, ["sendAuthLink(email, 'signin'", "parent.organisation_id !== orgId"]],
  ['Walked away before paying: academy told', `${A}/api/stripe/webhooks/route.ts`, ["type: 'checkout_walked_away'", "md.type === 'paid_trial' || (!!md.supabase_plan_id"]],
  ['Walked away before paying: Send link to finish booking', `${A}/dashboard/leads/LeadsPipeline.tsx`, ["lead.source === 'abandoned_checkout' && lead.email && <FinishBookingButton", '/finish-link']],
  // ── WhatsApp it + emails not reaching (2 Nov 2026, John: "if an email doesn't work … is there another way?")
  ['WhatsApp it: one endpoint builds every family link', `${A}/api/admin/whatsapp-link/route.ts`, ["kind === 'invite'", "kind === 'card'", "kind === 'charge'", "kind === 'setup'", "kind === 'camp'", 'buildWhatsappUrl(phone, text)']],
  ['WhatsApp it: next to every class chase button', `${A}/dashboard/players/[id]/ChaseMembershipButton.tsx`, ['<WhatsAppItButton kind={kind} id={playerId}']],
  ['WhatsApp it: 1-2-1 Needs you', `${A}/dashboard/one-to-one/page.tsx`, ['<WhatsAppItButton kind="charge"', '<WhatsAppItButton kind="setup"', 'emailsNotReaching(']],
  ['WhatsApp it: 1-2-1 regulars', `${A}/dashboard/one-to-one/regulars/page.tsx`, ['<WhatsAppItButton kind="setup"']],
  ['WhatsApp it: camps', `${A}/dashboard/camps/[campId]/RosterClient.tsx`, ['<WhatsAppItButton kind="camp"']],
  ['Emails not reaching: hourly check of what Resend did', 'src/lib/email-not-reaching.ts', ["const BAD = ['bounced', 'complained', 'suppressed', 'failed']", 'DELIVERED_AGAIN', 'export async function emailsNotReaching(']],
  ['Emails not reaching: shown on the child page, parent page and register', `${A}/dashboard/players/[id]/page.tsx`, ['data-testid="email-not-reaching"']],
  ['Emails not reaching: parent page', `${A}/dashboard/parents/[id]/page.tsx`, ['data-testid="email-not-reaching"']],
  // ── New academies confirm their email (2 Nov 2026, John: fake "A" academies from a made-up address)
  ['Academy email check: signup marks the owner pending and emails the button', `${A}/api/onboard/signup/route.ts`, ['app_metadata: { academy_email_check: PENDING, academy_approval: APPROVAL_PENDING }', 'sendEmailCheck(email']],
  ['Academy email check: booking page private until confirmed', `${A}/api/onboard/route.ts`, ['is_published: false,']],
  ['Academy email check: dashboard shows "check your inbox" until confirmed', `${A}/dashboard/layout.tsx`, ["role === 'admin' && !profile?.is_super_admin && emailCheckPending(user)", '<ConfirmAcademyEmailLock']],
  ['Academy email check: confirm publishes the academy', 'src/lib/academy-email-check.ts', ["update({ is_published: true })", 'academy_email_check: CONFIRMED']],
  ['Academy email check: link opens a button page, only the press confirms', `${A}/onboard/confirm-email/page.tsx`, ['data-testid="confirm-academy-email"', "method: 'POST'"]],
  ['Emails not reaching: register', `${A}/dashboard/groups/[id]/ClassRegister.tsx`, ["'Emails not reaching them: WhatsApp'"]],
  ['Chase: the pay link page', `${A}/pay/membership/[id]/page.tsx`, ['openMembershipBill(', '/api/memberships/${id}/pay']],

  // ── 1-2-1s
  // An unpaid bill follows the dates the moment they change (2 Nov 2026: £160 shown for a £120 month).
  ['1-2-1s: an unpaid bill is re-worked when a date comes off or a credit is added', 'src/lib/one-to-one/money.ts', ['export async function refreshFamilyBills(', 'await refreshFamilyBills(admin, s.organisation_id, parentId)', 'await refreshFamilyBills(admin, orgId, s.parent_id)']],
  ['1-2-1s: the month email and the changes list re-work the bill first', 'src/lib/one-to-one/family-month-send.ts', ['await refreshFamilyBills(admin, orgId, parentId)\n  const months', 'await refreshFamilyBills(admin, orgId, parentId)\n  const m = ']],
  ['1-2-1s: credits and moves re-work the bill', `${A}/api/one-to-one/admin/route.ts`, ['await refreshFamilyBills(admin, orgId, parentId)', "else await refreshFamilyBills(admin, orgId, s.parent_id as string | null)"]],
  ['1-2-1s: home says who has not paid a set-up link', `${O}/page.tsx`, ['notSetUp', 'Not paid yet']],
  ['1-2-1s: Needs you grouped by type', `${O}/page.tsx`, ['needs-you-groups', 'KIND_ORDER']],
  ['1-2-1s: a refusal names the coach and the keepers', 'src/lib/one-to-one/seats.ts', ['export function seatClashMessage']],
  ['1-2-1s: the admin route uses the named refusal', `${A}/api/one-to-one/admin/route.ts`, ['clashMessage(']],
  ['1-2-1s: refusals show in the red Not saved box', `${O}/ui.tsx`, ['data-testid="action-error"', 'Not saved']],
  ['1-2-1s: second keeper box', `${O}/regulars/SlotTypeFields.tsx`, ['secondPlayerId', 'twoToOnePence']],
  ['1-2-1s: the add form uses the second keeper box', `${O}/regulars/page.tsx`, ['<SlotTypeFields', 'Choose a coach']],
  ['1-2-1s: the admin route saves a pair in one go', `${A}/api/one-to-one/admin/route.ts`, ['secondPlayerId']],
  ['1-2-1s: alternating fortnightly slots', 'src/lib/one-to-one/seats.ts', ['export function sameWeeks', 'export function onSameWeeks']],
  ['1-2-1s: the admin route checks the weeks', `${A}/api/one-to-one/admin/route.ts`, ['onSameWeeks(']],
  // ── A trial booked from the class dropdown always asks for a date (Jamie's ads, 15 Oct 2026)
  ['Trials: picking a class from the dropdown shows Pick your date', `${A}/book/[slug]/trial/quick/TrialForm.tsx`, ['data-testid="trial-date-after-class"', "setSessionDate(''); setSecondDate('') }}", "Please pick a date for the trial."]],
  // ── 1-2-1 audit fixes (15 Oct 2026)
  ['1-2-1s: regulars not yet rolled are never sold to the public', 'src/lib/one-to-one/db.ts', ['const notYetRolled', '...notYetRolled']],
  ['1-2-1s: blocks and resolved flags still take the coach out', 'src/lib/one-to-one/availability.ts', ['Blocks and flags ALWAYS take the coach out']],
  ['1-2-1s: the hold outlives the payment page', `${A}/api/one-to-one/public/route.ts`, ['hold_expires_at: new Date(Date.now() + 31 * 60_000)']],
  ['1-2-1s: paid with no session is refunded at once', `${A}/api/stripe/one-to-one-webhooks/route.ts`, ['Never keep\n          // money for nothing']],
  ['1-2-1s: moved sessions are billed', 'src/lib/one-to-one/money.ts', ["const BILLED_SOURCES = ['regular', 'admin']"]],
  ['1-2-1s: pause credits paid dates, resume brings dates back', 'src/lib/one-to-one/money.ts', ['export async function takeOffSlotSessions', 'export async function resumeSlotSessions']],
  ['1-2-1s: a set-up link never reopens a paid month, one link per month', 'src/lib/one-to-one/money.ts', ['async function prepareSetupCharge', 'await expireIfOpen(existing.stripe_checkout_session_id']],
  ['1-2-1s: cash families can be set up', `${D}/one-to-one/page.tsx`, ["action: 'slot.cash_setup'"]],
  ['1-2-1s: a cancelled guest booking is refunded', 'src/lib/one-to-one/money.ts', ['} else if (wasCharged && !s.parent_id && s.stripe_payment_intent_id']],
  // ── 1-2-1 money owed from a late cancellation is billed once (live JSL test, 15 Oct 2026)
  ['1-2-1s: owed money goes on the bill without negative credit', 'src/lib/one-to-one/ledger.ts', ['export function chargeRow', 'export function owedOnCharge', 'Math.max(0, b.creditAppliedPence)']],
  ['1-2-1s: both charge paths write the row through chargeRow, and paying clears what was owed', 'src/lib/one-to-one/money.ts', ['...chargeRow(b),\n    status: \'pending\'', '...chargeRow(b),\n    breakdown:', 'const owed = owedOnCharge(charge)']],
  // ── Analytics counts paid 1-2-1s (No.1 GK, 15 Oct 2026)
  ['Analytics: revenue includes paid 1-2-1s', `${D}/analytics/page.tsx`, ["from('coaching_charges')", 'oneToOneByMonth(', 'from 1-2-1s']],
  ['Analytics: the 1-2-1 revenue rule', 'src/lib/analytics-revenue.ts', ["export const PAID_ONE_TO_ONE = ['paid_online', 'paid_cash']", 'export function oneToOneByMonth']],
  // ── Reminders: never "see you tomorrow" for a class between its blocks (G&G, 14 Oct 2026)
  ['Session reminders: skip classes outside their block dates', `${A}/api/cron/session-reminders/route.ts`, ['term:terms(start_date, end_date)', 'classRunsOn(tomorrowDate', 'ukDateFromNow(1)']],
  ['Session reminders: the block-date rule', 'src/lib/term-window.ts', ['export function classRunsOn', 'export function ukDateFromNow']],
  // ── Refunds made easy (John, 15 Oct 2026: "is it easier to send a refund?")
  ['Refunds: every paid card payment is refundable', 'src/lib/refund-kind.ts', ["startsWith('cs_') || stripeSessionId.startsWith('in_')", "return 'one_off'", "d.startsWith('Sessions this month')"]],
  ['Refunds: one-window refund button', `${D}/payments/invoice/[id]/RefundButton.tsx`, ['data-testid="refund-confirm"', 'Cancel this membership too', 'compact']],
  ['Refunds: button on every payment row', `${D}/payments/page.tsx`, ['canRefund(p) && (', '<RefundButton\n                                  compact']],
  ['Refunds: button on the family payment history', `${D}/parents/[id]/page.tsx`, ['canRefund(pay) && (', "rpc('get_my_role')"]],
  ['Refunds: receipt button is admins only', `${D}/payments/invoice/[id]/page.tsx`, ["profile.role === 'admin' && sameOrg && canRefund(payment)"]],
  ['Refunds: route takes every card payment and emails the parent', `${A}/api/admin/payments/[id]/refund/route.ts`, ['hasRefundableStripeId(payment.stripe_session_id', 'refundedEmail({']],
  ['Refunds: Stripe refunds synced for every kind', `${A}/api/stripe/webhooks/route.ts`, ["refundKind(payment.description as string | null) === 'camp'"]],
  ['Payments: search a parent or child', `${D}/payments/page.tsx`, ['data-testid="payments-search"', 'const searching = q.length >= 2']],
  // ── A regular's new price is emailed to the family when saved (John, 15 Oct 2026)
  ['1-2-1s: price change emails the family', 'src/lib/one-to-one/price-change.ts', ['export async function emailPriceChange', 'sendPriceChanged({', ".eq('charge_state', 'unpaid')", 'dates: (dates ?? []).map(']],
  ['1-2-1s: saving a new price sends it', `${A}/api/one-to-one/admin/route.ts`, ["price !== cur.price_pence && (cur.status === 'active' || cur.status === 'paused')", 'emailPriceChange(admin, orgId']],
  ['1-2-1s: the form shows "emailed to"', `${O}/ui.tsx`, ['data-testid="action-notice"', 'r.notice']],
  ['Camps: resend confirmation only for paid bookings', `${D}/camps/[campId]/RosterClient.tsx`, ["b.payment_status !== 'paid' || !b.parent_email", 'setResendError(']],
  // ── Unpaid camp bookings never look paid (WLFA, 15 Oct 2026 — John: "make sure it never goes away")
  ['Camps: the unpaid display rule', 'src/lib/camp-payment-display.ts', ["if (status !== 'pending') return null", '`£${pounds.toFixed(2)} outstanding`', "return status === 'paid' ? Number(amount || 0) : 0"]],
  ['Camps: the unpaid display rule is tested', 'src/lib/camp-payment-display.test.ts', ["expect(outstanding('pending', 80)).toBe('£80.00 outstanding')", "expect(paidAmount('pending', 80)).toBe(0)"]],
  ['Camps: red outstanding box on the register', `${D}/camps/[campId]/RosterClient.tsx`, ['data-testid="camp-roster-outstanding"', 'data-testid="camp-perday-outstanding"', 'paidAmount(b.payment_status, b.amount_paid) > 0 ?']],
  ['Camps: printed register shows the outstanding box', `${D}/camps/[campId]/print/page.tsx`, ['data-testid="print-outstanding"', 'booking_mode, amount_paid']],
  ['Camps: unpaid booking stays on (red) and the academy is told', `${A}/api/stripe/webhooks/route.ts`, ["type: 'camp_unpaid'", "They're on the register in red", "if (session.metadata.sent_by === 'academy_payment_link') return"]],
  ['Camps: the academy\'s payment link never runs out', 'src/lib/camp-payment-link.ts', ['export async function checkCampLink', 'export async function openCampCheckout', "sent_by: 'academy_payment_link'"]],
  ['Camps: payment link email opens the never-expiring pay page', `${A}/api/admin/camps/[campId]/bookings/[bookingId]/payment-link/route.ts`, ['/pay/camp/${booking.id}', 'checkCampLink(svc, bookingId)']],
  ['Camps: parent pay page and its checkout', `${A}/pay/camp/[bookingId]/page.tsx`, ['checkoutPath={`/api/camp-bookings/${b.id}/checkout`}']],
  ['Camps: pay page checkout route', `${A}/api/camp-bookings/[id]/checkout/route.ts`, ['openCampCheckout(svc, c, origin)']],
  ['Camps: the rule is written down', 'BILLING_RULES.md', ["There's no way that people can book camps and not pay. The academy has to be told that they are not paying.", 'Never assume a rule']],
  // ── Class registers: red "£X outstanding" box next to the child (John, 15 Oct 2026, "like ClassForKids")
  ['Classes: the outstanding rule', 'src/lib/class-outstanding.ts', ["const OWING_PAYMENT = ['unpaid', 'partial', 'overdue']", "const FAILED_SUB = ['past_due', 'unpaid', 'incomplete', 'pending_migration']", "return 'No membership'", 'export async function loadClassOutstanding']],
  ['Classes: the outstanding rule is tested', 'src/lib/class-outstanding.test.ts', ["toBe('£36.00 outstanding')", "toBe('No membership')"]],
  ['Classes: red box on the class page register', `${D}/groups/[id]/ClassRegister.tsx`, ['data-testid="register-outstanding"']],
  ['Classes: class page loads what is outstanding', `${D}/groups/[id]/page.tsx`, ['loadClassOutstanding(', 'outstandingByPlayer.get(p.id) ?? null']],
  ['Classes: red box on the live register', `${D}/attendance/register/[groupId]/LiveRegisterClient.tsx`, ['data-testid="live-register-outstanding"']],
  ['Classes: live register loads what is outstanding', `${D}/attendance/register/[groupId]/page.tsx`, ['loadClassOutstanding(']],
  ['Classes: red box on the printed register', `${D}/attendance/register/[groupId]/blank/page.tsx`, ['data-testid="print-register-outstanding"', 'loadClassOutstanding(']],
  ['Classes: Remove from class can cancel a failing membership too', `${D}/groups/[id]/ClassRosterRow.tsx`, ['data-testid="roster-remove-cancel-membership"', "fetch('/api/stripe/cancel'", 'Cancel their membership too']],
  // ── A class whose term hasn't started starts on the term (CFCoaching, 17 Oct 2026)
  ['Sign-up: earliest start is the term start', 'src/lib/class-start.ts', ['export function earliestStart', 'export function termNotStarted']],
  ['Sign-up: earliest start is tested', 'src/lib/class-start.test.ts', ["toBe('2026-11-02')"]],
  ['Sign-up: a new term can be booked 60 days ahead, a running class 28', 'src/lib/class-start.ts', ['NEW_TERM_BOOK_AHEAD_DAYS = 60', 'BOOK_AHEAD_DAYS = 28', 'export function latestStartIso']],
  ['Sign-up: the server uses the same booking window', 'src/app/api/stripe/subscribe/route.ts', ['latestStartIso(']],
  ['Sign-up: the start picker uses the same booking window', 'src/components/billing/StartDatePicker.tsx', ['latestStartIso(']],
  ['Trials: dates start from the term start', 'src/lib/class-start.ts', ['export function trialDatesFrom']],
  ['Parent bookings: home broadband flagged proxy is let through (Fibrus, 13 Nov)', 'src/lib/ip-reputation.ts', ['export async function checkParentIp', 'v.hosting === true']],
  ['Parent bookings: trials use the parent IP check', 'src/app/api/trials/book/route.ts', ['checkParentIp(']],
  ['Parent bookings: enquiries use the parent IP check', 'src/app/api/leads/create/route.ts', ['checkParentIp(']],
  ['Academy sign-up keeps the strict IP check', 'src/app/api/onboard/route.ts', ['checkSignupIp(']],
  ['Parent IP check is tested', 'src/lib/ip-reputation.test.ts', ['Fibrus Networks LTD']],
  ['Sign-up: picker only offers dates from the term', 'src/components/billing/StartDatePicker.tsx', ['earliestStart(todayIso, termStartIso, classDayOfWeek)', 'generateSessionDates(startFromIso', 'data-testid="start-term-note"']],
  ['Sign-up: booking page passes the term', `${A}/book/[slug]/class/[groupId]/quick-book/page.tsx`, ['term:terms(start_date)', 'termStartIso=']],
  ['Sign-up: server moves an early start to the term', `${A}/api/stripe/subscribe/route.ts`, ['termNotStarted(todayIsoUtc, termStart)', "'class_term_not_open_yet'", 'activatesOnIso = first']],
  // ── Class prices visible, academies' own names (John, 17 Oct 2026)
  ['Classes: prices rule', 'src/lib/class-prices.ts', ['export function pricesForClass', 'p.active !== false']],
  ['Classes: prices rule tested', 'src/lib/class-prices.test.ts', ["a class with nothing on sale for it has no prices"]],
  ['Classes: class page shows its prices, red when none', `${D}/groups/[id]/page.tsx`, ['data-testid="class-prices"', 'data-testid="class-prices-none"', 'data-testid="class-prices-button"']],
  ['Classes: list flags a class with no price', `${D}/groups/GroupCard.tsx`, ['data-testid="class-card-no-price"']],
  ['Classes: price page has no ready-made templates, own names', `${D}/groups/[id]/plans/ClassPlanManager.tsx`, ['+ Add a price', 'Name parents see *']],
  // ── 1-2-1s Needs you: grouped, short rows, Show all, Resend all, bigger buttons (John, 17 Oct 2026)
  ['1-2-1s: Needs you grouped with short rows', `${O}/page.tsx`, ['testId="needs-unpaid"', "action: 'slot.setup_link_all'", 'Release the slot']],
  ['1-2-1s: Needs you shows the first few and Show all', `${O}/NeedsGroup.tsx`, ['data-testid="needs-show-all"', 'rows.slice(0, show)']],
  ['1-2-1s: Resend all links', `${A}/api/one-to-one/admin/route.ts`, ["case 'slot.setup_link_all'"]],
  ['1-2-1s: bigger buttons on a laptop', `${O}/ui.tsx`, ['lg:h-10 lg:px-4 lg:text-sm']],
  // ── Each family's month under Regulars, and the updated breakdown email (John, 18 Oct 2026)
  ['1-2-1s: family month uses the real bill calculation', 'src/lib/one-to-one/family-month.ts', ['chargeBreakdown(unpaid.map(', 'export function offReason', "you couldn't make it · not charged"]],
  ['1-2-1s: family month is tested', 'src/lib/one-to-one/family-month.test.ts', ["comes off the bill and says why"]],
  ['1-2-1s: one breakdown per family, due changes sent', 'src/lib/one-to-one/family-month-send.ts', ['export async function sendFamilyMonth', 'export async function breakdownsDue', 'export async function markBreakdownDue']],
  ['1-2-1s: breakdown email', 'src/lib/one-to-one/emails.ts', ['export async function sendMonthBreakdown', "sessions, updated`"]],
  ['1-2-1s: dates and changes under each regular', `${O}/regulars/page.tsx`, ['data-testid="family-month-panel"', "action: 'session.cant_make_it'", "action: 'family.send_month'", 'data-testid="family-month-unsent"']],
  ['1-2-1s: academy date actions', `${A}/api/one-to-one/admin/route.ts`, ["case 'session.cant_make_it'", "case 'family.send_month'", 'markBreakdownDue(admin, orgId']],
  ['1-2-1s: 6pm run sends any breakdown still due', `${A}/api/cron/one-to-one-breakdowns/route.ts`, ['breakdownsDue(admin)']],
  ['1-2-1s: the 6pm run is scheduled', 'vercel.json', ['"/api/cron/one-to-one-breakdowns"']],
  // ── Release A (18 Oct 2026): NA medical, credit history, change amount, coach emails, missing details, held dates
  ['Camps: "NA" and the like are not medical notes', 'src/lib/camp-booking-details.ts', ['const NOTHING = /^(n', '!NOTHING.test(t)']],
  ['1-2-1s: credit history and credit waiting', `${O}/regulars/page.tsx`, ['data-testid="credit-history"', 'data-testid="credit-waiting"', 'data-testid="family-month-setup"']],
  ['1-2-1s: held dates shown for a family not set up yet', 'src/lib/one-to-one/family-month.ts', ["tag: 'held · not set up yet'", 'setUpPence']],
  ['1-2-1s: held dates never counted in the month', `${O}/regulars/page.tsx`, ["const billed = fm.on.filter((l) => !l.tag?.startsWith('held'))", '{billed.length} session']],
  ['1-2-1s: held dates never in the month email', 'src/lib/one-to-one/family-month-send.ts', ["on: m.on.filter((l) => !l.tag?.startsWith('held'))"]],
  ['Camps: change amount on an unpaid booking, never £0', `${A}/api/admin/camps/[campId]/bookings/[bookingId]/amount/route.ts`, ['amount <= 0', "payment_status !== 'pending'", "action: 'camp_booking.amount_changed'"]],
  ['Camps: change amount on the register', `${D}/camps/[campId]/RosterClient.tsx`, ['data-testid="camp-roster-change-amount"', 'data-testid="camp-roster-age-missing"', 'data-testid="camp-ask-details"']],
  ['Camps: ask families for missing details', `${A}/api/admin/camps/[campId]/ask-details/route.ts`, ['missingDetails(svc, campId)', "action: 'camp.details_requested'"]],
  ['Camps: family link takes a missing date of birth', `${A}/api/camps/backup-contact/route.ts`, ['validChildDob(body.dob)']],
  ['1-2-1s: coaches emailed about their sessions', 'src/lib/one-to-one/coach-notify.ts', ['export async function coachNewRegular', 'export async function coachSessionChange']],
  ['Classes: a full class shows only the waiting list', 'src/app/book/[slug]/class/[groupId]/page.tsx', ['{showTrialCta && !isFull && (', '<div id="waitlist">', '{!isFull && <Link']],
  ['Classes: free-trial form checks places', 'src/app/book/[slug]/trial/quick/TrialForm.tsx', ["fetch('/api/trials/place-check'", 'disabled={d.full}']],
  ['Classes: full class trial links go to the waiting list', 'src/app/book/[slug]/trial/quick/page.tsx', ['redirect(`/book/${slug}/class/${preselectedClassId}#waitlist`)']],
  ['Classes: paid trial refused for a full day', `${A}/api/trial-bookings/paid/route.ts`, ['await trialPlaceFree(placesDb(), groupId, sessionDate)']],
  ['Classes: paid trial page for a full class goes to the waiting list', 'src/app/book/[slug]/class/[groupId]/trial/paid/page.tsx', ['#waitlist`)']],
  ['Classes: academy told when a class goes over its limit', `${A}/api/cron/class-over-limit/route.ts`, ['alertOverLimitDays(placesDb()']],
  ['Classes: over-limit cron scheduled', 'vercel.json', ['/api/cron/class-over-limit']],
  ['Classes: red over-limit line on class page and register', `${D}/groups/[id]/page.tsx`, ['<OverLimitDays days={overDays} />']],
  ['Classes: red over-limit line on the live register', `${D}/attendance/register/[groupId]/page.tsx`, ['data-testid="register-over-limit"']],
  ['Classes: database refuses a public trial for a full day', 'supabase/123_trial_needs_a_place.sql', ['CREATE TRIGGER trial_booking_needs_a_place']],
  ['1-2-1s: the 20th notice never tells a family "0 sessions, £0"', 'src/lib/one-to-one/money.ts', ['if (m.breakdown.sessionIds.length === 0) { skipped++; continue }']],
  ['Memberships: next payment date read from wherever Stripe puts it', 'src/app/api/stripe/webhooks/route.ts', ['const sub = withPeriod(subscription as Stripe.Subscription)', "import { withPeriod, subPeriod } from '@/lib/stripe-period'"]],
  ['1-2-1s: set-up email carries a link that never runs out', 'src/lib/one-to-one/money.ts', ['const url = setupLinkUrl(waiting[0].id)', 'export const setupLinkUrl = (slotId: string) => `${appUrl()}/pay/121/${slotId}`']],
  ['1-2-1s: payment-failed emails carry a link that never runs out', 'src/lib/one-to-one/money.ts', ['const url = payNowLinkUrl(charge.id as string)']],
  ['1-2-1s: permanent set-up link page', 'src/app/pay/121/[slotId]/page.tsx', ['await openSetupCheckout(admin']],
  ['1-2-1s: permanent pay-now link page', 'src/app/pay/121/charge/[chargeId]/page.tsx', ['await payNowUrl(admin']],
  ['1-2-1s: academy reminder sends the permanent pay-now link', `${A}/api/one-to-one/admin/route.ts`, ['const url = payNowLinkUrl(str(body.id))']],
  ['1-2-1s: set-up bill covers every unpaid date on every family slot up to now, minus credit', 'src/lib/one-to-one/money.ts', ['export async function familyOwedUpToNow(', 'const b = await familyOwedUpToNow(admin, orgId, slot.parent_id, today)', 'await activateFamilySlots(admin, slot.organisation_id as string, slot.parent_id as string)']],
  ['1-2-1s: set-up bill rehearsal test', 'src/lib/one-to-one/setup-bill.test.ts', ["5 sessions £200 − £131 credit = £69", 'a second slot in the same family is on the same bill', 'never a "payment failed" email']],
  ['1-2-1s: paid in cash or bank transfer clears everything up to now', 'src/lib/one-to-one/money.ts', ['if (chargeId) await markCash(admin, orgId, chargeId, byUserId)\n  await activateFamilySlots(admin, orgId, slot.parent_id)']],
  ['1-2-1s: open payment pages closed before charging; double payments refunded', 'src/lib/one-to-one/money.ts', ['if (existing?.stripe_checkout_session_id) await expireIfOpen(existing.stripe_checkout_session_id as string)', 'async function refundDuplicate(']],
  ['1-2-1s: cash families never get payment-failed emails', 'src/lib/one-to-one/money.ts', ["if (failure === 'No card saved') {"]],
  ['1-2-1s: pay now works out today\'s amount', 'src/lib/one-to-one/money.ts', ['await refreshMonthCharge(admin, orgId, charge)']],
  ['1-2-1s: Resend all sends one email per family', `${A}/api/one-to-one/admin/route.ts`, ['const firstPerFamily = ']],
  ['Classes: a child invited but never confirmed shows red on the register', 'src/lib/class-outstanding.ts', ["const FAILED_SUB = ['past_due', 'unpaid', 'incomplete', 'pending_migration']"]],
  ['Nobody uses services free: academy told who is on a register and not paying', 'src/lib/not-paying-alert.ts', ['export async function notPayingFor(', 'pending_migration: \'never signed up to pay\'']],
  ['Nobody uses services free: the morning email runs', `${A}/api/cron/not-paying/route.ts`, ['alertAcademiesNotPaying(db, today, sendEmail)']],
  ['Nobody uses services free: morning email scheduled', 'vercel.json', ['/api/cron/not-paying']],
  ['Trials: a paid trial is recorded on Payments', `${A}/api/stripe/webhooks/route.ts`, ['await recordPaidTrialPayment(supabase, {']],
  ['1-2-1s: payments listed on the Payments page', `${D}/payments/page.tsx`, ['await loadOneToOneMoney(adminClient(), orgId', '<OneToOnePayments rows={oneToOneRows}']],
  ['1-2-1s: section on Analytics', `${D}/analytics/page.tsx`, ['loadOneToOneActivity(adminClient()', 'data-testid="analytics-one-to-ones"']],
  ['1-2-1s: payments in Exports', `${A}/api/export/[type]/route.ts`, ["case 'one-to-ones':"]],
  ['1-2-1s: money report reads charges and one-offs', 'src/lib/one-to-one/money-report.ts', ["from('coaching_charges')", "neq('source', 'regular')"]],
  ['1-2-1s: coach emailed when a whole regular moves', 'src/app/api/one-to-one/admin/route.ts', ['await coachRegularMoved(admin, cur,']],
  ['1-2-1s: coach emails wired in', 'src/lib/one-to-one/money.ts', ['for (const s of wentLive ?? []) await coachNewRegular(admin, s)', "await coachSessionChange(admin, 'off', s"]],
  ['1-2-1s: coach told about one-off bookings', `${A}/api/stripe/one-to-one-webhooks/route.ts`, ["await coachSessionChange(admin, 'booked', s)"]],
  ['1-2-1s: coach told about cover and moves', `${A}/api/one-to-one/admin/route.ts`, ["coachSessionChange(admin, 'cover'", "coachSessionChange(admin, 'moved_out'"]],
  ['Camps: register table uses the NA rule', `${D}/camps/[campId]/RosterClient.tsx`, ['const hasMedical = hasMedicalNote(b.medical_info)']],
  ['Camps: printed register uses the NA rule', `${D}/camps/[campId]/print/page.tsx`, ['const hasMedical = hasMedicalNote(r.medical_info)']],
  ['Classes: live register uses the NA rule', `${D}/attendance/register/[groupId]/LiveRegisterClient.tsx`, ['const hasMedical = hasMedicalNote(p.medical_info)']],
  ['1-2-1s: Regulars as session cards', `${O}/regulars/page.tsx`, ['regular-block', 'regulars-headline', 'Resend link', 'regulars-released']],
  ['Trials: Move to another date or class', `${D}/trials/TrialManager.tsx`, ['<MoveTrial trialId={t.id}']],
  ['Trials: Move offers dates from the term start when the term has not started', `${D}/trials/MoveTrial.tsx`, ['nextClassDates(c?.dayOfWeek, moveFromDay(today, c?.termStart), 8)']],
  ['Trials: Move refuses a date before the term starts', 'src/app/api/admin/trials/[id]/move/route.ts', ['moveProblem(t, g.day_of_week as string | null, date, today, termStart)']],
  ['Trials: a move checks the day, a free place, and emails the family', `${A}/api/admin/trials/[id]/move/route.ts`, ['moveProblem(t, g.day_of_week', 'await trialPlaceFree(db, groupId, date)', 'reminder_48h_sent: false']],
  ['Discounts: page in the menu', 'src/components/Navigation.tsx', ["{ href: '/dashboard/discounts', label: 'Discounts', icon: 'tag' }"]],
  ['Discounts: codes, automatic discounts and children on one page', `${D}/discounts/page.tsx`, ['<PromoCodeManager orgId={orgId} />', 'Children with a discount', 'Sibling discount']],
  ['Discounts: give one child money off', `${D}/players/[id]/page.tsx`, ['<GiveDiscount']],
  ['Discounts: child discount keeps the sibling discount', 'src/lib/discounts.ts', ['existing.map((id) => ({ discount: id }))', "hasCouponFor(sub, 'promo_code_id', promo.id)"]],
  ['Discounts: code box on sign-up', 'src/app/auth/signup/page.tsx', ['<DiscountCodeBox planId={selectedPlanId}', 'promoCode: billingOption']],
  ['Discounts: code box on quick book', 'src/app/book/[slug]/class/[groupId]/quick-book/QuickBookForm.tsx', ['<DiscountCodeBox orgId={orgId}', 'promoCode: billingOption']],
  ['Discounts: code box on Membership', `${D}/payments/SubscribeButton.tsx`, ['<DiscountCodeBox planId={planId}']],
  ['Discounts: code box on the invite page', 'src/app/confirm-subscription/[token]/ConfirmClient.tsx', ['<DiscountCodeBox slug={academySlug}', 'promoCode: billing']],
  ['Discounts: code box on paid trials', 'src/app/book/[slug]/class/[groupId]/trial/paid/PaidTrialForm.tsx', ['<DiscountCodeBox groupId={groupId} context="trial"', 'promoCode: discountCode']],
  ['Discounts: sign-up checks the code', `${A}/api/stripe/subscribe/route.ts`, ["evaluatePromo(promoRow as PromoRow | null, 'subscription')", 'promo_code_id: promoCodeId']],
  ['Discounts: invites check the code and get the sibling discount', `${A}/api/migration/confirm-checkout/route.ts`, ['await siblingCouponFor(admin, stripe, org.id', "evaluatePromo(promoRow as PromoRow | null, 'subscription')", 'siblingCouponId: sibling?.couponId']],
  ['Discounts: trials check the code', `${A}/api/trial-bookings/paid/route.ts`, ["evaluatePromo(promoRow as PromoRow | null, 'trial')", 'MIN_CHARGE_PENCE']],
  ['Invites: after confirming, the parent is emailed a login link (no password loop)', 'src/app/confirm-subscription/[token]/success/page.tsx', ['<EmailLoginLink email={parent?.email', 'auto onceKey={token}']],
  ['Invites: an already-confirmed link offers the login link, never a bounce to sign-in', 'src/app/confirm-subscription/[token]/page.tsx', ['<AlreadyConfirmedScreen email={parentEmail} />', '<EmailLoginLink email={email} />']],
  ['Sign in: a wrong password offers the emailed login link', 'src/app/auth/signin/page.tsx', ['data-testid="signin-email-link-instead"']],
  ['Login link box sends the any-device link', 'src/components/EmailLoginLink.tsx', ["fetch('/api/auth/email-link'", "kind: 'signin'"]],
  ['Enrolments: one box per actual class under its day, never classes added together by name', 'src/app/dashboard/enrolments/page.tsx', ["const k = e.group_id || 'Unassigned'", 'data-testid="enrolments-day"', 'classSize[classKey]']],
  ['1-2-1s: on the 1st every family with money due is asked to pay (no card = emailed their pay link)', 'src/lib/one-to-one/money.ts', ['if (first && parent.email) await sendMonthDue(', 'url: payNowLinkUrl(charge.id as string)', 'if (attempts >= 1 && parent.email) {']],
  ['1-2-1s: Send pay link never says "card declined" to a family with no card', 'src/app/api/one-to-one/admin/route.ts', ['c!.failure_message !== CASH_DUE', 'else await sendMonthDue(']],
  ['1-2-1s: the month breakdown carries a Pay now link when money is due', 'src/lib/one-to-one/family-month-send.ts', ['payUrl, hasCard: await hasSavedCard(']],
  ['1-2-1s: no-card families can pay next month early from the breakdown email', 'src/lib/one-to-one/family-month-send.ts', ['await ensureNextMonthBill(admin, orgId, parentId, month)']],
  ['1-2-1s: after paying from an email link the parent lands on a thank-you page, never a login', 'src/app/pay/121/charge/[chargeId]/page.tsx', ['if (sp.paid) return <PayMessage']],
  ['Security (6 Nov 2026): database locks roles, academy, plan, fee, membership status and discount codes to the server', 'supabase/125_server_only_money_and_roles.sql', ['CREATE TRIGGER guard_profile_columns', 'CREATE TRIGGER guard_organisation_columns', 'DROP POLICY IF EXISTS "Org members manage org subscriptions"', 'CREATE POLICY promo_codes_admin_manage', "RETURN jsonb_build_object('ok', false, 'error', 'not_allowed')"]],
  ['Security: add-a-child never moves or demotes another academy\'s or a staff member\'s account', `${A}/api/admin/players/route.ts`, ["prior.organisation_id !== orgId", "picked.organisation_id !== orgId"]],
  ['Security: camp checkout takes the academy from the camp, never the request', `${A}/api/stripe/camp-checkout/route.ts`, ['if (organisationId !== camp.organisation_id) {']],
  // Camp extras (4 Dec 2026, John "go", 23 Academy): early drop-off / stay later, priced per day, on the same payment, shown on the register.
  ['Camp extras: whole-camp checkout charges them', `${A}/api/stripe/camp-checkout/route.ts`, ['campExtrasCharge(camp, { early: earlyDropoff, late: latePickup }, campDays)', 'early_dropoff: extras.early']],
  ['Camp extras: day checkout charges them', `${A}/api/stripe/flexible-camp-checkout/route.ts`, ['campExtrasCharge(camp, { early: earlyDropoff, late: latePickup }, dedupedIds.length)', 'p_amount_total: payTotal']],
  ['Camp extras: academy switches them on', `${A}/dashboard/camps/CampExtrasFields.tsx`, ['Offer early drop-off', 'Offer stay later']],
  ['Camp extras: on the create and edit camp forms', `${A}/dashboard/camps/CampForm.tsx`, ['<CampExtrasFields']],
  ['Camp extras: on the edit camp form', `${A}/dashboard/camps/CampEditForm.tsx`, ['<CampExtrasFields']],
  ['Camp extras: parent ticks them when booking', `${A}/book/[slug]/camps/[campId]/CampBookingForm.tsx`, ['<CampExtrasPicker', 'earlyDropoff: extras.early']],
  ['Camp extras: parent ticks them when booking days', `${A}/book/[slug]/camps/[campId]/CampFlexibleDayPicker.tsx`, ['<CampExtrasPicker', 'earlyDropoff: extrasChoice.early']],
  ['Camp extras: register tags + Early/Late lists', `${A}/dashboard/camps/[campId]/RosterClient.tsx`, ['<ExtrasTags', 'camp-extras-filter']],
  ['Camp extras: printed register tags', `${A}/dashboard/camps/[campId]/print/page.tsx`, ['print-extras']],
  ['Camp extras: academy alert + parent email say them', 'src/app/api/stripe/webhooks/route.ts', ['extras: campExtrasLine']],
  ['Security: parent booking/cancel/checkout write with the server key (parents cannot write those rows)', `${A}/api/enrolments/book/route.ts`, ["await serverDb().rpc('enrol_if_capacity_available'"]],
  ['Security: parent cancel mirrors the membership with the server key', `${A}/api/stripe/cancel/route.ts`, ["await ownerDb.from('subscriptions').update({"]],
  ['Security: the welcome email only goes to the signed-in new parent, academy from their account', `${A}/api/email/welcome/route.ts`, ["const { data: { user } } = await authed.auth.getUser()", "if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })"]],
  ['Security: invite emails only go to the parent on file for a real invite in that academy', `${A}/api/email/migration-invite-batch/route.ts`, ["const onFile = emailForToken.get(", ".eq('organisation_id', orgId)"]],
  ['Security: certificate reminders only go to staff in the sender\'s own academy', `${A}/api/send-cert-reminder/route.ts`, ["coach.organisation_id !== profile.organisation_id"]],
  ['Security: offering a waiting-list place needs the server secret or staff of that academy', `${A}/api/waitlist/promote/route.ts`, ["const staffHere =", "if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })"]],
  ['Security: after login, never redirect off the site (backslash trick)', `${A}/auth/confirm/route.ts`, ["raw.includes('\\\\')", "if (u.origin !== 'https://theplayerportal.net') return '/dashboard'"]],
  ['Security: daily watch emails John about new admins, payout/plan/£35 changes and refused-booking bursts', `${A}/api/cron/security-watch/route.ts`, ['diffSnapshots(before, snap, names)', 'busyRefusers(db, since)']],
  ['Security: onboarding gives every academy the one live plan and needs the claim token for the first admin', `${A}/api/onboard/signup/route.ts`, ['claimTokenOk(org.id as string, claimToken)']],
  ['Security: onboarding ignores the plan the page sends', `${A}/api/onboard/route.ts`, [".eq('slug', 'pro')", ".eq('is_active', true)"]],
  ['Security: keep-my-membership discount only on the caller\'s own membership', `${A}/api/stripe/retain/route.ts`, [".eq('parent_id', user.id)"]],
  ['Security: webhooks ignore payment events from academies\' own Stripe accounts', `${A}/api/stripe/webhooks/route.ts`, ["if (event.account && event.type !== 'account.updated') {"]],
  ['Security: 1-2-1 webhook ignores events from academies\' own Stripe accounts', `${A}/api/stripe/one-to-one-webhooks/route.ts`, ["if (event.account) return NextResponse.json({ received: true, ignored: 'connected_account_event' })"]],
  ['Security: dashboard, login and pay pages cannot be framed by another site', 'next.config.ts', ['frame-ancestors \'self\'', '"/dashboard/:path*"', '"/pay/:path*"']],
  ['Security: parents only touch their own rows on the smaller tables', 'supabase/127_parents_only_their_own.sql', ['CREATE POLICY event_bookings_parent_insert', 'CREATE POLICY conversation_participants_add', 'DROP POLICY IF EXISTS waitlist_update ON public.waitlist;']],
  ['New academies wait for John to approve them (email to his Gmail, Approve / Don\'t approve page)', 'src/lib/academy-approval.ts', ["export const APPROVER_EMAIL = 'johnleitch970@gmail.com'", 'export async function decideAcademy(']],
  ['New academies are created waiting for approval', `${A}/api/onboard/signup/route.ts`, ['academy_approval: APPROVAL_PENDING']],
  ['Confirming email asks John to approve instead of opening the academy', 'src/lib/academy-email-check.ts', ['if (approvalPending(user)) {', 'await askJohnToApprove(']],
  ['Dashboard stays locked until John approves', `${A}/dashboard/layout.tsx`, ['(approvalPending(user) || notApproved(user))']],
  ['Receipts: white document, readable on screen and in the PDF (G&G 8 Dec)', `${A}/dashboard/payments/invoice/[id]/page.tsx`, ['bg-[#ffffff] text-gray-900', 'data-testid="receipt-document"']],
  ['Classes: Live / Hidden / All filter (G&G 8 Dec)', `${A}/dashboard/groups/page.tsx`, ['data-testid="classes-show-filter"', 'matchesShow(']],
  ['Drills: card shows PDF, picture, age group, full details; admins manage any drill (G&G 8 Dec)', `${A}/dashboard/drills/DrillCard.tsx`, ['data-testid="drill-pdf-link"', 'const canManage = isOwner || isAdmin', 'drill.image_url && (']],
  ['Drills: edit keeps age group and author, save errors shown', `${A}/dashboard/drills/DrillForm.tsx`, ["useState(editDrill?.age_group || '')", 'setSaveError(']],
  ['Player profile shows Academy Awards from every coach (G&G 8 Dec)', `${A}/dashboard/players/[id]/page.tsx`, ['data-testid="player-academy-awards"', ".from('academy_awards')"]],
  ['Run session starts blank and updates a register already taken (21 Dec)', `${A}/dashboard/session/[groupId]/SessionRunner.tsx`, ['() => ({ ...savedMarks })', 'not marked yet', "onConflict: 'player_id,group_id,session_date'"]],
  ['Reports (income, who owes) is owners only, overdue matches the home page (21 Dec)', `${A}/dashboard/reports/page.tsx`, ["if (role !== 'admin') redirect('/dashboard')", 'sumOverdue(']],
  ['Install banner never covers sign-up, booking or pay buttons (21 Dec)', 'src/components/InstallPrompt.tsx', ["'/onboard', '/auth', '/book'", 'HIDE_ON.some(']],
  ['Analytics counts real memberships and class places (21 Dec)', `${A}/dashboard/analytics/page.tsx`, ['value={(activeSubCount || 0).toString()}', "'group_id, player_id'"]],
  ['The notification bell has an icon (21 Dec)', 'src/components/NotificationDropdown.tsx', ['data-testid="bell-icon"']],
  ['Discounts: webhook puts the code on the membership', `${A}/api/stripe/webhooks/route.ts`, ['redeemCodeOnSubscription(supabase, stripe, session.metadata.promo_code_id', "rpc('increment_promo_use', { p_promo_id: m.promo_code_id })"]],
]

const fail = []
// Removed on purpose (security audit 6 Nov 2026): let any parent give themselves 25% off forever.
// Scheduled jobs check this password; never deploy without it (security audit 6 Nov 2026).
if (process.env.VERCEL && !process.env.CRON_SECRET) fail.push('Security: CRON_SECRET is not set for this deploy, so scheduled jobs would be unprotected')
for (const gone of [`${A}/api/stripe/apply-discount/route.ts`, `${A}/api/email/send/route.ts`, `${A}/api/email/enrolment/route.ts`, `${A}/api/stripe/webhook-test/route.ts`]) if (existsSync(gone)) fail.push(`Security: ${gone} must stay deleted`)
// The video files themselves.
for (const f of ['booking', 'cant-make-it', 'confirming-your-place', 'parent-page', 'academy-first-ten-minutes', 'academy-class-and-plan', 'academy-who-has-paid', 'academy-camps', 'academy-one-to-ones', 'academy-refund', 'academy-who-owes', 'academy-class-start-date', 'academy-class-prices', 'academy-camp-owed', 'academy-one-to-one-setup', 'academy-one-to-one-month']) {
  for (const ext of ['mp4', 'jpg']) if (!existsSync(`public/help/${f}.${ext}`)) fail.push(`How-to videos: public/help/${f}.${ext} is missing`)
}
for (const [feature, file, needles] of FEATURES) {
  if (!existsSync(file)) { fail.push(`${feature}: ${file} is missing`); continue }
  const text = readFileSync(file, 'utf8')
  for (const n of needles) if (!text.includes(n)) fail.push(`${feature}: ${file} no longer contains ${JSON.stringify(n)}`)
}
// The camp join form sits inside the booking form. As a <form> of its own the browser drops it and the button does nothing.
const wl = `${A}/book/[slug]/camps/[campId]/CampWaitlistForm.tsx`
if (existsSync(wl) && /<form(\s+\w+=|>\s*$)/m.test(readFileSync(wl, 'utf8'))) fail.push(`Camp waiting list: ${wl} must not render its own <form> (it is nested inside the booking form)`)

// Every scheduled job must actually be on the timer (29 Oct 2026: invite-chase was built in September and
// never added to vercel.json, so unconfirmed invites were never chased). A cron route that is deliberately
// off goes in NOT_SCHEDULED with the reason; anything else missing from vercel.json fails the build.
const NOT_SCHEDULED = { 'cert-expiry': 'built, never switched on: John to decide', 'monthly-highlights': 'built, never switched on: John to decide' }
{
  const scheduled = new Set(JSON.parse(readFileSync('vercel.json', 'utf8')).crons.map((c) => c.path))
  for (const d of readdirSync('src/app/api/cron')) {
    if (!existsSync(`src/app/api/cron/${d}/route.ts`)) continue
    if (!scheduled.has(`/api/cron/${d}`) && !(d in NOT_SCHEDULED)) fail.push(`Scheduled jobs: src/app/api/cron/${d} is not in vercel.json, so it never runs. Add it, or list it in NOT_SCHEDULED with the reason.`)
  }
}
if (fail.length) {
  console.error('\n✖ A feature academies use has gone missing. If that was deliberate, remove its line from scripts/check-feature-invariants.mjs in the same change:\n')
  for (const f of fail) console.error('  • ' + f)
  console.error('')
  process.exit(1)
}
console.log(`✓ feature invariants ok (${FEATURES.length} features still in place)`)
