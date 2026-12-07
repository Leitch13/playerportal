'use client'

import { useState, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import {
  eyebrowCls, focusRing, inputCls, pageSubCls, pageTitleCls, pillBase, pillGold, pillGreen, pillGrey,
  primaryBtnCls, secondaryBtnCls, surfaceCls, surfaceHeadCls, surfaceTitleCls, tdCls, thCls,
  tileCls, tileLabelCls, tileValueCls,
} from '../_premium/look'
import { CheckIcon, MailIcon, ShieldIcon, UploadIcon } from '../_premium/icons'

interface GroupOption {
  id: string
  name: string
  day: string | null
  time: string | null
}
interface PlanOption {
  id: string
  name: string
  amount: number
  sessionsPerWeek: number
}
interface ExistingInvitation {
  id: string
  status: string
  inviteSentAt: string | null
  inviteConfirmedAt: string | null
  childName: string
  planName: string
  planAmount: number
}

interface ParsedRow {
  first_name: string
  last_name: string
  date_of_birth: string
  age_group: string
  parent_email: string
  parent_name: string
  parent_phone: string
  group_name: string
  medical_info: string
}

type WizardStep = 'upload' | 'map' | 'review' | 'done'

// Migration Safety Phase 1 — chunk size for the bulk import. Each chunk is one
// HTTP request to /api/migration/import. Keeping it small (≤10 rows) means
// each call comfortably finishes within Vercel's per-function budget even with
// Supabase auth signup latency, and a network hiccup loses at most 10 rows of
// progress (the route is idempotent, so re-running the same CSV later picks
// up where we left off).
const IMPORT_CHUNK_SIZE = 10
// Match the chunk size for invitations so per-batch Resend time stays bounded.
const EMAIL_CHUNK_SIZE = 10

interface ConflictRow {
  row: number
  email: string
  existingAcademyId: string
  existingAcademyName: string
  reason: string
}

interface ImportError {
  row: number
  email?: string
  error: string
}

interface InvitationPayload {
  email: string
  parentName: string
  childName: string
  token: string
  planAmount: number
  planName: string
}

interface WarningRow {
  row: number
  email: string
  childName: string
  existingPlayerId: string
  existingDOB: string | null
  csvDOB: string | null
  reason: string
}

interface ImportSummary {
  imported: number
  skipped: number
  conflicts: ConflictRow[]
  warnings: WarningRow[]
  errors: ImportError[]
  invitations: InvitationPayload[]
}

interface SendResult {
  email: string
  token: string
  sent: boolean
  error?: string
}

const HEADER_ALIASES: Record<string, string> = {
  'first_name': 'first_name', 'firstname': 'first_name', 'first name': 'first_name',
  'childfirstname': 'first_name', 'playerfirstname': 'first_name',
  'last_name': 'last_name', 'lastname': 'last_name', 'last name': 'last_name', 'surname': 'last_name',
  'childsurname': 'last_name', 'childlastname': 'last_name', 'playerlastname': 'last_name',
  'dob': 'date_of_birth', 'date of birth': 'date_of_birth', 'date_of_birth': 'date_of_birth',
  'childdateofbirth': 'date_of_birth', 'birthday': 'date_of_birth',
  'age_group': 'age_group', 'agegroup': 'age_group', 'age group': 'age_group', 'age': 'age_group',
  'parent_email': 'parent_email', 'parentemail': 'parent_email', 'parent email': 'parent_email', 'email': 'parent_email',
  'username': 'parent_email', 'contactid': 'parent_email',
  'parent_name': 'parent_name', 'parentname': 'parent_name', 'parent': 'parent_name', 'guardian': 'parent_name',
  'parentfirstname': '_parent_first', 'parentlastname': '_parent_last',
  'parent_phone': 'parent_phone', 'parentphone': 'parent_phone', 'phone': 'parent_phone', 'mobile': 'parent_phone',
  'group_name': 'group_name', 'groupname': 'group_name', 'class': 'group_name', 'team': 'group_name',
  'inprogramme': 'group_name', 'programme': 'group_name',
  'medical_info': 'medical_info', 'medical': 'medical_info', 'allergies': 'medical_info',
  'name': '_full_name', 'childname': '_full_name', 'child name': '_full_name',
}

function splitCSVLines(text: string): string[] {
  const lines: string[] = []
  let current = ''
  let inQuotes = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (ch === '"') { inQuotes = !inQuotes; current += ch }
    else if ((ch === '\n' || ch === '\r') && !inQuotes) {
      if (current.trim()) lines.push(current)
      current = ''
      if (ch === '\r' && i + 1 < text.length && text[i + 1] === '\n') i++
    } else { current += ch }
  }
  if (current.trim()) lines.push(current)
  return lines
}

function parseCSVLine(line: string): string[] {
  const result: string[] = []
  let current = ''
  let inQuotes = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') { current += '"'; i++ }
      else inQuotes = !inQuotes
    } else if (ch === ',' && !inQuotes) {
      result.push(current); current = ''
    } else {
      current += ch
    }
  }
  result.push(current)
  return result
}

function parseCSV(text: string): ParsedRow[] {
  const clean = text.replace(/^\uFEFF/, '')
  const lines = splitCSVLines(clean)
  if (lines.length < 2) return []
  const rawHeaders = parseCSVLine(lines[0]).map((h) => h.trim().toLowerCase().replace(/['"]/g, ''))
  const headers = rawHeaders.map((h) => HEADER_ALIASES[h] || h)
  const rows: ParsedRow[] = []
  for (let i = 1; i < lines.length; i++) {
    const values = parseCSVLine(lines[i])
    if (values.every((v) => !v.trim())) continue
    const row: Record<string, string> = {}
    headers.forEach((h, idx) => { row[h] = (values[idx] || '').trim().replace(/^"|"$/g, '') })
    if (row._full_name && !row.first_name) {
      const parts = row._full_name.split(/\s+/)
      row.first_name = parts[0] || ''
      row.last_name = parts.slice(1).join(' ')
    }
    if (row._parent_first && !row.parent_name) {
      row.parent_name = `${row._parent_first} ${row._parent_last || ''}`.trim()
    }
    rows.push({
      first_name: row.first_name || '',
      last_name: row.last_name || '',
      date_of_birth: row.date_of_birth || '',
      age_group: row.age_group || '',
      parent_email: row.parent_email || '',
      parent_name: row.parent_name || '',
      parent_phone: row.parent_phone || '',
      group_name: row.group_name || '',
      medical_info: row.medical_info || '',
    })
  }
  return rows
}

function SummaryStat({
  label,
  value,
  accent,
}: {
  label: string
  value: number
  accent: 'emerald' | 'amber' | 'rose' | 'cyan' | 'white'
}) {
  const colour = {
    emerald: 'text-[#8fd9b4]',
    amber: 'text-[#e2bc7a]',
    rose: 'text-[#f3a29d]',
    cyan: 'text-[#4ecde6]',
    white: 'text-white',
  }[accent]
  return (
    <div className={tileCls}>
      <p className={tileLabelCls}>{label}</p>
      <p className={`${tileValueCls} ${colour}`}>{value}</p>
    </div>
  )
}

const STEPS: { key: WizardStep; label: string }[] = [
  { key: 'upload', label: 'Upload' },
  { key: 'map', label: 'Map' },
  { key: 'review', label: 'Review' },
  { key: 'done', label: 'Done' },
]

/** Issue tables (conflicts, DOB, errors, failed sends): one premium card, tone on the header only. */
function IssueCard({
  tone,
  title,
  onDownload,
  children,
}: {
  tone: 'amber' | 'rose'
  title: React.ReactNode
  onDownload?: () => void
  children: React.ReactNode
}) {
  const dot = tone === 'amber' ? 'bg-[#d8a95a]' : 'bg-[#e0736d]'
  const text = tone === 'amber' ? 'text-[#e2bc7a]' : 'text-[#f3a29d]'
  return (
    <section className={`${surfaceCls} overflow-hidden`}>
      <div className={surfaceHeadCls}>
        <h3 className={`flex items-center gap-2 text-sm font-semibold ${text}`}>
          <span className={`h-2 w-2 rounded-full ${dot}`} />
          {title}
        </h3>
        {onDownload && (
          <button onClick={onDownload} className={`${secondaryBtnCls} h-9 px-3 text-xs`}>
            Download issues CSV
          </button>
        )}
      </div>
      <div className="px-5 pb-5 pt-4 sm:px-6">{children}</div>
    </section>
  )
}

export default function MigrationWizard({
  orgId,
  groups,
  plans,
  existingInvitations,
}: {
  orgId: string
  groups: GroupOption[]
  plans: PlanOption[]
  existingInvitations: ExistingInvitation[]
}) {
  const router = useRouter()
  const [step, setStep] = useState<WizardStep>(existingInvitations.length > 0 ? 'done' : 'upload')
  const [rows, setRows] = useState<ParsedRow[]>([])
  const [fileName, setFileName] = useState('')
  const [mapping, setMapping] = useState<Record<string, { groupId: string | null; planId: string | null }>>({})
  // Optional: if these members have already prepaid (e.g. via ClassForKids),
  // set the date their existing payment runs out so we don't charge them again
  // on confirm — Stripe defers the first charge to this date.
  const [billingStartsAt, setBillingStartsAt] = useState('')
  const [submitting, setSubmitting] = useState(false)
  // Migration Safety Phase 1 — aggregated summary across all chunked POSTs.
  const [result, setResult] = useState<ImportSummary | null>(null)
  // Progress shown during chunked import: "Imported 20 of 80".
  const [progress, setProgress] = useState<{ done: number; total: number; phase: 'idle' | 'importing' | 'sending' }>({ done: 0, total: 0, phase: 'idle' })
  // Per-recipient send results, populated by the Send Invitations step.
  const [sendResults, setSendResults] = useState<SendResult[]>([])
  const [sending, setSending] = useState(false)
  // If a chunk fails fatally we stop and surface the error here.
  const [fatalError, setFatalError] = useState<string | null>(null)

  // Unique class names from the CSV
  const uniqueClasses = useMemo(() => {
    const counts = new Map<string, number>()
    for (const r of rows) {
      const key = (r.group_name || '(unmapped)').trim()
      counts.set(key, (counts.get(key) || 0) + 1)
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([name, count]) => ({ name, count }))
  }, [rows])

  async function onFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setFileName(file.name)
    const text = await file.text()
    const parsed = parseCSV(text)
    setRows(parsed)
    // Auto-initialise mapping slots
    const init: Record<string, { groupId: string | null; planId: string | null }> = {}
    for (const r of parsed) {
      const key = (r.group_name || '(unmapped)').trim()
      if (!init[key]) init[key] = { groupId: null, planId: null }
    }
    setMapping(init)
    setStep('map')
  }

  /**
   * Migration Safety Phase 1 — chunked import.
   *
   * Splits the CSV rows into chunks of IMPORT_CHUNK_SIZE and POSTs each chunk
   * sequentially to /api/migration/import. The server route is idempotent
   * per-row (SELECT-before-INSERT on profiles/players/enrolments/subscriptions),
   * so chunking is safe — any chunk that fails can be re-run later by
   * uploading the same CSV again; already-imported rows are skipped.
   *
   * Aggregates imported / skipped / conflicts / errors / invitations across
   * all chunks into a single summary. Fatal chunk failures (non-200 response)
   * stop processing and surface to the admin via fatalError state.
   */
  async function handleSubmit() {
    setSubmitting(true)
    setFatalError(null)
    setSendResults([])

    const chunks: ParsedRow[][] = []
    for (let i = 0; i < rows.length; i += IMPORT_CHUNK_SIZE) {
      chunks.push(rows.slice(i, i + IMPORT_CHUNK_SIZE))
    }

    setProgress({ done: 0, total: rows.length, phase: 'importing' })

    const aggregate: ImportSummary = {
      imported: 0,
      skipped: 0,
      conflicts: [],
      warnings: [],
      errors: [],
      invitations: [],
    }

    let processedRows = 0
    let stopped = false

    for (let ci = 0; ci < chunks.length; ci++) {
      const chunk = chunks[ci]
      try {
        const res = await fetch('/api/migration/import', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            rows: chunk,
            classMap: mapping,
            billingStartsAt: billingStartsAt || null,
          }),
        })
        const data = await res.json()
        if (!res.ok) {
          setFatalError(`Chunk ${ci + 1}/${chunks.length} failed: ${data.error || `HTTP ${res.status}`}`)
          stopped = true
          break
        }
        const s: ImportSummary = data.summary
        // Re-offset row numbers in conflicts/warnings/errors so they map to
        // the original CSV row, not the chunk-local row.
        const offset = ci * IMPORT_CHUNK_SIZE
        for (const c of s.conflicts) aggregate.conflicts.push({ ...c, row: c.row + offset })
        for (const w of (s.warnings || [])) aggregate.warnings.push({ ...w, row: w.row + offset })
        for (const e of s.errors) aggregate.errors.push({ ...e, row: e.row + offset })
        aggregate.imported += s.imported
        aggregate.skipped += s.skipped
        aggregate.invitations.push(...s.invitations)

        processedRows += chunk.length
        setProgress({ done: processedRows, total: rows.length, phase: 'importing' })
      } catch (err) {
        setFatalError(`Network error on chunk ${ci + 1}/${chunks.length}: ${err instanceof Error ? err.message : String(err)}`)
        stopped = true
        break
      }
    }

    setResult(aggregate)
    setSubmitting(false)
    setProgress({ done: processedRows, total: rows.length, phase: 'idle' })

    if (!stopped) setStep('done')
  }

  /**
   * Sends invitations in chunks of EMAIL_CHUNK_SIZE. Called by admin AFTER
   * reviewing the import summary (so conflicts are visible BEFORE emails go
   * out). Returns per-recipient sent/failed for transparency.
   */
  async function handleSendInvitations() {
    if (!result || result.invitations.length === 0) return
    setSending(true)
    setProgress({ done: 0, total: result.invitations.length, phase: 'sending' })

    // orgId is passed in by the parent server component (it's already loaded
    // there from profile.organisation_id). The server route additionally
    // validates that the caller's admin org matches this payload.

    const allResults: SendResult[] = []
    let processed = 0
    const chunks: InvitationPayload[][] = []
    for (let i = 0; i < result.invitations.length; i += EMAIL_CHUNK_SIZE) {
      chunks.push(result.invitations.slice(i, i + EMAIL_CHUNK_SIZE))
    }

    for (const c of chunks) {
      try {
        const res = await fetch('/api/email/migration-invite-batch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ orgId, invitations: c }),
        })
        const data = await res.json()
        if (Array.isArray(data?.results)) allResults.push(...data.results)
        processed += c.length
        setProgress({ done: processed, total: result.invitations.length, phase: 'sending' })
      } catch (err) {
        // Network error on this chunk — record every invitation in the chunk
        // as failed and continue.
        const msg = err instanceof Error ? err.message : String(err)
        for (const inv of c) allResults.push({ email: inv.email, token: inv.token, sent: false, error: `Network: ${msg}` })
      }
    }

    setSendResults(allResults)
    setSending(false)
    setProgress({ done: processed, total: result.invitations.length, phase: 'idle' })
  }

  /**
   * Download a CSV of conflicts + errors so admin can act on them without
   * inspecting browser devtools.
   */
  function downloadIssuesCSV() {
    if (!result) return
    const lines = ['type,row,email,reason']
    for (const c of result.conflicts) {
      lines.push([
        'conflict',
        String(c.row),
        csvEscape(c.email),
        csvEscape(c.reason),
      ].join(','))
    }
    for (const w of result.warnings) {
      lines.push([
        'warning_dob_mismatch',
        String(w.row),
        csvEscape(w.email),
        csvEscape(w.reason),
      ].join(','))
    }
    for (const e of result.errors) {
      lines.push([
        'error',
        String(e.row),
        csvEscape(e.email || ''),
        csvEscape(e.error),
      ].join(','))
    }
    for (const r of sendResults.filter((r) => !r.sent)) {
      lines.push([
        'email_failed',
        '',
        csvEscape(r.email),
        csvEscape(r.error || 'unknown'),
      ].join(','))
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `migration-issues-${new Date().toISOString().slice(0, 10)}.csv`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  function csvEscape(s: string): string {
    if (s == null) return ''
    if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`
    return s
  }

  const mappedCount = Object.values(mapping).filter((m) => m.groupId && m.planId).length
  const readyToImport = mappedCount > 0 && rows.length > 0

  const stepIndex = STEPS.findIndex((x) => x.key === step)
  const selectCls = `${inputCls} h-10 py-0 pr-8 text-[13px] [color-scheme:dark]`

  return (
    <div className="space-y-6 text-white">
      {/* Header */}
      <div className="min-w-0">
        <h1 className={pageTitleCls}>Migration Wizard</h1>
        <p className={pageSubCls}>
          Bulk-import players from ClassForKids (or similar) and send parents one-click subscription invitations.
        </p>
      </div>

      {/* Step indicator */}
      <ol className="flex w-full max-w-2xl items-center" aria-label="Migration steps">
        {STEPS.map((s, i) => {
          const isCurrent = step === s.key
          const isDone = stepIndex > i
          return (
            <li key={s.key} className={`flex items-center ${i < STEPS.length - 1 ? 'flex-1' : ''}`} aria-current={isCurrent ? 'step' : undefined}>
              <div className="flex items-center gap-2">
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold tabular-nums transition-colors ${
                    isCurrent
                      ? 'bg-[#4ecde6] text-[#04141a] shadow-[0_0_0_4px_rgba(78,205,230,0.15)]'
                      : isDone
                        ? 'border border-[#67c79a]/40 bg-[#67c79a]/15 text-[#8fd9b4]'
                        : 'border border-white/[0.1] bg-white/[0.03] text-[#6f7f98]'
                  }`}
                >
                  {isDone ? <CheckIcon className="h-3.5 w-3.5" strokeWidth={2.5} /> : i + 1}
                </span>
                <span className={`text-[13px] font-semibold ${isCurrent ? 'text-white' : isDone ? 'hidden text-[#a9b6ca] sm:inline' : 'hidden text-[#6f7f98] sm:inline'}`}>{s.label}</span>
              </div>
              {i < STEPS.length - 1 && <span className={`mx-2 h-px min-w-[12px] flex-1 sm:mx-3 ${isDone ? 'bg-[#67c79a]/40' : 'bg-white/[0.08]'}`} />}
            </li>
          )
        })}
      </ol>

      {/* Step 1: Upload */}
      {step === 'upload' && (
        <section className={`${surfaceCls} relative overflow-hidden`}>
          <div className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-[radial-gradient(60%_100%_at_50%_0%,rgba(78,205,230,0.10),transparent_70%)]" />
          <div className="relative flex flex-col items-center px-6 py-12 text-center sm:py-16">
            <span className="flex h-16 w-16 items-center justify-center rounded-2xl border border-[#4ecde6]/25 bg-[#4ecde6]/10 text-[#4ecde6] shadow-[0_0_40px_-8px_rgba(78,205,230,0.45)]">
              <UploadIcon className="h-8 w-8" />
            </span>
            <h2 className="mt-5 font-display text-xl font-bold tracking-[-0.01em] text-white">Upload your player CSV</h2>
            <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-[#a9b6ca]">
              Export your player list from ClassForKids (or any system). We&apos;ll auto-detect the columns.
              Supports ClassForKids format out of the box.
            </p>
            <label className={`${primaryBtnCls} mt-7 cursor-pointer focus-within:ring-2 focus-within:ring-[#4ecde6]/60 focus-within:ring-offset-2 focus-within:ring-offset-[#080e18]`}>
              <UploadIcon className="h-4 w-4" strokeWidth={2} />
              Choose CSV file
              <input type="file" accept=".csv" onChange={onFileChange} className="sr-only" />
            </label>
            {fileName && <p className="mt-3 text-xs text-[#8c9ab0]">Selected: {fileName}</p>}

            <div className="mt-10 grid w-full max-w-2xl gap-3 text-left sm:grid-cols-2">
              <div className="flex items-start gap-3 rounded-[14px] border border-white/[0.06] bg-white/[0.02] p-4">
                <MailIcon className="mt-0.5 h-5 w-5 shrink-0 text-[#4ecde6]" />
                <p className="text-[13px] leading-relaxed text-[#a9b6ca]">
                  <span className="font-semibold text-white">Parents confirm with one tap.</span> After the import you send each parent an email invite to confirm their child&apos;s subscription.
                </p>
              </div>
              <div className="flex items-start gap-3 rounded-[14px] border border-white/[0.06] bg-white/[0.02] p-4">
                <ShieldIcon className="mt-0.5 h-5 w-5 shrink-0 text-[#4ecde6]" />
                <p className="text-[13px] leading-relaxed text-[#a9b6ca]">
                  <span className="font-semibold text-white">Nothing is charged at import.</span> A parent only pays once they confirm the invite.
                </p>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Step 2: Map classes */}
      {step === 'map' && (
        <div className="space-y-4">
          <section className={`${surfaceCls} overflow-hidden`}>
            <div className={surfaceHeadCls}>
              <div className="min-w-0">
                <h2 className={surfaceTitleCls}>Map each source class to a Player Portal class + plan</h2>
                <p className="mt-1 text-[13px] text-[#8c9ab0]">
                  Found <strong className="font-semibold text-white">{rows.length} players</strong> across <strong className="font-semibold text-white">{uniqueClasses.length} classes</strong>.
                </p>
              </div>
              <span className={`${pillBase} ${mappedCount === uniqueClasses.length && uniqueClasses.length > 0 ? pillGreen : 'border-[#4ecde6]/30 bg-[#4ecde6]/10 text-[#86def0]'} tabular-nums`}>
                Mapped: {mappedCount}/{uniqueClasses.length}
              </span>
            </div>

            {uniqueClasses.length === 0 && (
              <p className="px-6 py-10 text-center text-sm text-[#8c9ab0]">No classes detected. Make sure your CSV has an &ldquo;inprogramme&rdquo; or &ldquo;class&rdquo; column.</p>
            )}

            {uniqueClasses.length > 0 && (
              <div className="hidden grid-cols-[minmax(0,1.2fr)_24px_minmax(0,1fr)_minmax(0,1fr)] gap-3 border-b border-white/[0.05] px-5 py-2.5 md:grid sm:px-6">
                <span className={eyebrowCls}>From your CSV</span>
                <span />
                <span className={eyebrowCls}>Player Portal class</span>
                <span className={eyebrowCls}>Plan</span>
              </div>
            )}

            <div className="divide-y divide-white/[0.05]">
              {uniqueClasses.map((uc) => {
                const m = mapping[uc.name] || { groupId: null, planId: null }
                const done = !!(m.groupId && m.planId)
                return (
                  <div key={uc.name} className="grid grid-cols-1 items-center gap-2 px-5 py-3.5 transition-colors hover:bg-white/[0.02] sm:px-6 md:grid-cols-[minmax(0,1.2fr)_24px_minmax(0,1fr)_minmax(0,1fr)] md:gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${done ? 'bg-[#67c79a]/15 text-[#8fd9b4]' : 'border border-white/[0.1] text-transparent'}`}>
                        <CheckIcon className="h-3.5 w-3.5" strokeWidth={2.5} />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-white">{uc.name || '(no class)'}</p>
                        <p className="text-[12px] tabular-nums text-[#8c9ab0]">{uc.count} player{uc.count !== 1 ? 's' : ''}</p>
                      </div>
                    </div>
                    <span className="hidden text-center text-[#5f6f88] md:block">→</span>
                    <select
                      value={m.groupId || ''}
                      onChange={(e) => setMapping({ ...mapping, [uc.name]: { ...m, groupId: e.target.value || null } })}
                      className={selectCls}
                    >
                      <option value="">— Choose class —</option>
                      {groups.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name} {g.day ? `· ${g.day}` : ''}
                        </option>
                      ))}
                    </select>
                    <select
                      value={m.planId || ''}
                      onChange={(e) => setMapping({ ...mapping, [uc.name]: { ...m, planId: e.target.value || null } })}
                      className={selectCls}
                    >
                      <option value="">— Choose plan —</option>
                      {plans.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} · £{p.amount.toFixed(0)}/mo
                        </option>
                      ))}
                    </select>
                  </div>
                )
              })}
            </div>
          </section>

          {mappedCount < uniqueClasses.length && (
            <div className="rounded-[14px] border border-[#d8a95a]/25 bg-[#d8a95a]/[0.06] px-4 py-3 text-[13px] leading-relaxed text-[#e2bc7a]">
               {uniqueClasses.length - mappedCount} class{uniqueClasses.length - mappedCount !== 1 ? 'es' : ''} still unmapped.
              Unmapped players will be imported without a subscription — you can fix them individually later.
            </div>
          )}

          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
            <button onClick={() => setStep('upload')} className={secondaryBtnCls}>
              ← Back
            </button>
            <button onClick={() => setStep('review')} disabled={!readyToImport} className={primaryBtnCls}>
              Continue to review →
            </button>
          </div>
        </div>
      )}

      {/* Step 3: Review & confirm */}
      {step === 'review' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            <div className={tileCls}>
              <p className={tileLabelCls}>Players</p>
              <p className={`${tileValueCls} text-white`}>{rows.length}</p>
            </div>
            <div className={tileCls}>
              <p className={tileLabelCls}>Classes mapped</p>
              <p className={`${tileValueCls} text-[#4ecde6]`}>{mappedCount}</p>
            </div>
            <div className={tileCls}>
              <p className={tileLabelCls}>Pending invites</p>
              <p className={`${tileValueCls} text-[#8fd9b4]`}>{rows.filter((r) => mapping[r.group_name]?.planId).length}</p>
            </div>
            <div className={tileCls}>
              <p className={tileLabelCls}>Potential MRR</p>
              <p className={`${tileValueCls} text-white`}>
                £{rows.reduce((sum, r) => {
                  const m = mapping[r.group_name]
                  if (!m?.planId) return sum
                  return sum + (plans.find((p) => p.id === m.planId)?.amount || 0)
                }, 0).toFixed(0)}
              </p>
            </div>
          </div>

          <section className={`${surfaceCls} overflow-hidden`}>
            <div className={surfaceHeadCls}>
              <h2 className={surfaceTitleCls}>Review before importing</h2>
            </div>

            <div className="divide-y divide-white/[0.05]">
              <div className="px-5 py-5 sm:px-6">
                <p className="flex items-center gap-2 text-sm font-semibold text-white">
                  <span className="h-2 w-2 rounded-full bg-[#4ecde6]" />
                  Two-step send
                </p>
                <p className="mt-1.5 max-w-3xl text-[13px] leading-relaxed text-[#a9b6ca]">
                  Invitation emails are <strong className="text-white">not</strong> sent during this import. After the
                  import finishes you&apos;ll see a summary including any cross-academy conflicts —
                  review those first, then click <strong className="text-white">&ldquo;Send invitations&rdquo;</strong> on
                  the done screen to email parents.
                </p>
              </div>

              <div className="px-5 py-5 sm:px-6">
                <p className="text-sm font-semibold text-white">Already paid you for the current term?</p>
                <p className="mt-1.5 mb-3 max-w-3xl text-[13px] leading-relaxed text-[#a9b6ca]">
                  If these members have already prepaid (e.g. via ClassForKids), set the date their
                  current payment runs out. They&apos;ll be charged £0 on confirm and billed from this
                  date instead — no double-charge. Leave blank to bill from confirmation.
                </p>
                <input
                  type="date"
                  value={billingStartsAt}
                  min={new Date(Date.now() + 86400000).toISOString().split('T')[0]}
                  onChange={(e) => setBillingStartsAt(e.target.value)}
                  className={`${inputCls} h-11 sm:w-64 [color-scheme:dark]`}
                />
              </div>

              <div className="bg-white/[0.015] px-5 py-5 sm:px-6">
                <p className={`${eyebrowCls} mb-2 text-[#4ecde6]`}>What happens next</p>
                <ul className="space-y-1.5 text-[13px] text-[#a9b6ca]">
                  {[
                    <>Rows are imported in chunks of {IMPORT_CHUNK_SIZE} (progress shown live)</>,
                    <>Each new parent + player + enrolment + pending subscription is created</>,
                    <>Cross-academy collisions are flagged as conflicts and skipped — no profile is moved</>,
                    <>You review the summary, then explicitly click &ldquo;Send invitations&rdquo;</>,
                  ].map((item, i) => (
                    <li key={i} className="flex items-start gap-2.5">
                      <CheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-[#4ecde6]" strokeWidth={2} />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </section>

          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
            <button onClick={() => setStep('map')} disabled={submitting} className={secondaryBtnCls}>
              ← Back to mapping
            </button>
            <button onClick={handleSubmit} disabled={submitting} className={`${primaryBtnCls} tabular-nums`}>
              {submitting
                ? `Importing ${progress.done}/${progress.total}…`
                : `Import ${rows.length} players (chunked, no emails yet)`}
            </button>
          </div>
        </div>
      )}

      {/* Step 4: Done */}
      {step === 'done' && (
        <div className="space-y-4">
          {fatalError && (
            <div className="rounded-[14px] border border-[#e0736d]/30 bg-[#e0736d]/[0.07] p-4 text-sm text-[#f3a29d]">
              <p className="mb-1 font-semibold text-[#f7bcb8]">Import stopped</p>
              <p>{fatalError}</p>
              <p className="mt-2 text-xs text-[#f3a29d]/75">
                The successfully imported rows are saved. Re-upload the same CSV later to
                resume — already-imported rows will be skipped.
              </p>
            </div>
          )}

          {result && (
            <>
              {/* Import summary stat grid */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 xl:grid-cols-6">
                <SummaryStat label="Imported" value={result.imported} accent="emerald" />
                <SummaryStat label="Skipped" value={result.skipped} accent="white" />
                <SummaryStat label="Conflicts" value={result.conflicts.length} accent={result.conflicts.length > 0 ? 'amber' : 'white'} />
                <SummaryStat label="DOB warnings" value={result.warnings.length} accent={result.warnings.length > 0 ? 'amber' : 'white'} />
                <SummaryStat label="Errors" value={result.errors.length} accent={result.errors.length > 0 ? 'rose' : 'white'} />
                <SummaryStat label="Pending invites" value={result.invitations.length} accent="cyan" />
              </div>

              {/* Send invitations panel — visible only when there are pending invites */}
              {result.invitations.length > 0 && sendResults.length === 0 && (
                <section className="rounded-[18px] border border-[#4ecde6]/30 bg-gradient-to-b from-[#4ecde6]/[0.08] to-[#4ecde6]/[0.03] p-5 shadow-[0_18px_40px_-18px_rgba(0,0,0,0.6)] sm:p-6">
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex min-w-0 items-start gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#4ecde6]/30 bg-[#4ecde6]/10 text-[#4ecde6]">
                        <MailIcon className="h-5 w-5" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white">
                          {result.invitations.length} parent{result.invitations.length !== 1 ? 's' : ''} ready to be emailed
                        </p>
                        <p className="mt-1 max-w-lg text-[13px] leading-relaxed text-[#a9b6ca]">
                          Review the conflicts table below first. When you&apos;re ready, click
                          Send to email parents in chunks of {EMAIL_CHUNK_SIZE}. Each successful
                          send is tracked immediately so partial batches never re-send.
                        </p>
                      </div>
                    </div>
                    <button onClick={handleSendInvitations} disabled={sending} className={`${primaryBtnCls} shrink-0 tabular-nums`}>
                      {sending ? `Sending ${progress.done}/${progress.total}…` : `Send ${result.invitations.length} invitations`}
                    </button>
                  </div>
                </section>
              )}

              {/* Send results panel — appears after Send Invitations runs */}
              {sendResults.length > 0 && (
                <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-4">
                  <SummaryStat label="Emails sent" value={sendResults.filter((r) => r.sent).length} accent="emerald" />
                  <SummaryStat label="Emails failed" value={sendResults.filter((r) => !r.sent).length} accent={sendResults.some((r) => !r.sent) ? 'rose' : 'white'} />
                </div>
              )}

              {/* Conflicts table */}
              {result.conflicts.length > 0 && (
                <IssueCard tone="amber" title={<>Cross-academy conflicts ({result.conflicts.length})</>} onDownload={downloadIssuesCSV}>
                  <p className="mb-3 text-[13px] leading-relaxed text-[#a9b6ca]">
                    These parent emails already exist in another academy. Their profile was
                    NOT moved and no player/subscription was created. Handle each manually via
                    Migrate Member or ask support.
                  </p>
                  <div className="max-h-64 overflow-auto rounded-[12px] border border-white/[0.06]">
                    <table className="w-full min-w-[480px]">
                      <thead className="sticky top-0 bg-[#0d1726]">
                        <tr>
                          <th className={thCls}>Row</th>
                          <th className={thCls}>Email</th>
                          <th className={thCls}>Existing academy</th>
                          <th className={thCls}>Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.05]">
                        {result.conflicts.map((c) => (
                          <tr key={`${c.row}-${c.email}`} className="transition-colors hover:bg-white/[0.02]">
                            <td className={`${tdCls} tabular-nums text-[#8c9ab0]`}>{c.row}</td>
                            <td className={`${tdCls} text-white`}>{c.email}</td>
                            <td className={`${tdCls} text-[#e2bc7a]`}>{c.existingAcademyName}</td>
                            <td className={`${tdCls} text-[#8c9ab0]`}>Migrate manually</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </IssueCard>
              )}

              {/* DOB warnings table */}
              {result.warnings.length > 0 && (
                <IssueCard tone="amber" title={<>DOB mismatches ({result.warnings.length})</>} onDownload={downloadIssuesCSV}>
                  <p className="mb-3 text-[13px] leading-relaxed text-[#a9b6ca]">
                    These rows match an existing child by name and parent, but the DOB in
                    the CSV differs from the DOB on file. The row was skipped — no player,
                    enrolment, or subscription was created. Could be a typo, a corrected DOB,
                    or a sibling with the same name. Handle each manually via Migrate Member.
                  </p>
                  <div className="max-h-64 overflow-auto rounded-[12px] border border-white/[0.06]">
                    <table className="w-full min-w-[560px]">
                      <thead className="sticky top-0 bg-[#0d1726]">
                        <tr>
                          <th className={thCls}>Row</th>
                          <th className={thCls}>Email</th>
                          <th className={thCls}>Child</th>
                          <th className={thCls}>DB DOB</th>
                          <th className={thCls}>CSV DOB</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.05]">
                        {result.warnings.map((w) => (
                          <tr key={`${w.row}-${w.existingPlayerId}`} className="transition-colors hover:bg-white/[0.02]">
                            <td className={`${tdCls} tabular-nums text-[#8c9ab0]`}>{w.row}</td>
                            <td className={`${tdCls} text-white`}>{w.email}</td>
                            <td className={`${tdCls} text-white`}>{w.childName}</td>
                            <td className={`${tdCls} tabular-nums text-[#e2bc7a]`}>{w.existingDOB || '—'}</td>
                            <td className={`${tdCls} tabular-nums text-[#e2bc7a]`}>{w.csvDOB || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </IssueCard>
              )}

              {/* Errors table */}
              {result.errors.length > 0 && (
                <IssueCard tone="rose" title={<>Errors ({result.errors.length})</>} onDownload={downloadIssuesCSV}>
                  <div className="max-h-64 overflow-auto rounded-[12px] border border-white/[0.06]">
                    <table className="w-full min-w-[480px]">
                      <thead className="sticky top-0 bg-[#0d1726]">
                        <tr>
                          <th className={thCls}>Row</th>
                          <th className={thCls}>Email</th>
                          <th className={thCls}>Error</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.05]">
                        {result.errors.map((e, i) => (
                          <tr key={`${e.row}-${i}`} className="transition-colors hover:bg-white/[0.02]">
                            <td className={`${tdCls} tabular-nums text-[#8c9ab0]`}>{e.row}</td>
                            <td className={`${tdCls} text-[#c4cfdf]`}>{e.email || '—'}</td>
                            <td className={`${tdCls} font-mono text-[12px] text-[#f3a29d]`}>{e.error}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </IssueCard>
              )}

              {/* Send-failed table */}
              {sendResults.some((r) => !r.sent) && (
                <IssueCard tone="rose" title={<>Failed email sends ({sendResults.filter((r) => !r.sent).length})</>}>
                  <div className="max-h-64 overflow-auto rounded-[12px] border border-white/[0.06]">
                    <table className="w-full min-w-[420px]">
                      <thead className="sticky top-0 bg-[#0d1726]">
                        <tr>
                          <th className={thCls}>Email</th>
                          <th className={thCls}>Reason</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.05]">
                        {sendResults.filter((r) => !r.sent).map((r, i) => (
                          <tr key={`${r.token}-${i}`} className="transition-colors hover:bg-white/[0.02]">
                            <td className={`${tdCls} text-white`}>{r.email}</td>
                            <td className={`${tdCls} font-mono text-[12px] text-[#f3a29d]`}>{r.error || 'unknown'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </IssueCard>
              )}
            </>
          )}


          {/* Progress tracker */}
          <section className={`${surfaceCls} overflow-hidden`}>
            <div className={surfaceHeadCls}>
              <div className="min-w-0">
                <h2 className={surfaceTitleCls}>Invitation Progress</h2>
                <p className="mt-1 text-[13px] text-[#8c9ab0]">
                  Track which parents have confirmed their subscription.
                </p>
              </div>
              <button
                onClick={() => {
                  setStep('upload')
                  setRows([])
                  setResult(null)
                  setFileName('')
                  setProgress({ done: 0, total: 0, phase: 'idle' })
                  setSendResults([])
                  setFatalError(null)
                }}
                className={`${secondaryBtnCls} h-9 px-3 text-xs`}
              >
                {existingInvitations.length > 0 ? 'Import another batch' : 'Start new migration'}
              </button>
            </div>

            {existingInvitations.length === 0 ? (
              <div className="flex flex-col items-center px-6 py-12 text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#4ecde6]/25 bg-[#4ecde6]/10 text-[#4ecde6]">
                  <UploadIcon className="h-6 w-6" />
                </span>
                <p className="mt-4 text-sm text-[#a9b6ca]">No migrations yet. Upload a CSV to get started.</p>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-3 divide-x divide-white/[0.05] border-b border-white/[0.05]">
                  <div className="px-5 py-4 sm:px-6">
                    <p className={tileLabelCls}>Confirmed</p>
                    <p className="mt-1.5 font-display text-2xl font-extrabold tabular-nums text-[#8fd9b4]">
                      {existingInvitations.filter((i) => i.inviteConfirmedAt).length}
                    </p>
                  </div>
                  <div className="px-5 py-4 sm:px-6">
                    <p className={tileLabelCls}>Pending</p>
                    <p className="mt-1.5 font-display text-2xl font-extrabold tabular-nums text-[#e2bc7a]">
                      {existingInvitations.filter((i) => !i.inviteConfirmedAt && i.status === 'pending_migration').length}
                    </p>
                  </div>
                  <div className="px-5 py-4 sm:px-6">
                    <p className={tileLabelCls}>Total</p>
                    <p className="mt-1.5 font-display text-2xl font-extrabold tabular-nums text-white">{existingInvitations.length}</p>
                  </div>
                </div>

                <div className="max-h-96 overflow-auto">
                  <table className="w-full min-w-[520px]">
                    <thead className="sticky top-0 bg-[#0f1a2b]">
                      <tr className="border-b border-white/[0.05]">
                        <th className={`${thCls} sm:pl-6`}>Player</th>
                        <th className={thCls}>Plan</th>
                        <th className={thCls}>Invited</th>
                        <th className={`${thCls} sm:pr-6`}>Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.05]">
                      {existingInvitations.map((i) => (
                        <tr key={i.id} className="transition-colors hover:bg-white/[0.02]">
                          <td className={`${tdCls} font-medium text-white sm:pl-6`}>{i.childName}</td>
                          <td className={`${tdCls} text-[#a9b6ca]`}>{i.planName} · <span className="tabular-nums">£{i.planAmount.toFixed(0)}</span></td>
                          <td className={`${tdCls} text-[12.5px] tabular-nums text-[#8c9ab0]`}>
                            {i.inviteSentAt ? new Date(i.inviteSentAt).toLocaleDateString('en-GB') : '—'}
                          </td>
                          <td className={`${tdCls} sm:pr-6`}>
                            {i.inviteConfirmedAt ? (
                              <span className={`${pillBase} ${pillGreen}`}>Confirmed</span>
                            ) : i.status === 'pending_migration' ? (
                              <span className={`${pillBase} ${pillGold}`}>Pending</span>
                            ) : (
                              <span className={`${pillBase} ${pillGrey}`}>{i.status}</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>

          <div className="text-center">
            <button
              onClick={() => router.push('/dashboard/players')}
              className={`rounded-md px-2 py-1 text-sm text-[#8c9ab0] transition-colors hover:text-white ${focusRing}`}
            >
              View all players →
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
