'use client'

import React, { useEffect, useRef, useState } from 'react'
import { formatPrice } from '@/lib/penUtils'

interface AnimatedAmountProps {
  value: number
  className?: string
  showDelta?: boolean
  invertDeltaTone?: boolean
}

export const AnimatedAmount: React.FC<AnimatedAmountProps> = ({
  value,
  className = '',
  showDelta = true,
  invertDeltaTone = false,
}) => {
  const safeTarget = Number.isFinite(value) ? value : 0
  const [displayValue, setDisplayValue] = useState<number>(safeTarget)
  const [delta, setDelta] = useState<number | null>(null)
  const prevValueRef = useRef<number>(safeTarget)
  const hasMountedRef = useRef<boolean>(false)
  const rafRef = useRef<number | null>(null)
  const deltaTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    const startValue = prevValueRef.current
    if (!hasMountedRef.current) {
      hasMountedRef.current = true
      prevValueRef.current = safeTarget
      setDisplayValue(safeTarget)
      return
    }

    const diff = safeTarget - startValue
    if (diff === 0) return

    prevValueRef.current = safeTarget

    if (showDelta) {
      setDelta(diff)
      if (deltaTimerRef.current) clearTimeout(deltaTimerRef.current)
      deltaTimerRef.current = setTimeout(() => setDelta(null), 2200)
    }

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches

    if (reducedMotion) {
      setDisplayValue(safeTarget)
      return
    }

    const duration = 380
    const startTime = performance.now()

    const tick = (now: number) => {
      const progress = Math.min(1, (now - startTime) / duration)
      const eased = 1 - Math.pow(1 - progress, 3)
      setDisplayValue(Math.round(startValue + diff * eased))
      if (progress < 1) {
        rafRef.current = requestAnimationFrame(tick)
      } else {
        setDisplayValue(safeTarget)
      }
    }

    if (rafRef.current) cancelAnimationFrame(rafRef.current)
    rafRef.current = requestAnimationFrame(tick)

    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
    }
  }, [safeTarget, showDelta])

  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
      if (deltaTimerRef.current) clearTimeout(deltaTimerRef.current)
    }
  }, [])

  const isPositiveTone = delta !== null ? (invertDeltaTone ? delta < 0 : delta > 0) : true

  return (
    <span className={`inline-flex items-center gap-1.5 font-mono tabular-nums ${className}`}>
      <span>{formatPrice(displayValue)}</span>
      {delta !== null && (
        <span
          key={`${safeTarget}-${delta}`}
          className={`cn-delta-pop inline-flex items-center px-1.5 py-0.2 rounded-md text-[10px] font-semibold leading-tight ${
            isPositiveTone
              ? 'bg-emerald-700 text-white'
              : 'bg-rose-600 text-white'
          }`}
        >
          {delta > 0 ? `+${formatPrice(delta)}` : formatPrice(delta)}
        </span>
      )}
    </span>
  )
}
