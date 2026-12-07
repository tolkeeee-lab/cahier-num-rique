'use client'

import React from 'react'
import { formatPrice } from '@/lib/penUtils'

interface DebtSummaryCardsProps {
  totalClientDebts: number
  totalSupplierDebts: number
  clientCount?: number
  supplierCount?: number
  totalRecovered?: number
  isEmployee?: boolean
}

export const DebtSummaryCards: React.FC<DebtSummaryCardsProps> = ({
  totalClientDebts,
  totalSupplierDebts,
  clientCount = 0,
  supplierCount = 0,
  totalRecovered = 0,
  isEmployee = false,
}) => {
  const totalVolume = totalClientDebts + totalRecovered
  const recoveryPct = totalVolume > 0 ? Math.round((totalRecovered / totalVolume) * 100) : 0

  return (
    <div className={`grid grid-cols-1 ${isEmployee ? 'sm:grid-cols-2' : 'sm:grid-cols-3'} gap-2.5`}>
      {/* Créances Clients (Argent Dehors) */}
      <div className="stabilo-pink px-4 py-3 rounded-lg border-[1.5px] border-[#221d17] shadow-[0_2px_0_rgba(34,29,23,0.14)] space-y-1">
        <div className="flex items-center justify-between text-xs text-[#1f1a15] font-semibold">
          <span>Crédits clients</span>
          <span className="font-mono text-[10px] px-1.5 py-0.5 rounded-[4px] bg-[#1f1a15] text-[#f6a6c1] tabular-nums">
            {clientCount} en cours
          </span>
        </div>
        <p className="font-editorial text-xl sm:text-2xl font-bold text-[#1f1a15] tabular-nums tracking-tight">
          {formatPrice(totalClientDebts)}
        </p>
      </div>

      {/* Dettes Fournisseurs (Masqué pour les employés) */}
      {!isEmployee && (
        <div className="stabilo-violet px-4 py-3 rounded-lg border-[1.5px] border-[#221d17] shadow-[0_2px_0_rgba(34,29,23,0.14)] space-y-1">
          <div className="flex items-center justify-between text-xs text-[#1f1a15] font-semibold">
            <span>Dettes grossistes</span>
            <span className="font-mono text-[10px] px-1.5 py-0.5 rounded-[4px] bg-[#1f1a15] text-[#d6b4fc] tabular-nums">
              {supplierCount} en cours
            </span>
          </div>
          <p className="font-editorial text-xl sm:text-2xl font-bold text-[#1f1a15] tabular-nums tracking-tight">
            {formatPrice(totalSupplierDebts)}
          </p>
        </div>
      )}

      {/* Déjà recouvré */}
      <div className="stabilo-mint px-4 py-3 rounded-lg border-[1.5px] border-[#221d17] shadow-[0_2px_0_rgba(34,29,23,0.14)] space-y-1">
        <div className="flex items-center justify-between text-xs text-[#1f1a15] font-semibold">
          <span>Déjà encaissé</span>
          {totalVolume > 0 && (
            <span className="font-mono text-[10px] px-1.5 py-0.5 rounded-[4px] bg-[#1f1a15] text-[#92e6c0] tabular-nums">
              {recoveryPct}% recouvré
            </span>
          )}
        </div>
        <p className="font-editorial text-xl sm:text-2xl font-bold text-[#1f1a15] tabular-nums tracking-tight">
          {formatPrice(totalRecovered)}
        </p>
      </div>
    </div>
  )
}
