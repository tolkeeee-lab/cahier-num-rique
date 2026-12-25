'use client'

import React, { useEffect, useState } from 'react'
import { formatPrice } from '@/lib/penUtils'
import { MessageCircle, Phone, Banknote, AlertTriangle, Calendar, ChevronDown, CheckCircle2, FileText, Check, X, ShieldCheck, Clock } from 'lucide-react'
import { getTodayDateString } from '@/lib/dateUtils'
import {
  PaymentReceiptRecord,
  createPaymentReceipt,
  openReceiptWhatsApp,
} from '@/lib/paymentReceipts'
import { shareOrDownloadReceiptPng } from '@/lib/receiptImageGenerator'

export interface DebtHistoryEntry {
  id: string
  date: string
  time?: string
  type: string
  amount: number
  notes?: string
  articles?: Array<{ name?: string; quantity?: number; unit_price?: number }>
}

interface Debt {
  id: string
  client_name: string
  amount_owed: number
  paid_amount?: number
  debt_type?: 'client' | 'supplier'
  status: 'pending' | 'settled'
  created_at: string
  due_date?: string
  notes?: string
}

interface DebtItemCardProps {
  debt: Debt
  shopId?: string
  shopName?: string
  history?: DebtHistoryEntry[]
  receipts?: PaymentReceiptRecord[]
  onReceiptCreated?: (receipt: PaymentReceiptRecord) => void
  onOpenRepaymentModal?: (debt: Debt) => void
}

function normalizeWhatsAppPhone(input?: string): string {
  if (!input) return ''
  const raw = input.replace(/[^\d+]/g, '')
  if (!raw) return ''
  if (raw.startsWith('+')) return raw.slice(1)
  if (raw.startsWith('00') && raw.length >= 10) return raw.slice(2)
  // Bénin 10 chiffres (format officiel 01XXXXXXXX -> 22901XXXXXXXX)
  if (raw.length === 10 && raw.startsWith('01')) return `229${raw}`
  // Format 8 chiffres Bénin
  if (raw.length === 8) return `229${raw}`
  // Côte d'Ivoire 10 chiffres (05 / 07)
  if (raw.length === 10 && raw.startsWith('0')) return `225${raw}`
  return raw
}

function extractPhoneNumber(str?: string): string {
  if (!str) return ''
  const match = str.match(/(?:\+?\d{1,4}[\s-]?)?(?:0\d{9}|\d{8,12})/)
  if (match) {
    return normalizeWhatsAppPhone(match[0])
  }
  return ''
}

function loadSavedClientPhone(shopId: string | undefined, clientName: string): string {
  if (typeof window === 'undefined' || !clientName) return ''
  try {
    const raw = localStorage.getItem(`cahier_client_phones_${shopId || 'default'}`)
    if (!raw) return ''
    const map = JSON.parse(raw)
    return map[clientName.trim().toLowerCase()] || ''
  } catch {
    return ''
  }
}

function persistClientPhone(shopId: string | undefined, clientName: string, phone: string): void {
  if (typeof window === 'undefined' || !clientName) return
  try {
    const key = `cahier_client_phones_${shopId || 'default'}`
    const raw = localStorage.getItem(key)
    const map = raw ? JSON.parse(raw) : {}
    const cleanKey = clientName.trim().toLowerCase()
    if (phone.trim()) {
      map[cleanKey] = phone.trim()
    } else {
      delete map[cleanKey]
    }
    localStorage.setItem(key, JSON.stringify(map))
  } catch {}
}

function getInitials(name?: string): string {
  const clean = (name || 'C').replace(/\+?\d[\d\s-]{6,}/g, '').trim()
  const parts = clean.split(/\s+/).filter(Boolean)
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase()
  return (clean.slice(0, 2) || 'CL').toUpperCase()
}

export const DebtItemCard: React.FC<DebtItemCardProps> = ({
  debt,
  shopId,
  shopName,
  history = [],
  receipts = [],
  onReceiptCreated,
  onOpenRepaymentModal,
}) => {
  const [expanded, setExpanded] = useState(false)
  const [sendingReceiptId, setSendingReceiptId] = useState<string | null>(null)
  const [savedPhoneRaw, setSavedPhoneRaw] = useState('')
  const [editingPhone, setEditingPhone] = useState(false)
  const [phoneDraft, setPhoneDraft] = useState('')

  useEffect(() => {
    const stored = loadSavedClientPhone(shopId, debt.client_name)
    setSavedPhoneRaw(stored)
    setPhoneDraft(stored)
  }, [shopId, debt.client_name])

  const handleSavePhone = (e: React.FormEvent) => {
    e.preventDefault()
    e.stopPropagation()
    const clean = phoneDraft.trim()
    persistClientPhone(shopId, debt.client_name, clean)
    setSavedPhoneRaw(clean)
    setEditingPhone(false)
  }
  const isSettled = debt.status === 'settled' || debt.amount_owed <= 0
  const isSupplier = debt.debt_type === 'supplier'

  const todayStr = getTodayDateString()
  const extractDueDate = (txt?: string): string | undefined => {
    if (!txt) return undefined
    const m = txt.match(/\[Échéance:\s*(\d{4}-\d{2}-\d{2})\]/i)
    return m ? m[1] : undefined
  }
  const effectiveDueDate =
    debt.due_date ||
    extractDueDate(debt.notes) ||
    history.map((h) => extractDueDate(h.notes)).find(Boolean)

  const cleanNotes = debt.notes ? debt.notes.replace(/\s*\[Échéance:\s*\d{4}-\d{2}-\d{2}\]/gi, '').trim() : ''

  const isOverdue = !isSettled && Boolean(effectiveDueDate && effectiveDueDate < todayStr)
  const isDueToday = !isSettled && Boolean(effectiveDueDate && effectiveDueDate === todayStr)

  const rawRefDate = debt.created_at || history[0]?.date
  const refDateObj = rawRefDate ? new Date(rawRefDate) : null
  const daysSinceCreated =
    refDateObj && !isNaN(refDateObj.getTime())
      ? Math.max(0, Math.floor((Date.now() - refDateObj.getTime()) / 86400000))
      : 0
  const isAgingAlert = !isSettled && !isSupplier && !isOverdue && !isDueToday && daysSinceCreated >= 7

  const paidAmount = Number(debt.paid_amount || 0)
  const totalContracted = Number(debt.amount_owed || 0) + paidAmount
  const paidPercent = totalContracted > 0 ? Math.min(100, Math.round((paidAmount / totalContracted) * 100)) : 0
  const targetPhone =
    normalizeWhatsAppPhone(savedPhoneRaw) ||
    extractPhoneNumber(debt.notes) ||
    extractPhoneNumber(debt.client_name)

  const handleSendWhatsAppReminder = (e: React.MouseEvent) => {
    e.stopPropagation()
    const storeLabel = shopName ? `*${shopName}*` : 'notre boutique'
    const dueLine = effectiveDueDate
      ? `\nÉchéance convenue : ${new Date(effectiveDueDate).toLocaleDateString('fr-FR')}.`
      : ''
    const message = isSupplier
      ? `Bonjour ${debt.client_name},\n\nJe vous contacte depuis ${storeLabel} concernant notre compte fournisseur (solde restant : *${formatPrice(debt.amount_owed)}*).${dueLine}\n\nMerci et excellente journée !`
      : `Bonjour ${debt.client_name},\n\nNous vous rappelons amicalement qu'il reste un solde impayé de *${formatPrice(debt.amount_owed)}* sur votre compte chez ${storeLabel}.${dueLine}\n\nMerci de bien vouloir passer à la boutique pour régulariser votre situation.\nExcellente journée !`

    const url = targetPhone
      ? `https://wa.me/${targetPhone}?text=${encodeURIComponent(message)}`
      : `https://wa.me/?text=${encodeURIComponent(message)}`
    window.open(url, '_blank')
  }

  const handleShareStatementWhatsApp = async (e: React.MouseEvent) => {
    e.stopPropagation()
    const storeLabel = shopName || 'Ma Boutique'
    const items = history.slice(0, 12).map((entry) => {
      const isPayment = entry.type === 'payment_client' || entry.type === 'payment_supplier'
      const label =
        entry.articles && entry.articles.length > 0
          ? entry.articles.map((a) => `${a.quantity || 1}x ${a.name || 'Article'}`).join(', ')
          : (entry.notes || (isPayment ? 'Remboursement' : 'Crédit')).replace(/\s*\[Échéance:\s*\d{4}-\d{2}-\d{2}\]/gi, '').trim()
      return {
        label: `${entry.date} • ${isPayment ? 'Payé : ' : ''}${label}`,
        amount: entry.amount,
      }
    })

    await shareOrDownloadReceiptPng(
      {
        title: isSupplier ? 'RELEVÉ DE COMPTE FOURNISSEUR' : 'RELEVÉ DE COMPTE CLIENT',
        shopName: storeLabel,
        dateStr: new Date().toLocaleDateString('fr-FR'),
        counterpartyLabel: isSupplier ? 'Fournisseur' : 'Client',
        counterpartyName: debt.client_name,
        items: items.length > 0 ? items : [{ label: 'Solde du compte', amount: totalContracted || debt.amount_owed }],
        total: totalContracted || debt.amount_owed,
        paid: paidAmount,
        debt: debt.amount_owed,
      },
      `releve-${(debt.client_name || 'compte').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`,
      `Relevé de compte — ${storeLabel}`
    )
  }

  return (
    <div
      className={`rounded-xl border transition-colors ${
        isSettled
          ? 'bg-stone-50/80 border-stone-900/10 opacity-75'
          : isOverdue
          ? 'bg-[#faf5e8] border-rose-300'
          : 'bg-[#faf5e8] border-stone-900/10 hover:border-stone-900/20'
      }`}
    >
      <div className="p-3.5 space-y-3">
        {/* En-tête : Avatar + Identité + Montant */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <div
              className={`w-9 h-9 rounded-lg flex items-center justify-center text-xs font-semibold flex-shrink-0 border ${
                isSettled
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : isSupplier
                  ? 'bg-violet-50 text-violet-800 border-violet-200'
                  : 'bg-rose-50 text-rose-800 border-rose-200'
              }`}
            >
              {isSettled ? <CheckCircle2 className="w-4 h-4 text-emerald-700" strokeWidth={1.75} /> : getInitials(debt.client_name)}
            </div>

            <div className="min-w-0 space-y-0.5">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="font-semibold text-sm text-stone-950 truncate">
                  {debt.client_name || 'Client anonyme'}
                </span>
                <span
                  className={`text-[10px] px-2 py-0.5 rounded-md font-medium border ${
                    isSupplier
                      ? 'bg-violet-50 text-violet-800 border-violet-200'
                      : 'bg-rose-50 text-rose-800 border-rose-200'
                  }`}
                >
                  {isSupplier ? 'Fournisseur' : 'Client'}
                </span>
              </div>

              <div className="flex items-center gap-2 flex-wrap text-[11px] text-stone-500">
                <span className="font-mono">
                  {(() => {
                    const rawDate = debt.created_at || history[0]?.date
                    if (!rawDate) return ''
                    const d = new Date(rawDate)
                    return isNaN(d.getTime()) ? String(rawDate) : d.toLocaleDateString('fr-FR')
                  })()}
                </span>
                {isOverdue && (
                  <span className="inline-flex items-center gap-1 text-rose-700 font-medium">
                    <AlertTriangle className="w-3 h-3" strokeWidth={1.75} />
                    <span>En retard ({new Date(effectiveDueDate!).toLocaleDateString('fr-FR')})</span>
                  </span>
                )}
                {isDueToday && (
                  <span className="inline-flex items-center gap-1 text-amber-800 font-medium">
                    <Calendar className="w-3 h-3" strokeWidth={1.75} />
                    <span>Échéance aujourd&apos;hui</span>
                  </span>
                )}
                {!isOverdue && !isDueToday && effectiveDueDate && (
                  <span className="inline-flex items-center gap-1 text-stone-600">
                    <Calendar className="w-3 h-3" strokeWidth={1.75} />
                    <span>Promesse {new Date(effectiveDueDate).toLocaleDateString('fr-FR')}</span>
                  </span>
                )}
                {isAgingAlert && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300/80 font-medium text-[10px]">
                    <AlertTriangle className="w-3 h-3 text-amber-700" strokeWidth={1.75} />
                    <span>À relancer · {daysSinceCreated} j</span>
                  </span>
                )}
              </div>

              {cleanNotes && (
                <p className="text-xs text-stone-600 line-clamp-1 pt-0.5">{cleanNotes}</p>
              )}
            </div>
          </div>

          {/* Solde restant */}
          <div className="text-right flex-shrink-0">
            <div
              className={`text-base font-semibold font-mono tabular-nums tracking-tight ${
                isSettled
                  ? 'text-emerald-800 line-through'
                  : isSupplier
                  ? 'text-violet-900'
                  : 'text-rose-900'
              }`}
            >
              {formatPrice(debt.amount_owed)}
            </div>
            <div className="text-[10px] text-stone-500">
              {isSettled ? 'Soldé' : 'Reste à payer'}
            </div>
          </div>
        </div>

        {/* Barre de progression si des acomptes ont déjà été versés */}
        {paidAmount > 0 && (
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] text-stone-500 font-mono tabular-nums">
              <span>Déjà réglé : {formatPrice(paidAmount)}</span>
              <span>{paidPercent}%</span>
            </div>
            <div className="h-1.5 w-full bg-stone-900/10 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-600 rounded-full transition-[width] duration-300"
                style={{ width: `${paidPercent}%` }}
              />
            </div>
          </div>
        )}

        {/* Barre d'actions */}
        <div className="flex items-center justify-between gap-2 pt-2 border-t border-stone-900/10">
          {/* Bouton Détails / Historique */}
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-stone-600 hover:text-stone-950 transition-colors cursor-pointer"
          >
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform duration-200 ${expanded ? 'rotate-180' : 'rotate-0'}`}
              strokeWidth={1.75}
            />
            <span>
              Historique{history.length > 0 ? ` (${history.length})` : ''}
            </span>
          </button>

          {/* Actions rapides */}
          {!isSettled && (
            <div className="flex items-center gap-1.5 flex-wrap justify-end">
              {!editingPhone ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    setPhoneDraft(savedPhoneRaw || targetPhone)
                    setEditingPhone(true)
                  }}
                  className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border text-[11px] font-medium transition-colors active:scale-[0.97] cursor-pointer ${
                    targetPhone
                      ? 'bg-white hover:bg-stone-100 text-stone-700 border-stone-200 font-mono tabular-nums'
                      : 'bg-[#faf5e8] hover:bg-amber-100/70 text-stone-600 border-stone-900/15'
                  }`}
                  title={targetPhone ? `Modifier le numéro (+${targetPhone})` : 'Ajouter le numéro WhatsApp / téléphone du client'}
                >
                  <Phone className="w-3 h-3" strokeWidth={1.75} />
                  <span>{savedPhoneRaw ? savedPhoneRaw : targetPhone ? `+${targetPhone}` : '+ Tél.'}</span>
                </button>
              ) : (
                <form
                  onSubmit={handleSavePhone}
                  onClick={(e) => e.stopPropagation()}
                  className="inline-flex items-center gap-1 bg-white border border-emerald-600 rounded-lg px-1.5 py-0.5"
                >
                  <input
                    type="tel"
                    value={phoneDraft}
                    onChange={(e) => setPhoneDraft(e.target.value)}
                    placeholder="01 97 00 11 22"
                    autoFocus
                    className="w-28 text-[11px] font-mono text-stone-900 placeholder-stone-400 focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="p-1 rounded bg-emerald-700 text-white hover:bg-emerald-800 cursor-pointer"
                    title="Enregistrer le numéro"
                  >
                    <Check className="w-3 h-3" strokeWidth={2} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingPhone(false)}
                    className="p-1 rounded text-stone-500 hover:bg-stone-100 cursor-pointer"
                    title="Annuler"
                  >
                    <X className="w-3 h-3" strokeWidth={2} />
                  </button>
                </form>
              )}

              {targetPhone && !editingPhone && (
                <a
                  href={`tel:+${targetPhone}`}
                  onClick={(e) => e.stopPropagation()}
                  className="p-1.5 rounded-lg bg-[#faf5e8] hover:bg-stone-200/70 text-stone-700 border border-stone-900/10 transition-colors active:scale-[0.97]"
                  title={`Appeler (+${targetPhone})`}
                >
                  <Phone className="w-3.5 h-3.5" strokeWidth={1.75} />
                </a>
              )}

              <button
                type="button"
                onClick={handleSendWhatsAppReminder}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-900/15 text-xs font-medium transition-colors active:scale-[0.97] cursor-pointer"
                title={isSupplier ? 'Contacter le fournisseur sur WhatsApp' : 'Relancer par WhatsApp (1-Clic)'}
              >
                <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>{isSupplier ? 'Contacter' : 'Relancer'}</span>
              </button>

              {onOpenRepaymentModal && (
                <button
                  type="button"
                  onClick={() => onOpenRepaymentModal(debt)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#064e3b] hover:bg-[#075e47] text-[#f59e0b] text-xs font-semibold transition-colors active:scale-[0.97] cursor-pointer"
                >
                  <Banknote className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>{isSupplier ? 'Payer' : 'Encaisser'}</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Historique dépliable des crédits & acomptes de ce client (Accordéon fluide) */}
      <div className="cn-accordion" data-open={expanded ? 'true' : 'false'}>
        <div>
          <div className="px-3.5 pb-3.5 pt-2.5 border-t border-stone-900/10 bg-[#faf5e8]/60 rounded-b-xl space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-stone-500">
              Détail du compte
            </span>
            <button
              type="button"
              onClick={handleShareStatementWhatsApp}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-emerald-50 text-emerald-800 border border-stone-200 text-[11px] font-medium transition-colors active:scale-[0.97] cursor-pointer"
              title="Envoyer le relevé complet par WhatsApp"
            >
              <FileText className="w-3 h-3" strokeWidth={1.75} />
              <span>Relevé WhatsApp</span>
            </button>
          </div>

          {history.length === 0 ? (
            <p className="text-[11px] text-stone-500">
              Aucun détail d&apos;opération locale disponible pour ce compte.
            </p>
          ) : (
            history.slice(0, 8).map((entry) => {
              const isPayment = entry.type === 'payment_client' || entry.type === 'payment_supplier'
              const articleSummary =
                entry.articles && entry.articles.length > 0
                  ? entry.articles.map((a) => `${a.quantity || 1}x ${a.name || 'Article'}`).join(', ')
                  : (entry.notes || (isPayment ? 'Remboursement' : 'Crédit')).replace(/\s*\[Échéance:\s*\d{4}-\d{2}-\d{2}\]/gi, '').trim()

              const matchedReceipt = isPayment
                ? receipts.find((r) => r.sale_id === entry.id) ||
                  receipts.find((r) => Math.round(Number(r.amount_paid)) === Math.round(Number(entry.amount)))
                : undefined

              const handleSendCertifiedReceipt = async (e: React.MouseEvent) => {
                e.stopPropagation()
                if (matchedReceipt) {
                  openReceiptWhatsApp({
                    token: matchedReceipt.token,
                    shopName: matchedReceipt.shop_name,
                    counterpartyName: matchedReceipt.counterparty_name,
                    phone: targetPhone || matchedReceipt.counterparty_phone || undefined,
                    receiptType: matchedReceipt.receipt_type,
                    amountPaid: matchedReceipt.amount_paid,
                    remainingDebt: matchedReceipt.remaining_debt,
                  })
                  return
                }
                // Pré-ouvrir l'onglet AVANT l'appel asynchrone pour éviter le blocage anti-popup de Chrome/Safari
                const preWin = typeof window !== 'undefined' ? window.open('about:blank', '_blank') : null
                setSendingReceiptId(entry.id)
                try {
                  const created = await createPaymentReceipt({
                    shopId: shopId || '',
                    shopName: shopName || 'Ma Boutique',
                    saleId: entry.id,
                    counterpartyName: debt.client_name,
                    counterpartyPhone: savedPhoneRaw || undefined,
                    receiptType: isSupplier ? 'supplier_payment' : 'client_payment',
                    amountPaid: entry.amount,
                    remainingDebt: debt.amount_owed,
                    notes: articleSummary,
                  })
                  if (created) {
                    onReceiptCreated?.(created)
                    openReceiptWhatsApp(
                      {
                        token: created.token,
                        shopName: created.shop_name,
                        counterpartyName: created.counterparty_name,
                        phone: targetPhone || undefined,
                        receiptType: created.receipt_type,
                        amountPaid: created.amount_paid,
                        remainingDebt: created.remaining_debt,
                      },
                      preWin
                    )
                  } else {
                    if (preWin && !preWin.closed) preWin.close()
                    alert('Impossible de créer le reçu certifié. Vérifiez que la migration SQL 021 est bien à jour dans Supabase et votre connexion internet.')
                  }
                } finally {
                  setSendingReceiptId(null)
                }
              }

              return (
                <div
                  key={entry.id}
                  className="py-1.5 border-b border-stone-900/5 last:border-b-0 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <div className="min-w-0">
                      <span className="font-mono text-stone-500 mr-2">
                        {entry.date}
                        {entry.time ? ` ${entry.time}` : ''}
                      </span>
                      <span className="text-stone-800 truncate">{articleSummary}</span>
                    </div>
                    <span
                      className={`font-mono font-semibold tabular-nums flex-shrink-0 ${
                        isPayment ? 'text-emerald-700' : 'text-rose-800'
                      }`}
                    >
                      {isPayment ? `-${formatPrice(entry.amount)}` : `+${formatPrice(entry.amount)}`}
                    </span>
                  </div>

                  {isPayment && (
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      {matchedReceipt?.confirmed_at ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                          <ShieldCheck className="w-3 h-3 text-emerald-700" strokeWidth={2} />
                          <span>
                            Confirmé par {matchedReceipt.confirmed_by_name || debt.client_name} le{' '}
                            {new Date(matchedReceipt.confirmed_at).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })}{' '}
                            à {new Date(matchedReceipt.confirmed_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </span>
                      ) : matchedReceipt ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-mono font-medium px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                          <Clock className="w-3 h-3 text-amber-700" strokeWidth={1.75} />
                          <span>En attente de confirmation</span>
                        </span>
                      ) : (
                        <span className="text-[10px] text-stone-400 font-mono">Reçu non envoyé</span>
                      )}

                      <button
                        type="button"
                        onClick={handleSendCertifiedReceipt}
                        disabled={sendingReceiptId === entry.id}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white hover:bg-emerald-50 text-emerald-800 border border-emerald-900/15 text-[10px] font-semibold cursor-pointer active:scale-[0.97] disabled:opacity-50"
                      >
                        <MessageCircle className="w-3 h-3" strokeWidth={1.75} />
                        <span>
                          {sendingReceiptId === entry.id
                            ? 'Création…'
                            : matchedReceipt
                            ? 'Renvoyer reçu'
                            : 'Reçu à confirmer'}
                        </span>
                      </button>
                    </div>
                  )}
                </div>
              )
            })
          )}
          </div>
        </div>
      </div>
    </div>
  )
}
