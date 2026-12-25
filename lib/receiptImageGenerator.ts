/**
 * receiptImageGenerator.ts
 *
 * Génère une image PNG haute résolution style "Ticket Collector" (cadre Émeraude profond,
 * papier ivoire #fbf0d9, encoches perforées, tampon incliné PAYÉ / CONFIRMÉ, code-barres
 * et vrai logo vectoriel Cahier Numérique) sans aucune dépendance externe.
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

/**
 * Dessine le vrai logo vectoriel officiel de Cahier Numérique (issu de public/icon.svg)
 * directement sur le Canvas : netteté parfaite, zéro dépendance réseau / CORS hors-ligne.
 */
function drawCahierNumeriqueLogo(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number
) {
  ctx.save()
  ctx.translate(x, y)
  const scale = size / 512

  // Fond carré arrondi blanc avec fine bordure or/émeraude
  roundRect(ctx, 0, 0, size, size, size * 0.22)
  ctx.fillStyle = '#ffffff'
  ctx.fill()
  ctx.strokeStyle = 'rgba(6, 78, 59, 0.22)'
  ctx.lineWidth = Math.max(1, size * 0.025)
  ctx.stroke()

  ctx.scale(scale, scale)
  ctx.translate(114.6, 88)
  ctx.scale(2.8, 2.8)

  // Tranche noire du cahier (path exact de public/icon.svg)
  ctx.fillStyle = '#111111'
  ctx.beginPath()
  ctx.moveTo(14, 0)
  ctx.lineTo(56, 0)
  ctx.lineTo(56, 120)
  ctx.lineTo(14, 120)
  ctx.quadraticCurveTo(0, 120, 0, 106)
  ctx.lineTo(0, 14)
  ctx.quadraticCurveTo(0, 0, 14, 0)
  ctx.closePath()
  ctx.fill()

  // 3 perforations blanches
  ctx.fillStyle = '#ffffff'
  ;[30, 60, 90].forEach((cy) => {
    ctx.beginPath()
    ctx.arc(14, cy, 4.5, 0, Math.PI * 2)
    ctx.fill()
  })

  // Pixels numériques émeraude (#0E8F6E)
  ctx.fillStyle = '#0E8F6E'
  ;[0, 18, 36, 54, 72, 90].forEach((ry) => ctx.fillRect(62, ry, 12, 12))
  ;[1.5, 19.5, 37.5, 55.5, 73.5].forEach((ry) => ctx.fillRect(80, ry, 9, 9))
  ;[3, 21].forEach((ry) => ctx.fillRect(95, ry, 6, 6))

  ctx.restore()
}

/**
 * Génère un code-barres décoratif déterministe à partir de la référence du reçu.
 */
function drawBarcode(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  y: number,
  height: number,
  seedStr: string
) {
  const widths: number[] = []
  let hash = 2166136261
  for (let i = 0; i < seedStr.length; i++) {
    hash ^= seedStr.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  const palette = [2, 3, 5, 2, 1, 4, 2, 6, 3, 2, 1, 5]
  for (let i = 0; i < 48; i++) {
    hash = Math.imul(hash ^ (i + 17), 16777619)
    widths.push(palette[Math.abs(hash) % palette.length])
  }
  const gap = 3
  const totalW = widths.reduce((a, b) => a + b, 0) + (widths.length - 1) * gap
  let x = centerX - totalW / 2
  ctx.fillStyle = '#1b1b1b'
  for (const w of widths) {
    ctx.fillRect(x, y, w, height)
    x += w + gap
  }
}

export async function generateReceiptPngBlob(input: VisualReceiptInput): Promise<Blob | null> {
  if (typeof document === 'undefined') return null

  const W = 780
  const framePad = 28
  const cardX = framePad
  const cardW = W - framePad * 2
  const innerPad = 42
  const innerX = cardX + innerPad
  const innerW = cardW - innerPad * 2
  const cx = W / 2

  const itemRowH = 58
  const itemsHeight = Math.max(1, input.items.length) * itemRowH
  const extraDebt = input.debt && input.debt > 0 ? 58 : 0
  const extraConfirmed = input.confirmedBy ? 54 : 0
  const shopDisplayName = (input.shopName || 'MA BOUTIQUE').trim().toUpperCase()
  const shopNameLines = shopDisplayName.length > 15 ? 2 : 1
  const headerExtraLine = shopNameLines === 2 ? 58 : 0

  const cardH = 665 + headerExtraLine + itemsHeight + extraDebt + extraConfirmed
  const H = cardH + framePad * 2

  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  // 1. Cadre extérieur Cuir Émeraude profond (inspiré du modèle billet collector)
  const bgGrad = ctx.createLinearGradient(0, 0, W, H)
  bgGrad.addColorStop(0, '#043d2e')
  bgGrad.addColorStop(1, '#065f46')
  ctx.fillStyle = bgGrad
  ctx.fillRect(0, 0, W, H)

  // 2. Carte Billet Papier Crème (#fbf0d9)
  ctx.save()
  ctx.shadowColor = 'rgba(0, 0, 0, 0.28)'
  ctx.shadowBlur = 24
  ctx.shadowOffsetY = 8
  roundRect(ctx, cardX, framePad, cardW, cardH, 26)
  ctx.fillStyle = '#fbf0d9'
  ctx.fill()
  ctx.restore()

  // Fine bordure Or intérieure
  ctx.save()
  roundRect(ctx, cardX + 8, framePad + 8, cardW - 16, cardH - 16, 20)
  ctx.strokeStyle = 'rgba(217, 119, 6, 0.28)'
  ctx.lineWidth = 1.5
  ctx.stroke()
  ctx.restore()

  // Clip à l'intérieur de la carte
  ctx.save()
  roundRect(ctx, cardX, framePad, cardW, cardH, 26)
  ctx.clip()

  // 3. Barre Marque supérieure avec VRAI logo Cahier Numérique
  let y = framePad + 30
  const topLogoSize = 36
  const topLabel = '★  CAHIER NUMÉRIQUE • REÇU CERTIFIÉ  ★'
  ctx.font = 'bold 14px monospace'
  const topLabelW = ctx.measureText(topLabel).width
  const groupW = topLogoSize + 12 + topLabelW
  const groupX = cx - groupW / 2

  drawCahierNumeriqueLogo(ctx, groupX, y, topLogoSize)
  ctx.textAlign = 'left'
  ctx.fillStyle = '#064e3b'
  ctx.fillText(topLabel, groupX + topLogoSize + 12, y + 23)

  // 4. Nom de la Boutique (Typographie Héro condensée style Billet Collector)
  y += 88
  ctx.textAlign = 'center'
  ctx.fillStyle = '#064e3b'
  ctx.font = '900 62px "Arial Narrow", Impact, system-ui, -apple-system, sans-serif'
  const wrappedTitle = wrapText(ctx, shopDisplayName, innerW)
  const titleLines = wrappedTitle.slice(0, 2)
  titleLines.forEach((line, idx) => {
    ctx.fillText(line, cx, y + idx * 60)
  })
  y += (titleLines.length - 1) * 60

  // Sous-titre type de reçu + contact boutique
  y += 28
  const badgeText = (input.title || 'REÇU DE CAISSE').toUpperCase()
  ctx.font = 'bold 14px monospace'
  const bw = Math.min(innerW, ctx.measureText(badgeText).width + 36)
  roundRect(ctx, cx - bw / 2, y - 16, bw, 28, 14)
  ctx.fillStyle = '#064e3b'
  ctx.fill()
  ctx.strokeStyle = '#f59e0b'
  ctx.lineWidth = 1.5
  ctx.stroke()
  ctx.fillStyle = '#fde68a'
  ctx.fillText(badgeText, cx, y + 3)

  const contactLine = [input.shopAddress, input.shopPhone].filter(Boolean).join('  ·  ')
  if (contactLine) {
    y += 30
    ctx.fillStyle = '#57534e'
    ctx.font = '600 14px monospace'
    ctx.fillText(contactLine, cx, y)
  }

  // 5. Bloc Métadonnées (N°, Date, Client / Fournisseur)
  y += 34
  ctx.textAlign = 'left'
  ctx.fillStyle = '#1b1b1b'
  ctx.font = 'bold 16px monospace'
  ctx.fillText(input.reference ? `N° ${input.reference}` : 'REÇU OFFICIEL', innerX, y)

  ctx.textAlign = 'right'
  ctx.font = '600 16px monospace'
  ctx.fillText(`${input.dateStr}${input.timeStr ? ` · ${input.timeStr}` : ''}`, innerX + innerW, y)

  y += 28
  ctx.textAlign = 'left'
  ctx.fillStyle = '#57534e'
  ctx.font = '600 16px monospace'
  const cpPrefix = `${input.counterpartyLabel || 'Client'} : `
  ctx.fillText(cpPrefix, innerX, y)
  const prefixW = ctx.measureText(cpPrefix).width
  ctx.fillStyle = '#1b1b1b'
  ctx.font = 'bold 17px monospace'
  ctx.fillText((input.counterpartyName || 'Client').slice(0, 32), innerX + prefixW, y)

  // Filet Émeraude d'ouverture de tableau
  y += 18
  ctx.strokeStyle = '#064e3b'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(innerX, y)
  ctx.lineTo(innerX + innerW, y)
  ctx.stroke()

  // 6. Lignes d'articles numérotées (style Billet)
  y += 36
  input.items.forEach((item, idx) => {
    const qtySuffix = item.qty && item.qty > 0 ? ` × ${item.qty}` : ''
    const rowLabel = `${idx + 1}. ${item.label}${qtySuffix}`

    ctx.textAlign = 'left'
    ctx.fillStyle = '#1b1b1b'
    ctx.font = '600 19px monospace'
    const wrapped = wrapText(ctx, rowLabel, innerW - 190)
    ctx.fillText(wrapped[0] || rowLabel, innerX, y)

    if (item.unitPrice && item.qty && item.qty > 1) {
      ctx.fillStyle = '#78716c'
      ctx.font = '500 13px monospace'
      ctx.fillText(`${formatPrice(item.unitPrice)} / unité`, innerX + 26, y + 20)
    }

    ctx.textAlign = 'right'
    ctx.fillStyle = '#064e3b'
    ctx.font = 'bold 20px monospace'
    ctx.fillText(formatPrice(item.amount), innerX + innerW, y)

    // Filet de séparation entre lignes
    const lineY = y + 28
    ctx.strokeStyle = 'rgba(6, 78, 59, 0.25)'
    ctx.lineWidth = 1.2
    ctx.beginPath()
    ctx.moveTo(innerX, lineY)
    ctx.lineTo(innerX + innerW, lineY)
    ctx.stroke()

    y += itemRowH
  })

  // 7. Ligne de perforation pointillée (encoches dessinées après restore)
  const notchY = y + 10
  ctx.setLineDash([8, 6])
  ctx.strokeStyle = '#1b1b1b'
  ctx.lineWidth = 2.5
  ctx.beginPath()
  ctx.moveTo(innerX, notchY)
  ctx.lineTo(innerX + innerW, notchY)
  ctx.stroke()
  ctx.setLineDash([])

  // 8. Ligne TOTAL géante façon Billet Collector
  y = notchY + 56
  ctx.textAlign = 'left'
  ctx.fillStyle = '#1b1b1b'
  ctx.font = '900 42px "Arial Narrow", Impact, system-ui, -apple-system, sans-serif'
  ctx.fillText('TOTAL F CFA', innerX, y)

  ctx.textAlign = 'right'
  ctx.fillStyle = '#064e3b'
  ctx.font = '900 44px "Arial Narrow", Impact, monospace'
  const paidNum = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(Math.round(input.paid || 0))
  ctx.fillText(paidNum, innerX + innerW, y)

  y += 28
  ctx.textAlign = 'left'
  ctx.fillStyle = '#57534e'
  ctx.font = '600 15px monospace'
  ctx.fillText(`Montant réglé : ${formatPrice(input.paid)}`, innerX, y)
  ctx.textAlign = 'right'
  ctx.fillText(
    input.debt && input.debt > 0 ? `Reste dû : ${formatPrice(input.debt)}` : 'Compte soldé',
    innerX + innerW,
    y
  )

  // Pastille rouge si reste à payer
  if (input.debt && input.debt > 0) {
    y += 18
    roundRect(ctx, innerX, y, innerW, 42, 12)
    ctx.fillStyle = '#fff1f2'
    ctx.fill()
    ctx.strokeStyle = '#fda4af'
    ctx.lineWidth = 1.5
    ctx.stroke()

    ctx.textAlign = 'left'
    ctx.fillStyle = '#be123c'
    ctx.font = 'bold 15px monospace'
    ctx.fillText('RESTE À PAYER APRÈS RÈGLEMENT', innerX + 16, y + 26)
    ctx.textAlign = 'right'
    ctx.font = 'bold 18px monospace'
    ctx.fillText(formatPrice(input.debt), innerX + innerW - 16, y + 27)
    y += 50
  }

  // 9. Tampon incliné authentique (-6°) : CONFIRMÉ / PAYÉ / ACOMPTE
  y += 56
  const stampLabel = input.confirmedBy
    ? '✓ CONFIRMÉ'
    : input.debt && input.debt > 0
    ? 'ACOMPTE / CRÉDIT'
    : 'PAYÉ'
  const stampColor = input.confirmedBy
    ? '#065f46'
    : input.debt && input.debt > 0
    ? '#b91c1c'
    : '#064e3b'

  ctx.save()
  ctx.translate(cx, y)
  ctx.rotate((-6 * Math.PI) / 180)
  ctx.font = '900 38px "Arial Narrow", Impact, system-ui, sans-serif'
  const stW = ctx.measureText(stampLabel).width + 44
  const stH = 54
  roundRect(ctx, -stW / 2, -stH / 2, stW, stH, 10)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.55)'
  ctx.fill()
  ctx.strokeStyle = stampColor
  ctx.lineWidth = 4
  ctx.stroke()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = stampColor
  ctx.fillText(stampLabel, 0, 2)
  ctx.restore()
  ctx.textBaseline = 'alphabetic'

  if (input.confirmedBy) {
    y += 54
    ctx.textAlign = 'center'
    ctx.fillStyle = '#065f46'
    ctx.font = 'bold 14px monospace'
    ctx.fillText(input.confirmedBy, cx, y)
  }

  // 10. Code-barres authentique + Pied de page avec vrai logo Cahier Numérique
  const barcodeY = framePad + cardH - 122
  drawBarcode(
    ctx,
    cx,
    barcodeY,
    46,
    `${input.shopName}-${input.reference || ''}-${input.paid}-${input.dateStr}`
  )

  const footerY = framePad + cardH - 56
  const smallLogoSize = 26
  const footerText = 'Propulsé et certifié par CAHIER NUMÉRIQUE'
  ctx.font = 'bold 14px monospace'
  const ftW = ctx.measureText(footerText).width
  const pillW = smallLogoSize + 10 + ftW + 28
  const pillX = cx - pillW / 2

  roundRect(ctx, pillX, footerY, pillW, 38, 19)
  ctx.fillStyle = '#064e3b'
  ctx.fill()
  ctx.strokeStyle = '#f59e0b'
  ctx.lineWidth = 1.5
  ctx.stroke()

  drawCahierNumeriqueLogo(ctx, pillX + 10, footerY + 6, smallLogoSize)
  ctx.textAlign = 'left'
  ctx.fillStyle = '#fde68a'
  ctx.fillText(footerText, pillX + 10 + smallLogoSize + 10, footerY + 24)

  ctx.restore()

  // 11. Encoches circulaires de perforation (couleur du cadre Émeraude)
  ctx.fillStyle = '#054e3a'
  ctx.beginPath()
  ctx.arc(cardX, notchY, 18, 0, Math.PI * 2)
  ctx.fill()
  ctx.beginPath()
  ctx.arc(cardX + cardW, notchY, 18, 0, Math.PI * 2)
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

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    const canShareFiles =
      typeof navigator.canShare === 'function' ? navigator.canShare({ files: [file] }) : false
    if (canShareFiles) {
      try {
        await navigator.share({
          files: [file],
          title: input.title || 'Reçu Officiel',
          text: shareText || `Reçu officiel de ${input.shopName} — Cahier Numérique`,
        })
        return 'shared'
      } catch (err: any) {
        if (err?.name === 'AbortError') return 'shared'
      }
    }
  }

  try {
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    setTimeout(() => URL.revokeObjectURL(url), 4000)
    return 'downloaded'
  } catch {
    return 'failed'
  }
}
