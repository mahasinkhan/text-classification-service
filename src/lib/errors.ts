export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class ValidationError extends AppError {
  constructor(details: unknown) {
    super(400, 'VALIDATION_ERROR', 'Request body is invalid', details);
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Resource not found') {
    super(404, 'NOT_FOUND', message);
  }
}

/**
 * Anything that went wrong talking to the model provider. We surface these as
 * 502/504 so clients can tell "your request was bad" apart from "upstream is having a bad day".
 */
export class UpstreamError extends AppError {
  constructor(
    message: string,
    public readonly retryable: boolean,
    statusCode = 502,
    details?: unknown,
  ) {
    super(statusCode, statusCode === 504 ? 'UPSTREAM_TIMEOUT' : 'UPSTREAM_ERROR', message, details);
  }
}
