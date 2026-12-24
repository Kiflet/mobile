/**
 * The server answered, and refused the whole request. `code` is one of the
 * API's stable codes, or empty when the answer isn't Kiflet's: a proxy's, or
 * the page a hotel's Wi-Fi puts in the way.
 */
export class ApiError extends Error {
  readonly name = "ApiError";

  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    /** Every invalid field, with its message. */
    readonly fields: Readonly<Record<string, string>> = {},
    /** To quote when asking for help. */
    readonly requestId = "",
    /** How long the server asked to be left alone, in milliseconds. */
    readonly retryAfterMs: number | null = null,
  ) {
    super(message);
  }
}

/**
 * No answer: no signal, a timeout, an answer cut off or one that isn't
 * Kiflet's. The server may have done what was asked.
 */
export class NoAnswer extends Error {
  readonly name = "NoAnswer";
}
