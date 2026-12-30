export class ConversionError extends Error {
  constructor(code) {
    super(code);
    this.name = "ConversionError";
    this.code = code;
  }
}

export function fail(code) {
  throw new ConversionError(code);
}

export function errorCode(error) {
  if (error?.name === "CancellationError" || error?.code === "cancelled") return "cancelled";
  if (error instanceof ConversionError) return error.code;
  if (error?.name === "PasswordException") return "passwordProtected";
  return "cannotWrite";
}
