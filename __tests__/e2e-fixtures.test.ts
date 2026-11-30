// @vitest-environment node
import { EventEmitter } from 'node:events'
import type { Page } from '@playwright/test'
import { describe, expect, test } from 'vitest'
import { assertNoConsoleProblems, collectConsoleProblems } from '../e2e/fixtures'

function fakePage() {
  return new EventEmitter() as unknown as Page & EventEmitter
}

const consoleMessage = (type: string, text: string) => ({ type: () => type, text: () => text })

describe('console-error fixture', () => {
  test('passes when the page logged no errors', () => {
    const page = fakePage()
    const problems = collectConsoleProblems(page)
    page.emit('console', consoleMessage('log', 'hello'))
    page.emit('console', consoleMessage('warning', 'careful'))
    expect(problems).toEqual([])
    expect(() => assertNoConsoleProblems(problems)).not.toThrow()
  })

  test('fails on a console error', () => {
    const page = fakePage()
    const problems = collectConsoleProblems(page)
    page.emit('console', consoleMessage('error', 'Hydration failed'))
    expect(() => assertNoConsoleProblems(problems)).toThrow(/\[console\] Hydration failed/)
  })

  test('fails on an uncaught page error', () => {
    const page = fakePage()
    const problems = collectConsoleProblems(page)
    page.emit('pageerror', new Error('boom'))
    expect(() => assertNoConsoleProblems(problems)).toThrow(/\[pageerror\] boom/)
  })
})
