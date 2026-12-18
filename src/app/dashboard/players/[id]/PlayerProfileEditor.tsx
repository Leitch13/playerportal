'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { POSITIONS, KIT_SIZES } from '@/lib/types'
import FileUpload from '@/components/FileUpload'
import PlayerAvatar from '@/components/PlayerAvatar'

interface PlayerData {
  id: string
  first_name: string
  last_name: string
  date_of_birth: string | null
  age_group: string | null
  position: string | null
  medical_info: string | null
  emergency_contact_name: string | null
  emergency_contact_phone: string | null
  kit_size: string | null
  school: string | null
  notes: string | null
  photo_url?: string | null
}

export default function PlayerProfileEditor({ player }: { player: PlayerData }) {
  const router = useRouter()
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [success, setSuccess] = useState('')

  // The academy can correct a child's name (WLFA, 18 Dec 2026: nobody could, so
  // Raymond → Leyton Knox needed a database change). Parents still can't.
  const [firstName, setFirstName] = useState(player.first_name || '')
  const [lastName, setLastName] = useState(player.last_name || '')
  const [photoUrl, setPhotoUrl] = useState<string | null>(player.photo_url || null)
  const [position, setPosition] = useState(player.position || '')
  const [dob, setDob] = useState(player.date_of_birth || '')
  const [ageGroup, setAgeGroup] = useState(player.age_group || '')
  const [kitSize, setKitSize] = useState(player.kit_size || '')
  const [school, setSchool] = useState(player.school || '')
  const [medicalInfo, setMedicalInfo] = useState(player.medical_info || '')
  const [emergencyName, setEmergencyName] = useState(player.emergency_contact_name || '')
  const [emergencyPhone, setEmergencyPhone] = useState(player.emergency_contact_phone || '')
  const [notes, setNotes] = useState(player.notes || '')

  async function handleSave() {
    if (!firstName.trim() || !lastName.trim()) { alert('Please give the child a first and last name.'); return }
    setSaving(true)
    const supabase = createClient()

    const { error } = await supabase
      .from('players')
      .update({
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        photo_url: photoUrl || null,
        position: position || null,
        date_of_birth: dob || null,
        age_group: ageGroup || null,
        kit_size: kitSize || null,
        school: school || null,
        medical_info: medicalInfo || null,
        emergency_contact_name: emergencyName || null,
        emergency_contact_phone: emergencyPhone || null,
        notes: notes || null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', player.id)

    if (error) {
      alert(error.message)
    } else {
      setSuccess('Saved!')
      setEditing(false)
      router.refresh()
      setTimeout(() => setSuccess(''), 3000)
    }
    setSaving(false)
  }

  if (!editing) {
    return (
      <div className="space-y-2 text-sm">
        {player.date_of_birth && <p><span className="text-[#93a2ba]">DOB:</span> {new Date(player.date_of_birth).toLocaleDateString()}</p>}
        {player.age_group && <p><span className="text-[#93a2ba]">Age Group:</span> {player.age_group}</p>}
        {player.position && <p><span className="text-[#93a2ba]">Position:</span> {player.position}</p>}
        {player.school && <p><span className="text-[#93a2ba]">School:</span> {player.school}</p>}
        {player.kit_size && <p><span className="text-[#93a2ba]">Kit Size:</span> {player.kit_size}</p>}
        {player.medical_info && <p><span className="text-[#93a2ba]">Medical:</span> <span className="text-danger">{player.medical_info}</span></p>}
        {player.emergency_contact_name && <p><span className="text-[#93a2ba]">Emergency:</span> {player.emergency_contact_name} {player.emergency_contact_phone && `— ${player.emergency_contact_phone}`}</p>}
        {player.notes && <p><span className="text-[#93a2ba]">Notes:</span> {player.notes}</p>}
        <div className="pt-2 flex items-center gap-2">
          <button onClick={() => setEditing(true)} data-testid="player-edit-profile" className="inline-flex min-h-[40px] items-center rounded-[10px] bg-[#4ecde6] px-4 text-sm font-semibold text-[#04141a] transition-colors hover:bg-[#8fe3f2]">Edit profile</button>
          {success && <span className="text-sm text-accent">{success}</span>}
        </div>
      </div>
    )
  }

  const inputClass = 'w-full px-3 py-1.5 text-sm border border-[#1d2c42] rounded-lg focus:outline-none focus:ring-1 focus:ring-primary/20 focus:border-primary'

  return (
    <div className="space-y-3">
      {/* Photo upload */}
      <div className="flex items-center gap-4 p-3 rounded-xl bg-[#080e18] border border-[#1d2c42]">
        <PlayerAvatar
          photoUrl={photoUrl}
          firstName={player.first_name}
          lastName={player.last_name}
          size="lg"
        />
        <div className="flex-1 min-w-0">
          <p className="text-xs font-semibold text-white/80 mb-1">Player photo</p>
          <FileUpload
            bucketName="player-photos"
            folder="players"
            accept="image/*"
            currentUrl={photoUrl || ''}
            onUpload={(url) => setPhotoUrl(url)}
          />
          {photoUrl && (
            <button
              type="button"
              onClick={() => setPhotoUrl(null)}
              className="text-[11px] text-red-400 hover:text-red-300 mt-1"
            >
              Remove photo
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="player-first-name" className="block text-xs text-[#93a2ba] mb-0.5">First name</label>
          <input id="player-first-name" data-testid="player-first-name" type="text" value={firstName} onChange={(e) => setFirstName(e.target.value)} className={inputClass} />
        </div>
        <div>
          <label htmlFor="player-last-name" className="block text-xs text-[#93a2ba] mb-0.5">Last name</label>
          <input id="player-last-name" data-testid="player-last-name" type="text" value={lastName} onChange={(e) => setLastName(e.target.value)} className={inputClass} />
        </div>
        <div>
          <label className="block text-xs text-[#93a2ba] mb-0.5">DOB</label>
          <input type="date" value={dob} onChange={(e) => setDob(e.target.value)} className={inputClass} />
        </div>
        <div>
          <label className="block text-xs text-[#93a2ba] mb-0.5">Age Group</label>
          <input type="text" value={ageGroup} onChange={(e) => setAgeGroup(e.target.value)} placeholder="e.g. U10" className={inputClass} />
        </div>
        <div>
          <label className="block text-xs text-[#93a2ba] mb-0.5">Position</label>
          <select value={position} onChange={(e) => setPosition(e.target.value)} className={inputClass}>
            <option value="">Select...</option>
            {POSITIONS.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-xs text-[#93a2ba] mb-0.5">Kit Size</label>
          <select value={kitSize} onChange={(e) => setKitSize(e.target.value)} className={inputClass}>
            <option value="">Select...</option>
            {KIT_SIZES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-xs text-[#93a2ba] mb-0.5">School</label>
          <input type="text" value={school} onChange={(e) => setSchool(e.target.value)} className={inputClass} />
        </div>
      </div>

      <div>
        <label className="block text-xs text-[#93a2ba] mb-0.5">Medical Info</label>
        <textarea value={medicalInfo} onChange={(e) => setMedicalInfo(e.target.value)} rows={2} placeholder="Allergies, conditions, etc." className={inputClass} />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-xs text-[#93a2ba] mb-0.5">Emergency Contact Name</label>
          <input type="text" value={emergencyName} onChange={(e) => setEmergencyName(e.target.value)} className={inputClass} />
        </div>
        <div>
          <label className="block text-xs text-[#93a2ba] mb-0.5">Emergency Contact Phone</label>
          <input type="tel" value={emergencyPhone} onChange={(e) => setEmergencyPhone(e.target.value)} className={inputClass} />
        </div>
      </div>

      <div>
        <label className="block text-xs text-[#93a2ba] mb-0.5">Notes</label>
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className={inputClass} />
      </div>

      <div className="flex gap-2 pt-1">
        <button onClick={handleSave} disabled={saving} className="px-4 py-1.5 bg-primary text-white rounded-lg text-sm font-medium hover:bg-primary-dark disabled:opacity-50 transition-colors">
          {saving ? 'Saving...' : 'Save'}
        </button>
        <button onClick={() => setEditing(false)} className="px-4 py-1.5 border border-[#1d2c42] rounded-lg text-sm font-medium hover:bg-[#142236] transition-colors">
          Cancel
        </button>
      </div>
    </div>
  )
}
