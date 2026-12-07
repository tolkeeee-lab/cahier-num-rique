'use client'

import React from 'react'
import { 
  BookOpen, 
  History,
  Package, 
  BookText, 
  ShoppingCart, 
  ClipboardList, 
  BarChart3, 
  Settings, 
  Utensils 
} from 'lucide-react'
import { useFeatures } from '@/context/FeatureContext'
import { getActivityLabels } from '@/lib/activityLabels'

import { canViewExecutiveDashboard, canAccessAdminSettings, isEmployeeRole } from '@/lib/roleUtils'

export type JournalTab = 'cahier' | 'history' | 'stock' | 'dettes' | 'shopping' | 'demandes' | 'analytics' | 'particulier' | 'settings'

interface JournalTabsProps {
  activeTab: JournalTab
  onTabChange: (tab: JournalTab) => void
  activity: string
  userRole?: string | null
  pendingDebtsCount?: number
  pendingRequestsCount?: number
}

export const JournalTabs: React.FC<JournalTabsProps> = ({
  activeTab,
  onTabChange,
  activity,
  userRole,
  pendingDebtsCount = 0,
  pendingRequestsCount = 0,
}) => {
  const { features } = useFeatures()
  const labels = getActivityLabels(activity)
  const isEmployee = isEmployeeRole(userRole)

  const tabs = [
    {
      id: 'cahier' as JournalTab,
      label: labels.tabCahier,
      icon: BookOpen,
      show: true,
    },
    {
      id: 'history' as JournalTab,
      label: 'Historique Ventes',
      icon: History,
      show: true,
    },
    {
      id: 'stock' as JournalTab,
      label: labels.tabStock,
      icon: Package,
      show: !isEmployee && features.enableStockManagement && activity !== 'particulier',
    },
    {
      id: 'dettes' as JournalTab,
      label: labels.tabDettes,
      icon: BookText,
      badge: pendingDebtsCount > 0 ? pendingDebtsCount : undefined,
      show: true,
    },
    {
      id: 'shopping' as JournalTab,
      label: labels.tabShopping,
      icon: ShoppingCart,
      show: !isEmployee,
    },
    {
      id: 'demandes' as JournalTab,
      label: labels.tabDemandes,
      icon: ClipboardList,
      badge: pendingRequestsCount > 0 ? pendingRequestsCount : undefined,
      show: !isEmployee && activity !== 'particulier',
    },
    {
      id: 'analytics' as JournalTab,
      label: 'Comptabilité & Bilan',
      icon: BarChart3,
      show: !isEmployee && features.enableAnalytics && canViewExecutiveDashboard(userRole),
    },
    {
      id: 'particulier' as JournalTab,
      label: 'Mon Foyer',
      icon: Utensils,
      show: !isEmployee && Boolean(features.enableParticulierMode && activity !== 'particulier'),
    },
    {
      id: 'settings' as JournalTab,
      label: 'Réglages',
      icon: Settings,
      show: !isEmployee && canAccessAdminSettings(userRole),
    },
  ].filter(t => t.show)


  const tabStabiloClass: Record<JournalTab, string> = {
    cahier: 'stabilo-yellow border-[#221d17]',
    history: 'stabilo-sky border-[#221d17]',
    stock: 'stabilo-mint border-[#221d17]',
    dettes: 'stabilo-pink border-[#221d17]',
    shopping: 'stabilo-peach border-[#221d17]',
    demandes: 'stabilo-violet border-[#221d17]',
    analytics: 'bg-[#1f1a15] text-[#f5e272] border-[#1f1a15]',
    particulier: 'stabilo-mint border-[#221d17]',
    settings: 'bg-[#1f1a15] text-[#f5efe0] border-[#1f1a15]',
  }

  return (
    <nav className="bg-[#d8cab0] border-b-[1.5px] border-[#221d17]/25 px-2 sm:px-4 py-1.5 flex items-center gap-1.5 overflow-x-auto scrollbar-none select-none">
      {tabs.map(tab => {
        const Icon = tab.icon
        const isActive = activeTab === tab.id
        const isDarkActive = isActive && (tab.id === 'analytics' || tab.id === 'settings')

        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onTabChange(tab.id)}
            className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap border-[1.5px] transition-colors cursor-pointer active:scale-[0.97] ${
              isActive
                ? `${tabStabiloClass[tab.id]} font-bold shadow-[0_2px_0_rgba(34,29,23,0.18)]`
                : 'bg-[#ebe0ca] text-[#221d17]/80 border-[#221d17]/20 hover:bg-[#f2e9d8] hover:text-[#1f1a15] hover:border-[#221d17]/40'
            }`}
          >
            <Icon className={`w-3.5 h-3.5 ${isDarkActive ? 'text-[#f5e272]' : isActive ? 'text-[#1f1a15]' : 'text-[#221d17]/65'}`} strokeWidth={1.75} />
            <span>{tab.label}</span>
            {tab.badge && (
              <span className="px-1.5 py-0.5 bg-[#1f1a15] text-[#f5e272] text-[10px] rounded-[4px] font-bold font-mono tabular-nums">
                {tab.badge}
              </span>
            )}
          </button>
        )
      })}
    </nav>
  )
}
