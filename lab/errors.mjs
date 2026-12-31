// Only use for fixed, public messages. Browser errors, URLs, filenames and
// playlist contents must never be copied into terminal diagnostics.
export class SetupError extends Error {}
