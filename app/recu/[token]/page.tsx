'use client'

import React, { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import { CheckCircle2, Clock, Store, User, AlertTriangle, Loader2, Printer, ImageDown } from 'lucide-react'
import { supabaseClient, isSupabaseClientConfigured } from '@/lib/supabaseClient'
import { shareOrDownloadReceiptPng } from '@/lib/receiptImageGenerator'

interface PublicReceipt {
  token: string
  shop_name: string
  counterparty_name: string
  receipt_type: 'supplier_payment' | 'client_payment' | string
  amount_paid: number
  remaining_debt: number
  notes?: string | null
  created_at: string
  confirmed_at?: string | null
  confirmed_by_name?: string | null
}

function formatFcfa(amount: number): string {
  return new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(Math.round(Number(amount) || 0)) + ' FCFA'
}

function formatDateTime(iso?: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (isNaN(d.getTime())) return iso
  return new Intl.DateTimeFormat('fr-FR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d)
}

export default function PublicReceiptPage() {
  const params = useParams<{ token: string }>()
  const token = params?.token || ''

  const [receipt, setReceipt] = useState<PublicReceipt | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [confirmerName, setConfirmerName] = useState('')
  const [isConfirming, setIsConfirming] = useState(false)

  useEffect(() => {
    if (!token) {
      setError('Lien de reçu invalide.')
      setLoading(false)
      return
    }
    if (!isSupabaseClientConfigured()) {
      setError('Service temporairement indisponible.')
      setLoading(false)
      return
    }

    let active = true
    ;(async () => {
      try {
        const { data, error: rpcErr } = await supabaseClient.rpc('get_payment_receipt', { p_token: token })
        if (!active) return
        if (rpcErr) {
          setError('Impossible de charger ce reçu. Vérifiez le lien.')
        } else {
          const row = Array.isArray(data) ? data[0] : data
          if (!row) {
            setError('Ce reçu est introuvable ou le lien est incorrect.')
          } else {
            setReceipt(row as PublicReceipt)
            setConfirmerName(row.counterparty_name || '')
          }
        }
      } catch {
        if (active) setError('Erreur réseau lors du chargement du reçu.')
      } finally {
        if (active) setLoading(false)
      }
    })()

    return () => {
      active = false
    }
  }, [token])

  const handleConfirm = async () => {
    if (!receipt || isConfirming) return
    setIsConfirming(true)
    setError(null)
    try {
      const { data, error: rpcErr } = await supabaseClient.rpc('confirm_payment_receipt', {
        p_token: receipt.token,
        p_confirmer_name: confirmerName.trim() || receipt.counterparty_name,
      })
      if (rpcErr) {
        setError('La confirmation a échoué. Veuillez réessayer.')
      } else {
        const row = Array.isArray(data) ? data[0] : data
        if (row) setReceipt(row as PublicReceipt)
      }
    } catch {
      setError('Erreur réseau lors de la confirmation.')
    } finally {
      setIsConfirming(false)
    }
  }

  const isSupplier = receipt?.receipt_type === 'supplier_payment'
  const isConfirmed = Boolean(receipt?.confirmed_at)

  return (
    <main className="min-h-screen bg-[#064e3b] print:bg-white text-stone-900 flex flex-col items-center justify-center p-4 sm:p-6 print:p-2 font-sans">
      <div className="w-full max-w-md space-y-4">
        {/* Badge Marque avec vrai logo */}
        <div className="flex justify-center">
          <div className="inline-flex items-center gap-2 bg-[#faf5e8] print:bg-white border-2 border-[#f59e0b] pl-2 pr-4 py-1.5 rounded-full text-xs font-mono font-bold text-[#064e3b] shadow-md print:shadow-none">
            <img
              src="/icon-192.png"
              alt="Cahier Numérique"
              className="w-5 h-5 rounded-md bg-white border border-emerald-200"
            />
            <span>CAHIER NUMÉRIQUE • REÇU CERTIFIÉ</span>
          </div>
        </div>

        {/* Carte Reçu Papier Ivoire */}
        <div className="bg-[#faf5e8] print:bg-white border-2 border-[#e2d6be] print:border-stone-300 rounded-3xl print:rounded-xl p-6 shadow-2xl print:shadow-none space-y-5">
          {loading ? (
            <div className="py-12 flex flex-col items-center gap-3 text-stone-600">
              <Loader2 className="w-7 h-7 animate-spin text-[#064e3b]" />
              <p className="text-xs font-mono font-semibold">Chargement du reçu certifié…</p>
            </div>
          ) : error && !receipt ? (
            <div className="py-8 text-center space-y-2.5">
              <AlertTriangle className="w-9 h-9 text-rose-600 mx-auto" strokeWidth={1.75} />
              <h1 className="text-base font-bold text-stone-900">Reçu introuvable</h1>
              <p className="text-xs text-stone-600">{error}</p>
            </div>
          ) : receipt ? (
            <>
              {/* Entête Reçu */}
              <div className="text-center space-y-1.5 border-b border-dashed border-amber-300 pb-4">
                <span className="inline-block text-[11px] font-mono font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-950 border border-amber-300">
                  {isSupplier ? 'Paiement Fournisseur' : 'Règlement Client'}
                </span>
                <h1 className="text-3xl font-mono font-extrabold text-[#064e3b] tabular-nums tracking-tight pt-1">
                  {formatFcfa(receipt.amount_paid)}
                </h1>
                <p className="text-xs text-stone-500 font-mono">
                  Émis le {formatDateTime(receipt.created_at)}
                </p>
              </div>

              {/* Détails */}
              <div className="space-y-2.5 text-xs font-mono bg-white border border-amber-200 rounded-2xl p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-stone-500 flex items-center gap-1.5">
                    <Store className="w-3.5 h-3.5 text-[#064e3b]" />
                    <span>Boutique</span>
                  </span>
                  <span className="font-bold text-stone-900 text-right">{receipt.shop_name}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-stone-500 flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5 text-amber-700" />
                    <span>{isSupplier ? 'Fournisseur' : 'Client'}</span>
                  </span>
                  <span className="font-bold text-stone-900 text-right">{receipt.counterparty_name}</span>
                </div>
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-stone-100">
                  <span className="text-stone-500">Montant réglé</span>
                  <span className="font-bold text-emerald-800 tabular-nums">{formatFcfa(receipt.amount_paid)}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-stone-500">Solde restant après paiement</span>
                  <span className={`font-bold tabular-nums ${Number(receipt.remaining_debt) <= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                    {Number(receipt.remaining_debt) <= 0 ? '0 FCFA (Soldé)' : formatFcfa(receipt.remaining_debt)}
                  </span>
                </div>
                {receipt.notes && (
                  <div className="pt-2 border-t border-stone-100 text-[11px] text-stone-600">
                    <span className="text-stone-400 block mb-0.5">Note :</span>
                    <span>{receipt.notes}</span>
                  </div>
                )}
              </div>

              {/* Bloc Confirmation 1-Clic ou Tampon Certifié */}
              {isConfirmed ? (
                <div className="rounded-2xl bg-emerald-50 border-2 border-emerald-600 p-4 text-center space-y-1.5">
                  <div className="inline-flex items-center gap-1.5 text-emerald-900 font-bold text-sm">
                    <CheckCircle2 className="w-5 h-5 text-emerald-700" strokeWidth={2.25} />
                    <span>{isSupplier ? 'RÉCEPTION CONFIRMÉE' : 'PAIEMENT CONFIRMÉ'}</span>
                  </div>
                  <p className="text-xs font-mono text-emerald-900">
                    Confirmé par <strong>{receipt.confirmed_by_name || receipt.counterparty_name}</strong>
                  </p>
                  <p className="text-[11px] font-mono text-emerald-700">
                    Le {formatDateTime(receipt.confirmed_at)}
                  </p>
                  <p className="text-[10px] font-mono text-stone-500 pt-1">
                    Réf. {receipt.token.slice(0, 8).toUpperCase()}
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-xs text-amber-900 bg-amber-50 border border-amber-300 rounded-xl px-3 py-2 font-medium">
                    <Clock className="w-4 h-4 text-amber-700 flex-shrink-0" />
                    <span>
                      {isSupplier
                        ? 'En attente de votre confirmation de réception.'
                        : 'Cliquez ci-dessous pour confirmer ce règlement.'}
                    </span>
                  </div>

                  <div>
                    <label className="block text-[11px] font-mono font-bold text-stone-700 uppercase mb-1">
                      Votre nom (pour le reçu) :
                    </label>
                    <input
                      type="text"
                      value={confirmerName}
                      onChange={(e) => setConfirmerName(e.target.value)}
                      placeholder={receipt.counterparty_name}
                      className="w-full px-3.5 py-2.5 bg-white border border-amber-300 rounded-xl text-sm font-semibold text-stone-900 focus:outline-none focus:border-[#064e3b]"
                    />
                  </div>

                  {error && (
                    <p className="text-xs text-rose-700 font-semibold text-center">{error}</p>
                  )}

                  <button
                    type="button"
                    onClick={handleConfirm}
                    disabled={isConfirming}
                    className="print:hidden w-full py-3.5 px-4 rounded-2xl bg-[#064e3b] hover:bg-[#075e47] text-[#fbbf24] font-bold text-sm shadow-lg active:scale-[0.98] transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {isConfirming ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-5 h-5" strokeWidth={2.25} />
                    )}
                    <span>
                      {isSupplier
                        ? `Je confirme avoir reçu ${formatFcfa(receipt.amount_paid)}`
                        : `Je confirme ce paiement de ${formatFcfa(receipt.amount_paid)}`}
                    </span>
                  </button>
                </div>
              )}

              {/* Boutons Image PNG & Imprimer / PDF */}
              <div className="pt-1 grid grid-cols-1 sm:grid-cols-2 gap-2 print:hidden">
                <button
                  type="button"
                  onClick={() =>
                    shareOrDownloadReceiptPng(
                      {
                        title: isSupplier ? 'REÇU DE PAIEMENT FOURNISSEUR' : 'REÇU DE RÈGLEMENT CLIENT',
                        shopName: receipt.shop_name,
                        dateStr: formatDateTime(receipt.created_at),
                        counterpartyLabel: isSupplier ? 'Fournisseur' : 'Client',
                        counterpartyName: receipt.counterparty_name,
                        items: [
                          {
                            label: receipt.notes || (isSupplier ? 'Règlement compte fournisseur' : 'Règlement compte client'),
                            amount: Number(receipt.amount_paid) || 0,
                          },
                        ],
                        total: Number(receipt.amount_paid) || 0,
                        paid: Number(receipt.amount_paid) || 0,
                        debt: Number(receipt.remaining_debt) || 0,
                        confirmedBy: receipt.confirmed_at
                          ? `Confirmé par ${receipt.confirmed_by_name || receipt.counterparty_name} le ${formatDateTime(receipt.confirmed_at)}`
                          : undefined,
                        reference: receipt.token.slice(0, 8).toUpperCase(),
                      },
                      `recu-${receipt.counterparty_name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`
                    )
                  }
                  className="w-full py-2.5 px-3 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] transition-colors"
                >
                  <ImageDown className="w-4 h-4 text-[#064e3b]" strokeWidth={1.75} />
                  <span>Image Reçu (PNG)</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="w-full py-2.5 px-3 rounded-xl bg-white hover:bg-amber-50 text-stone-800 border border-amber-300 font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] transition-colors"
                >
                  <Printer className="w-4 h-4 text-[#064e3b]" strokeWidth={1.75} />
                  <span>Imprimer / PDF</span>
                </button>
              </div>
            </>
          ) : null}
        </div>

        {/* Footer viral discret */}
        <div className="text-center text-xs text-emerald-100/85 print:text-stone-500 space-y-1">
          <p>
            Reçu numérique généré par{' '}
            <Link href="/" className="font-bold text-[#fbbf24] underline underline-offset-2">
              Cahier Numérique
            </Link>
          </p>
        </div>
      </div>
    </main>
  )
}
