/**
 * receiptImageGenerator.ts
 *
 * Génère une image PNG haute résolution (reçu officiel design Wave / Stripe / Cuir Émeraude)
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

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + w - r, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + r)
  ctx.lineTo(x + w, y + h - r)
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  ctx.lineTo(x + r, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - r)
  ctx.lineTo(x, y + r)
  ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.closePath()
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

function getShopMonogram(name: string): string {
  const parts = (name || 'CN').trim().split(/\s+/).filter(Boolean)
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase()
  return (name || 'CN').trim().slice(0, 2).toUpperCase()
}

export async function generateReceiptPngBlob(input: VisualReceiptInput): Promise<Blob | null> {
  if (typeof document === 'undefined') return null

  const W = 820
  const pad = 34
  const cardX = pad
  const cardW = W - pad * 2
  const itemRowH = 56
  const itemsHeight = Math.max(1, input.items.length) * itemRowH
  const extraDebt = input.debt && input.debt > 0 ? 60 : 0
  const extraConfirmed = input.confirmedBy ? 76 : 0
  const cardH = 648 + itemsHeight + extraDebt + extraConfirmed
  const H = cardH + pad * 2

  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  // 1. Arrière-plan doux (pour ressortir proprement en mode clair ET mode sombre WhatsApp)
  ctx.fillStyle = '#e7efe9'
  ctx.fillRect(0, 0, W, H)

  // 2. Carte Ticket Blanche avec ombre portée douce
  ctx.save()
  ctx.shadowColor = 'rgba(6, 78, 59, 0.16)'
  ctx.shadowBlur = 28
  ctx.shadowOffsetY = 10
  roundRect(ctx, cardX, pad, cardW, cardH, 28)
  ctx.fillStyle = '#ffffff'
  ctx.fill()
  ctx.restore()

  // Clip à l'intérieur de la carte arrondie
  ctx.save()
  roundRect(ctx, cardX, pad, cardW, cardH, 28)
  ctx.clip()

  // 3. Entête Cuir Émeraude avec monogramme Or
  const headerH = 224
  const grad = ctx.createLinearGradient(cardX, pad, cardX + cardW, pad + headerH)
  grad.addColorStop(0, '#043d2e')
  grad.addColorStop(1, '#065f46')
  ctx.fillStyle = grad
  ctx.fillRect(cardX, pad, cardW, headerH)

  // Liseré Or laiton
  ctx.fillStyle = '#f59e0b'
  ctx.fillRect(cardX, pad + headerH - 5, cardW, 5)

  // Signature marque Cahier Numérique en haut à droite (badge discret premium)
  const topBrandText = 'CAHIER NUMÉRIQUE'
  ctx.font = 'bold 11px monospace'
  const tbw = ctx.measureText(topBrandText).width + 22
  roundRect(ctx, cardX + cardW - tbw - 20, pad + 18, tbw, 24, 12)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.12)'
  ctx.fill()
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.45)'
  ctx.lineWidth = 1
  ctx.stroke()
  ctx.textAlign = 'center'
  ctx.fillStyle = '#fde68a'
  ctx.fillText(topBrandText, cardX + cardW - tbw / 2 - 20, pad + 34)

  // Monogramme circulaire Or
  const cx = W / 2
  const cy = pad + 58
  ctx.beginPath()
  ctx.arc(cx, cy, 28, 0, Math.PI * 2)
  ctx.fillStyle = '#faf5e8'
  ctx.fill()
  ctx.lineWidth = 3
  ctx.strokeStyle = '#f59e0b'
  ctx.stroke()

  ctx.fillStyle = '#064e3b'
  ctx.font = 'bold 22px monospace'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(getShopMonogram(input.shopName), cx, cy + 1)
  ctx.textBaseline = 'alphabetic'

  // Nom de la boutique (héro)
  ctx.fillStyle = '#ffffff'
  ctx.font = 'bold 34px system-ui, -apple-system, sans-serif'
  ctx.fillText((input.shopName || 'Ma Boutique').slice(0, 26), cx, pad + 128)

  // Sous-titre contact / adresse
  const contactLine = [input.shopAddress, input.shopPhone].filter(Boolean).join('  •  ')
  ctx.fillStyle = '#a7f3d0'
  ctx.font = '600 15px monospace'
  ctx.fillText(contactLine || 'Reçu officiel certifié', cx, pad + 158)

  // Pilule type de reçu
  const badgeText = (input.title || 'REÇU DE CAISSE').toUpperCase()
  ctx.font = 'bold 13px monospace'
  const bw = Math.min(cardW - 80, ctx.measureText(badgeText).width + 32)
  roundRect(ctx, cx - bw / 2, pad + 174, bw, 26, 13)
  ctx.fillStyle = 'rgba(245, 158, 11, 0.2)'
  ctx.fill()
  ctx.strokeStyle = '#fbbf24'
  ctx.lineWidth = 1.2
  ctx.stroke()
  ctx.fillStyle = '#fde68a'
  ctx.fillText(badgeText, cx, pad + 192)

  // 4. Grille Métadonnées 2x2 sur Papier Ivoire doux
  let y = pad + headerH + 26
  const innerX = cardX + 34
  const innerW = cardW - 68

  roundRect(ctx, innerX, y, innerW, 112, 16)
  ctx.fillStyle = '#faf7f0'
  ctx.fill()
  ctx.strokeStyle = '#e7dcc5'
  ctx.lineWidth = 1.5
  ctx.stroke()

  // Ligne 1 : Client/Fournisseur + Statut
  ctx.textAlign = 'left'
  ctx.fillStyle = '#78716c'
  ctx.font = 'bold 12px monospace'
  ctx.fillText((input.counterpartyLabel || 'CLIENT').toUpperCase(), innerX + 18, y + 26)
  ctx.fillStyle = '#1c1917'
  ctx.font = 'bold 19px system-ui, -apple-system, sans-serif'
  ctx.fillText((input.counterpartyName || 'Client').slice(0, 24), innerX + 18, y + 50)

  const statusText = input.confirmedBy
    ? 'CONFIRMÉ ✓'
    : input.debt && input.debt > 0
    ? 'ACOMPTE / CRÉDIT'
    : input.statusStamp || 'PAYÉ ✓'
  const isWarn = Boolean(input.debt && input.debt > 0 && !input.confirmedBy)
  ctx.font = 'bold 13px monospace'
  const sw = ctx.measureText(statusText).width + 24
  roundRect(ctx, innerX + innerW - sw - 18, y + 18, sw, 28, 14)
  ctx.fillStyle = isWarn ? '#fff1f2' : '#d1fae5'
  ctx.fill()
  ctx.strokeStyle = isWarn ? '#fda4af' : '#6ee7b7'
  ctx.lineWidth = 1.2
  ctx.stroke()
  ctx.textAlign = 'center'
  ctx.fillStyle = isWarn ? '#be123c' : '#065f46'
  ctx.fillText(statusText, innerX + innerW - sw / 2 - 18, y + 37)

  // Ligne 2 : Date & Réf
  ctx.textAlign = 'left'
  ctx.fillStyle = '#78716c'
  ctx.font = '600 13px monospace'
  ctx.fillText(`DATE : ${input.dateStr}${input.timeStr ? ` à ${input.timeStr}` : ''}`, innerX + 18, y + 92)

  if (input.reference) {
    ctx.textAlign = 'right'
    ctx.fillStyle = '#57534e'
    ctx.font = 'bold 13px monospace'
    ctx.fillText(`N° ${input.reference}`, innerX + innerW - 18, y + 92)
  }

  // 5. Tableau des articles / paiements
  y += 142
  ctx.textAlign = 'left'
  ctx.fillStyle = '#78716c'
  ctx.font = 'bold 12px monospace'
  ctx.fillText('DÉSIGNATION', innerX + 6, y)
  ctx.textAlign = 'right'
  ctx.fillText('MONTANT', innerX + innerW - 6, y)

  y += 12
  ctx.strokeStyle = '#e7dcc5'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(innerX, y)
  ctx.lineTo(innerX + innerW, y)
  ctx.stroke()

  y += 32
  input.items.forEach((item, idx) => {
    if (idx % 2 === 1) {
      roundRect(ctx, innerX, y - 24, innerW, itemRowH - 6, 10)
      ctx.fillStyle = '#faf8f3'
      ctx.fill()
    }
    const labelText = item.qty && item.qty > 0 ? `${item.qty}× ${item.label}` : item.label
    ctx.textAlign = 'left'
    ctx.fillStyle = '#1c1917'
    ctx.font = '600 18px system-ui, -apple-system, sans-serif'
    const wrapped = wrapText(ctx, labelText, innerW - 210)
    ctx.fillText(wrapped[0] || labelText, innerX + 10, y)

    if (item.unitPrice && item.qty && item.qty > 1) {
      ctx.fillStyle = '#78716c'
      ctx.font = '500 13px monospace'
      ctx.fillText(`${formatPrice(item.unitPrice)} / unité`, innerX + 10, y + 19)
    }

    ctx.textAlign = 'right'
    ctx.font = 'bold 18px monospace'
    ctx.fillStyle = '#064e3b'
    ctx.fillText(formatPrice(item.amount), innerX + innerW - 10, y + 2)

    y += itemRowH
  })

  // 6. Encoches latérales style vrai ticket + ligne pointillée
  y += 6
  ctx.setLineDash([7, 6])
  ctx.strokeStyle = '#d6c5a3'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(innerX, y)
  ctx.lineTo(innerX + innerW, y)
  ctx.stroke()
  ctx.setLineDash([])

  // 7. Carte Total Émeraude Or
  y += 22
  roundRect(ctx, innerX, y, innerW, 74, 16)
  ctx.fillStyle = '#064e3b'
  ctx.fill()

  ctx.textAlign = 'left'
  ctx.fillStyle = '#a7f3d0'
  ctx.font = 'bold 13px monospace'
  ctx.fillText('MONTANT RÉGLÉ', innerX + 22, y + 28)
  ctx.fillStyle = '#ffffff'
  ctx.font = '600 14px system-ui, -apple-system, sans-serif'
  ctx.fillText('Encaissement certifié', innerX + 22, y + 52)

  ctx.textAlign = 'right'
  ctx.fillStyle = '#fbbf24'
  ctx.font = 'bold 30px monospace'
  ctx.fillText(formatPrice(input.paid), innerX + innerW - 22, y + 47)

  y += 90

  // Reste à payer si applicable
  if (input.debt && input.debt > 0) {
    roundRect(ctx, innerX, y, innerW, 44, 12)
    ctx.fillStyle = '#fff1f2'
    ctx.fill()
    ctx.strokeStyle = '#fda4af'
    ctx.lineWidth = 1.5
    ctx.stroke()

    ctx.textAlign = 'left'
    ctx.fillStyle = '#be123c'
    ctx.font = 'bold 15px monospace'
    ctx.fillText('Reste à payer après règlement', innerX + 16, y + 27)
    ctx.textAlign = 'right'
    ctx.font = 'bold 18px monospace'
    ctx.fillText(formatPrice(input.debt), innerX + innerW - 16, y + 28)
    y += 58
  }

  // Tampon de confirmation 1-clic
  if (input.confirmedBy) {
    roundRect(ctx, innerX, y, innerW, 56, 14)
    ctx.fillStyle = '#ecfdf5'
    ctx.fill()
    ctx.strokeStyle = '#059669'
    ctx.lineWidth = 2
    ctx.stroke()

    ctx.textAlign = 'center'
    ctx.fillStyle = '#065f46'
    ctx.font = 'bold 15px monospace'
    ctx.fillText(`✓ ${input.confirmedBy}`, cx, y + 34)
    y += 72
  }

  // Bandeau Footer Marque Cahier Numérique (visibilité organique sur chaque reçu)
  const footerH = 74
  const footerY = pad + cardH - footerH
  ctx.fillStyle = '#faf5e8'
  ctx.fillRect(cardX, footerY, cardW, footerH)
  ctx.fillStyle = '#e7dcc5'
  ctx.fillRect(cardX, footerY, cardW, 1.5)

  ctx.textAlign = 'center'
  ctx.fillStyle = '#57534e'
  ctx.font = '600 13px system-ui, -apple-system, sans-serif'
  ctx.fillText('Merci de votre confiance', cx, footerY + 24)

  const brandPillText = 'Propulsé et certifié par CAHIER NUMÉRIQUE'
  ctx.font = 'bold 13px monospace'
  const bpw = ctx.measureText(brandPillText).width + 34
  roundRect(ctx, cx - bpw / 2, footerY + 34, bpw, 28, 14)
  ctx.fillStyle = '#064e3b'
  ctx.fill()
  ctx.strokeStyle = '#f59e0b'
  ctx.lineWidth = 1.5
  ctx.stroke()
  ctx.fillStyle = '#fde68a'
  ctx.fillText(brandPillText, cx, footerY + 53)

  ctx.restore()

  // Encoches circulaires sur les bords gauche & droite (effet billet officiel)
  const notchY = pad + headerH + 26 + 142 + 12 + 32 + itemsHeight + 6
  ctx.fillStyle = '#e7efe9'
  ctx.beginPath()
  ctx.arc(cardX, notchY, 13, 0, Math.PI * 2)
  ctx.fill()
  ctx.beginPath()
  ctx.arc(cardX + cardW, notchY, 13, 0, Math.PI * 2)
  ctx.fill()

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
      // Annulation ou fallback téléchargement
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
