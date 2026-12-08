import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { DifferenceText } from './DifferenceText'

describe('DifferenceText', () => {
  it('is red with a minus sign below the contract', () => {
    render(<DifferenceText hours={-1.5} />)
    expect(screen.getByText('−1.50 h')).toHaveClass('text-red-700')
  })

  it('is green with a plus sign above the contract', () => {
    render(<DifferenceText hours={1.5} />)
    expect(screen.getByText('+1.50 h')).toHaveClass('text-green-700')
  })

  it('is neutral when on the contract (also for rounding noise)', () => {
    render(<DifferenceText hours={0.001} />)
    const el = screen.getByText('±0.00 h')
    expect(el).toHaveClass('text-slate-600')
    expect(el).not.toHaveClass('text-green-700')
  })
})
