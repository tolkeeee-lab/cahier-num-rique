'use client'

import React from 'react'
import { AlertTriangle, X } from 'lucide-react'

interface JournalPostItProps {
  message: string | null
  onDismiss: () => void
}

export const JournalPostIt: React.FC<JournalPostItProps> = ({ message, onDismiss }) => {
  if (!message) return null

  return (
    <div className="mb-2 bg-amber-50 border border-amber-300 border-l-4 border-l-amber-600 text-amber-950 px-3.5 py-2.5 rounded-xl relative shadow-sm animate-in fade-in slide-in-from-top-2 duration-200">
      <div className="flex items-start gap-2.5">
        <AlertTriangle className="w-4 h-4 text-amber-700 flex-shrink-0 mt-0.5" strokeWidth={2} />
        <div className="flex-grow text-xs font-medium leading-relaxed whitespace-pre-line">
          {message}
        </div>
        <button
          type="button"
          onClick={onDismiss}
          className="p-1 text-amber-800 hover:text-amber-950 hover:bg-amber-200/70 transition-colors rounded-lg cursor-pointer"
          title="Fermer"
        >
          <X className="w-4 h-4" strokeWidth={2} />
        </button>
      </div>
    </div>
  )
}
