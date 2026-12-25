import { getTodayDateString } from './dateUtils'
import { generateSyscohadaJournal } from './syscohadaEngine'

export interface SaleExportItem {
  id: string
  date: string
  time?: string
  client?: string
  total: number
  paid: number
  debt: number
  status: string
  type: string
  pen_color?: string
  notes?: string
  articles?: Array<{
    name: string
    quantity: number
    unit_price: number
  }>
}

export interface ProductExportItem {
  id?: string
  name: string
  category?: string
  barcode?: string
  unit_cost?: number
  purchase_price?: number
  unit_price?: number
  selling_price?: number
  initial_stock?: number
  current_stock?: number
  stock_quantity?: number
  alert_threshold?: number
  min_stock_alert?: number
  unit?: string
}

/**
 * Exporte le catalogue de stock en fichier CSV compatible Excel (UTF-8 BOM).
 */
export function exportProductsToCSV(
  products: ProductExportItem[],
  shopName: string = 'Cahier_Numerique'
) {
  if (products.length === 0) {
    alert("Aucun produit disponible à exporter.")
    return
  }

  const headers = [
    "Nom du Produit",
    "Catégorie",
    "Code-Barres / Réf",
    "Prix d'Achat (F)",
    "Prix de Vente (F)",
    "Marge Unitaire (F)",
    "Stock Actuel",
    "Unité",
    "Seuil d'Alerte",
    "Valeur Stock Vente (F)",
    "Valeur Stock Achat (F)",
    "Statut Stock"
  ]

  const rows = products.map(p => {
    const buyPrice = Number(p.unit_cost ?? p.purchase_price ?? 0)
    const sellPrice = Number(p.unit_price ?? p.selling_price ?? 0)
    const margin = sellPrice - buyPrice
    const stock = Number(p.current_stock ?? p.stock_quantity ?? p.initial_stock ?? 0)
    const threshold = Number(p.alert_threshold ?? p.min_stock_alert ?? 0)
    const unit = p.unit || 'unité'

    let status = 'En Stock'
    if (stock <= 0) {
      status = 'Rupture'
    } else if (threshold > 0 && stock <= threshold) {
      status = 'Alerte Faible'
    }

    const cleanName = (p.name || '').replace(/[\r\n]+/g, ' ').replace(/"/g, '""')
    const cleanCat = (p.category || 'Général').replace(/[\r\n]+/g, ' ').replace(/"/g, '""')
    const cleanBarcode = (p.barcode || '—').replace(/[\r\n]+/g, ' ').replace(/"/g, '""')

    return [
      `"${cleanName}"`,
      `"${cleanCat}"`,
      `"${cleanBarcode}"`,
      buyPrice,
      sellPrice,
      margin,
      stock,
      `"${unit}"`,
      threshold,
      stock * sellPrice,
      stock * buyPrice,
      `"${status}"`
    ]
  })

  const csvContent = "\uFEFF" + [headers.join(","), ...rows.map(e => e.join(","))].join("\n")
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" })
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  const cleanShopName = shopName.replace(/[^a-zA-Z0-9_-]/g, '_')
  const dateStr = getTodayDateString()

  link.setAttribute("href", url)
  link.setAttribute("download", `Inventaire_Stock_${cleanShopName}_${dateStr}.csv`)
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
}

/**
 * Exporte une liste de ventes en fichier CSV compatible Excel (UTF-8 BOM).
 */
export function exportSalesToCSV(
  sales: SaleExportItem[],
  periodLabel: string = 'Toutes_les_ventes',
  shopName: string = 'Cahier_Numerique'
) {
  if (sales.length === 0) {
    alert("Aucune vente disponible à exporter pour cette période.")
    return
  }

  const headers = [
    "Date",
    "Heure",
    "Client",
    "Type de Transaction",
    "Statut",
    "Articles Vendus / Détails",
    "Montant Total (F)",
    "Montant Payé (F)",
    "Reste à Payer / Dette (F)"
  ]

  const rows = sales.map(s => {
    const isCrossed = s.status === 'crossed_out'
    const statusLabel = isCrossed ? 'Annulée (Rayée)' : s.debt > 0 ? 'Crédit / Dette' : 'Payée (Solde)'
    
    const articlesStr = s.articles && s.articles.length > 0
      ? s.articles.map(a => `${a.quantity}x ${a.name} à ${a.unit_price}F`).join(' | ')
      : s.notes || '—'

    return [
      `"${s.date}"`,
      `"${s.time || ''}"`,
      `"${(s.client || 'Client anonyme').replace(/[\r\n]+/g, ' ').replace(/"/g, '""')}"`,
      `"${s.type}"`,
      `"${statusLabel}"`,
      `"${articlesStr.replace(/[\r\n]+/g, ' ').replace(/"/g, '""')}"`,
      s.total || 0,
      s.paid || 0,
      s.debt || 0
    ]
  })

  const csvContent = "\uFEFF" + [headers.join(","), ...rows.map(e => e.join(","))].join("\n")
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" })
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  const cleanShopName = shopName.replace(/[^a-zA-Z0-9_-]/g, '_')
  const dateStr = getTodayDateString()
  
  link.setAttribute("href", url)
  link.setAttribute("download", `Rapport_Ventes_${cleanShopName}_${periodLabel}_${dateStr}.csv`)
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
}

/**
 * Génère un rapport de performance structuré pour WhatsApp.
 */
export function generateWhatsAppPerformanceReport(
  sales: SaleExportItem[],
  periodLabel: string = 'Cette Période',
  shopName: string = 'Cahier Numérique'
): string {
  const validSales = sales.filter(s => s && s.status !== 'crossed_out' && ['cash_in', 'sale', 'sale_cash', 'sale_credit'].includes(s.type))
  const totalRevenue = validSales.reduce((sum, s) => sum + (Number(s.total) || 0), 0)
  const totalPaid = validSales.reduce((sum, s) => sum + (Number(s.paid) || 0), 0)
  const totalDebt = validSales.reduce((sum, s) => sum + (Number(s.debt) || 0), 0)

  // Aggrégation top 5 des articles
  const productMap: Record<string, { name: string; qty: number; revenue: number }> = {}
  validSales.forEach(s => {
    if (Array.isArray(s.articles) && s.articles.length > 0) {
      s.articles.forEach(a => {
        if (!a) return
        const rawName = (a.name || '').trim()
        if (!rawName) return
        const key = rawName.toLowerCase()
        if (!productMap[key]) {
          productMap[key] = { name: rawName, qty: 0, revenue: 0 }
        }
        const q = Number(a.quantity || 1)
        const p = Number(a.unit_price || 0)
        productMap[key].qty += q
        productMap[key].revenue += (q * p)
      })
    }
  })

  const topProducts = Object.values(productMap)
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 5)

  const formatPrice = (p: number) => new Intl.NumberFormat('fr-FR').format(Number.isFinite(p) ? p : 0) + ' F'

  let msg = `📈 *SYNTHÈSE DE PERFORMANCE (${periodLabel.toUpperCase()})*\n`
  msg += `🏪 *Commerce* : ${shopName}\n`
  msg += `📅 *Généré le* : ${new Date().toLocaleDateString('fr-FR')}\n`
  msg += `═════════════════════════\n`
  msg += `💰 *Chiffre d'Affaires Net* : ${formatPrice(totalRevenue)}\n`
  msg += `💵 *Encaissements Cash*     : ${formatPrice(totalPaid)}\n`
  if (totalDebt > 0) {
    msg += `⚠️ *Crédits Client Accordés* : ${formatPrice(totalDebt)}\n`
  }
  msg += `═════════════════════════\n`

  if (topProducts.length > 0) {
    msg += `🏆 *TOP 5 MEILLEURES VENTES* :\n`
    topProducts.forEach((p, idx) => {
      msg += `${idx + 1}. *${p.name}* ➔ ${p.qty} vendu(s) (${formatPrice(p.revenue)})\n`
    })
    msg += `═════════════════════════\n`
  }

  msg += `✨ _Rapport généré par Cahier Numérique PWA_`

  return `https://api.whatsapp.com/send?text=${encodeURIComponent(msg)}`
}

/**
 * Exporte le rapport financier au format PDF via l'impression HTML haute définition.
 */
export function exportSalesToPDF(
  sales: SaleExportItem[],
  periodLabel: string = 'Toutes_les_ventes',
  shopName: string = 'Cahier Numérique'
) {
  if (sales.length === 0) {
    alert("Aucune vente disponible à exporter pour cette période.")
    return
  }

  const validSales = sales.filter(s => s && s.status !== 'crossed_out')
  
  // Ventes pures (chiffre d'affaires réel)
  const pureSales = validSales.filter(s => ['cash_in', 'sale', 'sale_cash', 'sale_credit'].includes(s.type) || s.pen_color === 'blue' || s.pen_color === 'yellow')
  const totalRevenue = pureSales.reduce((sum, s) => sum + (Number(s.total) || 0), 0)
  const totalPaid = pureSales.reduce((sum, s) => sum + (Number(s.paid) || 0), 0)
  const totalDebt = pureSales.reduce((sum, s) => sum + (Number(s.debt) || 0), 0)

  // Dépenses & Achats de marchandises
  const pureExpenses = validSales.filter(s => ['cash_out', 'purchase_cash', 'payment_supplier'].includes(s.type) || s.pen_color === 'red' || s.pen_color === 'green')
  const totalExpenses = pureExpenses.reduce((sum, s) => sum + (Number(s.total ?? s.paid) || 0), 0)

  const formatPrice = (p: number) => new Intl.NumberFormat('fr-FR').format(Number.isFinite(p) ? p : 0) + ' FCFA'
  const todayStr = new Date().toLocaleDateString('fr-FR')

  const escapeHtml = (value: unknown): string => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
  const safeShopName = escapeHtml(shopName)
  const safePeriodLabel = escapeHtml(periodLabel)

  const rowsHtml = sales.map(s => {
    const isCrossed = s.status === 'crossed_out'
    const statusBg = isCrossed ? '#fee2e2' : s.debt > 0 ? '#fef3c7' : '#dcfce7'
    const statusText = isCrossed ? '#991b1b' : s.debt > 0 ? '#92400e' : '#166534'
    const statusLabel = isCrossed ? 'Annulée' : s.debt > 0 ? 'Crédit' : 'Payée'

    const articlesStr = Array.isArray(s.articles) && s.articles.length > 0
      ? s.articles.map(a => `${Number(a?.quantity || 1)}x ${escapeHtml(a?.name || 'Article')} (${formatPrice(Number(a?.unit_price || 0))})`).join(', ')
      : escapeHtml(s.notes || '—')

    const clientSafe = escapeHtml(s.client || 'Client anonyme')

    return `
      <tr style="${isCrossed ? 'text-decoration: line-through; opacity: 0.6;' : ''}">
        <td style="padding: 8px; border-bottom: 1px solid #e5e7eb; font-family: monospace;">${escapeHtml(s.date || '')} ${escapeHtml(s.time || '')}</td>
        <td style="padding: 8px; border-bottom: 1px solid #e5e7eb;"><strong>${clientSafe}</strong></td>
        <td style="padding: 8px; border-bottom: 1px solid #e5e7eb; font-size: 11px;">${articlesStr}</td>
        <td style="padding: 8px; border-bottom: 1px solid #e5e7eb; text-align: center;">
          <span style="background: ${statusBg}; color: ${statusText}; padding: 2px 6px; border-radius: 4px; font-size: 10px; font-weight: bold;">
            ${statusLabel}
          </span>
        </td>
        <td style="padding: 8px; border-bottom: 1px solid #e5e7eb; text-align: right; font-family: monospace; font-weight: bold;">${formatPrice(Number(s.total) || 0)}</td>
        <td style="padding: 8px; border-bottom: 1px solid #e5e7eb; text-align: right; font-family: monospace; color: #166534;">${formatPrice(Number(s.paid) || 0)}</td>
        <td style="padding: 8px; border-bottom: 1px solid #e5e7eb; text-align: right; font-family: monospace; color: #991b1b;">${Number(s.debt) > 0 ? formatPrice(Number(s.debt)) : '—'}</td>
      </tr>
    `
  }).join('')

  const printWindow = window.open('', '_blank')
  if (!printWindow) {
    alert("Veuillez autoriser les fenêtres surgissantes (popups) pour imprimer le PDF.")
    return
  }

  printWindow.document.write(`
    <!DOCTYPE html>
    <html>
      <head>
        <title>Rapport Financier - ${safeShopName} - ${safePeriodLabel}</title>
        <style>
          body { font-family: system-ui, -apple-system, sans-serif; color: #111827; margin: 0; padding: 24px; font-size: 12px; }
          .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #374151; padding-bottom: 12px; margin-bottom: 16px; }
          .shop-title { font-size: 20px; font-weight: bold; color: #111827; }
          .kpi-container { display: flex; gap: 12px; margin-bottom: 20px; }
          .kpi-card { flex: 1; background: #f9fafb; border: 1px solid #e5e7eb; padding: 10px 14px; border-radius: 8px; }
          .kpi-title { font-size: 9px; text-transform: uppercase; color: #6b7280; font-weight: bold; }
          .kpi-value { font-size: 15px; font-weight: bold; font-family: monospace; margin-top: 2px; }
          table { width: 100%; border-collapse: collapse; margin-top: 8px; }
          th { background: #f3f4f6; padding: 8px; text-align: left; font-size: 10px; uppercase; color: #374151; border-bottom: 2px solid #d1d5db; }
          @media print {
            body { padding: 0; }
            @page { margin: 1.5cm; }
          }
        </style>
      </head>
      <body>
        <div class="header">
          <div>
            <div class="shop-title">RAPPORT FINANCIER & D'ACTIVITÉ</div>
            <div style="color: #4b5563; margin-top: 2px;">Commerce : <strong>${safeShopName}</strong> | Période : <strong>${safePeriodLabel}</strong></div>
          </div>
          <div style="text-align: right; color: #6b7280; font-size: 11px;">
            Généré le ${todayStr}<br/>
            Cahier Numérique PWA
          </div>
        </div>

        <div class="kpi-container">
          <div class="kpi-card">
            <div class="kpi-title">Chiffre d'Affaires Net</div>
            <div class="kpi-value" style="color: #111827;">${formatPrice(totalRevenue)}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-title">Encaissements Ventes</div>
            <div class="kpi-value" style="color: #166534;">${formatPrice(totalPaid)}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-title">Crédits Client</div>
            <div class="kpi-value" style="color: #991b1b;">${formatPrice(totalDebt)}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-title">Dépenses & Achats</div>
            <div class="kpi-value" style="color: #b45309;">${formatPrice(totalExpenses)}</div>
          </div>
        </div>

        <table>
          <thead>
            <tr>
              <th>Date & Heure</th>
              <th>Client</th>
              <th>Détails Articles</th>
              <th style="text-align: center;">Statut</th>
              <th style="text-align: right;">Total</th>
              <th style="text-align: right;">Payé</th>
              <th style="text-align: right;">Dette</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>

        <div style="margin-top: 24px; text-align: center; color: #9ca3af; font-size: 10px; font-family: monospace; border-top: 1px solid #e5e7eb; padding-top: 12px;">
          Document officiel généré automatiquement par Cahier Numérique.
        </div>

        <script>
          window.onload = function() {
            window.print();
          };
        </script>
      </body>
    </html>
  `)
  printWindow.document.close()
}

/**
 * Génère un rapport de budget du foyer pour WhatsApp.
 */
export function generateWhatsAppHouseholdReport(
  sales: SaleExportItem[],
  monthLabel: string = 'Ce Mois',
  foyerName: string = 'Mon Foyer'
): string {
  const validSales = sales.filter(s => s && s.status !== 'crossed_out')
  const revenueMonth = validSales
    .filter(s => ['cash_in', 'sale', 'sale_cash', 'payment_client'].includes(s.type) || s.pen_color === 'blue' || s.notes?.toLowerCase().includes('revenu'))
    .reduce((sum, s) => sum + (Number(s.paid ?? s.total) || 0), 0)

  const depenseMonth = validSales
    .filter(s => ['cash_out', 'expense', 'payment_supplier'].includes(s.type) || s.pen_color === 'red' || s.notes?.toLowerCase().includes('dépense'))
    .reduce((sum, s) => sum + (Number(s.total ?? s.paid) || 0), 0)

  const reserveMonth = validSales
    .filter(s => ['purchase_cash', 'purchase_credit', 'stock_cash', 'stock_purchase'].includes(s.type) || s.pen_color === 'green' || s.notes?.toLowerCase().includes('réserve'))
    .reduce((sum, s) => sum + (Number(s.total ?? s.paid) || 0), 0)

  const bilan = revenueMonth - depenseMonth - reserveMonth

  const formatPrice = (p: number) => new Intl.NumberFormat('fr-FR').format(Number.isFinite(p) ? p : 0) + ' F'

  let msg = `🏡 *BILAN BUDGET DU FOYER (${monthLabel.toUpperCase()})*\n`
  msg += `🏠 *Foyer* : ${foyerName}\n`
  msg += `📅 *Date* : ${new Date().toLocaleDateString('fr-FR')}\n`
  msg += `═════════════════════════\n`
  msg += `💰 *Revenus Totaux*    : +${formatPrice(revenueMonth)}\n`
  msg += `🔴 *Dépenses du Foyer*  : -${formatPrice(depenseMonth)}\n`
  msg += `🟢 *Réserves Alimentaires* : -${formatPrice(reserveMonth)}\n`
  msg += `═════════════════════════\n`
  msg += bilan >= 0 
    ? `✅ *SOLDE POSITIF* : +${formatPrice(bilan)}\n` 
    : `⚠️ *DÉFICIT DU MOIS* : ${formatPrice(bilan)}\n`
  msg += `✨ _Généré avec Cahier Numérique du Foyer_`

  return `https://api.whatsapp.com/send?text=${encodeURIComponent(msg)}`
}

/**
 * Exporte le Journal Comptable au format SYSCOHADA (OHADA SMT) en fichier CSV compatible Excel/Sage.
 */
export function exportSyscohadaJournalCSV(
  sales: any[],
  periodLabel: string = 'Toutes_les_ventes',
  shopName: string = 'Cahier_Numerique'
) {
  const journal = generateSyscohadaJournal(sales)

  if (journal.length === 0) {
    alert("Aucune écriture comptable à exporter pour cette période.")
    return
  }

  const headers = [
    "N° Piece",
    "Date",
    "Heure",
    "Libelle Ecriture",
    "Compte Debit",
    "Libelle Compte Debit",
    "Compte Credit",
    "Libelle Compte Credit",
    "Montant (F)"
  ]

  const rows = journal.map((j: any) => [
    `"${(j.pieceRef || '').replace(/[\r\n]+/g, ' ').replace(/"/g, '""')}"`,
    `"${j.date}"`,
    `"${j.time || ''}"`,
    `"${(j.description || '').replace(/[\r\n]+/g, ' ').replace(/"/g, '""')}"`,
    `"${j.debitAccountCode || ''}"`,
    `"${(j.debitAccountLabel || '').replace(/[\r\n]+/g, ' ').replace(/"/g, '""')}"`,
    `"${j.creditAccountCode || ''}"`,
    `"${(j.creditAccountLabel || '').replace(/[\r\n]+/g, ' ').replace(/"/g, '""')}"`,
    j.amount || 0
  ])

  const csvContent = "\uFEFF" + [headers.join(","), ...rows.map((e: any) => e.join(","))].join("\n")
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" })
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  const cleanShopName = shopName.replace(/[^a-zA-Z0-9_-]/g, '_')
  const dateStr = getTodayDateString()

  link.setAttribute("href", url)
  link.setAttribute("download", `Journal_SYSCOHADA_OHADA_${cleanShopName}_${periodLabel}_${dateStr}.csv`)
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
}

/**
 * Exporte l'ensemble des données du magasin (ventes, dettes, stock, clôtures) en fichier JSON complet de sauvegarde.
 */
export function exportFullBackupJSON(
  shopId: string = 'default-shop',
  shopName: string = 'Ma Boutique',
  inMemorySales?: any[]
) {
  if (typeof window === 'undefined') return

  try {
    // Récupération des données locales
    const sales = (Array.isArray(inMemorySales) && inMemorySales.length > 0)
      ? inMemorySales
      : JSON.parse(localStorage.getItem(`cahier_sales_${shopId}`) || '[]')
    
    const products = JSON.parse(localStorage.getItem(`cahier_products_${shopId}`) || '[]')
    const cashClosings = JSON.parse(localStorage.getItem(`cahier_cash_closings_${shopId}`) || '[]')
    const shoppingList = JSON.parse(localStorage.getItem(`cahier_shopping_${shopId}`) || '[]')
    const clients = JSON.parse(localStorage.getItem(`cahier_clients_${shopId}`) || '[]')
    const suppliers = JSON.parse(localStorage.getItem(`cahier_suppliers_${shopId}`) || '[]')

    const backupData = {
      version: '2.0.0',
      exported_at: new Date().toISOString(),
      shop: {
        id: shopId,
        name: shopName,
      },
      counts: {
        sales: sales.length,
        products: products.length,
        cash_closings: cashClosings.length,
        shopping_items: shoppingList.length,
        clients: clients.length,
        suppliers: suppliers.length,
      },
      data: {
        sales,
        products,
        cash_closings: cashClosings,
        shopping_list: shoppingList,
        client_debts: clients,
        supplier_debts: suppliers,
      }
    }

    const jsonStr = JSON.stringify(backupData, null, 2)
    const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    const cleanShopName = shopName.replace(/[^a-zA-Z0-9_-]/g, '_')
    const dateStr = getTodayDateString()

    link.setAttribute('href', url)
    link.setAttribute('download', `Sauvegarde_Cahier_${cleanShopName}_${dateStr}.json`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  } catch (err: any) {
    console.error('[exportFullBackupJSON] Erreur lors de l\'export:', err)
    alert("Erreur lors de la génération de la sauvegarde : " + (err?.message || 'Erreur inconnue'))
  }
}

export interface MonthlyAccountingPdfInput {
  shopName: string
  periodLabel: string
  isResto: boolean
  totalSalesCa: number
  totalCashReceived: number
  totalCustomerDebts: number
  totalStockPurchases: number
  totalGeneralExpenses: number
  totalSupplierPayments: number
  costOfGoodsSold: number
  trackedSalesCa: number
  untrackedSalesCa?: number
  missingCostProducts?: string[]
  realProfit: number
  profitMarginPercent: number
  totalStockPurchaseValue: number
  totalStockSalesValue: number
  allTimeUnpaidDebts: number
  allTimeSupplierDebts: number
  ownerInjections: number
  ownerWithdrawals: number
  closingsCount: number
  totalCashDifference: number
  topProducts: Array<{ name: string; qty: number; revenue: number }>
  expenseCategoryBreakdown: Array<{ category: string; amount: number; percentage: number }>
  previousPeriodLabel?: string
  previousCa?: number
  previousProfit?: number
  operationsCount: number
}

/**
 * Génère et télécharge directement un vrai fichier PDF A4 "Bilan Comptable Mensuel" (sans pop-up).
 * Utilise jsPDF chargé dynamiquement pour ne pas alourdir le bundle initial et garantir 100 % de compatibilité mobile/PWA/PC.
 */
export async function exportMonthlyAccountingPDF(data: MonthlyAccountingPdfInput): Promise<void> {
  if (typeof window === 'undefined') return

  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })

  const pageW = 210
  const pageH = 297
  const margin = 14
  const contentW = pageW - margin * 2

  // Normalise les espaces insécables (\u202f, \u00a0) que la police Helvetica intégrée de jsPDF ne gère pas
  const cleanStr = (s: unknown): string =>
    String(s ?? '')
      .replace(/[\u00a0\u202f]/g, ' ')
      .replace(/[’‘]/g, "'")
      .replace(/[«»]/g, '"')
      .replace(/[–—]/g, '-')

  const fmt = (n: number): string =>
    cleanStr(
      new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(Math.round(Number(n) || 0))
    ) + ' FCFA'

  const generatedAt = cleanStr(
    new Date().toLocaleDateString('fr-FR', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    })
  )

  const checkPageBreak = (neededH: number) => {
    if (y + neededH > pageH - 22) {
      doc.addPage()
      y = 16
    }
  }

  // Helper pour dessiner le vrai logo vectoriel Cahier Numérique dans le PDF
  const drawPdfLogo = (lx: number, ly: number, size: number) => {
    doc.setFillColor(255, 255, 255)
    doc.roundedRect(lx, ly, size, size, size * 0.22, size * 0.22, 'F')
    const s = size / 120
    const ox = lx + size * 0.2
    const oy = ly + size * 0.16
    // Tranche noire
    doc.setFillColor(17, 17, 17)
    doc.roundedRect(ox, oy, 38 * s, 82 * s, 8 * s, 8 * s, 'F')
    // 3 trous blancs
    doc.setFillColor(255, 255, 255)
    ;[20, 41, 62].forEach((cy) => {
      doc.circle(ox + 9.5 * s, oy + cy * s, 3 * s, 'F')
    })
    // Pixels émeraude (#0E8F6E)
    doc.setFillColor(14, 143, 110)
    ;[0, 12.5, 25, 37.5, 50, 62.5].forEach((ry) => {
      doc.rect(ox + 43 * s, oy + ry * s, 8.5 * s, 8.5 * s, 'F')
    })
    ;[1, 13.5, 26, 38.5, 51].forEach((ry) => {
      doc.rect(ox + 55.5 * s, oy + ry * s, 6.2 * s, 6.2 * s, 'F')
    })
    ;[2, 14.5].forEach((ry) => {
      doc.rect(ox + 65.5 * s, oy + ry * s, 4.2 * s, 4.2 * s, 'F')
    })
  }

  // ── 1. EN-TÊTE ÉMERAUDE & OR ──
  let y = 12
  const headerH = 32
  doc.setFillColor(6, 78, 59) // #064e3b
  doc.roundedRect(margin, y, contentW, headerH, 4, 4, 'F')
  // Liseré Or en bas de l'en-tête
  doc.setFillColor(245, 158, 11) // #f59e0b
  doc.rect(margin, y + headerH - 1.8, contentW, 1.8, 'F')

  // Badge type à gauche
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(8)
  doc.setTextColor(253, 230, 138)
  doc.text(
    cleanStr(`BILAN COMPTABLE  |  ${data.isResto ? 'CAFETERIA / RESTO' : 'COMMERCE & BOUTIQUE'}`),
    margin + 6,
    y + 8
  )

  // Nom de la boutique
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(18)
  doc.setTextColor(255, 255, 255)
  doc.text(cleanStr(data.shopName || 'Ma Boutique').slice(0, 32), margin + 6, y + 17.5)

  // Période + nb opérations
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9.5)
  doc.setTextColor(167, 243, 208)
  doc.text(
    cleanStr(`Periode : ${data.periodLabel}  •  ${data.operationsCount} operation(s)`),
    margin + 6,
    y + 25.5
  )

  // Vrai logo + marque à droite
  const brandBoxW = 46
  const brandBoxX = margin + contentW - brandBoxW - 5
  doc.setFillColor(4, 61, 46)
  doc.setDrawColor(245, 158, 11)
  doc.setLineWidth(0.4)
  doc.roundedRect(brandBoxX, y + 5, brandBoxW, 10, 5, 5, 'FD')
  drawPdfLogo(brandBoxX + 1.8, y + 6.4, 7.2)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(7.5)
  doc.setTextColor(253, 230, 138)
  doc.text('CAHIER NUMERIQUE', brandBoxX + 11, y + 11.2)

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8)
  doc.setTextColor(209, 250, 229)
  doc.text(cleanStr(`Edite le ${generatedAt}`), margin + contentW - 5, y + 25.5, { align: 'right' })

  // ── 2. LES 3 CARTES KPI ──
  y += headerH + 6
  const kpiGap = 4
  const kpiW = (contentW - kpiGap * 2) / 3
  const kpiH = 21

  const caSub =
    data.previousPeriodLabel && typeof data.previousCa === 'number' && data.previousCa > 0
      ? (() => {
          const pct = Math.round(((data.totalSalesCa - data.previousCa) / data.previousCa) * 100)
          return cleanStr(`${pct >= 0 ? '+' : ''}${pct}% vs ${data.previousPeriodLabel}`)
        })()
      : 'Ventes cash + credits'

  const kpis = [
    { label: "CHIFFRE D'AFFAIRES", val: fmt(data.totalSalesCa), sub: caSub, color: [30, 58, 138] as [number, number, number] },
    { label: 'ENCAISSEMENTS REELS', val: fmt(data.totalCashReceived), sub: 'Argent entre en caisse', color: [6, 95, 70] as [number, number, number] },
    { label: 'DEPENSES & ACHATS', val: fmt(data.totalStockPurchases + data.totalGeneralExpenses), sub: 'Achats + charges', color: [159, 18, 57] as [number, number, number] },
  ]

  kpis.forEach((k, idx) => {
    const kx = margin + idx * (kpiW + kpiGap)
    doc.setFillColor(250, 247, 240)
    doc.setDrawColor(231, 220, 197)
    doc.setLineWidth(0.4)
    doc.roundedRect(kx, y, kpiW, kpiH, 3, 3, 'FD')

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(7.2)
    doc.setTextColor(120, 113, 108)
    doc.text(k.label, kx + 4, y + 6)

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(12.5)
    doc.setTextColor(k.color[0], k.color[1], k.color[2])
    doc.text(k.val, kx + 4, y + 13.5)

    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7.2)
    doc.setTextColor(120, 113, 108)
    doc.text(k.sub, kx + 4, y + 18.5)
  })

  y += kpiH + 8

  // Helper de titre de section
  const drawSectionTitle = (title: string) => {
    checkPageBreak(16)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(9.5)
    doc.setTextColor(6, 78, 59)
    doc.text(cleanStr(title), margin, y)
    y += 2
    doc.setDrawColor(214, 197, 163)
    doc.setLineWidth(0.5)
    doc.line(margin, y, margin + contentW, y)
    y += 4.5
  }

  // Helper de ligne de tableau à 3 colonnes (Compte, Libellé, Montant)
  const drawAccountRow = (
    code: string,
    label: string,
    val: string,
    valColor: [number, number, number] = [28, 25, 23],
    shaded = false
  ) => {
    checkPageBreak(7)
    if (shaded) {
      doc.setFillColor(250, 248, 243)
      doc.rect(margin, y - 4, contentW, 6, 'F')
    }
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(8.2)
    doc.setTextColor(6, 78, 59)
    doc.text(cleanStr(code), margin + 2, y)

    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8.2)
    doc.setTextColor(28, 25, 23)
    doc.text(cleanStr(label).slice(0, 68), margin + 18, y)

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(8.5)
    doc.setTextColor(valColor[0], valColor[1], valColor[2])
    doc.text(cleanStr(val), margin + contentW - 2, y, { align: 'right' })

    doc.setDrawColor(238, 231, 215)
    doc.setLineWidth(0.25)
    doc.line(margin, y + 1.9, margin + contentW, y + 1.9)
    y += 6
  }

  // ── 3. COMPTE DE RÉSULTAT (OHADA / SYSCOHADA) ──
  drawSectionTitle('1. COMPTE DE RESULTAT DE LA PERIODE (OHADA / SYSCOHADA)')
  drawAccountRow('701', "Chiffre d'affaires total (ventes comptant + credits)", `+${fmt(data.totalSalesCa)}`, [30, 58, 138], false)
  if (!data.isResto && data.trackedSalesCa > 0) {
    drawAccountRow('601', "Cout d'achat des marchandises vendues (COGS suivi)", `-${fmt(data.costOfGoodsSold)}`, [159, 18, 57], true)
  } else {
    drawAccountRow(
      '601',
      data.isResto ? 'Achats marche, provisions & boissons' : 'Achats de marchandises / reapprovisionnement',
      `-${fmt(data.totalStockPurchases)}`,
      [159, 18, 57],
      true
    )
  }
  drawAccountRow('62-66', "Charges generales d'exploitation (loyer, energie, personnel...)", `-${fmt(data.totalGeneralExpenses)}`, [159, 18, 57], false)
  if (data.totalSupplierPayments > 0) {
    drawAccountRow('401', 'Pour memoire : Reglements fournisseurs decaisses', fmt(data.totalSupplierPayments), [109, 40, 217], true)
  }

  // Encadré Résultat Net (Compte 12)
  y += 2
  checkPageBreak(18)
  const untracked = Math.max(0, Number(data.untrackedSalesCa || 0))
  const isPartial = !data.isResto && data.trackedSalesCa > 0 && untracked > data.totalSalesCa * 0.1
  const isPos = data.realProfit >= 0
  const isAmberWarn = isPartial && !isPos

  doc.setFillColor(
    isAmberWarn ? 255 : isPos ? 236 : 255,
    isAmberWarn ? 251 : isPos ? 253 : 241,
    isAmberWarn ? 235 : isPos ? 245 : 242
  )
  doc.setDrawColor(
    isAmberWarn ? 217 : isPos ? 5 : 225,
    isAmberWarn ? 119 : isPos ? 150 : 29,
    isAmberWarn ? 6 : isPos ? 105 : 72
  )
  doc.setLineWidth(0.7)
  doc.roundedRect(margin, y, contentW, isPartial ? 17 : 14, 3, 3, 'FD')

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(8.5)
  doc.setTextColor(
    isAmberWarn ? 146 : isPos ? 6 : 159,
    isAmberWarn ? 64 : isPos ? 78 : 18,
    isAmberWarn ? 14 : isPos ? 59 : 57
  )
  doc.text(
    cleanStr(
      isAmberWarn
        ? `COMPTE 12 • BENEFICE PARTIEL (${data.periodLabel.toUpperCase()})`
        : `COMPTE 12 • RESULTAT NET ESTIME (${data.periodLabel.toUpperCase()})`
    ),
    margin + 5,
    y + 5.8
  )
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(7.8)
  doc.setTextColor(87, 83, 78)
  doc.text(
    isAmberWarn
      ? cleanStr(`Prix d'achat manquant sur ${fmt(untracked)} de ventes`)
      : `Marge nette : ${data.profitMarginPercent}%`,
    margin + 5,
    y + 10.6
  )
  if (isPartial) {
    const missingSample = (data.missingCostProducts || []).slice(0, 3).join(', ')
    doc.setFontSize(7.2)
    doc.text(
      cleanStr(
        missingSample
          ? `A completer dans Stock : ${missingSample}`
          : `Completez les prix d'achat dans Stock pour un resultat exact`
      ),
      margin + 5,
      y + 14.8
    )
  }

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(13.5)
  doc.setTextColor(
    isAmberWarn ? 146 : isPos ? 6 : 159,
    isAmberWarn ? 64 : isPos ? 78 : 18,
    isAmberWarn ? 14 : isPos ? 59 : 57
  )
  doc.text(`${isPos ? '+' : ''}${fmt(data.realProfit)}`, margin + contentW - 5, y + 9.5, { align: 'right' })
  y += isPartial ? 23 : 20

  // ── 4. TOP 5 DES ARTICLES LES PLUS VENDUS ──
  drawSectionTitle(`2. TOP 5 DES ARTICLES LES PLUS VENDUS (${data.periodLabel.toUpperCase()})`)
  if (data.topProducts.length > 0) {
    data.topProducts.forEach((p, idx) => {
      drawAccountRow(
        `#${idx + 1}`,
        `${p.name}  (${p.qty} vendu${p.qty > 1 ? 's' : ''})`,
        fmt(p.revenue),
        [6, 78, 59],
        idx % 2 === 1
      )
    })
  } else {
    doc.setFont('helvetica', 'italic')
    doc.setFontSize(8.5)
    doc.setTextColor(120, 113, 108)
    doc.text('Aucun article detaille enregistre sur cette periode.', margin + 2, y)
    y += 7
  }
  y += 3

  // ── 5. VENTILATION DES DÉPENSES (CLASSE 6) ──
  drawSectionTitle('3. VENTILATION DES DEPENSES & ACHATS (CLASSE 6)')
  const nonZeroExpenses = data.expenseCategoryBreakdown.filter((e) => Number(e.amount) > 0)
  if (nonZeroExpenses.length > 0) {
    nonZeroExpenses.slice(0, 6).forEach((e, idx) => {
      drawAccountRow(`${e.percentage}%`, e.category, fmt(e.amount), [159, 18, 57], idx % 2 === 1)
    })
  } else {
    doc.setFont('helvetica', 'italic')
    doc.setFontSize(8.2)
    doc.setTextColor(120, 113, 108)
    doc.text('Aucune depense enregistree sur cette periode.', margin + 2, y)
    y += 6
  }
  y += 2

  // ── 6. SITUATION PATRIMONIALE, PRÉLÈVEMENTS & CONTRÔLE CAISSE ──
  drawSectionTitle('4. SITUATION PATRIMONIALE, PRELEVEMENTS & CONTROLE CAISSE (OHADA)')
  drawAccountRow('57', 'Tresorerie encaissee sur la periode', fmt(data.totalCashReceived), [6, 95, 70], false)
  drawAccountRow(
    '31',
    `Stock en magasin / reserve (revente : ${fmt(data.totalStockSalesValue)})`,
    fmt(data.totalStockPurchaseValue),
    [28, 25, 23],
    true
  )
  drawAccountRow('411', 'Credits clients encore dehors (a recouvrer)', fmt(data.allTimeUnpaidDebts), [180, 83, 9], false)
  drawAccountRow('401', 'Dettes fournisseurs restantes (a regler)', fmt(data.allTimeSupplierDebts), [159, 18, 57], true)
  const netOwner = data.ownerInjections - data.ownerWithdrawals
  drawAccountRow(
    '104',
    `Apports (+${fmt(data.ownerInjections)}) / Prelevements gerant (-${fmt(data.ownerWithdrawals)})`,
    `${netOwner >= 0 ? '+' : ''}${fmt(netOwner)}`,
    [28, 25, 23],
    false
  )
  drawAccountRow(
    'Z',
    `Controle Clotures Z (${data.closingsCount} cloture${data.closingsCount > 1 ? 's' : ''}) - Ecart cumule`,
    `${data.totalCashDifference > 0 ? '+' : ''}${fmt(data.totalCashDifference)}`,
    data.totalCashDifference < 0 ? [190, 18, 60] : [6, 95, 70],
    true
  )

  // ── 7. PIED DE PAGE & SIGNATURE DU GÉRANT ──
  checkPageBreak(20)
  const footY = Math.max(y + 4, pageH - 24)
  doc.setDrawColor(214, 197, 163)
  doc.setLineWidth(0.4)
  doc.line(margin, footY, margin + contentW, footY)

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(7.5)
  doc.setTextColor(87, 83, 78)
  doc.text(cleanStr(`Document de gestion interne etabli le ${generatedAt}.`), margin, footY + 5)

  // Pilule marque Cahier Numérique avec vrai logo
  doc.setFillColor(6, 78, 59)
  doc.setDrawColor(245, 158, 11)
  doc.roundedRect(margin, footY + 7.5, 76, 8, 4, 4, 'FD')
  drawPdfLogo(margin + 1.5, footY + 8.5, 5.8)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(7.3)
  doc.setTextColor(253, 230, 138)
  doc.text('Propulse et certifie par CAHIER NUMERIQUE', margin + 9.2, footY + 12.7)

  // Bloc Signature & Cachet
  const sigX = margin + contentW - 56
  doc.setDrawColor(168, 162, 158)
  doc.line(sigX, footY + 13.5, sigX + 56, footY + 13.5)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(7.5)
  doc.setTextColor(87, 83, 78)
  doc.text('Signature & Cachet du Gerant', sigX + 28, footY + 17.5, { align: 'center' })

  const safeFileShop = (data.shopName || 'Boutique').replace(/[^a-zA-Z0-9_-]+/g, '_')
  const safeFilePeriod = (data.periodLabel || 'Mois').replace(/[^a-zA-Z0-9_-]+/g, '_')
  const filename = `Bilan_Comptable_${safeFileShop}_${safeFilePeriod}.pdf`

  doc.save(filename)
}

export interface InventoryPdfItem {
  name: string
  unit?: string
  theoreticalStock: number
  countedStock?: number | null
  unitCost: number
  unitPrice: number
  purchaseValue: number
  salesValue: number
}

export interface InventoryPdfInput {
  shopName: string
  isResto?: boolean
  items: InventoryPdfItem[]
  hasPhysicalCount?: boolean
}

/**
 * Génère et télécharge directement un vrai fichier PDF A4 "Fiche d'Inventaire de Stock"
 * (avec colonne "Compté" vierge pour comptage papier OU remplie avec les écarts réels).
 */
export async function exportInventoryToPDF(data: InventoryPdfInput): Promise<void> {
  if (typeof window === 'undefined') return

  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })

  const pageW = 210
  const pageH = 297
  const margin = 12
  const contentW = pageW - margin * 2

  const cleanStr = (s: unknown): string =>
    String(s ?? '')
      .replace(/[\u00a0\u202f]/g, ' ')
      .replace(/[’‘]/g, "'")
      .replace(/[«»]/g, '"')
      .replace(/[–—]/g, '-')

  const fmt = (n: number): string =>
    cleanStr(
      new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(Math.round(Number(n) || 0))
    ) + ' F'

  const generatedAt = cleanStr(
    new Date().toLocaleDateString('fr-FR', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    })
  )

  const drawPdfLogo = (lx: number, ly: number, size: number) => {
    doc.setFillColor(255, 255, 255)
    doc.roundedRect(lx, ly, size, size, size * 0.22, size * 0.22, 'F')
    const s = size / 120
    const ox = lx + size * 0.2
    const oy = ly + size * 0.16
    doc.setFillColor(17, 17, 17)
    doc.roundedRect(ox, oy, 38 * s, 82 * s, 8 * s, 8 * s, 'F')
    doc.setFillColor(255, 255, 255)
    ;[20, 41, 62].forEach((cy) => doc.circle(ox + 9.5 * s, oy + cy * s, 3 * s, 'F'))
    doc.setFillColor(14, 143, 110)
    ;[0, 12.5, 25, 37.5, 50, 62.5].forEach((ry) => doc.rect(ox + 43 * s, oy + ry * s, 8.5 * s, 8.5 * s, 'F'))
    ;[1, 13.5, 26, 38.5, 51].forEach((ry) => doc.rect(ox + 55.5 * s, oy + ry * s, 6.2 * s, 6.2 * s, 'F'))
    ;[2, 14.5].forEach((ry) => doc.rect(ox + 65.5 * s, oy + ry * s, 4.2 * s, 4.2 * s, 'F'))
  }

  // Totaux
  let totalPurchaseVal = 0
  let totalSalesVal = 0
  let totalUnits = 0
  let totalDiffValue = 0
  let diffItemsCount = 0

  data.items.forEach((it) => {
    const qty = it.countedStock !== undefined && it.countedStock !== null ? it.countedStock : it.theoreticalStock
    totalUnits += Math.max(0, qty)
    totalPurchaseVal += it.purchaseValue
    totalSalesVal += it.salesValue
    if (it.countedStock !== undefined && it.countedStock !== null) {
      const diff = it.countedStock - it.theoreticalStock
      if (diff !== 0) {
        diffItemsCount += 1
        totalDiffValue += Math.round(diff * it.unitCost)
      }
    }
  })

  // ── 1. EN-TÊTE ÉMERAUDE & OR ──
  let y = 12
  const headerH = 30
  doc.setFillColor(6, 78, 59)
  doc.roundedRect(margin, y, contentW, headerH, 4, 4, 'F')
  doc.setFillColor(245, 158, 11)
  doc.rect(margin, y + headerH - 1.8, contentW, 1.8, 'F')

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(8)
  doc.setTextColor(253, 230, 138)
  doc.text(
    cleanStr(
      data.isResto
        ? "FICHE D'INVENTAIRE  |  BOISSONS & PROVISIONS"
        : "FICHE D'INVENTAIRE PHYSIQUE  |  STOCK MAGASIN"
    ),
    margin + 6,
    y + 8
  )

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(17)
  doc.setTextColor(255, 255, 255)
  doc.text(cleanStr(data.shopName || 'Ma Boutique').slice(0, 32), margin + 6, y + 17)

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.setTextColor(167, 243, 208)
  doc.text(
    cleanStr(`${data.items.length} reference(s)  |  ${totalUnits} unite(s) en stock`),
    margin + 6,
    y + 24.5
  )

  const brandBoxW = 46
  const brandBoxX = margin + contentW - brandBoxW - 5
  doc.setFillColor(4, 61, 46)
  doc.setDrawColor(245, 158, 11)
  doc.setLineWidth(0.4)
  doc.roundedRect(brandBoxX, y + 4.5, brandBoxW, 10, 5, 5, 'FD')
  drawPdfLogo(brandBoxX + 1.8, y + 5.9, 7.2)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(7.5)
  doc.setTextColor(253, 230, 138)
  doc.text('CAHIER NUMERIQUE', brandBoxX + 11, y + 10.7)

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8)
  doc.setTextColor(209, 250, 229)
  doc.text(cleanStr(`Date : ${generatedAt}`), margin + contentW - 5, y + 24.5, { align: 'right' })

  // ── 2. 3 CARTES DE VALORISATION ──
  y += headerH + 5
  const kpiGap = 4
  const kpiW = (contentW - kpiGap * 2) / 3
  const kpiH = 19

  const thirdCard = data.hasPhysicalCount
    ? {
        label: 'ECART INVENTAIRE',
        val: `${totalDiffValue > 0 ? '+' : ''}${fmt(totalDiffValue)}`,
        sub: `${diffItemsCount} produit(s) avec ecart`,
        color: (totalDiffValue < 0 ? [190, 18, 60] : [6, 95, 70]) as [number, number, number],
      }
    : {
        label: 'BENEFICE FUTUR ESTIME',
        val: `+${fmt(Math.max(0, totalSalesVal - totalPurchaseVal))}`,
        sub: 'Marge enfermee en rayon',
        color: [6, 95, 70] as [number, number, number],
      }

  const kpis = [
    { label: "VALEUR D'ACHAT STOCK", val: fmt(totalPurchaseVal), sub: 'Capital immobilise', color: [146, 64, 14] as [number, number, number] },
    { label: 'VALEUR REVENTE', val: fmt(totalSalesVal), sub: 'CA potentiel du stock', color: [30, 58, 138] as [number, number, number] },
    thirdCard,
  ]

  kpis.forEach((k, idx) => {
    const kx = margin + idx * (kpiW + kpiGap)
    doc.setFillColor(250, 247, 240)
    doc.setDrawColor(231, 220, 197)
    doc.setLineWidth(0.4)
    doc.roundedRect(kx, y, kpiW, kpiH, 3, 3, 'FD')
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(7)
    doc.setTextColor(120, 113, 108)
    doc.text(k.label, kx + 4, y + 5.5)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(12)
    doc.setTextColor(k.color[0], k.color[1], k.color[2])
    doc.text(k.val, kx + 4, y + 12.2)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7)
    doc.setTextColor(120, 113, 108)
    doc.text(k.sub, kx + 4, y + 17)
  })

  y += kpiH + 6

  // ── 3. TABLEAU DES PRODUITS ──
  const drawTableHeader = () => {
    doc.setFillColor(250, 245, 232)
    doc.rect(margin, y - 4, contentW, 7, 'F')
    doc.setDrawColor(214, 197, 163)
    doc.setLineWidth(0.5)
    doc.line(margin, y + 3, margin + contentW, y + 3)

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(7.5)
    doc.setTextColor(6, 78, 59)
    doc.text('PRODUIT', margin + 2, y)
    doc.text('THEO.', margin + 78, y, { align: 'right' })
    doc.text('COMPTE', margin + 100, y, { align: 'right' })
    doc.text('ECART', margin + 118, y, { align: 'right' })
    doc.text('P. ACHAT', margin + 140, y, { align: 'right' })
    doc.text('VAL. ACHAT', margin + 163, y, { align: 'right' })
    doc.text('VAL. VENTE', margin + contentW - 2, y, { align: 'right' })
    y += 7
  }

  drawTableHeader()

  data.items.forEach((it, idx) => {
    if (y > pageH - 28) {
      doc.addPage()
      y = 16
      drawTableHeader()
    }

    if (idx % 2 === 1) {
      doc.setFillColor(250, 248, 243)
      doc.rect(margin, y - 4.2, contentW, 6.4, 'F')
    }

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(8)
    doc.setTextColor(28, 25, 23)
    const unitTag = it.unit ? ` (${it.unit})` : ''
    doc.text(cleanStr(`${it.name}${unitTag}`).slice(0, 36), margin + 2, y)

    doc.setFont('helvetica', 'normal')
    doc.text(String(it.theoreticalStock), margin + 78, y, { align: 'right' })

    const hasCount = it.countedStock !== undefined && it.countedStock !== null
    if (hasCount) {
      doc.setFont('helvetica', 'bold')
      doc.setTextColor(6, 78, 59)
      doc.text(String(it.countedStock), margin + 100, y, { align: 'right' })

      const diff = (it.countedStock as number) - it.theoreticalStock
      doc.setTextColor(diff < 0 ? 190 : diff > 0 ? 6 : 120, diff < 0 ? 18 : diff > 0 ? 95 : 113, diff < 0 ? 60 : diff > 0 ? 70 : 108)
      doc.text(diff === 0 ? 'OK' : `${diff > 0 ? '+' : ''}${diff}`, margin + 118, y, { align: 'right' })
    } else {
      // Case vierge à remplir au stylo si imprimé
      doc.setDrawColor(168, 162, 158)
      doc.setLineWidth(0.3)
      doc.rect(margin + 86, y - 3.3, 14, 4.2)
      doc.setTextColor(168, 162, 158)
      doc.text('-', margin + 118, y, { align: 'right' })
    }

    doc.setFont('helvetica', 'normal')
    doc.setTextColor(87, 83, 78)
    doc.text(fmt(it.unitCost), margin + 140, y, { align: 'right' })

    doc.setFont('helvetica', 'bold')
    doc.setTextColor(28, 25, 23)
    doc.text(fmt(it.purchaseValue), margin + 163, y, { align: 'right' })
    doc.setTextColor(30, 58, 138)
    doc.text(fmt(it.salesValue), margin + contentW - 2, y, { align: 'right' })

    doc.setDrawColor(238, 231, 215)
    doc.setLineWidth(0.25)
    doc.line(margin, y + 2, margin + contentW, y + 2)
    y += 6.4
  })

  // ── 4. PIED DE PAGE & SIGNATURE ──
  if (y > pageH - 32) {
    doc.addPage()
    y = 18
  }
  const footY = Math.max(y + 8, pageH - 30)
  doc.setDrawColor(214, 197, 163)
  doc.setLineWidth(0.4)
  doc.line(margin, footY, margin + contentW, footY)

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(7.8)
  doc.setTextColor(87, 83, 78)
  doc.text(cleanStr(`Inventaire etabli le ${generatedAt}.`), margin, footY + 6)

  doc.setFillColor(6, 78, 59)
  doc.setDrawColor(245, 158, 11)
  doc.roundedRect(margin, footY + 9, 76, 8.5, 4, 4, 'FD')
  drawPdfLogo(margin + 1.5, footY + 10.2, 6)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(7.5)
  doc.setTextColor(253, 230, 138)
  doc.text('Propulse et certifie par CAHIER NUMERIQUE', margin + 9.5, footY + 14.5)

  const sigX = margin + contentW - 56
  doc.setDrawColor(168, 162, 158)
  doc.line(sigX, footY + 16, sigX + 56, footY + 16)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(7.8)
  doc.setTextColor(87, 83, 78)
  doc.text('Signature & Cachet du Gerant', sigX + 28, footY + 20.5, { align: 'center' })

  const safeShop = (data.shopName || 'Boutique').replace(/[^a-zA-Z0-9_-]+/g, '_')
  const dateTag = getTodayDateString()
  doc.save(`Inventaire_Stock_${safeShop}_${dateTag}.pdf`)
}
