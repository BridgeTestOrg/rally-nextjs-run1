import { expect, test } from 'vitest'
import { render, screen } from '@testing-library/react'
import { LiveSection } from '@/app/_sections/live/Section'
import { FinderSection } from '@/app/_sections/finder/Section'
import { WaitlistSection } from '@/app/_sections/waitlist/Section'
import { content } from '@/lib/content'

const neverRead = () => {
  const promise = new Promise<Record<string, string | string[] | undefined>>(() => {})
  return new Proxy(promise, {
    get() {
      throw new Error('FinderSection must not read searchParams')
    },
  })
}

test.each([
  ['live', () => <LiveSection />, content.live],
  ['courts', () => <FinderSection searchParams={neverRead()} />, content.finder],
  ['waitlist', () => <WaitlistSection />, content.waitlist],
] as const)('#%s shell renders only its eyebrow and heading', (id, element, copy) => {
  const { container } = render(element())
  const section = container.querySelector('section')!
  expect(section.id).toBe(id)
  const heading = screen.getByRole('heading', { level: 2, name: copy.heading })
  expect(section.getAttribute('aria-labelledby')).toBe(heading.id)
  expect(screen.getByText(copy.eyebrow)).toBeDefined()
  expect(section.textContent).toBe(`${copy.eyebrow}${copy.heading}`)
  expect(section.querySelectorAll('form, input, button, a')).toHaveLength(0)
})

test('the waitlist shell uses the dark heading tone', () => {
  render(<WaitlistSection />)
  expect(screen.getByText(content.waitlist.eyebrow).className).toContain('text-ball')
})
