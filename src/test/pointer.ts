import { act, fireEvent } from '@testing-library/react'

// jsdom has no layout and (depending on its version) no PointerEvent: these helpers make the grid's pointer logic testable.

if (typeof window !== 'undefined' && !('PointerEvent' in window)) {
  class PointerEventPolyfill extends MouseEvent {
    pointerId: number
    pointerType: string
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init)
      this.pointerId = init.pointerId ?? 1
      this.pointerType = init.pointerType ?? 'mouse'
    }
  }
  Object.defineProperty(window, 'PointerEvent', { value: PointerEventPolyfill, configurable: true })
}

/** Gives an element a layout box whose top edge is at `top` and stubs pointer capture (not implemented by jsdom). */
export function stubPointerGeometry(element: HTMLElement, top = 0): void {
  element.getBoundingClientRect = () =>
    ({ top, left: 0, right: 100, bottom: top + 1000, width: 100, height: 1000, x: 0, y: top, toJSON: () => ({}) }) as DOMRect
  element.setPointerCapture = () => {}
  element.releasePointerCapture = () => {}
}

type DragOptions = {
  /** Element that receives the pointerdown (a shift handle inside the column, or the column itself). */
  target?: HTMLElement
  /** Pointer positions after the pointerdown, in order. */
  via?: number[]
  /** End the drag with Escape instead of a pointerup. */
  escape?: boolean
  /** Stop before the pointerup (the drag stays in progress). */
  hold?: boolean
  /** 'mouse' by default; 'touch' simulates a finger (pointer events carry the type). */
  pointerType?: 'mouse' | 'touch' | 'pen'
}

/** Presses at `fromY`, moves through `via` and releases at the last position (`clientY` is relative to the column top stub). */
export function dragInColumn(
  column: HTMLElement,
  fromY: number,
  { target = column, via = [], escape = false, hold = false, pointerType = 'mouse' }: DragOptions = {},
): void {
  stubPointerGeometry(column)
  fireEvent.pointerDown(target, { clientY: fromY, pointerId: 1, pointerType })
  let lastY = fromY
  for (const y of via) {
    fireEvent.pointerMove(column, { clientY: y, pointerId: 1, pointerType })
    lastY = y
  }
  if (hold) return
  if (escape) {
    act(() => {
      fireEvent.keyDown(window, { key: 'Escape' })
    })
    fireEvent.pointerUp(column, { clientY: lastY, pointerId: 1, pointerType })
    return
  }
  fireEvent.pointerUp(column, { clientY: lastY, pointerId: 1, pointerType })
}
