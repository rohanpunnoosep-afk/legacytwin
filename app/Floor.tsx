'use client'
import { useEffect, useRef } from 'react'

// Each station occupies one tile of a continuous 640 × 100 pixel scene.
// Draw at native pixel resolution so sprites keep hard edges at any density.
function paint(g: CanvasRenderingContext2D, station: number, tick: number, active: boolean) {
  const ink = '#132447',
    blue = '#155aea',
    sky = '#79c9fc',
    ice = '#abc8f2',
    steel = '#5f83be',
    white = '#fffdf4',
    lilac = '#dae5ff',
    gold = '#ffbe19',
    tangerine = '#f26b18',
    teal = '#44f6e1'
  function rect(x: number, y: number, w: number, h: number, color: string) {
    g.fillStyle = color
    g.fillRect(x, y, w, h)
  }
  function shape(x: number, y: number, w: number, h: number, c: string, r = 2) {
    r = Math.min(r, Math.floor(Math.min(w, h) / 2))
    for (let j = 0; j < r; j++) {
      const cut = r - Math.floor(Math.sqrt(r * r - (r - j - 0.5) ** 2))
      rect(x + cut, y + j, w - 2 * cut, 1, c)
      rect(x + cut, y + h - 1 - j, w - 2 * cut, 1, c)
    }
    rect(x, y + r, w, h - 2 * r, c)
  }
  function box(x: number, y: number, w: number, h: number, c: string, r = 2, b = 1) {
    shape(x, y, w, h, ink, r)
    shape(x + b, y + b, w - 2 * b, h - 2 * b, c, Math.max(0, r - b))
  }
  function glint(x: number, y: number) {
    rect(x, y - 3, 1, 7, white)
    rect(x - 2, y, 5, 1, white)
    rect(x - 1, y - 1, 3, 3, '#fff695')
  }
  function parcel(x: number, y: number, w = 18, h = 14) {
    box(x, y, w, h, '#af4b19')
    rect(x + 1, y + 1, w - 5, h - 3, '#ff982e')
    rect(x + 1, y + 1, w - 3, 2, '#ffcf64')
    rect(x + Math.floor(w * 0.4), y + 1, 4, 5, '#fff3bc')
    rect(x + w - 9, y + h - 5, 3, 2, '#dc7224')
    rect(x + w - 5, y + 2, 1, h - 4, '#d57124')
  }
  function wheel(x: number, y: number, r = 9) {
    box(x - r, y - r, r * 2, r * 2, '#293a64', r, 2)
    box(x - r + 4, y - r + 3, r * 2 - 8, r * 2 - 7, ice, r - 4)
    rect(x - 2, y - 2, 4, 4, ink)
    rect(x - 1, y - 3, 2, 1, white)
  }
  function sprout(x: number, y: number) {
    for (const a of [-1, 1]) {
      shape(x + 5 * a - 4, y - 6, 9, 6, '#188778')
      shape(x + 6 * a - 3, y - 6, 7, 3, '#addb32')
      shape(x + 3 * a - 3, y - 11, 7, 8, '#228452')
      shape(x + 4 * a - 2, y - 11, 5, 6, '#93cf34')
    }
    rect(x - 1, y - 5, 2, 6, '#236a64')
  }
  const pulse = tick % 6 < 3 ? 1 : 0
  const bounce = active ? pulse * 2 : 0
  function robot(x: number, y: number, headset = false, hardhat = false) {
    // Feet, segmented body, ceramic shell, inset LED face.
    for (const dx of [6, 21]) {
      box(x + dx, y + 31, 11, 15, ice, 4, 2)
      shape(x + dx + 2, y + 33, 6, 10, white, 2)
    }
    box(x + 4, y + 18, 30, 21, ice, 8, 2)
    shape(x + 6, y + 20, 23, 15, white, 6)
    box(x + 13, y + 26, 11, 7, blue, 2)
    rect(x + 16, y + 28, 5, 2, teal)
    y -= bounce
    if (headset) box(x + 1, y - 4, 37, 31, steel, 14, 2)
    box(x, y, 38, 26, ice, 12, 2)
    shape(x + 2, y + 2, 32, 20, lilac, 10)
    shape(x + 5, y + 2, 26, 12, white, 6)
    const face = x + (headset ? 2 : station === 2 ? 11 : 6)
    box(face, y + 9, station === 2 ? 25 : 28, 13, '#182851', 6, 1)
    rect(face + 5, y + 10, 13, 1, '#34497c')
    for (const offset of [5, 16]) {
      const xp = face + offset
      if ((tick + station * 7) % 41 === 0) rect(xp, y + 16, 5, 1, teal)
      else {
        rect(xp, y + 14, 2, 4, teal)
        rect(xp + 1, y + 13, 4, 2, teal)
        rect(xp + 4, y + 14, 2, 4, teal)
      }
    }
    shape(x + 4, y + 6, 4, 2, white)
    if (headset) {
      box(x + 31, y + 9, 11, 14, tangerine, 5, 2)
      shape(x + 34, y + 11, 6, 8, gold, 3)
      rect(x + 34, y + 22, 2, 3, ink)
      rect(x + 24, y + 24, 11, 2, ink)
      box(x + 21, y + 22, 7, 5, steel, 2)
      rect(x + 24, y + 23, 2, 1, white)
    } else if (hardhat) {
      box(x - 2, y - 5, 37, 16, '#f68906', 12, 2)
      shape(x + 1, y - 3, 29, 11, gold, 9)
      rect(x + 7, y - 1, 9, 2, '#fff480')
      rect(x + 18, y - 4, 3, 11, '#ec8404')
      rect(x + 20, y - 4, 2, 11, '#ffe852')
      box(x - 3, y + 6, 44, 6, gold, 2, 1)
      rect(x + 2, y + 7, 32, 1, '#fff780')
    } else {
      box(x - 2, y + 12, 7, 9, ice, 3)
      rect(x, y + 14, 2, 4, white)
    }
  }
  // Distant factory, smokestacks and overhead pipes.
  rect(0, 0, 160, 100, sky)
  for (let i = 0; i < 10; i++) rect(0, 5 * i, 160, 5, 'rgb(' + (116 + i * 9) + ',' + (194 + i * 5) + ',255)')
  for (let j = 0; j < 2; j++) {
    const x = (j ? 98 : 8) + ((station * 13 + j * 8) % 21),
      y = 5 + ((station * 7 + 8 * j) % 12)
    shape(x, y + 7, 37, 5, '#ddf4ff')
    shape(x + 5, y + 4, 26, 7, white, 4)
    shape(x + 13, y, 13, 9, white, 5)
    rect(x - 4, y + 9, 44, 1, white)
  }
  for (let j = 0; j < 5; j++) {
    const x = j * 32,
      y = 22 + ((station * 43 + j * 7) % 15)
    rect(x, y, 32, 34, '#83bde9')
    rect(x + 1, y + 1, 25, 32, '#c6e6fb')
    rect(x + 5, y - 4, 12, 4, '#96c8ec')
    rect(x + 20, y - 7, 2, 7, '#81b8e6')
    for (let k = 0; k < 4; k++) rect(x + 3 + 6 * k, y + 5, 4, 3, '#7ab1e0')
    if (j === station + 1) {
      rect(x + 14, y - 16, 5, 16, '#588ecb')
      for (let k = 0; k < 4; k++) rect(x + 14, y - 16 + k * 4, 4, 4, k % 2 ? '#fff9e7' : '#ef8276')
    }
  }
  for (let j = 0; j < 16; j++) {
    const x = j * 10,
      y = 39 + ((j * 7 + station) % 9)
    shape(x - 3, y, 16, 18, '#439ca0', 6)
    shape(x, y, 12, 8, '#80c641', 4)
    rect(x + 3, y + 1, 4, 2, '#c2e76e')
  }
  rect(0, 59, 160, 16, '#a0bce2')
  rect(0, 59, 160, 2, '#edf4ff')
  for (let j = 0; j < 4; j++) {
    rect(j * 40 + 5, 49, 3, 11, '#b6740c')
    rect(j * 40 + 5, 49, 2, 10, '#ffde42')
    rect(j * 40, 61, 1, 14, '#769bce')
  }
  for (const y of [49, 56]) {
    rect(0, y, 160, 2, '#bf8021')
    rect(0, y, 160, 1, '#ffdf3c')
  }
  rect(0, 75, 160, 18, '#e6efff')
  for (let j = 0; j < 6; j++) for (let k = 0; k < 8; k++) rect(j * 32 - k, 75 + k * 2, 1, 2, '#bccff0')
  rect(0, 86, 160, 1, '#bfd3f6')
  rect(0, 92, 160, 8, ink)
  for (let j = 0; j < 10; j++) for (let k = 0; k < 5; k++) rect(16 * j + 5 - k, 94 + k, 8, 1, '#ffd445')
  shape(10, 80, 140, 6, '#98b6e6', 3)
  if (station === 0) {
    box(96, 53, 32, 23, tangerine, 6, 2)
    rect(121, 57, 4, 13, gold)
    box(105, 71, 6, 13, steel)
    box(96, 80, 24, 4, steel)
    robot(79, 29, true)
    box(14, 66, 89, 19, steel, 2, 2)
    box(19, 67, 30, 17, white)
    rect(20, 75, 28, 1, steel)
    rect(31, 70, 7, 2, ink)
    rect(31, 78, 7, 2, ink)
    box(10, 61, 105, 7, white, 2, 2)
    box(23, 32, 43, 26, '#d7bda2', 5, 2)
    box(34, 32, 32, 26, white, 5, 2)
    box(38, 36, 24, 18, '#097f88', 4, 2)
    rect(40, 38, 20, 2, '#15c1bd')
    for (let k = 0; k < 4; k++) rect(42, 41 + k * 3, 4 + ((tick + k * 5) % 11), 1, teal)
    box(25, 55, 41, 7, white)
    rect(48, 58, 10, 2, ink)
    rect(60, 58, 2, 2, '#50cb84')
    box(63, 58, 33, 5, '#e5cda9')
    for (let j = 0; j < 5; j++) rect(68 + j * 5, 59, 1, 3, steel)
    box(79, 54 - pulse, 13, 6, white, 3)
    box(94, 55 - pulse, 14, 7, white, 3)
    box(12, 53, 13, 10, white)
    sprout(18, 53)
  }
  if (station === 1) {
    box(10, 26, 136, 54, '#264575', 1, 2)
    for (const y of [43, 61, 78]) {
      for (let j = 0; j < 6; j++) parcel(15 + 21 * j, y - 12 - ((j + 1) % 2) * 3, 19, 12 + ((j + 1) % 2) * 3)
      box(9, y, 138, 5, '#2976cc')
      rect(11, y + 1, 134, 1, '#7dd0ff')
    }
    for (const x of [9, 74, 141]) {
      box(x, 24, 7, 60, '#246bae', 1)
      rect(x + 1, 25, 2, 56, '#75c8ff')
      for (let y = 28; y < 80; y += 6) rect(x + 3, y, 2, 2, ink)
    }
    parcel(5, 71, 22, 14)
    parcel(25, 65, 21, 20)
    robot(50, 40, false, true)
    parcel(70, 63 - bounce, 22, 17)
    box(61, 67 - bounce, 13, 8, white, 4)
    box(101, 78, 45, 5, blue)
    for (const x of [108, 136]) box(x, 82, 7, 6, steel, 3)
    box(138, 58, 6, 21, steel)
    box(128, 56, 16, 5, ice)
    parcel(105, 64, 18, 14)
    parcel(123, 68, 15, 10)
    parcel(113, 54, 17, 12)
  }
  if (station === 2) {
    box(30, 25, 75, 49, blue, 5, 2)
    rect(37, 27, 62, 2, '#94dbff')
    rect(97, 32, 5, 38, '#103bb9')
    rect(85, 36, 2, 26, '#357eff')
    rect(89, 36, 1, 26, '#357eff')
    box(32, 30, 42, 42, steel, 2, 2)
    box(35, 33, 36, 37, '#18294c', 1)
    parcel(52, 42, 18, 16)
    parcel(37, 56, 18, 14)
    parcel(54, 56, 17, 14)
    box(103, 38, 30, 38, blue, 3, 2)
    box(120, 51, 20, 25, blue, 5, 2)
    box(107, 42, 23, 16, '#49adfa', 2, 2)
    for (let j = 0; j < 12; j++) {
      rect(121 - j, 44 + j, 4, 1, white)
      rect(127 - j, 44 + j, 1, 1, white)
    }
    rect(108, 61, 6, 2, ink)
    box(134, 62, 6, 8, gold)
    box(28, 70, 114, 8, steel, 2, 2)
    rect(32, 72, 12, 4, tangerine)
    rect(48, 72, 18, 4, white)
    for (const x of [84, 122]) wheel(x, 76, 10)
    robot(6, 39)
    parcel(35, 59 - bounce, 18, 15)
    box(24, 65 - bounce, 14, 7, white, 3)
    for (const x of [60, 145]) {
      box(x - 7, 85, 15, 4, tangerine)
      for (let j = 0; j < 12; j++) {
        const w = 1 + Math.floor(j / 3)
        rect(x - w - 1, 73 + j, 2 * w + 3, 1, ink)
        rect(x - w, 73 + j, 2 * w + 1, 1, j > 4 && j < 8 ? white : tangerine)
      }
    }
  }
  if (station === 3) {
    box(71, 25, 72, 57, '#203771', 6, 2)
    box(71, 25, 63, 57, '#385cb1', 6, 2)
    rect(77, 27, 51, 2, '#83bbff')
    box(77, 32, 50, 44, '#183677', 4, 2)
    for (const y of [36, 63]) box(123, y, 10, 9, steel)
    for (const x of [81, 120]) for (const y of [36, 69]) box(x, y, 4, 4, ice)
    shape(85, 38, 31, 31, ink, 15)
    shape(87, 40, 27, 27, gold, 13)
    shape(90, 43, 21, 21, '#153262', 10)
    rect(99, 41, 3, 25, gold)
    rect(88, 52, 25, 3, gold)
    for (let j = -8; j <= 8; j++) {
      rect(100 + j, 53 + j, 2, 2, gold)
      rect(100 - j, 53 + j, 2, 2, gold)
    }
    box(96, 49, 9, 9, '#fff791', 4)
    rect(99, 52, 3, 3, ink)
    robot(34, 33)
    box(15, 72, 105, 14, steel, 2, 2)
    box(12, 69, 111, 7, white, 2, 2)
    for (const [x, n] of [
      [16, 5],
      [29, 3],
      [72, 2],
      [84, 1],
      [50, 4],
    ]) {
      for (let j = 0; j < n; j++) {
        box(x, 65 - j * 4, 13, 5, gold)
        rect(x + 2, 66 - j * 4, 8, 1, '#fff6a5')
        rect(x + 4, 67 - j * 4, 1, 2, white)
      }
    }
    box(40, 58 - bounce, 13, 9, white, 4)
    box(61, 58 - bounce, 13, 9, white, 4)
    box(51, 55 - bounce, 13, 13, gold, 6)
    rect(56, 58 - bounce, 3, 7, '#fff48a')
    box(97, 55, 18, 16, steel)
    box(100, 57, 12, 5, teal)
    for (let k = 0; k < 3; k++)
      for (let j = 0; j < 2; j++) rect(100 + k * 4, 63 + j * 3, 3, 2, k === 2 ? gold : white)
    glint(pulse ? 82 : 23, pulse ? 57 : 40)
  }
  if (station === 0 || station === 3) sprout(150, 82)
}
export function Station({ index, working }: { index: number; working: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current!,
      ctx = canvas.getContext('2d')
    if (!ctx) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    let tick = 0
    paint(ctx, index, tick, false)
    if (reduced.matches) return
    const timer = setInterval(() => {
      if (!document.hidden && canvas.getBoundingClientRect().bottom > 0)
        paint(ctx, index, ++tick, working || canvas.matches(':hover'))
    }, 210)
    return () => clearInterval(timer)
  }, [index, working])
  return <canvas ref={ref} width={160} height={100} aria-hidden="true" />
}
