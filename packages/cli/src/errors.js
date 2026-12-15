export class DrawingCompatError extends Error {
  constructor(code, message, details = undefined) {
    super(message)
    this.name = 'DrawingCompatError'
    this.code = code
    if (details !== undefined) this.details = details
  }
}

export function asDrawingCompatError(error) {
  if (error instanceof DrawingCompatError) return error
  const wrapped = new DrawingCompatError(
    error?.code === 'ENOENT' ? 'FILE_NOT_FOUND' : 'RENDER_FAILED',
    String(error?.message || error),
  )
  if (error?.stack) wrapped.stack = error.stack
  return wrapped
}
