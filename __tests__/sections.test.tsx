import { expect, test } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import Page from '@/app/page'
import { content } from '@/lib/content'

// Only app/page.tsx imports the section shells (later tickets replace those
// folders), so the shells are exercised through the page. The waitlist is no
// longer a shell (RNX-12); its section is covered in __tests__/waitlist-ui.test.tsx.
// Nor is live (RNX-10); it is covered in __tests__/live.test.tsx.
function renderPage() {
  const searchParams = new Proxy(new Promise<Record<string, string | string[] | undefined>>(() => {}), {
    get() {
      throw new Error('the page must pass searchParams through unread')
    },
  })
  return render(<Page params={Promise.resolve({})} searchParams={searchParams} />)
}

test.each([
  ['courts', content.finder],
] as const)('#%s shell renders only its eyebrow and heading', (id, copy) => {
  const { container } = renderPage()
  const section = container.querySelector<HTMLElement>(`section#${id}`)!
  const heading = within(section).getByRole('heading', { level: 2, name: copy.heading })
  expect(section.getAttribute('aria-labelledby')).toBe(heading.id)
  expect(section.textContent).toBe(`${copy.eyebrow}${copy.heading}`)
  expect(section.querySelectorAll('form, input, button, a')).toHaveLength(0)
})

test('the waitlist section uses the dark heading tone', () => {
  renderPage()
  expect(screen.getByText(content.waitlist.eyebrow).className).toContain('text-ball')
})

test('the page renders sections in comp order with unique anchor ids', () => {
  const { container } = renderPage()
  const ids = [...container.querySelectorAll('main > section[id]')].map((s) => s.id)
  expect(ids).toEqual(['live', 'courts', 'how', 'waitlist', 'faq'])
  expect(container.querySelectorAll('header')).toHaveLength(1)
  expect(container.querySelectorAll('footer')).toHaveLength(1)
  for (const link of container.querySelectorAll('a[href^="#"]')) {
    expect(container.querySelectorAll(link.getAttribute('href')!)).toHaveLength(1)
  }
})
