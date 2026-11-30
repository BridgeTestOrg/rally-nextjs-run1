import { expect, test } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { HowItWorks } from '@/app/_components/HowItWorks'
import { content } from '@/lib/content'

test('section#how labelled by its heading, with numbered steps from content', () => {
  const { container } = render(<HowItWorks />)
  const { how } = content
  const section = container.querySelector('section')!
  expect(section.id).toBe('how')
  const heading = screen.getByRole('heading', { level: 2, name: how.heading })
  expect(section.getAttribute('aria-labelledby')).toBe(heading.id)
  expect(screen.getByRole('region', { name: how.heading })).toBe(section)

  const items = within(screen.getByRole('list')).getAllByRole('listitem')
  expect(items).toHaveLength(how.steps.length)
  how.steps.forEach((step, index) => {
    expect(within(items[index]).getByRole('heading', { level: 3, name: step.title })).toBeDefined()
    expect(within(items[index]).getByText(step.body)).toBeDefined()
    expect(within(items[index]).getByText(String(index + 1))).toBeDefined()
  })
})
