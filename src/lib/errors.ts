export class AppError extends Error {
  status: number;
  code: string;
  constructor(message: string, status = 400, code = 'bad_request') {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
  }
}

export class ValidationError extends AppError {
  fields?: Record<string, string>;
  constructor(message: string, fields?: Record<string, string>) {
    super(message, 422, 'validation_error');
    this.name = 'ValidationError';
    this.fields = fields;
  }
}

export class NotFoundError extends AppError {
  constructor(message = '未找到对应记录') {
    super(message, 404, 'not_found');
    this.name = 'NotFoundError';
  }
}

export class ConflictError extends AppError {
  constructor(message: string) {
    super(message, 409, 'conflict');
    this.name = 'ConflictError';
  }
}

export function toErrorResponse(error: unknown): {
  status: number;
  body: { error: string; code: string; fields?: Record<string, string> };
} {
  if (error instanceof AppError) {
    return {
      status: error.status,
      body: {
        error: error.message,
        code: error.code,
        ...(error instanceof ValidationError && error.fields ? { fields: error.fields } : {}),
      },
    };
  }
  const message = error instanceof Error ? error.message : '服务器内部错误';
  return { status: 500, body: { error: message, code: 'internal_error' } };
}
