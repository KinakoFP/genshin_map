import { app, shell } from 'electron'
import { mkdir, readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'

/**
 * Fallback only: every map we use now has a working `detail_v2` tile pyramid
 * (see shared/mapTypes.ts), which is what actually renders normally. This
 * exists purely for the (currently theoretical) case where a future map has
 * neither a usable pyramid nor `detail.slices` art — drop a `<row>-<col>.png`
 * file into tileOverridesDir(mapId), matching that map's legacy tile grid
 * (see getTileGridInfo in SliceTileLayer's caller), and it's served in place
 * of the missing slice at that coordinate.
 */
export function tileOverridesDir(mapId: number): string {
  return join(app.getPath('userData'), 'tile-overrides', String(mapId))
}

const MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp'
}

const TILE_FILE_RE = /^(\d+)-(\d+)\.(png|jpe?g|webp)$/i

export async function getTileOverrides(mapId: number): Promise<Record<string, string>> {
  const dir = tileOverridesDir(mapId)
  let entries: string[]
  try {
    entries = await readdir(dir)
  } catch {
    return {}
  }

  const result: Record<string, string> = {}
  for (const entry of entries) {
    const match = TILE_FILE_RE.exec(entry)
    if (!match) continue
    const [, row, col, ext] = match
    const mime = MIME_BY_EXT[`.${ext.toLowerCase()}`]
    if (!mime) continue
    const buffer = await readFile(join(dir, entry))
    result[`${row}-${col}`] = `data:${mime};base64,${buffer.toString('base64')}`
  }
  return result
}

/** Creates the override folder if needed and reveals it, so a user can drop tiles in. */
export async function openTileOverridesDir(mapId: number): Promise<void> {
  const dir = tileOverridesDir(mapId)
  await mkdir(dir, { recursive: true })
  await shell.openPath(dir)
}
