import { expect, test } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Hero } from '../app/_components/Hero'

test('home page renders a heading', () => {
  render(<Hero />)
  expect(screen.getByRole('heading', { level: 1 })).toBeDefined()
})
