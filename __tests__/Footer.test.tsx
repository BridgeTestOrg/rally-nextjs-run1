import { expect, test } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Footer } from '@/app/_components/Footer'
import { content } from '@/lib/content'

test('footer: legal line, FAQ anchor and mailto link from content', () => {
  const { container } = render(<Footer />)
  const { footer } = content
  expect(screen.getByRole('contentinfo')).toBe(container.querySelector('footer'))
  expect(screen.getByText(footer.legal)).toBeDefined()
  expect(screen.getByRole('link', { name: footer.faq }).getAttribute('href')).toBe('#faq')
  expect(screen.getByRole('link', { name: footer.email }).getAttribute('href')).toBe(`mailto:${footer.email}`)
  // The separator is decorative and contains no text node.
  const separator = container.querySelector('[aria-hidden="true"]')!
  expect(separator.textContent).toBe('')
})
