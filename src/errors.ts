export class InputValidationError extends Error {
  readonly code = "INPUT_VALIDATION_ERROR";

  constructor(message: string) {
    super(message);
    this.name = "InputValidationError";
  }
}
