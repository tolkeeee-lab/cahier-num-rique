import { supabaseClient, isSupabaseClientConfigured } from '@/lib/supabaseClient'
import { formatPrice } from '@/lib/penUtils'

export function normalizeReceiptPhone(input?: string): string {
  if (!input) return ''
  const raw = input.replace(/[^\d+]/g, '')
  if (!raw) return ''
  if (raw.startsWith('+')) return raw.slice(1)
  if (raw.startsWith('00') && raw.length >= 10) return raw.slice(2)
  if (raw.length === 10 && raw.startsWith('01')) return `229${raw}`
  if (raw.length === 8) return `229${raw}`
  if (raw.length === 10 && raw.startsWith('0')) return `225${raw}`
  return raw
}

export function getSavedDebtPhone(shopId: string | undefined, name: string): string {
  if (typeof window === 'undefined' || !name) return ''
  try {
    const raw = localStorage.getItem(`cahier_client_phones_${shopId || 'default'}`)
    if (!raw) return ''
    const map = JSON.parse(raw)
    return map[name.trim().toLowerCase()] || ''
  } catch {
    return ''
  }
}

export interface PaymentReceiptRecord {
  id: string
  token: string
  shop_id: string
  shop_name: string
  sale_id?: string | null
  counterparty_name: string
  counterparty_phone?: string | null
  receipt_type: 'supplier_payment' | 'client_payment'
  amount_paid: number
  remaining_debt: number
  notes?: string | null
  created_at: string
  confirmed_at?: string | null
  confirmed_by_name?: string | null
}

export async function fetchShopPaymentReceipts(shopId: string): Promise<PaymentReceiptRecord[]> {
  if (!shopId || !isSupabaseClientConfigured()) return []
  try {
    const { data, error } = await supabaseClient
      .from('payment_receipts')
      .select('*')
      .eq('shop_id', shopId)
      .order('created_at', { ascending: false })
      .limit(200)
    if (error || !Array.isArray(data)) return []
    return data as PaymentReceiptRecord[]
  } catch {
    return []
  }
}

export async function createPaymentReceipt(params: {
  shopId: string
  shopName: string
  saleId?: string
  counterpartyName: string
  counterpartyPhone?: string
  receiptType: 'supplier_payment' | 'client_payment'
  amountPaid: number
  remainingDebt: number
  notes?: string
}): Promise<PaymentReceiptRecord | null> {
  if (!params.shopId || !isSupabaseClientConfigured()) return null
  try {
    const { data, error } = await supabaseClient
      .from('payment_receipts')
      .insert({
        shop_id: params.shopId,
        shop_name: params.shopName || 'Ma Boutique',
        sale_id: params.saleId || null,
        counterparty_name: params.counterpartyName,
        counterparty_phone: params.counterpartyPhone || null,
        receipt_type: params.receiptType,
        amount_paid: Math.round(params.amountPaid),
        remaining_debt: Math.max(0, Math.round(params.remainingDebt)),
        notes: params.notes || null,
      })
      .select('*')
      .single()
    if (error || !data) return null
    return data as PaymentReceiptRecord
  } catch {
    return null
  }
}

export function buildReceiptUrl(token: string): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://cahier-num-rique.vercel.app'
  return `${origin}/recu/${token}`
}

export function buildReceiptWhatsAppUrl(params: {
  token: string
  shopName: string
  counterpartyName: string
  phone?: string
  receiptType: 'supplier_payment' | 'client_payment'
  amountPaid: number
  remainingDebt: number
}): string {
  const url = buildReceiptUrl(params.token)
  const isSupplier = params.receiptType === 'supplier_payment'
  const remainingText =
    params.remainingDebt <= 0 ? '0 FCFA (Compte soldé)' : formatPrice(params.remainingDebt)

  const message = isSupplier
    ? `Bonjour ${params.counterpartyName},\n\n*${params.shopName}* vient d'enregistrer un paiement de *${formatPrice(params.amountPaid)}* (Reste dû : *${remainingText}*).\n\nCliquez sur ce reçu certifié pour confirmer la réception :\n${url}`
    : `Bonjour ${params.counterpartyName},\n\nMerci pour votre règlement de *${formatPrice(params.amountPaid)}* chez *${params.shopName}* (Reste à payer : *${remainingText}*).\n\nVoici votre reçu officiel (cliquez pour confirmer) :\n${url}`

  const targetPhone = params.phone ? normalizeReceiptPhone(params.phone) : ''
  return targetPhone
    ? `https://wa.me/${targetPhone}?text=${encodeURIComponent(message)}`
    : `https://wa.me/?text=${encodeURIComponent(message)}`
}

export function openReceiptWhatsApp(params: {
  token: string
  shopName: string
  counterpartyName: string
  phone?: string
  receiptType: 'supplier_payment' | 'client_payment'
  amountPaid: number
  remainingDebt: number
}, preOpenedWindow?: Window | null): void {
  const waUrl = buildReceiptWhatsAppUrl(params)
  if (typeof window === 'undefined') return
  if (preOpenedWindow && !preOpenedWindow.closed) {
    preOpenedWindow.location.href = waUrl
  } else {
    const opened = window.open(waUrl, '_blank')
    if (!opened) {
      window.location.href = waUrl
    }
  }
}
