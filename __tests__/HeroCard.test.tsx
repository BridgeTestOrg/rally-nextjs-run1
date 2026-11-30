import { afterEach, describe, expect, test, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { renderToString } from 'react-dom/server'
import { hydrateRoot } from 'react-dom/client'
import { HeroCard } from '@/app/_components/HeroCard'
import { content } from '@/lib/content'

const card = content.hero.card

function mockTimeZone(timeZone: string) {
  const real = Intl.DateTimeFormat.prototype.resolvedOptions
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockImplementation(function (this: Intl.DateTimeFormat) {
    return { ...real.call(this), timeZone }
  })
}

/** The text of the visible (not aria-hidden) card state. */
function activeText(container: HTMLElement) {
  const active = [...container.querySelectorAll('[data-active] > div')].filter(
    (el) => el.getAttribute('aria-hidden') !== 'true',
  )
  expect(active).toHaveLength(1)
  return active[0].textContent
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('HeroCard', () => {
  test('the server render always shows the default card', () => {
    mockTimeZone('America/Denver')
    const html = renderToString(<HeroCard card={card} />)
    const container = document.createElement('div')
    container.innerHTML = html
    expect(container.querySelector('[data-active]')!.getAttribute('data-active')).toBe('default')
    expect(activeText(container)).toBe(`${card.default.badge}${card.default.name}${card.default.line}`)
  })

  test.each(Object.entries(card.byTimeZone))('%s shows its Near you entry', (zone, entry) => {
    mockTimeZone(zone)
    const { container } = render(<HeroCard card={card} />)
    expect(container.querySelector('[data-active]')!.getAttribute('data-active')).toBe(zone)
    expect(activeText(container)).toBe(`${card.nearYouBadge}${entry.name}${entry.line}`)
  })

  test.each(['Europe/London', 'UTC', 'toString'])('%s keeps the default card', (zone) => {
    mockTimeZone(zone)
    const { container } = render(<HeroCard card={card} />)
    expect(container.querySelector('[data-active]')!.getAttribute('data-active')).toBe('default')
    expect(activeText(container)).toBe(`${card.default.badge}${card.default.name}${card.default.line}`)
  })

  test('every state is laid out for sizing, but only the active one is exposed', () => {
    mockTimeZone('America/New_York')
    render(<HeroCard card={card} />)
    const states = Object.keys(card.byTimeZone).length + 1
    expect(document.querySelectorAll('[data-active] > div')).toHaveLength(states)
    expect(screen.getAllByText(card.nearYouBadge)).toHaveLength(3)
    expect(document.querySelectorAll('[data-active] > div[aria-hidden="true"]')).toHaveLength(states - 1)
  })

  test('hydrates the default server HTML, then swaps with no hydration error', async () => {
    mockTimeZone('America/Denver')
    const container = document.createElement('div')
    // The server snapshot is null whatever the zone: render the server HTML.
    container.innerHTML = renderToString(<HeroCard card={card} />)
    document.body.appendChild(container)
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const recoverable = vi.fn()

    let root: ReturnType<typeof hydrateRoot> | undefined
    await act(async () => {
      root = hydrateRoot(container, <HeroCard card={card} />, { onRecoverableError: recoverable })
    })

    expect(recoverable).not.toHaveBeenCalled()
    expect(errors).not.toHaveBeenCalled()
    expect(container.querySelector('[data-active]')!.getAttribute('data-active')).toBe('America/Denver')
    expect(activeText(container)).toContain(card.byTimeZone['America/Denver'].name)
    act(() => root!.unmount())
    container.remove()
  })
})
