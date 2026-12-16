export class AiServiceError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly retryable: boolean;

  constructor(
    message: string,
    statusCode = 500,
    code = 'AI_ERROR',
    retryable = false
  ) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.retryable = retryable;
  }
}
