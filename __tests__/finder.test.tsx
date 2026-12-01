import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { forwardRef, type FormEvent, type FormHTMLAttributes } from 'react'
import { describe, expect, test, vi } from 'vitest'
import type { CourtRow as CourtRowData } from '@/lib/courts'
import type { Filters } from '@/lib/filters'

// next/form needs the App Router at runtime. Under jsdom, stand in a plain
// <form> that runs the caller's onSubmit and then stops the (unimplemented)
// jsdom navigation, which is what next/form does after its own handler.
vi.mock('next/form', () => {
  type Props = FormHTMLAttributes<HTMLFormElement> & {
    replace?: boolean
    scroll?: boolean
    prefetch?: boolean
  }
  const Form = forwardRef<HTMLFormElement, Props>(function Form(
    { replace, scroll, prefetch, onSubmit, ...rest },
    ref,
  ) {
    return (
      <form
        {...rest}
        ref={ref}
        data-replace={String(replace)}
        data-scroll={String(scroll)}
        data-prefetch={String(prefetch)}
        onSubmit={(event: FormEvent<HTMLFormElement>) => {
          onSubmit?.(event)
          event.preventDefault()
        }}
      />
    )
  })
  return { default: Form }
})

import { CourtRow } from '@/app/_sections/finder/CourtRow'
import { FilterForm, normalizeQuery } from '@/app/_sections/finder/FilterForm'
import { FinderSkeleton } from '@/app/_sections/finder/FinderSkeleton'
import { Results } from '@/app/_sections/finder/Results'

const DEFAULTS: Filters = { state: 'all', day: 'today', time: 'any', lights: false, parking: false }

function row(overrides: Partial<CourtRowData> = {}): CourtRowData {
  return {
    id: 'test-court',
    name: 'Test Court',
    city: 'Santa Monica',
    state: 'CA',
    timeZone: 'America/Los_Angeles',
    courts: 2,
    lights: false,
    parking: false,
    closed: false,
    statusText: 'Open until 10 pm',
    closedReason: null,
    slots: [{ hhmm: '17:00', at: '2026-11-17T17:00:00-08:00' }],
    ...overrides,
  }
}

const closedRow = (id: string, name: string) =>
  row({ id, name, closed: true, statusText: 'Closed Saturday for resurfacing', closedReason: 'resurfacing', slots: [] })

function summary(container: HTMLElement): HTMLElement {
  return container.querySelector<HTMLElement>('[aria-live="polite"]')!
}

describe('Results', () => {
  test('one open row reads "1 court open tomorrow" inside the polite region with the local note', () => {
    const { container } = render(<Results rows={[row()]} count={1} day="tomorrow" />)
    const region = summary(container)
    expect(region.getAttribute('aria-live')).toBe('polite')
    expect(region.getAttribute('aria-atomic')).toBe('true')
    expect(within(region).getByText('1 court open tomorrow')).toBeDefined()
    expect(within(region).getByText('Times are local to each court.')).toBeDefined()
  })

  test('several open rows read "{n} courts open today" from count, not rows.length', () => {
    const rows = [row({ id: 'a', name: 'A' }), row({ id: 'b', name: 'B' }), closedRow('c', 'C')]
    render(<Results rows={rows} count={2} day="today" />)
    expect(screen.getByText('2 courts open today')).toBeDefined()
  })

  test('renders rows as a list in the given order', () => {
    const rows = [row({ id: 'z', name: 'Zeta Park' }), row({ id: 'a', name: 'Alpha Park' }), closedRow('m', 'Mid Park')]
    const { container } = render(<Results rows={rows} count={2} day="today" />)
    const list = container.querySelector<HTMLElement>(':scope > div > ul')!
    const items = [...list.children].map((li) => {
      expect(li.tagName).toBe('LI')
      return within(li as HTMLElement).getByRole('heading', { level: 3 }).textContent
    })
    expect(items).toEqual(['Zeta Park', 'Alpha Park', 'Mid Park'])
  })

  test('zero open with closed rows shows the rows and "No courts open on Saturday", not the empty box', () => {
    const { container } = render(
      <Results rows={[closedRow('a', 'Alpha Park'), closedRow('b', 'Beta Park')]} count={0} day="sat" />,
    )
    expect(screen.getByText('No courts open on Saturday')).toBeDefined()
    expect(screen.getByRole('heading', { name: 'Alpha Park' })).toBeDefined()
    expect(screen.getByRole('heading', { name: 'Beta Park' })).toBeDefined()
    expect(container.querySelector('[data-finder-empty]')).toBeNull()
    expect(screen.queryByText('No courts match those filters.')).toBeNull()
    expect(screen.getAllByRole('link', { name: 'Clear filters' })).toHaveLength(1)
  })

  test('the count-line Clear filters link goes to /#courts and sits outside the live region', () => {
    const { container } = render(<Results rows={[row()]} count={1} day="today" />)
    const link = screen.getByRole('link', { name: 'Clear filters' })
    expect(link.getAttribute('href')).toBe('/#courts')
    expect(summary(container).contains(link)).toBe(false)
  })

  test('an empty list shows the dashed empty box with two Clear filters links and the local note', () => {
    const { container } = render(<Results rows={[]} count={0} day="today" />)
    expect(within(summary(container)).getByText('No courts open today')).toBeDefined()
    expect(within(summary(container)).getByText('Times are local to each court.')).toBeDefined()
    const empty = container.querySelector<HTMLElement>('[data-finder-empty]')!
    expect(empty.className).toContain('border-dashed')
    expect(within(empty).getByText('No courts match those filters.')).toBeDefined()
    expect(within(empty).getByText('Try another state or time, or drop a must-have.')).toBeDefined()
    const button = within(empty).getByRole('link', { name: 'Clear filters' })
    expect(button.className).toContain('bg-court')
    const links = screen.getAllByRole('link', { name: 'Clear filters' })
    expect(links).toHaveLength(2)
    for (const link of links) expect(link.getAttribute('href')).toBe('/#courts')
    expect(container.querySelector('ul')).toBeNull()
  })

  test('announces the applied filters from content labels with the count', () => {
    const { container } = render(
      <Results
        rows={[]}
        count={0}
        day="today"
        filters={{ state: 'NJ', day: 'today', time: 'am', lights: true, parking: true }}
      />,
    )
    expect(summary(container).textContent).toContain(
      'State: NJ, Day: Today, Time: Morning, Must have: Lights after dark, Free parking',
    )
  })
})

describe('CourtRow', () => {
  test('meta line with lights and free parking', () => {
    render(
      <CourtRow
        row={row({ city: 'Highlands Ranch', state: 'CO', courts: 4, lights: true, parking: true, timeZone: 'America/Denver' })}
      />,
    )
    expect(screen.getByText('Highlands Ranch, CO · 4 courts · lights · free parking')).toBeDefined()
  })

  test('meta line without amenities, and with lights only', () => {
    const { rerender } = render(<CourtRow row={row({ city: 'Hoboken', state: 'NJ', courts: 2 })} />)
    expect(screen.getByText('Hoboken, NJ · 2 courts')).toBeDefined()
    rerender(<CourtRow row={row({ city: 'Hoboken', state: 'NJ', courts: 3, lights: true })} />)
    expect(screen.getByText('Hoboken, NJ · 3 courts · lights')).toBeDefined()
  })

  test('open row: status as given, "N open" badge and chips in the court zone while TZ=UTC', () => {
    expect(process.env.TZ).toBe('UTC')
    const { container } = render(
      <CourtRow
        row={row({
          statusText: 'Open until 10 pm',
          slots: [
            { hhmm: '17:00', at: '2026-11-17T17:00:00-08:00' },
            { hhmm: '19:30', at: '2026-11-17T19:30:00-08:00' },
          ],
        })}
      />,
    )
    expect(screen.getByText('Open until 10 pm')).toBeDefined()
    const badge = container.querySelector('[data-variant]')!
    expect(badge.getAttribute('data-variant')).toBe('open')
    expect(badge.textContent).toBe('2 open')
    const chips = within(screen.getByRole('list')).getAllByRole('listitem').map((li) => li.textContent)
    expect(chips).toEqual(['5:00 pm', '7:30 pm'])
    expect(container.querySelector('[data-closed]')).toBeNull()
  })

  test('closed row: Closed badge, the reason status, grey surface, no chips', () => {
    const { container } = render(<CourtRow row={closedRow('memorial-park', 'Memorial Park')} />)
    expect(screen.getByText('Closed Saturday for resurfacing')).toBeDefined()
    const badge = container.querySelector('[data-variant]')!
    expect(badge.getAttribute('data-variant')).toBe('closed')
    expect(badge.textContent).toBe('Closed')
    const card = container.querySelector<HTMLElement>('[data-closed]')!
    expect(card.className).toContain('bg-ground')
    expect(screen.queryByRole('list')).toBeNull()
  })

  test('a closed row never shows chips even if slots were supplied', () => {
    render(<CourtRow row={row({ closed: true, statusText: 'Closed now · opens 7 am' })} />)
    expect(screen.getByText('Closed now · opens 7 am')).toBeDefined()
    expect(screen.queryByRole('list')).toBeNull()
  })
})

function radio(name: string, value: string): HTMLInputElement {
  return document.querySelector<HTMLInputElement>(`input[name="${name}"][value="${value}"]`)!
}

function checkedValues(): Record<string, string[]> {
  const out: Record<string, string[]> = {}
  for (const input of document.querySelectorAll<HTMLInputElement>('form input')) {
    if (input.checked) (out[input.name] ??= []).push(input.value)
  }
  return out
}

describe('FilterForm', () => {
  test('four labelled fieldsets with the contract names, values and order', () => {
    render(<FilterForm filters={DEFAULTS} />)
    const form = screen.getByRole('form', { name: 'Filter courts' })
    expect(form.getAttribute('action')).toBe('/')
    expect(form.getAttribute('data-replace')).toBe('true')
    expect(form.getAttribute('data-scroll')).toBe('false')
    const groups = within(form).getAllByRole('group')
    expect(groups.map((g) => g.querySelector('legend')!.textContent)).toEqual(['State', 'Day', 'Time', 'Must have'])

    const values = (name: string) =>
      [...form.querySelectorAll<HTMLInputElement>(`input[name="${name}"]`)].map((i) => [i.type, i.value])
    expect(values('state')).toEqual([['radio', 'all'], ['radio', 'CO'], ['radio', 'CA'], ['radio', 'NJ']])
    expect(values('day')).toEqual([['radio', 'today'], ['radio', 'tomorrow'], ['radio', 'sat']])
    expect(values('time')).toEqual([['radio', 'any'], ['radio', 'am'], ['radio', 'pm'], ['radio', 'eve']])
    expect(values('lights')).toEqual([['checkbox', '1']])
    expect(values('parking')).toEqual([['checkbox', '1']])

    expect(within(groups[0]).getByRole('radio', { name: 'All' })).toBeDefined()
    expect(within(groups[1]).getByRole('radio', { name: 'Saturday' })).toBeDefined()
    expect(within(groups[2]).getByRole('radio', { name: 'Evening' })).toBeDefined()
    expect(within(groups[3]).getByRole('checkbox', { name: 'Lights after dark' })).toBeDefined()
    expect(within(groups[3]).getByRole('checkbox', { name: 'Free parking' })).toBeDefined()
  })

  test('default checks follow the filters prop', () => {
    render(<FilterForm filters={{ state: 'NJ', day: 'today', time: 'am', lights: true, parking: true }} />)
    expect(checkedValues()).toEqual({ state: ['NJ'], day: ['today'], time: ['am'], lights: ['1'], parking: ['1'] })
  })

  test('the no-JS submit button is rendered inside <noscript>', () => {
    const { container } = render(<FilterForm filters={DEFAULTS} />)
    expect(container.querySelector('noscript')).not.toBeNull()
  })

  test('a change submits the form; the input keeps focus', () => {
    const submit = vi.spyOn(HTMLFormElement.prototype, 'requestSubmit')
    render(<FilterForm filters={DEFAULTS} query="" />)
    const co = radio('state', 'CO')
    co.focus()
    fireEvent.click(co)
    expect(submit).toHaveBeenCalledTimes(1)
    expect(document.activeElement).toBe(co)
    submit.mockRestore()
  })

  test('a superseded commit does not undo a newer edit; the matching commit applies', () => {
    const { rerender } = render(<FilterForm filters={DEFAULTS} query="" />)
    const co = radio('state', 'CO')
    co.focus()
    fireEvent.click(co) // submits state=CO&day=today&time=any
    fireEvent.click(radio('time', 'eve')) // newer: state=CO&day=today&time=eve
    expect(checkedValues()).toMatchObject({ state: ['CO'], time: ['eve'] })

    // The first submission commits late: its props must not reset the controls.
    act(() => {
      rerender(<FilterForm filters={{ ...DEFAULTS, state: 'CO' }} query="state=CO&day=today&time=any" />)
    })
    expect(checkedValues()).toMatchObject({ state: ['CO'], day: ['today'], time: ['eve'] })

    // The latest submission commits (key order differs; it is normalized).
    act(() => {
      rerender(
        <FilterForm filters={{ ...DEFAULTS, state: 'CO', time: 'eve' }} query="time=eve&state=CO&day=today" />,
      )
    })
    expect(checkedValues()).toEqual({ state: ['CO'], day: ['today'], time: ['eve'] })
    expect(document.activeElement).toBe(co)
  })

  test('the matching commit restores controls to the parsed filters', () => {
    const { rerender } = render(<FilterForm filters={DEFAULTS} query="" />)
    fireEvent.click(radio('day', 'sat'))
    // The server parsed something else for the same URL (e.g. a fallback).
    act(() => {
      rerender(<FilterForm filters={DEFAULTS} query="state=all&day=sat&time=any" />)
    })
    expect(checkedValues()).toMatchObject({ day: ['today'] })
  })

  test('Back/Forward overrides a pending submission and restores controls without moving focus', () => {
    const { rerender } = render(<FilterForm filters={{ ...DEFAULTS, day: 'sat' }} query="day=sat" />)
    const ca = radio('state', 'CA')
    ca.focus()
    fireEvent.click(ca) // pending: state=CA&day=sat&time=any
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    act(() => {
      rerender(<FilterForm filters={{ ...DEFAULTS, state: 'CO' }} query="state=CO" />)
    })
    expect(checkedValues()).toEqual({ state: ['CO'], day: ['today'], time: ['any'] })
    expect(document.activeElement).toBe(ca)
  })

  test('history traversal to the already committed URL restores controls from the current props', () => {
    render(<FilterForm filters={{ ...DEFAULTS, state: 'NJ', lights: true }} query="state=NJ&lights=1" />)
    radio('state', 'CA').checked = true
    document.querySelector<HTMLInputElement>('input[name="lights"]')!.checked = false
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    expect(checkedValues()).toEqual({ state: ['NJ'], day: ['today'], time: ['any'], lights: ['1'] })
  })

  test('removes its popstate listener on unmount', () => {
    const remove = vi.spyOn(window, 'removeEventListener')
    const { unmount } = render(<FilterForm filters={DEFAULTS} />)
    unmount()
    expect(remove.mock.calls.some(([type]) => type === 'popstate')).toBe(true)
    remove.mockRestore()
  })
})

describe('normalizeQuery', () => {
  test('sorts keys, keeps repeated values in order, and keeps empty distinct from defaults', () => {
    expect(normalizeQuery('time=eve&state=CO&state=CA')).toBe('state=CO&state=CA&time=eve')
    expect(normalizeQuery('')).toBe('')
    expect(normalizeQuery('state=all&day=today&time=any')).not.toBe(normalizeQuery(''))
  })
})

describe('FinderSkeleton', () => {
  test('is a polite loading status with an indeterminate progress bar and no visible copy', () => {
    const { container } = render(<FinderSkeleton />)
    const status = screen.getByRole('status')
    expect(status.getAttribute('aria-live')).toBe('polite')
    const progress = within(status).getByRole('progressbar', { name: 'Filter courts' })
    expect(progress.hasAttribute('value')).toBe(false)
    expect(container.textContent).toBe('')
    expect(container.querySelectorAll('[aria-hidden="true"]').length).toBeGreaterThan(0)
  })
})
