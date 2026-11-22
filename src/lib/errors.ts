export class AppError extends Error {
  constructor(
    message: string,
    public status = 400,
    public details: unknown = null,
  ) {
    super(message);
  }
}
