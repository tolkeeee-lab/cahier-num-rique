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
 * Génère et ouvre une fiche officielle A4 "Bilan Comptable Mensuel" prête à imprimer ou enregistrer en PDF.
 */
export function exportMonthlyAccountingPDF(data: MonthlyAccountingPdfInput) {
  if (typeof window === 'undefined') return

  const escapeHtml = (value: unknown): string =>
    String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;')

  const fmt = (n: number) =>
    new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(Math.round(Number(n) || 0)) + ' FCFA'

  const safeShop = escapeHtml(data.shopName || 'Ma Boutique')
  const safePeriod = escapeHtml(data.periodLabel)
  const logoUrl = `${window.location.origin}/icon-192.png`
  const generatedAt = new Date().toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  })

  const caDeltaHtml =
    data.previousPeriodLabel && typeof data.previousCa === 'number' && data.previousCa > 0
      ? (() => {
          const pct = Math.round(((data.totalSalesCa - data.previousCa) / data.previousCa) * 100)
          const sign = pct >= 0 ? '+' : ''
          const color = pct >= 0 ? '#065f46' : '#be123c'
          return `<span style="font-size:11px;font-weight:700;color:${color};">(${sign}${pct}% vs ${escapeHtml(data.previousPeriodLabel)})</span>`
        })()
      : ''

  const expenseRows =
    data.expenseCategoryBreakdown.length > 0
      ? data.expenseCategoryBreakdown
          .map(
            (e) => `
          <tr>
            <td style="padding:8px 10px;border-bottom:1px solid #e7dcc5;">${escapeHtml(e.category)}</td>
            <td style="padding:8px 10px;border-bottom:1px solid #e7dcc5;text-align:right;font-family:monospace;">${e.percentage}%</td>
            <td style="padding:8px 10px;border-bottom:1px solid #e7dcc5;text-align:right;font-family:monospace;font-weight:700;color:#9f1239;">${fmt(e.amount)}</td>
          </tr>`
          )
          .join('')
      : `<tr><td colspan="3" style="padding:10px;color:#78716c;font-style:italic;text-align:center;">Aucune charge ou achat enregistré sur cette période.</td></tr>`

  const topProductsRows =
    data.topProducts.length > 0
      ? data.topProducts
          .map(
            (p, idx) => `
          <tr>
            <td style="padding:7px 10px;border-bottom:1px solid #e7dcc5;font-family:monospace;font-weight:700;color:#064e3b;">#${idx + 1}</td>
            <td style="padding:7px 10px;border-bottom:1px solid #e7dcc5;font-weight:600;">${escapeHtml(p.name)}</td>
            <td style="padding:7px 10px;border-bottom:1px solid #e7dcc5;text-align:right;font-family:monospace;">${p.qty}</td>
            <td style="padding:7px 10px;border-bottom:1px solid #e7dcc5;text-align:right;font-family:monospace;font-weight:700;color:#064e3b;">${fmt(p.revenue)}</td>
          </tr>`
          )
          .join('')
      : `<tr><td colspan="4" style="padding:10px;color:#78716c;font-style:italic;text-align:center;">Aucun article détaillé enregistré sur cette période.</td></tr>`

  const printWindow = window.open('', '_blank')
  if (!printWindow) {
    alert("Votre navigateur a bloqué l'ouverture de la fenêtre d'impression. Autorisez les pop-ups pour exporter le bilan PDF.")
    return
  }

  const profitColor = data.realProfit >= 0 ? '#064e3b' : '#9f1239'
  const profitBg = data.realProfit >= 0 ? '#ecfdf5' : '#fff1f2'
  const profitBorder = data.realProfit >= 0 ? '#059669' : '#f43f5e'

  printWindow.document.write(`<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <title>Bilan Comptable — ${safeShop} — ${safePeriod}</title>
  <style>
    @page { size: A4; margin: 14mm; }
    * { box-sizing: border-box; }
    body { font-family: system-ui, -apple-system, 'Segoe UI', sans-serif; color: #1c1917; background: #fff; margin: 0; padding: 0; }
    .header { background: linear-gradient(135deg, #043d2e, #065f46); color: #fff; border-radius: 14px; padding: 20px 24px; border-bottom: 4px solid #f59e0b; display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; }
    .badge { display: inline-block; background: rgba(245,158,11,0.2); border: 1px solid #fbbf24; color: #fde68a; font-family: monospace; font-size: 11px; font-weight: 700; padding: 4px 10px; border-radius: 999px; letter-spacing: 0.04em; }
    .kpi-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-top: 16px; }
    .kpi { background: #faf7f0; border: 1px solid #e7dcc5; border-radius: 12px; padding: 12px 14px; }
    .kpi-label { font-size: 11px; font-family: monospace; font-weight: 700; color: #78716c; text-transform: uppercase; }
    .kpi-val { font-size: 20px; font-family: monospace; font-weight: 800; color: #1c1917; margin-top: 4px; }
    h2 { font-size: 13px; font-family: monospace; text-transform: uppercase; letter-spacing: 0.05em; color: #064e3b; margin: 20px 0 8px; padding-bottom: 5px; border-bottom: 2px solid #e7dcc5; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th { text-align: left; font-size: 11px; font-family: monospace; text-transform: uppercase; color: #57534e; background: #faf5e8; padding: 8px 10px; border-bottom: 1.5px solid #d6c5a3; }
    .result-box { margin-top: 14px; background: ${profitBg}; border: 2px solid ${profitBorder}; border-radius: 12px; padding: 14px 18px; display: flex; justify-content: space-between; align-items: center; }
    .footer { margin-top: 28px; padding-top: 14px; border-top: 1.5px dashed #d6c5a3; display: flex; justify-content: space-between; align-items: flex-end; font-size: 12px; color: #57534e; }
    .sig-box { width: 220px; text-align: center; }
    .sig-line { height: 52px; border-bottom: 1px solid #a8a29e; margin-bottom: 6px; }
    .brand-pill { display: inline-block; background: #064e3b; color: #fde68a; border: 1px solid #f59e0b; font-family: monospace; font-size: 11px; font-weight: 700; padding: 4px 12px; border-radius: 999px; margin-top: 6px; }
    @media print { .no-print { display: none !important; } }
  </style>
</head>
<body>
  <div class="no-print" style="background:#faf5e8;padding:10px 16px;border-bottom:1px solid #e7dcc5;display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
    <span style="font-size:13px;font-weight:600;color:#064e3b;">Aperçu du Bilan Comptable — Prêt pour impression ou « Enregistrer en PDF »</span>
    <button onclick="window.print()" style="background:#064e3b;color:#fde68a;border:none;padding:8px 16px;border-radius:8px;font-weight:700;cursor:pointer;">Imprimer / Sauvegarder PDF</button>
  </div>

  <div class="header">
    <div>
      <div class="badge">BILAN COMPTABLE • ${data.isResto ? 'CAFÉTÉRIA / RESTO' : 'COMMERCE & BOUTIQUE'}</div>
      <h1 style="margin:8px 0 4px;font-size:24px;letter-spacing:-0.02em;">${safeShop}</h1>
      <div style="font-family:monospace;font-size:13px;color:#a7f3d0;">Période : <strong>${safePeriod}</strong> • ${data.operationsCount} opération(s)</div>
    </div>
    <div style="text-align:right;">
      <div style="display:inline-flex;align-items:center;gap:8px;background:rgba(255,255,255,0.12);border:1px solid #fbbf24;padding:4px 10px 4px 5px;border-radius:999px;">
        <img src="${logoUrl}" alt="Cahier Numérique" style="width:22px;height:22px;border-radius:6px;background:#fff;padding:1px;" />
        <span style="font-family:monospace;font-size:11px;font-weight:700;color:#fde68a;letter-spacing:0.04em;">CAHIER NUMÉRIQUE</span>
      </div>
      <div style="font-family:monospace;font-size:11px;color:#d1fae5;margin-top:8px;">Édité le ${escapeHtml(generatedAt)}</div>
    </div>
  </div>

  <div class="kpi-grid">
    <div class="kpi">
      <div class="kpi-label">Chiffre d'Affaires</div>
      <div class="kpi-val" style="color:#1e3a8a;">${fmt(data.totalSalesCa)}</div>
      <div style="margin-top:3px;">${caDeltaHtml || '<span style="font-size:11px;color:#78716c;">Ventes cash + crédits</span>'}</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">Encaissements Réels</div>
      <div class="kpi-val" style="color:#065f46;">${fmt(data.totalCashReceived)}</div>
      <div style="font-size:11px;color:#78716c;margin-top:3px;">Argent effectivement entré</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">Dépenses & Achats</div>
      <div class="kpi-val" style="color:#9f1239;">${fmt(data.totalStockPurchases + data.totalGeneralExpenses)}</div>
      <div style="font-size:11px;color:#78716c;margin-top:3px;">Achats + charges d'exploitation</div>
    </div>
  </div>

  <h2>1. Compte de Résultat de la Période (OHADA / SYSCOHADA)</h2>
  <table>
    <thead>
      <tr>
        <th style="width:70px;">Compte</th>
        <th>Poste Comptable</th>
        <th style="text-align:right;">Montant</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td style="padding:8px 10px;border-bottom:1px solid #e7dcc5;font-family:monospace;font-weight:700;color:#064e3b;">701</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e7dcc5;"><strong>Chiffre d'affaires total</strong> (ventes comptant + crédits)</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e7dcc5;text-align:right;font-family:monospace;font-weight:700;color:#1e3a8a;">+${fmt(data.totalSalesCa)}</td>
      </tr>
      ${
        !data.isResto && data.trackedSalesCa > 0
          ? `<tr>
              <td style="padding:8px 10px;border-bottom:1px solid #e7dcc5;font-family:monospace;font-weight:700;color:#9f1239;">601</td>
              <td style="padding:8px 10px;border-bottom:1px solid #e7dcc5;">Coût d'achat des marchandises vendues (COGS suivi)</td>
              <td style="padding:8px 10px;border-bottom:1px solid #e7dcc5;text-align:right;font-family:monospace;color:#9f1239;">-${fmt(data.costOfGoodsSold)}</td>
            </tr>`
          : `<tr>
              <td style="padding:8px 10px;border-bottom:1px solid #e7dcc5;font-family:monospace;font-weight:700;color:#9f1239;">601</td>
              <td style="padding:8px 10px;border-bottom:1px solid #e7dcc5;">${data.isResto ? 'Achats marché, provisions & boissons' : 'Achats de marchandises / réapprovisionnement'}</td>
              <td style="padding:8px 10px;border-bottom:1px solid #e7dcc5;text-align:right;font-family:monospace;color:#9f1239;">-${fmt(data.totalStockPurchases)}</td>
            </tr>`
      }
      <tr>
        <td style="padding:8px 10px;border-bottom:1px solid #e7dcc5;font-family:monospace;font-weight:700;color:#9f1239;">62-66</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e7dcc5;">Charges générales d'exploitation (loyer, électricité, transport, etc.)</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e7dcc5;text-align:right;font-family:monospace;color:#9f1239;">-${fmt(data.totalGeneralExpenses)}</td>
      </tr>
      ${
        data.totalSupplierPayments > 0
          ? `<tr>
              <td style="padding:8px 10px;border-bottom:1px solid #e7dcc5;font-family:monospace;font-weight:700;color:#6d28d9;">401</td>
              <td style="padding:8px 10px;border-bottom:1px solid #e7dcc5;"><em>Pour mémoire : Règlements fournisseurs décaissés</em></td>
              <td style="padding:8px 10px;border-bottom:1px solid #e7dcc5;text-align:right;font-family:monospace;color:#6d28d9;">${fmt(data.totalSupplierPayments)}</td>
            </tr>`
          : ''
      }
    </tbody>
  </table>

  <div class="result-box">
    <div>
      <div style="font-family:monospace;font-size:12px;font-weight:700;color:${profitColor};text-transform:uppercase;">Compte 12 • Résultat Net Estimé (${safePeriod})</div>
      <div style="font-size:12px;color:#57534e;margin-top:2px;">Marge nette : <strong>${data.profitMarginPercent}%</strong></div>
    </div>
    <div style="font-family:monospace;font-size:24px;font-weight:800;color:${profitColor};">
      ${data.realProfit >= 0 ? '+' : ''}${fmt(data.realProfit)}
    </div>
  </div>

  <h2>2. Top 5 des Articles les Plus Vendus (${safePeriod})</h2>
  <table>
    <thead>
      <tr>
        <th style="width:48px;">Rang</th>
        <th>Article</th>
        <th style="text-align:right;">Qté</th>
        <th style="text-align:right;">Chiffre d'affaires</th>
      </tr>
    </thead>
    <tbody>${topProductsRows}</tbody>
  </table>

  <h2>3. Ventilation des Dépenses & Achats (Classe 6)</h2>
  <table>
    <thead>
      <tr>
        <th>Catégorie</th>
        <th style="text-align:right;">Part</th>
        <th style="text-align:right;">Montant</th>
      </tr>
    </thead>
    <tbody>${expenseRows}</tbody>
  </table>

  <h2>4. Situation Patrimoniale, Prélèvements & Contrôle Caisse (OHADA)</h2>
  <table>
    <thead>
      <tr>
        <th style="width:70px;">Compte</th>
        <th>Poste</th>
        <th style="text-align:right;">Montant</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td style="padding:8px 10px;border-bottom:1px solid #e7dcc5;font-family:monospace;font-weight:700;color:#064e3b;">57</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e7dcc5;">Trésorerie encaissée sur la période</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e7dcc5;text-align:right;font-family:monospace;font-weight:700;color:#065f46;">${fmt(data.totalCashReceived)}</td>
      </tr>
      <tr>
        <td style="padding:8px 10px;border-bottom:1px solid #e7dcc5;font-family:monospace;font-weight:700;color:#064e3b;">31</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e7dcc5;">Stock en magasin / réserve (valeur achat • revente : ${fmt(data.totalStockSalesValue)})</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e7dcc5;text-align:right;font-family:monospace;font-weight:700;">${fmt(data.totalStockPurchaseValue)}</td>
      </tr>
      <tr>
        <td style="padding:8px 10px;border-bottom:1px solid #e7dcc5;font-family:monospace;font-weight:700;color:#b45309;">411</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e7dcc5;">Crédits clients encore dehors (à recouvrer)</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e7dcc5;text-align:right;font-family:monospace;font-weight:700;color:#b45309;">${fmt(data.allTimeUnpaidDebts)}</td>
      </tr>
      <tr>
        <td style="padding:8px 10px;border-bottom:1px solid #e7dcc5;font-family:monospace;font-weight:700;color:#9f1239;">401</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e7dcc5;">Dettes fournisseurs restantes (à régler)</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e7dcc5;text-align:right;font-family:monospace;font-weight:700;color:#9f1239;">${fmt(data.allTimeSupplierDebts)}</td>
      </tr>
      <tr>
        <td style="padding:8px 10px;border-bottom:1px solid #e7dcc5;font-family:monospace;font-weight:700;color:#57534e;">104</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e7dcc5;">Apports / Prélèvements du gérant (hors charges) : +${fmt(data.ownerInjections)} / -${fmt(data.ownerWithdrawals)}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e7dcc5;text-align:right;font-family:monospace;font-weight:700;color:#1c1917;">${data.ownerInjections - data.ownerWithdrawals >= 0 ? '+' : ''}${fmt(data.ownerInjections - data.ownerWithdrawals)}</td>
      </tr>
      <tr>
        <td style="padding:8px 10px;border-bottom:1px solid #e7dcc5;font-family:monospace;font-weight:700;color:#57534e;">Z</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e7dcc5;">Contrôle Clôtures Z de la période (${data.closingsCount} clôture${data.closingsCount > 1 ? 's' : ''}) — Écart cumulé</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e7dcc5;text-align:right;font-family:monospace;font-weight:700;color:${data.totalCashDifference < 0 ? '#be123c' : '#065f46'};">${data.totalCashDifference > 0 ? '+' : ''}${fmt(data.totalCashDifference)}</td>
      </tr>
    </tbody>
  </table>

  <div class="footer">
    <div>
      <div>Document de gestion interne établi le ${escapeHtml(generatedAt)}.</div>
      <div style="display:inline-flex;align-items:center;gap:8px;background:#064e3b;color:#fde68a;border:1px solid #f59e0b;font-family:monospace;font-size:11px;font-weight:700;padding:4px 12px 4px 6px;border-radius:999px;margin-top:6px;">
        <img src="${logoUrl}" alt="" style="width:18px;height:18px;border-radius:4px;background:#fff;" />
        <span>Propulsé et certifié par CAHIER NUMÉRIQUE</span>
      </div>
    </div>
    <div class="sig-box">
      <div class="sig-line"></div>
      <div style="font-family:monospace;font-size:11px;font-weight:700;">Signature & Cachet du Gérant</div>
    </div>
  </div>
</body>
</html>`)
  printWindow.document.close()
}
