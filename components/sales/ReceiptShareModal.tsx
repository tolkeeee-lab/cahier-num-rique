'use client'

import React, { useState, useEffect } from 'react'
import { X, Share2, Copy, Check, Sparkles, Phone, ImageDown } from 'lucide-react'
import { formatPrice } from '@/lib/penUtils'
import { shareOrDownloadReceiptPng } from '@/lib/receiptImageGenerator'

export interface ReceiptSaleData {
  id?: string
  date?: string
  time?: string
  client?: string
  total?: number
  paid?: number
  debt?: number
  notes?: string
  articles?: Array<{ name: string; quantity: number; unit_price: number }>
  amountGiven?: number
  changeReturned?: number
}

interface ReceiptShareModalProps {
  isOpen: boolean
  onClose: () => void
  sale: ReceiptSaleData | null
  shopName?: string
  shopPhone?: string
  shopAddress?: string
}

export const ReceiptShareModal: React.FC<ReceiptShareModalProps> = ({
  isOpen,
  onClose,
  sale,
  shopName = 'Ma Boutique',
  shopPhone = '',
  shopAddress = '',
}) => {
  const [copied, setCopied] = useState(false)
  const [clientPhone, setClientPhone] = useState('')
  const [imageStatus, setImageStatus] = useState<string | null>(null)

  useEffect(() => {
    if (!isOpen) return
    setClientPhone('')
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  if (!isOpen || !sale) return null

  const dateStr = sale.date || new Date().toLocaleDateString('fr-FR')
  const timeStr = sale.time || new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
  const clientName = sale.client || 'Client'
  const total = sale.total || 0
  const paid = sale.paid ?? total
  const debt = sale.debt || 0
  const amountGiven = sale.amountGiven
  const changeReturned = sale.changeReturned

  let articlesText = ''
  if (sale.articles && sale.articles.length > 0) {
    articlesText = sale.articles
      .map(a => `• ${a.quantity}x ${a.name} (${formatPrice(a.unit_price)}) : ${formatPrice(a.quantity * a.unit_price)}`)
      .join('\n')
  } else if (sale.notes) {
    articlesText = `• ${sale.notes}`
  } else {
    articlesText = `• Achat comptant : ${formatPrice(total)}`
  }

  const shopHeaderLines = [
    `🧾 *REÇU DE CAISSE* — ${shopName}`,
    shopAddress ? `📍 ${shopAddress}` : '',
    shopPhone ? `📞 ${shopPhone}` : '',
    `📅 *Date :* ${dateStr} à ${timeStr}`,
    `👤 *Client :* ${clientName}`,
  ].filter(Boolean).join('\n')

  const changeLines = amountGiven && changeReturned !== undefined && changeReturned >= 0
    ? `💵 *Montant remis :* ${formatPrice(amountGiven)}\n🤝 *Monnaie rendue :* ${formatPrice(changeReturned)}\n`
    : ''

  const receiptText = `${shopHeaderLines}

📦 *Articles :*
${articlesText}

----------------------------
💰 *TOTAL :* ${formatPrice(total)}
💵 *Payé :* ${formatPrice(paid)}
${changeLines}${debt > 0 ? `💳 *Reste à payer (Dette) :* ${formatPrice(debt)}\n` : ''}----------------------------
🙏 _Merci de votre confiance et à très bientôt !_`

  const getCleanPhoneNumber = (phone: string): string => {
    const digitsOnly = phone.replace(/[^\d+]/g, '')
    if (!digitsOnly) return ''
    if (digitsOnly.startsWith('+')) return digitsOnly.replace('+', '')
    if (digitsOnly.startsWith('00') && digitsOnly.length >= 10) return digitsOnly.slice(2)
    // Bénin 10 chiffres (format officiel 01XXXXXXXX -> 22901XXXXXXXX)
    if (digitsOnly.length === 10 && digitsOnly.startsWith('01')) return `229${digitsOnly}`
    if (digitsOnly.length === 8) return `229${digitsOnly}`
    // Côte d'Ivoire 10 chiffres (05 / 07)
    if (digitsOnly.length === 10 && digitsOnly.startsWith('0')) return `225${digitsOnly}`
    return digitsOnly
  }

  const handleShareWhatsApp = () => {
    const cleanNum = getCleanPhoneNumber(clientPhone)
    const url = cleanNum
      ? `https://wa.me/${cleanNum}?text=${encodeURIComponent(receiptText)}`
      : `https://wa.me/?text=${encodeURIComponent(receiptText)}`
    window.open(url, '_blank')
  }

  const handleShareVisualImage = async () => {
    const visualItems =
      sale.articles && sale.articles.length > 0
        ? sale.articles.map((a) => ({
            label: a.name,
            qty: a.quantity,
            unitPrice: a.unit_price,
            amount: (a.quantity || 1) * (a.unit_price || 0),
          }))
        : [
            {
              label: sale.notes || 'Achat comptant',
              amount: total,
            },
          ]

    const result = await shareOrDownloadReceiptPng(
      {
        title: 'REÇU OFFICIEL DE CAISSE',
        shopName,
        shopPhone,
        shopAddress,
        dateStr,
        timeStr,
        counterpartyLabel: 'Client',
        counterpartyName: clientName,
        items: visualItems,
        total,
        paid,
        debt,
        reference: sale.id ? String(sale.id).slice(0, 8).toUpperCase() : undefined,
      },
      `recu-${(clientName || 'client').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`,
      `Reçu de caisse — ${shopName}`
    )
    if (result === 'downloaded') {
      setImageStatus('Image du reçu téléchargée — joignez-la dans WhatsApp !')
      setTimeout(() => setImageStatus(null), 3500)
    }
  }

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(receiptText)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {}
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/60 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="w-full max-w-md bg-[#faf5e8] border-2 border-amber-300 rounded-3xl p-5 shadow-2xl space-y-4 animate-in fade-in zoom-in-95 duration-200">
        
        {/* Entête */}
        <div className="flex items-center justify-between border-b border-amber-200 pb-2.5">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-amber-700" strokeWidth={1.75} />
            <h3 className="text-base font-semibold text-gray-900 font-handwritten tracking-wide">
              Reçu Numérique WhatsApp
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-gray-400 hover:text-gray-700 rounded-lg transition-colors cursor-pointer active:scale-[0.97]"
            title="Fermer"
          >
            <X className="w-5 h-5" strokeWidth={1.75} />
          </button>
        </div>

        {/* Saisie facultative du téléphone WhatsApp */}
        <div className="space-y-1">
          <label className="text-[11px] font-mono font-bold text-amber-950 uppercase flex items-center gap-1.5">
            <Phone className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.75} />
            <span>N° WhatsApp du Client (Optionnel) :</span>
          </label>
          <input
            type="tel"
            value={clientPhone}
            onChange={(e) => setClientPhone(e.target.value)}
            placeholder="ex: 01 97 00 00 00 ou +229..."
            className="w-full px-3.5 py-2 bg-white border border-amber-300 rounded-xl text-xs text-gray-900 font-mono tabular-nums tracking-tight placeholder-gray-400 focus:outline-none focus:border-emerald-600 focus:ring-1 focus:ring-emerald-500 shadow-inner"
          />
          <p className="text-[10px] text-amber-900/70 font-mono">
            {clientPhone.trim() ? '✓ Envoi direct sur la conversation de ce numéro.' : '💡 Laissez vide pour choisir le contact directement dans WhatsApp.'}
          </p>
        </div>

        {/* Aperçu Ticket de Caisse */}
        <div className="bg-white p-3.5 rounded-2xl border border-amber-200 shadow-inner font-mono text-xs whitespace-pre-wrap text-gray-800 leading-relaxed max-h-52 overflow-y-auto">
          {receiptText}
        </div>

        {imageStatus && (
          <div className="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-900 text-[11px] font-mono font-semibold">
            ✓ {imageStatus}
          </div>
        )}

        {/* Bouton Principal : Vrai Reçu Image PNG */}
        <button
          type="button"
          onClick={handleShareVisualImage}
          className="w-full py-3 px-4 rounded-xl bg-[#064e3b] hover:bg-[#075e47] text-[#fbbf24] font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-md font-mono active:scale-[0.98]"
        >
          <ImageDown className="w-4 h-4" strokeWidth={2} />
          <span>Envoyer / Télécharger le Vrai Reçu (Image)</span>
        </button>

        {/* Boutons secondaires : Texte WhatsApp & Copier */}
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={handleCopy}
            className="py-2.5 px-3 rounded-xl bg-amber-100 hover:bg-amber-200 border border-amber-300 text-amber-950 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-xs font-mono active:scale-[0.97] flex-1 min-w-[110px]"
          >
            <span className="relative inline-flex w-4 h-4 items-center justify-center">
              <Copy
                className={`w-4 h-4 text-amber-800 absolute transition-all duration-200 ${
                  copied ? 'opacity-0 scale-50 -rotate-45' : 'opacity-100 scale-100 rotate-0'
                }`}
                strokeWidth={1.75}
              />
              <Check
                className={`w-4 h-4 text-emerald-700 absolute transition-all duration-200 ${
                  copied ? 'opacity-100 scale-100 rotate-0' : 'opacity-0 scale-50 rotate-45'
                }`}
                strokeWidth={2.25}
              />
            </span>
            <span>{copied ? 'Copié !' : 'Copier texte'}</span>
          </button>

          <button
            type="button"
            onClick={handleShareWhatsApp}
            className="py-2.5 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 border border-emerald-700 text-white font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-xs font-mono active:scale-[0.97] flex-1 min-w-[140px]"
          >
            <Share2 className="w-4 h-4" strokeWidth={1.75} />
            <span>Texte WhatsApp</span>
          </button>
        </div>
      </div>
    </div>
  )
}
