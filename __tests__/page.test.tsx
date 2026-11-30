import { expect, test } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { Hero } from '../app/_components/Hero'
import { content } from '@/lib/content'

test('home page renders a heading', () => {
  render(<Hero />)
  expect(screen.getByRole('heading', { level: 1 })).toBeDefined()
})

test('hero renders its content and the default card', () => {
  render(<Hero />)
  const { hero } = content
  const h1 = screen.getByRole('heading', { level: 1 })
  expect(h1.textContent).toBe(`${hero.headline} ${hero.headlineAccent}`)
  expect(screen.getByText(hero.eyebrow)).toBeDefined()
  expect(screen.getByText(hero.lead)).toBeDefined()
  expect(screen.getByRole('link', { name: hero.primaryCta }).getAttribute('href')).toBe('#waitlist')
  expect(screen.getByRole('link', { name: hero.secondaryCta }).getAttribute('href')).toBe('#live')

  // jsdom reports UTC, which is not a byTimeZone key, so the default card shows.
  expect(screen.getByText(hero.card.default.badge)).toBeDefined()
  expect(screen.getByText(hero.card.default.name)).toBeDefined()
  expect(screen.getByText(hero.card.default.line)).toBeDefined()

  // The drawing is labelled, and the card text is not inside it.
  const art = screen.getByRole('img', { name: hero.courtArtLabel })
  expect(within(art).queryByText(hero.card.default.name)).toBeNull()
})
