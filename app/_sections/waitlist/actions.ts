"use server";

import { now } from "@/lib/clock";
import { content } from "@/lib/content";
import {
  join,
  readValues,
  resultState,
  validate,
  type WaitlistState,
} from "@/lib/waitlist";

/**
 * The waitlist form's server action, for `useActionState` and for the native
 * no-JavaScript POST alike.
 *
 * Validation runs first, before the clock or the database is touched. Any
 * later failure (clock, connection, migration, transaction, lock timeout)
 * becomes the generic server error with the visitor's raw values, so the form
 * can be resubmitted. No retry, no email is sent, and nothing submitted (nor
 * the exception, which may carry bound parameters) is ever logged.
 */
export async function joinWaitlist(
  _prev: WaitlistState,
  formData: FormData,
): Promise<WaitlistState> {
  const result = validate(formData);
  if (!result.ok) {
    return { status: "error", fieldErrors: result.fieldErrors, values: result.values };
  }

  try {
    const outcome = join(result.value, now());
    return resultState(result.value.email, outcome);
  } catch {
    return {
      status: "error",
      fieldErrors: {},
      values: readValues(formData),
      serverError: content.waitlist.errors.server,
    };
  }
}
