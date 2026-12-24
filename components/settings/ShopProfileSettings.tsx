'use client'

import React, { useState } from 'react'
import { Store, Save, Key, Copy, Check } from 'lucide-react'
import { formatShortShopCode } from '@/lib/shopCodeUtils'

interface ShopProfileSettingsProps {
  shopId?: string
  shopName: string
  activity: string
  phone: string
  address: string
  country?: string
  city?: string
  onSaveProfile?: (data: { shopName: string; activity: string; phone: string; address: string; country: string; city: string }) => Promise<void>
}

export const ShopProfileSettings: React.FC<ShopProfileSettingsProps> = ({
  shopId = '',
  shopName: initialName,
  activity: initialActivity,
  phone: initialPhone,
  address: initialAddress,
  country: initialCountry = 'BJ',
  city: initialCity = '',
  onSaveProfile,
}) => {
  const [name, setName] = useState(initialName)
  const [activity, setActivity] = useState(initialActivity)
  const [phone, setPhone] = useState(initialPhone)
  const [address, setAddress] = useState(initialAddress)
  const [country, setCountry] = useState(initialCountry || 'BJ')
  const [city, setCity] = useState(initialCity || '')
  const [isSaving, setIsSaving] = useState(false)
  const [copied, setCopied] = useState(false)

  const [savedMessage, setSavedMessage] = useState<string | null>(null)

  const shortCode = formatShortShopCode(shopId)

  const handleCopyCode = () => {
    navigator.clipboard.writeText(shortCode)
    setCopied(true)
    setTimeout(() => setCopied(false), 2500)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!onSaveProfile) return

    setIsSaving(true)
    setSavedMessage(null)
    try {
      await onSaveProfile({ shopName: name, activity, phone, address, country, city })
      setSavedMessage('Profil et localisation enregistrés avec succès !')
      setTimeout(() => setSavedMessage(null), 3500)
    } catch (err) {
      console.error('Erreur sauvegarde profil boutique:', err)
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="bg-white/90 p-5 rounded-2xl border border-amber-300/80 space-y-4 shadow-sm">
      {savedMessage && (
        <div className="p-3 rounded-xl bg-green-50 border border-green-300 text-green-800 text-xs font-mono font-bold flex items-center gap-2">
          <Check className="w-4 h-4 text-green-600 flex-shrink-0" />
          <span>{savedMessage}</span>
        </div>
      )}

      <div className="flex items-center justify-between border-b border-amber-200 pb-3 flex-wrap gap-2">

        <div className="flex items-center gap-2">
          <Store className="w-5 h-5 text-amber-700" strokeWidth={1.75} />
          <h4 className="text-sm font-semibold text-gray-900">Profil & Localisation du Point de Vente</h4>
        </div>

        {/* Badge Code Boutique pour le propriétaire */}
        <div className="flex items-center gap-2 bg-amber-50 border border-amber-300/80 px-3 py-1.5 rounded-xl text-xs font-mono">
          <Key className="w-4 h-4 text-amber-600" strokeWidth={1.75} />
          <span className="text-gray-600 font-medium">Code Équipe :</span>
          <span className="font-semibold text-amber-900 tracking-normal bg-amber-200/80 px-2 py-0.5 rounded-md">{shortCode}</span>
          <button
            type="button"
            onClick={handleCopyCode}
            className="ml-1 text-amber-800 hover:text-amber-950 active:scale-[0.97] font-bold flex items-center gap-1 bg-amber-200/60 hover:bg-amber-300/80 px-2 py-0.5 rounded-lg transition-colors duration-100 ease-out cursor-pointer"
          >
            <span className="relative inline-flex w-3.5 h-3.5 items-center justify-center">
              <Copy
                className={`w-3.5 h-3.5 absolute transition-all duration-200 ${
                  copied ? 'opacity-0 scale-50 -rotate-45' : 'opacity-100 scale-100 rotate-0'
                }`}
                strokeWidth={1.75}
              />
              <Check
                className={`w-3.5 h-3.5 text-emerald-700 absolute transition-all duration-200 ${
                  copied ? 'opacity-100 scale-100 rotate-0' : 'opacity-0 scale-50 rotate-45'
                }`}
                strokeWidth={2.25}
              />
            </span>
            <span>{copied ? 'Copié !' : 'Copier'}</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-mono">
        <div>
          <label className="block text-amber-950 font-bold uppercase mb-1">Nom du commerce :</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full px-3 py-2 bg-amber-50/50 border border-amber-300/80 rounded-xl text-gray-900 font-bold focus:outline-none focus:border-amber-500 shadow-inner"
          />
        </div>

        <div>
          <label className="block text-amber-950 font-bold uppercase mb-1">Pays d'implantation :</label>
          <select
            value={country}
            onChange={(e) => setCountry(e.target.value)}
            className="w-full px-3 py-2 bg-amber-50/50 border border-amber-300/80 rounded-xl text-gray-900 font-bold focus:outline-none focus:border-amber-500 shadow-inner cursor-pointer"
          >
            <option value="BJ">🇧🇯 Bénin (BJ)</option>
            <option value="CI">🇨🇮 Côte d'Ivoire (CI)</option>
            <option value="SN">🇸🇳 Sénégal (SN)</option>
            <option value="TG">🇹🇬 Togo (TG)</option>
            <option value="ML">🇲🇱 Mali (ML)</option>
            <option value="BF">🇧🇫 Burkina Faso (BF)</option>
            <option value="NE">🇳🇪 Niger (NE)</option>
            <option value="CM">🇨🇲 Cameroun (CM)</option>
            <option value="GN">🇬🇳 Guinée (GN)</option>
            <option value="FR">🇫🇷 France (FR)</option>
            <option value="OTHER">Autre pays (International)</option>
          </select>
        </div>

        <div>
          <label className="block text-amber-950 font-bold uppercase mb-1">Ville / Commune :</label>
          <input
            type="text"
            placeholder="ex: Cotonou, Abidjan, Dakar..."
            value={city}
            onChange={(e) => setCity(e.target.value)}
            className="w-full px-3 py-2 bg-amber-50/50 border border-amber-300/80 rounded-xl text-gray-900 font-bold focus:outline-none focus:border-amber-500 shadow-inner"
          />
        </div>

        <div>
          <label className="block text-amber-950 font-bold uppercase mb-1">Secteur d'activité :</label>
          <select
            value={activity}
            onChange={(e) => setActivity(e.target.value)}
            className="w-full px-3 py-2 bg-amber-50/50 border border-amber-300/80 rounded-xl text-gray-900 font-bold focus:outline-none focus:border-amber-500 shadow-inner cursor-pointer"
          >
            <option value="boutique">Commerce / Boutique / Grossiste</option>
            <option value="resto">Cafétéria / Restaurant / Bar / Maquis</option>
            <option value="prestations">Salon de Coiffure / Atelier / Services</option>
            {activity === 'particulier' && <option value="particulier">Particulier / Budget du Foyer</option>}
          </select>
        </div>

        <div>
          <label className="block text-amber-950 font-bold uppercase mb-1">Numéro WhatsApp / Téléphone :</label>
          <input
            type="text"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="w-full px-3 py-2 bg-amber-50/50 border border-amber-300/80 rounded-xl text-gray-900 font-bold focus:outline-none focus:border-amber-500 shadow-inner"
          />
        </div>

        <div>
          <label className="block text-amber-950 font-bold uppercase mb-1">Adresse physique / Quartier :</label>
          <input
            type="text"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            className="w-full px-3 py-2 bg-amber-50/50 border border-amber-300/80 rounded-xl text-gray-900 font-bold focus:outline-none focus:border-amber-500 shadow-inner"
          />
        </div>
      </div>


      <div className="flex justify-end pt-2">
        <button
          type="submit"
          disabled={isSaving}
          className="px-5 py-2 bg-[#064e3b] hover:bg-[#075e47] text-[#f59e0b] text-xs font-semibold rounded-xl active:scale-[0.97] transition-colors flex items-center gap-1.5 cursor-pointer"
        >
          <Save className="w-4 h-4" strokeWidth={1.75} />
          <span>{isSaving ? 'Enregistrement...' : 'Sauvegarder les Modifications'}</span>
        </button>
      </div>
    </form>
  )
}

