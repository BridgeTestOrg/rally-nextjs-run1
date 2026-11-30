import { describe, expect, test } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Badge, type BadgeVariant } from '@/app/_components/Badge'

const VARIANTS: BadgeVariant[] = ['playable', 'breezy', 'not_today', 'open', 'closed', 'success', 'duplicate']

describe('Badge', () => {
  test.each(VARIANTS)('renders the %s variant with its children', (variant) => {
    render(<Badge variant={variant}>{`label-${variant}`}</Badge>)
    const badge = screen.getByText(`label-${variant}`)
    expect(badge.tagName).toBe('SPAN')
    expect(badge.getAttribute('data-variant')).toBe(variant)
  })

  test('variants sharing a styles.md colour pair render identically apart from the variant name', () => {
    const classesFor = (variant: BadgeVariant) => {
      const { container, unmount } = render(<Badge variant={variant}>x</Badge>)
      const className = container.firstElementChild!.className
      unmount()
      return className
    }
    expect(classesFor('playable')).toBe(classesFor('open'))
    expect(classesFor('playable')).toBe(classesFor('success'))
    expect(classesFor('breezy')).toBe(classesFor('duplicate'))
    expect(classesFor('not_today')).toBe(classesFor('closed'))
    expect(new Set([classesFor('playable'), classesFor('breezy'), classesFor('closed')]).size).toBe(3)
  })
})
