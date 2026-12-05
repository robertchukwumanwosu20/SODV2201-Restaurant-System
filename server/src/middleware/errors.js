export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);
  let status = error.status || 500;
  let message = error.message;
  if (error.code === 11000) {
    status = 409;
    message = error.message.includes('unique_active_table_slots')
      ? 'That table is already booked during the requested time. Choose another table or time.'
      : 'That email address is already registered.';
  } else if (error.name === 'VersionError') {
    status = 409; message = 'This record changed during your request. Reload and try again.';
  } else if (['ValidationError', 'CastError', 'StrictModeError'].includes(error.name)) {
    status = 400; message = 'Invalid record data.';
  } else if (error.type === 'entity.parse.failed') {
    status = 400; message = 'Request body must contain valid JSON.';
  }
  if (status >= 500) {
    console.error('Request failed:', error.name);
    message = 'The server could not complete the request.';
  }
  res.status(status).json({ error: message });
}
