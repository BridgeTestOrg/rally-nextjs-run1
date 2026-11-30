"use client";

import {
  useActionState,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { Button } from "@/app/_components/Button";
import type { Content } from "@/lib/content";
import type { FieldErrors, WaitlistState, WaitlistValues } from "@/lib/waitlist";
import { joinWaitlist } from "./actions";
import { WaitlistResult, type ResultCopy } from "./Result";

export type WaitlistOption = { value: string; label: string };

export type WaitlistFormCopy = Pick<
  Content["waitlist"],
  "fields" | "submit" | "submitting" | "fine"
> &
  ResultCopy;

type WaitlistFormProps = {
  copy: WaitlistFormCopy;
  /** City options in content order; the first is the idle selection. */
  cities: WaitlistOption[];
  /** Level options in content order; the first is the idle selection. */
  levels: WaitlistOption[];
};

const INITIAL_STATE: WaitlistState = { status: "idle" };

const EMAIL_ID = "waitlist-email";
const CITY_ID = "waitlist-city";
const LEVEL_ID = "waitlist-level";
const errorId = (field: string) => `waitlist-${field}-error`;
const levelId = (value: string) => `${LEVEL_ID}-${value}`;

const LABEL = "mb-2 block text-[15px] font-semibold leading-snug text-ink";
const CONTROL =
  "block min-h-12 w-full min-w-0 rounded-input border bg-paper px-3.5 py-2 text-base text-ink";
const CONTROL_OK = "border-[#7d8f84]";
const CONTROL_ERROR = "border-error";
const MESSAGE = "m-0 mt-2 text-sm font-semibold leading-snug text-error";

/**
 * The waitlist form (comps 13–15) and its results (comps 16–17).
 *
 * One native `<form action={formAction}>` serves both hydrated submissions
 * and the no-JavaScript POST: there is no permalink, so a native post
 * returns to the current URL, query string included, and the server renders
 * the returned state. `noValidate` leaves validation to the server action.
 */
export function WaitlistForm({ copy, cities, levels }: WaitlistFormProps) {
  const [state, formAction, pending] = useActionState(joinWaitlist, INITIAL_STATE);

  // Count returned states (not pending starts). The fields subtree is keyed
  // on this so every returned state remounts it with fresh defaults, which
  // React 19's automatic form reset then restores instead of clearing.
  const [lastState, setLastState] = useState(state);
  const [submission, setSubmission] = useState(0);
  if (state !== lastState) {
    setLastState(state);
    setSubmission((n) => n + 1);
  }

  // Set synchronously on the first submit so a second press is dropped
  // before `pending` has rendered; released once the action settles.
  const submittingRef = useRef(false);
  useEffect(() => {
    if (!pending) submittingRef.current = false;
  }, [pending, state]);

  // After an error render, focus the first invalid field. Results and
  // server-only errors never move focus.
  useEffect(() => {
    if (state.status !== "error") return;
    const { fieldErrors } = state;
    const target = fieldErrors.email
      ? EMAIL_ID
      : fieldErrors.city
        ? CITY_ID
        : fieldErrors.level && levels.length > 0
          ? levelId(levels[0].value)
          : null;
    if (target) document.getElementById(target)?.focus();
  }, [state, levels]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    if (submittingRef.current) {
      event.preventDefault();
      return;
    }
    submittingRef.current = true;
  }

  const result =
    state.status === "joined" || state.status === "duplicate" ? state : null;
  const error = state.status === "error" ? state : null;

  return (
    <div className="min-w-0 rounded-[18px] bg-paper p-7 text-ink at-sm:p-5">
      <p role="status" aria-live="polite" className="sr-only">
        {pending ? copy.submitting : ""}
      </p>
      <div aria-live="polite" data-waitlist-result="">
        {result ? <WaitlistResult state={result} copy={copy} /> : null}
      </div>
      {result ? null : (
        <form action={formAction} noValidate onSubmit={handleSubmit}>
          <WaitlistFields
            key={submission}
            copy={copy}
            cities={cities}
            levels={levels}
            values={error?.values ?? null}
            fieldErrors={error?.fieldErrors ?? {}}
          />
          <div aria-live="polite">
            {error?.serverError ? (
              <p id={errorId("server")} className={`${MESSAGE} mt-0 mb-4`}>
                {error.serverError}
              </p>
            ) : null}
          </div>
          <Button variant="court" type="submit" loading={pending}>
            {pending ? copy.submitting : copy.submit}
          </Button>
          <p className="m-0 mt-4 text-[13px] leading-snug text-muted">{copy.fine}</p>
        </form>
      )}
    </div>
  );
}

type WaitlistFieldsProps = {
  copy: WaitlistFormCopy;
  cities: WaitlistOption[];
  levels: WaitlistOption[];
  /** The submitted values on an error state; `null` when idle. */
  values: WaitlistValues | null;
  fieldErrors: FieldErrors;
};

/**
 * The uncontrolled fields. Idle: empty email, the first city and the first
 * level. After an error: exactly what was sent, with a missing or unknown
 * city or level left unselected rather than silently replaced.
 */
function WaitlistFields({ copy, cities, levels, values, fieldErrors }: WaitlistFieldsProps) {
  const { fields } = copy;

  const emailDefault = values ? values.email : "";
  const cityDefault = values
    ? cities.some((c) => c.value === values.city)
      ? values.city
      : ""
    : (cities[0]?.value ?? "");
  const levelDefault = values
    ? levels.some((l) => l.value === values.level)
      ? values.level
      : null
    : (levels[0]?.value ?? null);

  const invalid = (field: keyof FieldErrors) =>
    fieldErrors[field]
      ? { "aria-invalid": true as const, "aria-describedby": errorId(field) }
      : {};

  return (
    <div className="mb-5 grid gap-5">
      <div className="min-w-0">
        <label htmlFor={EMAIL_ID} className={LABEL}>
          {fields.email}
        </label>
        <input
          id={EMAIL_ID}
          type="email"
          name="email"
          autoComplete="email"
          placeholder={fields.emailPlaceholder}
          defaultValue={emailDefault}
          className={`${CONTROL} ${fieldErrors.email ? CONTROL_ERROR : CONTROL_OK} placeholder:text-[#6b7c72]`}
          {...invalid("email")}
        />
        {fieldErrors.email ? (
          <p id={errorId("email")} className={MESSAGE}>
            {fieldErrors.email}
          </p>
        ) : null}
      </div>

      <div className="min-w-0">
        <label htmlFor={CITY_ID} className={LABEL}>
          {fields.city}
        </label>
        <select
          id={CITY_ID}
          name="city"
          defaultValue={cityDefault}
          className={`${CONTROL} ${fieldErrors.city ? CONTROL_ERROR : CONTROL_OK}`}
          {...invalid("city")}
        >
          {cityDefault === "" ? <option value="" disabled /> : null}
          {cities.map((city) => (
            <option key={city.value} value={city.value}>
              {city.label}
            </option>
          ))}
        </select>
        {fieldErrors.city ? (
          <p id={errorId("city")} className={MESSAGE}>
            {fieldErrors.city}
          </p>
        ) : null}
      </div>

      <fieldset className="m-0 min-w-0 border-0 p-0">
        <legend className={`${LABEL} p-0`}>{fields.level}</legend>
        <div
          className={`grid min-w-0 grid-cols-3 gap-1 rounded-input border bg-paper p-1 at-sm:grid-cols-[repeat(3,auto)] ${fieldErrors.level ? CONTROL_ERROR : "border-line"}`}
        >
          {levels.map((level) => (
            <label
              key={level.value}
              className="relative flex min-h-11 min-w-0 cursor-pointer items-center justify-center rounded-[8px] px-2 py-1.5 text-center text-sm font-bold leading-tight break-words text-ink at-sm:px-1.5 has-checked:bg-court has-checked:text-white"
            >
              {/* The native radio keeps tab and arrow-key behavior. It covers
                  its segment (so focus shows the ring there) when checked or
                  focused, and collapses otherwise; the label stays the click
                  target either way. */}
              <input
                id={levelId(level.value)}
                type="radio"
                name="level"
                value={level.value}
                defaultChecked={levelDefault === level.value}
                className="absolute top-0 left-0 m-0 size-0 cursor-pointer appearance-none rounded-[8px] border-0 bg-transparent p-0 checked:size-full focus-visible:size-full"
                {...invalid("level")}
              />
              <span>{level.label}</span>
            </label>
          ))}
        </div>
        {fieldErrors.level ? (
          <p id={errorId("level")} className={MESSAGE}>
            {fieldErrors.level}
          </p>
        ) : null}
      </fieldset>
    </div>
  );
}
