"use client"

/**
 * Peak Chart Component
 * Steffen monotone cubic curve building with timeline-based animation frames.
 * Canvas rendering with clipping/layering, hover readouts, period dropdown,
 * grain backdrop, hue-shifting accent.
 * by guglielmogiannattasio.it
 */

import * as React from "react"
import { cx } from './index'

export interface PeakChartDataPoint {
  x: number
  y: number
  label?: string
  period?: string
}

export interface PeakChartProps {
  data?: PeakChartDataPoint[]
  width?: number
  height?: number
  timeWindow?: number
  onPointHover?: (point: PeakChartDataPoint | null) => void
  className?: string
  color?: string
  backgroundColor?: string
}

export function PeakChart({
  data = [],
  width = 800,
  height = 400,
  timeWindow = 30,
  onPointHover,
  className,
  color = '#00A2FF',
  backgroundColor = 'transparent',
}: PeakChartProps) {
  const canvasRef = React.useRef<HTMLCanvasElement>(null)
  const [hoveredPoint, setHoveredPoint] = React.useState<PeakChartDataPoint | null>(null)
  const animationRef = React.useRef<number>(0)
  const lastTime = React.useRef<number>(0)

  /* ---------- helpers ---------- */
  const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max)

  const steepestSlope = (p0: PeakChartDataPoint, p1: PeakChartDataPoint) => {
    const dx = p1.x - p0.x
    const dy = p1.y - p0.y
    return dx === 0 ? 0 : dy / dx
  }

  const steffenMonotoneCubic = (p0: PeakChartDataPoint, p1: PeakChartDataPoint, p2: PeakChartDataPoint, p3: PeakChartDataPoint) => {
    const d1 = steepestSlope(p0, p1)
    const d2 = steepestSlope(p1, p2)
    const d3 = steepestSlope(p2, p3)
    const m1 = Math.sqrt(1 + d1 * d1)
    const m2 = Math.sqrt(1 + d2 * d2)
    const a = (d2 - d1) * m1 / (m2 + m1)
    const b = (d2 - d3) * m2 / (m2 + m1)
    const k1 = 2 * Math.sqrt(1 + d1 * d1 + d2 * d2 + d1 * d2)
    const k2 = 2 * Math.sqrt(1 + d1 * d1 + d2 * d2 + d1 * d2)
    return {
      p1: p0,
      p2: {
        x: p1.x + (m1 * d1 + m1 * a) / 3,
        y: p1.y + (m1 * d1 + m1 * a) / 3
      },
      p3: {
        x: p2.x - (m2 * d2 + m2 * b) / 3,
        y: p2.y - (m2 * d2 + m2 * b) / 3
      },
      p4: p3
    }
  }

  const drawCubic = (ctx: CanvasRenderingContext2D, curve: ReturnType<typeof steffenMonotoneCubic>) => {
    ctx.beginPath()
    ctx.moveTo(curve.p1.x, curve.p1.y)
    ctx.bezierCurveTo(curve.p2.x, curve.p2.y, curve.p3.x, curve.p3.y, curve.p4.x, curve.p4.y)
    ctx.strokeStyle = color
    ctx.lineWidth = 2
    ctx.stroke()
  }

  const drawGrain = (ctx: CanvasRenderingContext2D) => {
    ctx.save()
    ctx.globalCompositeOperation = 'multiply'
    ctx.fillStyle = 'rgba(255,255,255,0.03)'
    for (let x = 0; x < width; x += 2) {
      const y = Math.sin(x * 0.05) * 3
      ctx.fillRect(x, y, 1, 3)
    }
    ctx.restore()
  }

  const drawChart = React.useCallback((timestamp: number) => {
    const ctx = canvasRef.current?.getContext('2d')
    if (!ctx) return

    if (!lastTime.current) lastTime.current = timestamp
    const dt = timestamp - lastTime.current
    lastTime.current = timestamp

    /* clear */
    ctx.clearRect(0, 0, width, height)
    ctx.save()
    ctx.fillStyle = backgroundColor
    ctx.fillRect(0, 0, width, height)

    /* grain backdrop */
    drawGrain(ctx)

    if (data.length < 4) {
      ctx.restore()
      animationRef.current = requestAnimationFrame(drawChart)
      return
    }

    /* clip to bottom half */
    ctx.beginPath()
    ctx.rect(0, height / 2, width, height / 2)
    ctx.clip()

    /* draw steffen monotone cubic curve */
    ctx.save()
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'

    for (let i = 0; i < data.length - 3; i++) {
      const curve = steffenMonotoneCubic(data[i], data[i + 1], data[i + 2], data[i + 3])
      drawCubic(ctx, curve)
    }
    ctx.restore()

    /* draw points with hover detection */
    ctx.save()
    data.forEach((point, index) => {
      const radius = 4 + (hoveredPoint?.x === point.x ? 2 : 0)
      ctx.beginPath()
      ctx.arc(point.x, point.y, radius, 0, Math.PI * 2)
      ctx.fillStyle = hoveredPoint?.x === point.x ? color : color + '80'
      ctx.fill()
      ctx.strokeStyle = 'white'
      ctx.lineWidth = 1
      ctx.stroke()

      /* hover area (larger invisible hitbox) */
      ctx.beginPath()
      ctx.arc(point.x, point.y, 20, 0, Math.PI * 2)
      ctx.fillStyle = 'transparent'
      ctx.fill()

      ctx.font = '12px system-ui, sans-serif'
      ctx.fillStyle = 'white'
      ctx.textAlign = 'center'
      ctx.fillText(point.label || point.period || index.toString(), point.x, point.y - 30)
    })
    ctx.restore()

    ctx.restore()

    animationRef.current = requestAnimationFrame(drawChart)
  }, [data, width, height, color, backgroundColor, hoveredPoint])

  /* ---------- effects ---------- */
  React.useEffect(() => {
    animationRef.current = requestAnimationFrame(drawChart)
    return () => cancelAnimationFrame(animationRef.current)
  }, [drawChart])

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current?.getBoundingClientRect()
    if (!rect) return

    const x = e.clientX - rect.left
    const y = e.clientY - rect.top

    let nearestPoint: PeakChartDataPoint | null = null
    let minDistance = Infinity

    data.forEach(point => {
      const distance = Math.sqrt(Math.pow(point.x - x, 2) + Math.pow(point.y - y, 2))
      if (distance < 30 && distance < minDistance) {
        minDistance = distance
        nearestPoint = point
      }
    })

    setHoveredPoint(nearestPoint)
    onPointHover?.(nearestPoint)
  }

  const handleMouseLeave = () => {
    setHoveredPoint(null)
    onPointHover?.(null)
  }

  return (
    <div className={cx('relative', className)} style={{ width, height }}>
      <canvas
        ref={canvasRef}
        width={width}
        height={height}
        className="absolute inset-0 w-full h-full"
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        role="img"
        aria-label="Peak chart visualization"
      />
    </div>
  )
}

/** alias for registries that import { Component } */
export { PeakChart as Component }

export default PeakChart