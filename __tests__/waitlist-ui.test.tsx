import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import type { WaitlistState } from '@/lib/waitlist'

// The server action is the I/O boundary: replace it with a controllable fake.
const action = vi.hoisted(() => ({
  joinWaitlist: vi.fn<(prev: WaitlistState, formData: FormData) => Promise<WaitlistState>>(),
}))
vi.mock('@/app/_sections/waitlist/actions', () => action)

import { WaitlistSection } from '@/app/_sections/waitlist/Section'

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((r) => (resolve = r))
  return { promise, resolve }
}

function submittedValues(call = 0): Record<string, string> {
  const data = action.joinWaitlist.mock.calls[call][1]
  return Object.fromEntries([...data.entries()].map(([k, v]) => [k, String(v)]))
}

async function submit() {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Join the waitlist' }))
  })
}

function section() {
  const { container } = render(<WaitlistSection />)
  return container.querySelector<HTMLElement>('section#waitlist')!
}

beforeEach(() => {
  action.joinWaitlist.mockReset()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('WaitlistSection (idle, comp 13)', () => {
  test('keeps the anchor, the dark heading, the lead and the perks', () => {
    const el = section()
    const heading = within(el).getByRole('heading', { level: 2, name: 'Get on the court list' })
    expect(el.getAttribute('aria-labelledby')).toBe(heading.id)
    expect(within(el).getByText('Opening this spring').className).toContain('text-ball')
    expect(
      within(el).getByText("We're opening one city at a time. Join the list and we'll tell you when your courts go live."),
    ).toBeDefined()
    const perks = within(el).getAllByRole('listitem').map((li) => li.textContent)
    expect(perks).toEqual([
      'Live wind and rain for every outdoor court',
      '20-minute holds while you find a four',
      "Free to join, one email when you're in",
    ])
    for (const svg of el.querySelectorAll('li svg')) expect(svg.getAttribute('aria-hidden')).toBe('true')
  })

  test('renders labelled native controls with the idle defaults', () => {
    section()
    const email = screen.getByLabelText('Email') as HTMLInputElement
    expect(email.type).toBe('email')
    expect(email.name).toBe('email')
    expect(email.autocomplete).toBe('email')
    expect(email.placeholder).toBe('you@example.com')
    expect(email.value).toBe('')

    const city = screen.getByLabelText('City') as HTMLSelectElement
    expect(city.name).toBe('city')
    expect([...city.options].map((o) => [o.value, o.text])).toEqual([
      ['highlands-ranch', 'Highlands Ranch, CO'],
      ['santa-monica', 'Santa Monica, CA'],
      ['hoboken', 'Hoboken, NJ'],
    ])
    expect(city.value).toBe('highlands-ranch')

    const group = screen.getByRole('group', { name: 'Skill level' })
    const radios = within(group).getAllByRole('radio') as HTMLInputElement[]
    expect(radios.map((r) => [r.name, r.value])).toEqual([
      ['level', 'new'],
      ['level', 'mid'],
      ['level', 'pro'],
    ])
    expect(screen.getByRole('radio', { name: 'New to it' })).toHaveProperty('checked', true)
    expect(screen.getByRole('radio', { name: 'Rallying' })).toHaveProperty('checked', false)
    expect(screen.getByRole('radio', { name: 'Competitive' })).toHaveProperty('checked', false)

    const form = email.closest('form')!
    expect(form.noValidate).toBe(true)
    const button = screen.getByRole('button', { name: 'Join the waitlist' }) as HTMLButtonElement
    expect(button.type).toBe('submit')
    expect(button.disabled).toBe(false)
    expect(screen.getByText('One email when your courts open. No spam, unsubscribe any time.')).toBeDefined()
  })

  test('has persistent, empty polite live regions from the first render', () => {
    const el = section()
    const status = within(el).getByRole('status')
    expect(status.getAttribute('aria-live')).toBe('polite')
    expect(status.textContent).toBe('')
    expect(el.querySelectorAll('[aria-live="polite"]').length).toBeGreaterThanOrEqual(3)
  })
})

describe('submitting', () => {
  test('posts the native field values to the action', async () => {
    action.joinWaitlist.mockResolvedValue({ status: 'idle' })
    section()
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'sam@example.com' } })
    fireEvent.change(screen.getByLabelText('City'), { target: { value: 'hoboken' } })
    fireEvent.click(screen.getByRole('radio', { name: 'Competitive' }))
    await submit()

    expect(action.joinWaitlist).toHaveBeenCalledTimes(1)
    expect(action.joinWaitlist.mock.calls[0][0]).toEqual({ status: 'idle' })
    expect(submittedValues()).toEqual({ email: 'sam@example.com', city: 'hoboken', level: 'pro' })
  })

  test('while pending the button is disabled and reads "Joining…", and the status announces it (comp 15)', async () => {
    const pending = deferred<WaitlistState>()
    action.joinWaitlist.mockReturnValue(pending.promise)
    const el = section()
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'sam@example.com' } })
    await submit()

    const button = within(el).getByRole('button', { name: 'Joining…' }) as HTMLButtonElement
    expect(button.disabled).toBe(true)
    expect(button.getAttribute('aria-busy')).toBe('true')
    expect(button.querySelector('[data-spinner]')).not.toBeNull()
    expect(within(el).getByRole('status').textContent).toBe('Joining…')

    await act(async () => {
      pending.resolve({ status: 'joined', email: 'sam@example.com', cityLabel: 'Highlands Ranch, CO', place: 1 })
    })
    expect(within(el).getByRole('status').textContent).toBe('')
  })

  test('a second submit before the first settles is dropped', async () => {
    const pending = deferred<WaitlistState>()
    action.joinWaitlist.mockReturnValue(pending.promise)
    section()
    const form = screen.getByLabelText('Email').closest('form')!
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'sam@example.com' } })

    // Two submit events in one tick: the second arrives before any pending render.
    await act(async () => {
      fireEvent.submit(form)
      fireEvent.submit(form)
    })
    await act(async () => {
      fireEvent.submit(form)
    })
    expect(action.joinWaitlist).toHaveBeenCalledTimes(1)

    await act(async () => {
      pending.resolve({ status: 'joined', email: 'sam@example.com', cityLabel: 'Highlands Ranch, CO', place: 1 })
    })
    // React would run a queued second action now; the guard never queued one.
    await act(async () => {})
    expect(action.joinWaitlist).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('heading', { level: 3, name: "You're #1 for Highlands Ranch, CO." })).toBeDefined()
  })
})

describe('errors (comp 14)', () => {
  test('keeps the submitted values, links each error and focuses the first invalid field', async () => {
    action.joinWaitlist.mockResolvedValue({
      status: 'error',
      fieldErrors: { email: 'Enter an email address like sam@example.com.' },
      values: { email: 'sam@', city: 'santa-monica', level: 'pro' },
    })
    section()
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'sam@' } })
    await submit()

    const email = screen.getByLabelText('Email') as HTMLInputElement
    expect(email.value).toBe('sam@')
    expect(email.getAttribute('aria-invalid')).toBe('true')
    const message = document.getElementById(email.getAttribute('aria-describedby')!)!
    expect(message.textContent).toBe('Enter an email address like sam@example.com.')
    expect(document.activeElement).toBe(email)

    expect((screen.getByLabelText('City') as HTMLSelectElement).value).toBe('santa-monica')
    expect(screen.getByRole('radio', { name: 'Competitive' })).toHaveProperty('checked', true)
    expect(screen.getByLabelText('City').getAttribute('aria-invalid')).toBeNull()
  })

  test('leaves an unknown city and a missing level unselected and focuses the city', async () => {
    action.joinWaitlist.mockResolvedValue({
      status: 'error',
      fieldErrors: { city: 'Choose a city.', level: 'Choose a skill level.' },
      values: { email: 'sam@example.com', city: 'boston', level: '' },
    })
    section()
    await submit()

    const city = screen.getByLabelText('City') as HTMLSelectElement
    expect(city.value).toBe('')
    expect([...city.options].map((o) => o.value)).not.toContain('boston')
    expect(city.getAttribute('aria-invalid')).toBe('true')
    expect(document.getElementById(city.getAttribute('aria-describedby')!)!.textContent).toBe('Choose a city.')
    expect(document.activeElement).toBe(city)

    const radios = screen.getAllByRole('radio') as HTMLInputElement[]
    expect(radios.map((r) => r.checked)).toEqual([false, false, false])
    for (const radio of radios) {
      expect(radio.getAttribute('aria-invalid')).toBe('true')
      expect(document.getElementById(radio.getAttribute('aria-describedby')!)!.textContent).toBe(
        'Choose a skill level.',
      )
    }
  })

  test('a level-only error focuses the first radio', async () => {
    action.joinWaitlist.mockResolvedValue({
      status: 'error',
      fieldErrors: { level: 'Choose a skill level.' },
      values: { email: 'sam@example.com', city: 'hoboken', level: 'expert' },
    })
    section()
    await submit()
    expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'New to it' }))
  })

  test('a server error keeps the form and values, announces the message and does not move focus', async () => {
    action.joinWaitlist.mockResolvedValue({
      status: 'error',
      fieldErrors: {},
      values: { email: 'sam@example.com', city: 'hoboken', level: 'mid' },
      serverError: 'Something went wrong. Try again in a minute.',
    })
    section()
    const button = screen.getByRole('button', { name: 'Join the waitlist' })
    button.focus()
    await submit()

    const message = screen.getByText('Something went wrong. Try again in a minute.')
    expect(message.closest('[aria-live="polite"]')).not.toBeNull()
    expect((screen.getByLabelText('Email') as HTMLInputElement).value).toBe('sam@example.com')
    expect((screen.getByLabelText('City') as HTMLSelectElement).value).toBe('hoboken')
    expect(screen.getByRole('radio', { name: 'Rallying' })).toHaveProperty('checked', true)
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Join the waitlist' }))
  })

  test('the form can be resubmitted after an error and posts the corrected values', async () => {
    action.joinWaitlist
      .mockResolvedValueOnce({
        status: 'error',
        fieldErrors: { email: 'Enter an email address like sam@example.com.' },
        values: { email: 'sam@', city: 'highlands-ranch', level: 'new' },
      })
      .mockResolvedValueOnce({ status: 'joined', email: 'sam@example.com', cityLabel: 'Highlands Ranch, CO', place: 2 })
    section()
    await submit()
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'sam@example.com' } })
    await submit()

    expect(action.joinWaitlist).toHaveBeenCalledTimes(2)
    expect(submittedValues(1)).toEqual({ email: 'sam@example.com', city: 'highlands-ranch', level: 'new' })
    expect(screen.getByRole('heading', { level: 3, name: "You're #2 for Highlands Ranch, CO." })).toBeDefined()
  })
})

describe('results', () => {
  test('success (comp 17) replaces the form with the badge, place, email and a link to #courts', async () => {
    action.joinWaitlist.mockResolvedValue({
      status: 'joined',
      email: 'sam@example.com',
      cityLabel: 'Highlands Ranch, CO',
      place: 41,
    })
    const el = section()
    const button = screen.getByRole('button', { name: 'Join the waitlist' })
    button.focus()
    await submit()

    expect(el.querySelector('form')).toBeNull()
    const region = within(el).getByText("You're on the list").closest('[aria-live="polite"]')!
    expect(region).not.toBeNull()
    expect(within(region as HTMLElement).getByRole('heading', { level: 3 }).textContent).toBe(
      "You're #41 for Highlands Ranch, CO.",
    )
    expect(
      within(region as HTMLElement).getByText(
        "We'll email sam@example.com when your courts open. Tell a friend: four players fill a court.",
      ),
    ).toBeDefined()
    expect(within(region as HTMLElement).getByRole('link', { name: 'Browse courts' }).getAttribute('href')).toBe(
      '#courts',
    )
    expect(within(el).getByRole('status').textContent).toBe('')
    expect(el.contains(document.activeElement)).toBe(false)
  })

  test('duplicate (comp 16) shows the stored city and date with no call to action', async () => {
    action.joinWaitlist.mockResolvedValue({
      status: 'duplicate',
      email: 'sam@example.com',
      cityLabel: 'Highlands Ranch, CO',
      date: '17 Nov',
    })
    const el = section()
    await submit()

    expect(el.querySelector('form')).toBeNull()
    expect(within(el).getByText('Already on the list')).toBeDefined()
    expect(within(el).getByRole('heading', { level: 3, name: "You're already on the list." })).toBeDefined()
    expect(
      within(el).getByText(
        "sam@example.com joined the Highlands Ranch, CO list on 17 Nov. We'll email you when your courts open.",
      ),
    ).toBeDefined()
    expect(within(el).queryByRole('link')).toBeNull()
  })

  test('renders a hostile email as text, never as markup', async () => {
    const email = '<img src=x onerror=alert(1)>@example.com'
    action.joinWaitlist.mockResolvedValue({ status: 'joined', email, cityLabel: 'Hoboken, NJ', place: 1 })
    const el = section()
    await submit()

    expect(el.querySelector('img')).toBeNull()
    expect(el.textContent).toContain(email)
  })
})
