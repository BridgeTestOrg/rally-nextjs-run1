import { expect, test } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { Faq } from '@/app/_components/Faq'
import { content } from '@/lib/content'

test('section#faq with one native disclosure per item', () => {
  const { container } = render(<Faq />)
  const { faq } = content
  const section = container.querySelector('section')!
  expect(section.id).toBe('faq')
  expect(screen.getByRole('region', { name: faq.heading })).toBe(section)

  const details = container.querySelectorAll('details')
  expect(details).toHaveLength(faq.items.length)
  faq.items.forEach((item, index) => {
    expect(details[index].querySelector('summary')!.textContent).toBe(item.q)
    expect(details[index].textContent).toContain(item.a)
    expect(details[index].open).toBe(false)
  })
})

test('clicking a summary opens and closes its disclosure natively', () => {
  const { container } = render(<Faq />)
  const first = container.querySelector('details')!
  const summary = first.querySelector('summary')!
  fireEvent.click(summary)
  expect(first.open).toBe(true)
  fireEvent.click(summary)
  expect(first.open).toBe(false)
})
