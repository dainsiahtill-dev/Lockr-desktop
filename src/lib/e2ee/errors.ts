export class E2EEError extends Error {
  name = 'E2EEError'
}

export class E2EELockedError extends E2EEError {
  name = 'E2EELockedError'
}

export class E2EEFormatError extends E2EEError {
  name = 'E2EEFormatError'
}

export class E2EEDecryptError extends E2EEError {
  name = 'E2EEDecryptError'
}

