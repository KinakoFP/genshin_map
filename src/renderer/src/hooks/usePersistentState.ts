import { useEffect, useState, type Dispatch, type SetStateAction } from 'react'

const PREFIX = 'carnet:'

interface Codec<T> {
  encode: (value: T) => unknown
  decode: (raw: unknown) => T | undefined
}

const jsonCodec = <T>(): Codec<T> => ({ encode: (v) => v, decode: (raw) => raw as T })

/** For Set<number> state (visible categories...): stored as a plain array. */
export const numberSetCodec: Codec<Set<number>> = {
  encode: (set) => [...set],
  decode: (raw) => (Array.isArray(raw) ? new Set(raw.filter((n): n is number => typeof n === 'number')) : undefined)
}

export function readPersisted<T>(key: string, codec: Codec<T> = jsonCodec<T>()): T | undefined {
  try {
    const raw = localStorage.getItem(PREFIX + key)
    return raw === null ? undefined : codec.decode(JSON.parse(raw))
  } catch {
    return undefined
  }
}

export function writePersisted<T>(key: string, value: T, codec: Codec<T> = jsonCodec<T>()): void {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(codec.encode(value)))
  } catch {
    // Quota or private mode: settings just won't survive a restart.
  }
}

/**
 * useState that survives restarts (the webview's localStorage lives in the
 * app data dir). Writes are debounced so a
 * dragged slider doesn't hit storage on every pixel.
 */
export function usePersistentState<T>(
  key: string,
  initial: T,
  codec: Codec<T> = jsonCodec<T>()
): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState<T>(() => readPersisted(key, codec) ?? initial)
  useEffect(() => {
    const t = setTimeout(() => writePersisted(key, value, codec), 250)
    return () => clearTimeout(t)
    // codec is a module-level constant at every call site.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, value])
  // Changed in another window (a detached panel): follow.
  useEffect(() => {
    const onStorage = (e: StorageEvent): void => {
      if (e.key !== PREFIX + key || e.newValue === null) return
      const next = readPersisted(key, codec)
      if (next !== undefined) setValue(next)
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return [value, setValue]
}
