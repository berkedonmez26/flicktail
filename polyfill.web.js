// Browsers already provide crypto.getRandomValues; only Buffer needs a global for some libraries.
import { Buffer } from 'buffer'

if (typeof globalThis.Buffer === 'undefined') {
  globalThis.Buffer = Buffer
}
