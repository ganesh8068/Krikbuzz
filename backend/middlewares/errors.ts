import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";
export const errors: ErrorRequestHandler = (err, _, res, _next) => {
  const status =
    err instanceof ZodError
      ? 400
      : err.code === 11000
        ? 409
        : err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({
    error:
      status === 409
        ? "Already registered, predicted or over locked."
        : status === 400
          ? "Invalid request"
          : status >= 500
            ? "Service unavailable"
            : err.message,
  });
};
