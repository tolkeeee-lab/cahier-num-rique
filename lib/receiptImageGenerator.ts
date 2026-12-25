/**
 * receiptImageGenerator.ts
 *
 * Génère une image PNG haute résolution (2x Retina) au format EXACT du modèle
 * "Reçu Billet" (400×760 logique = 800×1520 PNG) :
 * - Cadre extérieur Émeraude (#064e3b), padding 18px
 * - Billet papier crème (#fbf0d9), border-radius 18px, padding 24px
 * - En-tête : ★ ÉDITION BOUTIQUE ★ + Nom de la boutique géant (74px condensé)
 * - N° + Date, Client/Fournisseur, lignes numérotées séparées par filet 1px
 * - Ligne pointillée + encoches circulaires 28px gauche/droite
 * - TOTAL F CFA géant (42px) + ligne règlement/solde (12px)
 * - Tampon incliné à -7° (PAYÉ / ACOMPTE / ✓ CONFIRMÉ)
 * - Code-barres centré (44px) + pied de page avec le vrai logo Cahier Numérique
 */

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
  const words = text.split(/\s+/).filter(Boolean)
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

function formatNum(amount: number): string {
  return new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(Math.round(Number(amount) || 0))
}

/**
 * Dessine le vrai logo vectoriel officiel de Cahier Numérique (public/icon.svg)
 * directement sur le Canvas : netteté vectorielle parfaite, 100 % hors-ligne.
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

  roundRect(ctx, 0, 0, size, size, size * 0.22)
  ctx.fillStyle = '#ffffff'
  ctx.fill()
  ctx.strokeStyle = 'rgba(6, 78, 59, 0.25)'
  ctx.lineWidth = Math.max(0.8, size * 0.03)
  ctx.stroke()

  ctx.scale(scale, scale)
  ctx.translate(114.6, 88)
  ctx.scale(2.8, 2.8)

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

  ctx.fillStyle = '#ffffff'
  ;[30, 60, 90].forEach((cy) => {
    ctx.beginPath()
    ctx.arc(14, cy, 4.5, 0, Math.PI * 2)
    ctx.fill()
  })

  ctx.fillStyle = '#0E8F6E'
  ;[0, 18, 36, 54, 72, 90].forEach((ry) => ctx.fillRect(62, ry, 12, 12))
  ;[1.5, 19.5, 37.5, 55.5, 73.5].forEach((ry) => ctx.fillRect(80, ry, 9, 9))
  ;[3, 21].forEach((ry) => ctx.fillRect(95, ry, 6, 6))

  ctx.restore()
}

// Motif exact du code-barres du modèle (44px de haut, gap 2px)
const BARCODE_BARS = [
  2, 2, 3, 5, 1, 1, 5, 3, 2, 2, 5, 5, 5, 2, 2, 2, 5, 1, 1, 2, 1, 3, 1, 3, 5, 5, 5, 5, 5, 2, 3, 1,
  1, 2, 5, 2, 3, 5, 3, 5, 5, 3, 5, 2, 3, 1, 3, 2, 3, 1, 2, 3, 3, 1, 1, 5,
]

function drawExactBarcode(ctx: CanvasRenderingContext2D, centerX: number, y: number, height: number) {
  const gap = 2
  const totalW = BARCODE_BARS.reduce((a, b) => a + b, 0) + (BARCODE_BARS.length - 1) * gap
  let x = centerX - totalW / 2
  ctx.fillStyle = '#1b1b1b'
  for (const w of BARCODE_BARS) {
    ctx.fillRect(x, y, w, height)
    x += w + gap
  }
}

export async function generateReceiptPngBlob(input: VisualReceiptInput): Promise<Blob | null> {
  if (typeof document === 'undefined') return null

  // Proportions EXACTES du modèle envoyé : 400 × 760 logique (rendu 2× Retina = 800 × 1520)
  const DPR = 2
  const W = 400
  const framePad = 18
  const cardX = framePad
  const cardY = framePad
  const cardW = W - framePad * 2 // 364
  const innerPad = 24
  const innerX = cardX + innerPad // 42
  const innerW = cardW - innerPad * 2 // 316
  const cx = W / 2 // 200

  const FRAME_COLOR = '#064e3b' // Émeraude Cahier Numérique
  const ACCENT_COLOR = '#064e3b'
  const PAPER_COLOR = '#fbf0d9' // Papier crème exact du modèle
  const INK_COLOR = '#1b1b1b'

  // Calcul dynamique si plus de 4 articles (sinon exactement 760px de haut)
  const itemRowH = 38
  const extraItems = Math.max(0, input.items.length - 4)
  const extraConfirmed = input.confirmedBy ? 24 : 0
  const H = 760 + extraItems * itemRowH + extraConfirmed
  const cardH = H - framePad * 2

  const canvas = document.createElement('canvas')
  canvas.width = W * DPR
  canvas.height = H * DPR
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  ctx.scale(DPR, DPR)

  // 1. Cadre extérieur plein (padding: 18px)
  ctx.fillStyle = FRAME_COLOR
  ctx.fillRect(0, 0, W, H)

  // 2. Carte billet crème arrondie (border-radius: 18px)
  roundRect(ctx, cardX, cardY, cardW, cardH, 18)
  ctx.fillStyle = PAPER_COLOR
  ctx.fill()

  ctx.save()
  roundRect(ctx, cardX, cardY, cardW, cardH, 18)
  ctx.clip()

  // 3. En-tête : Vrai logo Cahier Numérique + ★ ÉDITION BOUTIQUE ★
  let y = cardY + innerPad
  const topLogoSize = 20
  const overlineText = (input.title || 'ÉDITION BOUTIQUE').toUpperCase()
  const overlineFull = `★ ${overlineText.slice(0, 26)} ★`
  ctx.font = '600 10.5px "DM Mono", ui-monospace, monospace'
  const overW = ctx.measureText(overlineFull).width
  const headerBrandW = topLogoSize + 8 + overW
  drawCahierNumeriqueLogo(ctx, cx - headerBrandW / 2, y - 3, topLogoSize)
  ctx.textAlign = 'left'
  ctx.fillStyle = INK_COLOR
  ctx.fillText(overlineFull, cx - headerBrandW / 2 + topLogoSize + 8, y + 11)

  // 4. Nom de la boutique géant (74px condensé, line-height 0.9, exactement comme le modèle)
  y += 22
  const shopUpper = (input.shopName || 'MA BOUTIQUE').trim().toUpperCase()
  ctx.textAlign = 'center'
  ctx.fillStyle = ACCENT_COLOR
  const titleFontSize = shopUpper.length <= 10 ? 70 : shopUpper.length <= 16 ? 56 : 44
  ctx.font = `900 ${titleFontSize}px "Bebas Neue", "Arial Narrow", Impact, sans-serif`
  const titleLines = wrapText(ctx, shopUpper, innerW).slice(0, 2)
  const lineH = Math.round(titleFontSize * 0.92)
  titleLines.forEach((line, idx) => {
    ctx.fillText(line, cx, y + titleFontSize * 0.85 + idx * lineH)
  })
  y += titleFontSize * 0.9 + (titleLines.length - 1) * lineH

  // 5. Métadonnées : N° 0001 / Date + Client : [Nom]
  y += 28
  ctx.font = '500 13px "DM Mono", ui-monospace, monospace'
  ctx.fillStyle = INK_COLOR
  ctx.textAlign = 'left'
  ctx.fillText(input.reference ? `N° ${input.reference}` : 'N° 0001', innerX, y)
  ctx.textAlign = 'right'
  ctx.fillText(input.dateStr, innerX + innerW, y)

  y += 20
  ctx.textAlign = 'left'
  ctx.fillText(
    `${input.counterpartyLabel || 'Client'} : ${(input.counterpartyName || 'Client').slice(0, 28)}`,
    innerX,
    y
  )

  // 6. Lignes d'articles (padding: 10px 0, border-bottom: 1px solid ACCENT)
  y += 14
  input.items.forEach((item, idx) => {
    const qtyPart = item.qty && item.qty > 0 ? ` × ${item.qty}` : ''
    const label = `${idx + 1}. ${item.label}${qtyPart}`

    y += 22
    ctx.font = '500 13px "DM Mono", ui-monospace, monospace'
    ctx.fillStyle = INK_COLOR
    ctx.textAlign = 'left'
    const clipped = wrapText(ctx, label, innerW - 86)[0] || label
    ctx.fillText(clipped, innerX, y)

    ctx.textAlign = 'right'
    ctx.fillText(formatNum(item.amount), innerX + innerW, y)

    y += 12
    ctx.strokeStyle = ACCENT_COLOR
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(innerX, y)
    ctx.lineTo(innerX + innerW, y)
    ctx.stroke()
  })

  // 7. Séparateur pointillé (2px dashed #1b1b1b) + encoches 28px (dessinées après restore)
  const notchY = y + 26
  ctx.setLineDash([5, 4])
  ctx.strokeStyle = INK_COLOR
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(innerX, notchY)
  ctx.lineTo(innerX + innerW, notchY)
  ctx.stroke()
  ctx.setLineDash([])

  // 8. TOTAL F CFA géant (42px condensé)
  y = notchY + 46
  ctx.font = '900 40px "Bebas Neue", "Arial Narrow", Impact, sans-serif'
  ctx.fillStyle = INK_COLOR
  ctx.textAlign = 'left'
  ctx.fillText('TOTAL F CFA', innerX, y)

  ctx.textAlign = 'right'
  ctx.fillText(formatNum(input.paid), innerX + innerW, y)

  // 9. Ligne Espèces / Reste (12px mono)
  y += 22
  ctx.font = '500 12px "DM Mono", ui-monospace, monospace'
  ctx.fillStyle = INK_COLOR
  ctx.textAlign = 'left'
  ctx.fillText(`Payé ${formatNum(input.paid)}`, innerX, y)

  ctx.textAlign = 'right'
  if (input.debt && input.debt > 0) {
    ctx.fillStyle = '#b91c1c'
    ctx.font = '700 12px "DM Mono", ui-monospace, monospace'
    ctx.fillText(`Reste ${formatNum(input.debt)}`, innerX + innerW, y)
  } else {
    ctx.fillText('Soldé 0', innerX + innerW, y)
  }

  // 10. Tampon incliné à -7° (border: 3px solid, border-radius: 8px, 34px)
  y += 50
  const stampText = input.confirmedBy
    ? 'CONFIRMÉ'
    : input.debt && input.debt > 0
    ? 'ACOMPTE'
    : 'PAYÉ'
  const stampColor = input.debt && input.debt > 0 && !input.confirmedBy ? '#b91c1c' : ACCENT_COLOR

  ctx.save()
  ctx.translate(cx, y)
  ctx.rotate((-7 * Math.PI) / 180)
  ctx.font = '900 32px "Bebas Neue", "Arial Narrow", Impact, sans-serif'
  const stW = ctx.measureText(stampText).width + 36
  const stH = 42
  roundRect(ctx, -stW / 2, -stH / 2, stW, stH, 8)
  ctx.strokeStyle = stampColor
  ctx.lineWidth = 3
  ctx.stroke()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = stampColor
  ctx.fillText(stampText, 0, 2)
  ctx.restore()
  ctx.textBaseline = 'alphabetic'

  if (input.confirmedBy) {
    y += 38
    ctx.textAlign = 'center'
    ctx.fillStyle = '#065f46'
    ctx.font = '600 10.5px "DM Mono", ui-monospace, monospace'
    ctx.fillText(`✓ ${input.confirmedBy.slice(0, 48)}`, cx, y)
  }

  // 11. Code-barres en bas (exactement 44px de haut, collé au bas avec margin-top: auto)
  const footerLineH = 44
  const barcodeY = cardY + cardH - innerPad - footerLineH - 46
  drawExactBarcode(ctx, cx, barcodeY, 44)

  // 12. Pied de page : MERCI · [Adresse] · [Téléphone] + vrai logo Cahier Numérique
  const contactParts = ['MERCI', input.shopAddress, input.shopPhone].filter(Boolean)
  ctx.textAlign = 'center'
  ctx.fillStyle = INK_COLOR
  ctx.font = '500 10.5px "DM Mono", ui-monospace, monospace'
  ctx.fillText(contactParts.join(' · '), cx, cardY + cardH - innerPad - 22)

  // Ligne marque Cahier Numérique avec vrai logo
  const brandLogoSize = 16
  const brandStr = 'CAHIER NUMÉRIQUE'
  ctx.font = '700 10.5px "DM Mono", ui-monospace, monospace'
  const bStrW = ctx.measureText(brandStr).width
  const bTotalW = brandLogoSize + 6 + bStrW
  const bY = cardY + cardH - innerPad - 13
  drawCahierNumeriqueLogo(ctx, cx - bTotalW / 2, bY, brandLogoSize)
  ctx.textAlign = 'left'
  ctx.fillStyle = ACCENT_COLOR
  ctx.fillText(brandStr, cx - bTotalW / 2 + brandLogoSize + 6, bY + 12)

  ctx.restore()

  // 13. Encoches circulaires 28px (rayon 14px) sur les bords gauche & droite
  ctx.fillStyle = FRAME_COLOR
  ctx.beginPath()
  ctx.arc(cardX, notchY, 14, 0, Math.PI * 2)
  ctx.fill()
  ctx.beginPath()
  ctx.arc(cardX + cardW, notchY, 14, 0, Math.PI * 2)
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
