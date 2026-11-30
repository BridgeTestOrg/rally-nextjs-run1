import { expect, test } from 'vitest'
import { render, screen } from '@testing-library/react'
import { SectionHeading } from '@/app/_components/SectionHeading'

test('renders an eyebrow and an h2 carrying the id', () => {
  render(<SectionHeading id="x-heading" eyebrow="Eyebrow" heading="Heading" />)
  const h2 = screen.getByRole('heading', { level: 2, name: 'Heading' })
  expect(h2.id).toBe('x-heading')
  expect(screen.getByText('Eyebrow').tagName).toBe('P')
})

test('light and dark tones differ', () => {
  const { container: light } = render(<SectionHeading id="a" eyebrow="E" heading="H" tone="light" />)
  const { container: dark } = render(<SectionHeading id="b" eyebrow="E" heading="H" tone="dark" />)
  expect(light.querySelector('p')!.className).toContain('text-court-2')
  expect(dark.querySelector('p')!.className).toContain('text-ball')
})
