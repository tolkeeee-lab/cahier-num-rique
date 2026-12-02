'use client'

import React from 'react'
import dynamic from 'next/dynamic'

const BoutiqueAssistantModal = dynamic(() => import('@/components/BoutiqueAssistantModal'), { ssr: false })
const CashClosingModal = dynamic(() => import('@/components/CashClosingModal').then((m) => m.CashClosingModal), { ssr: false })
const BarcodeScannerModal = dynamic(() => import('@/components/BarcodeScannerModal').then((m) => m.BarcodeScannerModal), { ssr: false })
const SyscohadaModal = dynamic(() => import('@/components/SyscohadaModal').then((m) => m.SyscohadaModal), { ssr: false })
const ReceiptPrinterModal = dynamic(() => import('@/components/ReceiptPrinterModal').then((m) => m.ReceiptPrinterModal), { ssr: false })

interface NotebookModalsProps {
  showAssistantModal: boolean
  onCloseAssistantModal: () => void
  showCashClosingModal: boolean
  onCloseCashClosingModal: () => void
  showBarcodeScannerModal: boolean
  onCloseBarcodeScannerModal: () => void
  onBarcodeDetected?: (barcode: string) => void
  onAssociateBarcode?: (productId: string, barcode: string) => void
  onSaveNewProduct?: (name: string, price: number, barcode: string) => void
  showSyscohadaModal: boolean
  onCloseSyscohadaModal: () => void
  showReceiptModal: boolean
  onCloseReceiptModal: () => void
  sales: any[]
  products?: any[]
  currentShopName: string
  receiptSale?: any
  shopId?: string
}

export const NotebookModals: React.FC<NotebookModalsProps> = ({
  showAssistantModal,
  onCloseAssistantModal,
  showCashClosingModal,
  onCloseCashClosingModal,
  showBarcodeScannerModal,
  onCloseBarcodeScannerModal,
  onBarcodeDetected,
  onAssociateBarcode,
  onSaveNewProduct,
  showSyscohadaModal,
  onCloseSyscohadaModal,
  showReceiptModal,
  onCloseReceiptModal,
  sales,
  products = [],
  currentShopName,
  receiptSale,
  shopId,
}) => {
  return (
    <>
      {/* Modale Assistant IA Boutique */}
      {showAssistantModal && (
        <BoutiqueAssistantModal
          isOpen={showAssistantModal}
          onClose={onCloseAssistantModal}
          sales={sales}
          products={products}
          shopName={currentShopName}
        />
      )}

      {/* Modale Clôture de Caisse */}
      {showCashClosingModal && (
        <CashClosingModal
          isOpen={showCashClosingModal}
          onClose={onCloseCashClosingModal}
          sales={sales}
          shopName={currentShopName}
          shopId={shopId}
        />
      )}

      {/* Modale Scanner Code-barres */}
      {showBarcodeScannerModal && (
        <BarcodeScannerModal
          isOpen={showBarcodeScannerModal}
          onClose={onCloseBarcodeScannerModal}
          products={products}
          onAssociateBarcode={onAssociateBarcode}
          onSaveNewProduct={onSaveNewProduct}
          onDetected={(formattedSaleText: string) => {
            if (onBarcodeDetected) {
              onBarcodeDetected(formattedSaleText)
            }
            onCloseBarcodeScannerModal()
          }}
        />
      )}

      {/* Modale Comptabilité SYSCOHADA */}
      {showSyscohadaModal && (
        <SyscohadaModal
          isOpen={showSyscohadaModal}
          onClose={onCloseSyscohadaModal}
          sales={sales}
          shopName={currentShopName}
        />
      )}

      {/* Modale Impression Reçu Thermique ESC/POS */}
      {showReceiptModal && receiptSale && (
        <ReceiptPrinterModal
          isOpen={showReceiptModal}
          onClose={onCloseReceiptModal}
          sale={receiptSale}
          shopName={currentShopName}
        />
      )}
    </>
  )
}
