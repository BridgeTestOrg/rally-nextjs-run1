"use client";

import Form from "next/form";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/app/_components/Button";
import { content } from "@/lib/content";
import type { DayFilter, Filters, StateFilter, TimeFilter } from "@/lib/filters";

/** The query-parameter contract, in order (rally-brief/spec.md, "Page"). */
const STATES: readonly StateFilter[] = ["all", "CO", "CA", "NJ"];
const DAYS: readonly DayFilter[] = ["today", "tomorrow", "sat"];
const TIMES: readonly TimeFilter[] = ["any", "am", "pm", "eve"];

type RadioKey = "state" | "day" | "time";
type CheckKey = "lights" | "parking";

export type FilterFormProps = {
  /** The parsed filters of the committed URL. */
  filters: Filters;
  /**
   * The committed URL's query string, from the same server render as
   * `filters`. Only used to recognise which navigation committed.
   */
  query?: string;
};

/**
 * A query string in a comparable form: keys sorted, repeated values kept in
 * order. An empty query and explicitly submitted defaults stay distinct.
 */
export function normalizeQuery(query: string | URLSearchParams): string {
  const entries = [...new URLSearchParams(query).entries()];
  const keys = [...new Set(entries.map(([key]) => key))].sort();
  const out = new URLSearchParams();
  for (const key of keys) {
    for (const [k, v] of entries) if (k === key) out.append(k, v);
  }
  return out.toString();
}

function wanted(filters: Filters, input: HTMLInputElement): boolean | null {
  const name = input.name;
  if (name === "state" || name === "day" || name === "time") {
    return filters[name as RadioKey] === input.value;
  }
  if (name === "lights" || name === "parking") return filters[name as CheckKey];
  return null;
}

const LEGEND =
  "m-0 mb-2.5 p-0 text-[13px] font-bold uppercase leading-snug tracking-[0.08em] text-muted";
const FIELDSET = "m-0 min-w-0 border-0 p-0";

/**
 * The finder's filters (comps 08–11): one GET form whose native controls
 * submit `?state=&day=&time=&lights=1&parking=1` to `/`.
 *
 * With JavaScript, `next/form` turns each change into a client navigation
 * (`replace`, no scroll); without it, the `<noscript>` button submits the
 * same form as a plain GET. The inputs are uncontrolled and the form is
 * never keyed or remounted, so focus stays on the control that changed.
 *
 * The URL is the only filter state. A ref holds just the latest submitted
 * query: a commit for an older, superseded submission is skipped so it
 * cannot undo a newer edit, and the matching commit (or any Back/Forward
 * traversal) sets each input's `checked` to the committed filters, without
 * ever calling `focus()`.
 */
export function FilterForm({ filters, query = "" }: FilterFormProps) {
  const { finder } = content;
  const formRef = useRef<HTMLFormElement>(null);
  const pendingRef = useRef<string | null>(null);
  // Bumped by history traversal so the committed props are re-applied even
  // when they did not change. Holds no filter values.
  const [traversals, setTraversals] = useState(0);

  const committed = normalizeQuery(query);
  const { state, day, time, lights, parking } = filters;

  useEffect(() => {
    const onPopState = () => {
      pendingRef.current = null;
      setTraversals((n) => n + 1);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    const form = formRef.current;
    if (!form) return;
    const pending = pendingRef.current;
    if (pending !== null && pending !== committed) return; // superseded commit
    pendingRef.current = null;
    const current: Filters = { state, day, time, lights, parking };
    for (const input of form.querySelectorAll<HTMLInputElement>("input")) {
      const checked = wanted(current, input);
      if (checked !== null && input.checked !== checked) input.checked = checked;
    }
  }, [committed, state, day, time, lights, parking, traversals]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    const form = event.currentTarget;
    // Mark every control's checkedness dirty without changing it, so a later
    // `defaultChecked` update from an older commit cannot flip it.
    for (const input of form.querySelectorAll<HTMLInputElement>("input")) {
      const checked = input.checked;
      input.checked = checked;
    }
    const data = new FormData(form);
    const submitted = new URLSearchParams();
    for (const [key, value] of data.entries()) {
      if (typeof value === "string") submitted.append(key, value);
    }
    pendingRef.current = normalizeQuery(submitted);
  }

  const radioGroup = <K extends RadioKey>(
    name: K,
    legend: string,
    values: readonly Filters[K][],
    labels: Record<string, string>,
  ) => (
    <fieldset className={FIELDSET}>
      <legend className={LEGEND}>{legend}</legend>
      <div className="flex min-w-0 flex-wrap rounded-input border border-line bg-paper p-[3px]">
        {values.map((value) => (
          <label
            key={value}
            className="relative flex min-h-11 min-w-0 flex-auto cursor-pointer items-center justify-center rounded-[8px] px-3 py-1.5 text-center text-sm font-bold leading-tight text-ink at-sm:px-1.5 at-sm:text-[13px] has-checked:bg-court has-checked:text-white"
          >
            {/* The native radio keeps Tab and arrow-key behaviour. It covers
                its segment (so the focus ring shows there) when checked or
                focused, and collapses otherwise; the label stays the click
                target either way. */}
            <input
              type="radio"
              name={name}
              value={value}
              defaultChecked={filters[name] === value}
              className="absolute top-0 left-0 m-0 size-0 cursor-pointer appearance-none rounded-[8px] border-0 bg-transparent p-0 checked:size-full focus-visible:size-full"
            />
            <span>{labels[value]}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );

  const checkRow = (name: CheckKey, label: string) => (
    <label className="relative flex min-h-11 cursor-pointer items-center gap-3 rounded-input pl-1 text-base leading-snug font-semibold text-ink">
      {/* The checkbox covers its whole row: the row is the click target and
          shows the focus ring. The visible box is drawn beside it. */}
      <input
        type="checkbox"
        name={name}
        value="1"
        defaultChecked={filters[name]}
        className="peer absolute inset-0 m-0 size-full cursor-pointer appearance-none rounded-input border-0 bg-transparent p-0"
      />
      <span
        aria-hidden="true"
        className="flex size-5 shrink-0 items-center justify-center rounded-[4px] border-2 border-muted bg-paper text-white peer-checked:border-court peer-checked:bg-court [&>svg]:invisible peer-checked:[&>svg]:visible"
      >
        <svg viewBox="0 0 16 16" focusable="false" className="size-3.5">
          <path
            d="M3 8.5l3.2 3L13 4.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
      <span className="min-w-0">{label}</span>
    </label>
  );

  return (
    <Form
      ref={formRef}
      action="/"
      scroll={false}
      replace
      aria-label={finder.formLabel}
      data-finder-form=""
      onChange={(event) => event.currentTarget.requestSubmit()}
      onSubmit={handleSubmit}
      className="grid min-w-0 gap-5 rounded-card bg-ground p-5 at-sm:p-4"
    >
      {radioGroup("state", finder.groups.state, STATES, finder.states)}
      {radioGroup("day", finder.groups.day, DAYS, finder.days)}
      {radioGroup("time", finder.groups.time, TIMES, finder.times)}
      <fieldset className={FIELDSET}>
        <legend className={LEGEND}>{finder.groups.mustHave}</legend>
        <div className="grid">
          {checkRow("lights", finder.lights)}
          {checkRow("parking", finder.parking)}
        </div>
      </fieldset>
      <noscript>
        <Button variant="court" type="submit">
          {finder.submitNoScript}
        </Button>
      </noscript>
    </Form>
  );
}
