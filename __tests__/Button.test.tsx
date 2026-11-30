import { describe, expect, test, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { Button, type ButtonVariant } from '@/app/_components/Button'

const VARIANTS: ButtonVariant[] = ['ball', 'ghost', 'court']

describe('Button', () => {
  test.each(VARIANTS)('%s renders as a link with href', (variant) => {
    render(
      <Button variant={variant} href="#waitlist">
        Go
      </Button>,
    )
    const link = screen.getByRole('link', { name: 'Go' })
    expect(link.tagName).toBe('A')
    expect(link.getAttribute('href')).toBe('#waitlist')
    expect(link.hasAttribute('aria-busy')).toBe(false)
  })

  test.each(VARIANTS)('%s renders as a native button, type="button" by default', (variant) => {
    render(<Button variant={variant}>Go</Button>)
    const button = screen.getByRole('button', { name: 'Go' })
    expect(button.tagName).toBe('BUTTON')
    expect(button.getAttribute('type')).toBe('button')
    expect((button as HTMLButtonElement).disabled).toBe(false)
  })

  test('the button type can be overridden', () => {
    render(
      <Button variant="court" type="submit">
        Send
      </Button>,
    )
    expect(screen.getByRole('button', { name: 'Send' }).getAttribute('type')).toBe('submit')
  })

  test('variants are visually distinct', () => {
    const classes = VARIANTS.map((variant) => {
      const { container, unmount } = render(<Button variant={variant}>x</Button>)
      const className = container.querySelector('button')!.className
      unmount()
      return className
    })
    expect(new Set(classes).size).toBe(3)
  })

  test('a loading button is disabled, busy, ignores clicks and shows the pending label and a hidden spinner', () => {
    const onClick = vi.fn()
    render(
      <Button variant="court" loading onClick={onClick}>
        Joining…
      </Button>,
    )
    const button = screen.getByRole('button', { name: 'Joining…' }) as HTMLButtonElement
    expect(button.disabled).toBe(true)
    expect(button.getAttribute('aria-busy')).toBe('true')
    fireEvent.click(button)
    expect(onClick).not.toHaveBeenCalled()
    const spinner = button.querySelector('[data-spinner]')!
    expect(spinner.getAttribute('aria-hidden')).toBe('true')
    expect(spinner.classList.contains('rally-spinner')).toBe(true)
  })

  test('a loading link has no href, is disabled and busy, is not tabbable and ignores clicks', () => {
    const onClick = vi.fn()
    render(
      <Button variant="ball" href="#waitlist" loading onClick={onClick}>
        Loading…
      </Button>,
    )
    const link = screen.getByRole('link', { name: 'Loading…' })
    expect(link.hasAttribute('href')).toBe(false)
    expect(link.getAttribute('aria-disabled')).toBe('true')
    expect(link.getAttribute('aria-busy')).toBe('true')
    expect(link.hasAttribute('tabindex')).toBe(false)
    fireEvent.click(link)
    expect(onClick).not.toHaveBeenCalled()
    expect(link.querySelector('[data-spinner]')?.getAttribute('aria-hidden')).toBe('true')
  })
})
