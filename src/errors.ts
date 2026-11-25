export type JyotishErrorCode = "VALIDATION";

export class JyotishError extends Error {
  constructor(
    readonly code: JyotishErrorCode,
    message: string,
    readonly field?: string,
  ) {
    super(message);
    this.name = "JyotishError";
  }
}
