/**
 * receiptImageGenerator.ts
 *
 * Génère une vraie image PNG haute résolution (reçu officiel papier ivoire + cuir émeraude)
 * sans aucune dépendance externe, prête à être partagée directement en image sur WhatsApp
 * (Web Share API sur mobile) ou téléchargée sur PC.
 */

import { formatPrice } from '@/lib/penUtils'

export interface VisualReceiptInput {
  title?: string
  shopName: string
  shopPhone?: string
  shopAddress?: string
  dateStr: string
  timeStr?: string
  counterpartyLabel?: string
  counterpartyName: string
  items: Array<{ label: string; qty?: number; unitPrice?: number; amount: number }>
  total: number
  paid: number
  debt?: number
  statusStamp?: string
  confirmedBy?: string
  reference?: string
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/)
  const lines: string[] = []
  let current = ''
  for (const w of words) {
    const test = current ? `${current} ${w}` : w
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current)
      current = w
    } else {
      current = test
    }
  }
  if (current) lines.push(current)
  return lines
}

export async function generateReceiptPngBlob(input: VisualReceiptInput): Promise<Blob | null> {
  if (typeof document === 'undefined') return null

  const width = 760
  const itemLinesHeight = Math.max(1, input.items.length) * 52
  const extraConfirmed = input.confirmedBy ? 64 : 0
  const height = 520 + itemLinesHeight + extraConfirmed

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  // 1. Fond papier ivoire chaleureux
  ctx.fillStyle = '#faf5e8'
  ctx.fillRect(0, 0, width, height)

  // Bordure extérieure fine
  ctx.strokeStyle = '#d6c5a3'
  ctx.lineWidth = 4
  ctx.strokeRect(12, 12, width - 24, height - 24)

  // 2. Entête Cuir Émeraude + Liseré Or
  ctx.fillStyle = '#064e3b'
  ctx.fillRect(14, 14, width - 28, 150)
  ctx.fillStyle = '#f59e0b'
  ctx.fillRect(14, 160, width - 28, 6)

  // Titre du reçu
  ctx.fillStyle = '#fbbf24'
  ctx.font = 'bold 18px monospace'
  ctx.textAlign = 'center'
  ctx.fillText((input.title || 'REÇU OFFICIEL DE CAISSE').toUpperCase(), width / 2, 54)

  // Nom de la boutique
  ctx.fillStyle = '#ffffff'
  ctx.font = 'bold 34px system-ui, -apple-system, sans-serif'
  ctx.fillText((input.shopName || 'Ma Boutique').slice(0, 28), width / 2, 102)

  // Contact boutique
  const contactLine = [input.shopAddress, input.shopPhone].filter(Boolean).join('  •  ')
  ctx.fillStyle = '#a7f3d0'
  ctx.font = '600 17px monospace'
  ctx.fillText(contactLine || 'Cahier Numérique • Reçu certifié', width / 2, 138)

  // 3. Infos Date / Client
  let y = 206
  ctx.textAlign = 'left'
  ctx.fillStyle = '#57534e'
  ctx.font = '600 17px monospace'
  ctx.fillText(`Date : ${input.dateStr}${input.timeStr ? ` à ${input.timeStr}` : ''}`, 42, y)

  if (input.reference) {
    ctx.textAlign = 'right'
    ctx.fillText(`Réf. ${input.reference}`, width - 42, y)
  }

  y += 32
  ctx.textAlign = 'left'
  ctx.fillStyle = '#1c1917'
  ctx.font = 'bold 20px system-ui, -apple-system, sans-serif'
  ctx.fillText(`${input.counterpartyLabel || 'Client'} : ${input.counterpartyName}`, 42, y)

  // Séparateur pointillé
  y += 24
  ctx.setLineDash([8, 6])
  ctx.strokeStyle = '#d6c5a3'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(42, y)
  ctx.lineTo(width - 42, y)
  ctx.stroke()
  ctx.setLineDash([])

  // 4. Lignes d'articles / paiement
  y += 34
  ctx.fillStyle = '#78716c'
  ctx.font = 'bold 15px monospace'
  ctx.textAlign = 'left'
  ctx.fillText('DÉSIGNATION', 42, y)
  ctx.textAlign = 'right'
  ctx.fillText('MONTANT', width - 42, y)

  y += 30
  for (const item of input.items) {
    const labelText = item.qty && item.qty > 0 ? `${item.qty}× ${item.label}` : item.label
    ctx.textAlign = 'left'
    ctx.fillStyle = '#1c1917'
    ctx.font = '600 19px system-ui, -apple-system, sans-serif'
    const wrapped = wrapText(ctx, labelText, width - 250)
    ctx.fillText(wrapped[0] || labelText, 42, y)

    ctx.textAlign = 'right'
    ctx.font = 'bold 20px monospace'
    ctx.fillStyle = '#064e3b'
    ctx.fillText(formatPrice(item.amount), width - 42, y)

    if (item.unitPrice && item.qty && item.qty > 1) {
      ctx.textAlign = 'left'
      ctx.fillStyle = '#78716c'
      ctx.font = '500 14px monospace'
      ctx.fillText(`${formatPrice(item.unitPrice)} / unité`, 42, y + 20)
    }
    y += 52
  }

  // Séparateur avant totaux
  ctx.setLineDash([8, 6])
  ctx.strokeStyle = '#d6c5a3'
  ctx.beginPath()
  ctx.moveTo(42, y)
  ctx.lineTo(width - 42, y)
  ctx.stroke()
  ctx.setLineDash([])

  // 5. Bloc Totaux
  y += 42
  ctx.fillStyle = '#ecfdf5'
  ctx.fillRect(36, y - 30, width - 72, 62)
  ctx.strokeStyle = '#059669'
  ctx.lineWidth = 2
  ctx.strokeRect(36, y - 30, width - 72, 62)

  ctx.textAlign = 'left'
  ctx.fillStyle = '#064e3b'
  ctx.font = 'bold 22px system-ui, -apple-system, sans-serif'
  ctx.fillText('TOTAL PAYÉ', 56, y + 8)

  ctx.textAlign = 'right'
  ctx.fillStyle = '#064e3b'
  ctx.font = 'bold 28px monospace'
  ctx.fillText(formatPrice(input.paid), width - 56, y + 10)

  y += 58
  if (input.debt && input.debt > 0) {
    ctx.textAlign = 'left'
    ctx.fillStyle = '#be123c'
    ctx.font = 'bold 19px monospace'
    ctx.fillText('Reste à payer :', 42, y)
    ctx.textAlign = 'right'
    ctx.fillText(formatPrice(input.debt), width - 42, y)
    y += 34
  } else {
    ctx.textAlign = 'center'
    ctx.fillStyle = '#047857'
    ctx.font = 'bold 18px monospace'
    ctx.fillText(`✓ ${input.statusStamp || 'COMPTE SOLDÉ / PAYÉ'}`, width / 2, y)
    y += 32
  }

  if (input.confirmedBy) {
    ctx.fillStyle = '#d1fae5'
    ctx.fillRect(42, y - 10, width - 84, 46)
    ctx.strokeStyle = '#059669'
    ctx.lineWidth = 1.5
    ctx.strokeRect(42, y - 10, width - 84, 46)
    ctx.textAlign = 'center'
    ctx.fillStyle = '#065f46'
    ctx.font = 'bold 16px monospace'
    ctx.fillText(`✓ ${input.confirmedBy}`, width / 2, y + 19)
    y += 56
  }

  // Footer
  ctx.textAlign = 'center'
  ctx.fillStyle = '#78716c'
  ctx.font = '600 15px monospace'
  ctx.fillText('Merci de votre confiance • Reçu certifié par Cahier Numérique', width / 2, height - 34)

  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), 'image/png', 0.96))
}

export async function shareOrDownloadReceiptPng(
  input: VisualReceiptInput,
  filename = 'recu-cahier-numerique.png',
  shareText?: string
): Promise<'shared' | 'downloaded' | 'failed'> {
  const blob = await generateReceiptPngBlob(input)
  if (!blob) return 'failed'

  const file = new File([blob], filename, { type: 'image/png' })

  // 1. Mobile (Android / iPhone) : partage natif direct de l'IMAGE vers WhatsApp
  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [file] })
  ) {
    try {
      await navigator.share({
        title: `Reçu — ${input.shopName}`,
        text: shareText || `Reçu officiel de ${input.shopName}`,
        files: [file],
      })
      return 'shared'
    } catch {
      // L'utilisateur a annulé ou fallback téléchargement
    }
  }

  // 2. PC / Fallback : téléchargement immédiat de l'image PNG officielle
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 1500)
  return 'downloaded'
}
