import { expect, test } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { CourtArt } from '@/app/_components/CourtArt'

test('only the drawing layer is an image; the card is a sibling that stays exposed', () => {
  const { container } = render(
    <CourtArt label="Court from above">
      <p>Card text</p>
    </CourtArt>,
  )
  const art = screen.getByRole('img', { name: 'Court from above' })
  expect(within(art).queryByText('Card text')).toBeNull()
  const card = screen.getByText('Card text')
  expect(art.contains(card)).toBe(false)
  expect(art.parentElement).toBe(container.firstElementChild)
  expect(card.parentElement!.parentElement).toBe(container.firstElementChild)
  expect(screen.getAllByRole('img')).toHaveLength(1)
  // Drawn in markup, not an image file.
  expect(container.querySelector('img, svg')).toBeNull()
})
