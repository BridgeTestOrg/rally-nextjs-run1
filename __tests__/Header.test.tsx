import { expect, test } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { Header } from '@/app/_components/Header'
import { content } from '@/lib/content'

test('header: decorative logo, site name, labelled nav with anchor links and the CTA', () => {
  const { container } = render(<Header />)
  const { site, header } = content

  const logo = container.querySelector('img')!
  expect(logo.getAttribute('alt')).toBe('')
  expect(logo.getAttribute('src')).toContain('logo.svg')
  expect(logo.getAttribute('width')).toBe('30')
  expect(screen.getByText(site.name)).toBeDefined()

  const nav = screen.getByRole('navigation', { name: header.navLabel })
  for (const link of header.nav) {
    expect(within(nav).getByRole('link', { name: link.label }).getAttribute('href')).toBe(link.href)
  }
  expect(header.nav.map((l) => l.href)).toEqual(['#courts', '#how', '#faq'])
  expect(within(nav).getByRole('link', { name: header.cta }).getAttribute('href')).toBe('#waitlist')

  // The secondary links' group (not the CTA) is the one hidden at <=768px.
  const list = within(nav).getByRole('list')
  expect(list.className).toContain('at-md:hidden')
  expect(within(list).queryByRole('link', { name: header.cta })).toBeNull()
})
