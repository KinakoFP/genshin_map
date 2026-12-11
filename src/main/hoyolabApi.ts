import { TEYVAT_MAP_ID, type AreaLabel, type MapZone, type PointInfo, type MapInfo, type MapLabelNode, type MapPoint } from '../shared/mapTypes'

export { TEYVAT_MAP_ID }

const BASE_URL = 'https://sg-public-api.hoyolab.com/common/map_user/ys_obc'
const APP_SN = 'ys_obc'

interface HoyolabResponse<T> {
  retcode: number
  message: string
  data: T
}

async function get<T>(path: string, params: Record<string, string | number>): Promise<T> {
  const url = new URL(BASE_URL + path)
  url.searchParams.set('app_sn', APP_SN)
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, String(value))
  }

  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } })
  if (!res.ok) throw new Error(`HoYoLAB API request failed: ${res.status} ${url}`)

  const body = (await res.json()) as HoyolabResponse<T>
  if (body.retcode !== 0) throw new Error(`HoYoLAB API error: ${body.retcode} ${body.message}`)
  return body.data
}

export async function fetchMapInfo(mapId: number, lang: string): Promise<MapInfo> {
  const data = await get<{ info: Omit<MapInfo, 'detail'> & { detail: string } }>('/v3/map/info', {
    map_id: mapId,
    lang
  })
  const hasPyramid = !!data.info.detail_v2?.map_version
  if (!data.info.detail && !hasPyramid) {
    throw new Error(`"${data.info.name}" n'a pas de tuiles disponibles sur cette carte (map_id=${mapId}).`)
  }
  return { ...data.info, detail: data.info.detail ? JSON.parse(data.info.detail) : undefined }
}

export async function fetchLabelTree(mapId: number, lang: string): Promise<MapLabelNode[]> {
  const data = await get<{ tree: MapLabelNode[] }>('/v2/map/label/tree', { map_id: mapId, lang })
  return data.tree
}

export async function fetchPointList(mapId: number, lang: string): Promise<MapPoint[]> {
  const data = await get<{ point_list: MapPoint[] }>('/v3/map/point/list', { map_id: mapId, lang })
  return data.point_list
}

/** Nation/area bounding boxes — the same data HoYoLAB's own region-jump menu uses. */
export async function fetchAreaLabels(mapId: number, lang: string): Promise<AreaLabel[]> {
  const data = await get<{ list: AreaLabel[] }>('/v1/map/get_area_pageLabel', { map_id: mapId, lang })
  return data.list.slice().sort((a, b) => b.sort - a.sort)
}

interface RawZone {
  id: string | number
  name: string
  map_id: string | number
  area_id?: string | number
  l_x: string | number
  l_y: string | number
  r_x: string | number
  r_y: string | number
  children?: RawZone[]
}

/** Named zones inside each nation, with sub-zones (HoYoLAB's place-name anchors), ids and coordinates as numbers. */
export async function fetchZones(mapId: number, lang: string): Promise<MapZone[]> {
  const data = await get<{ list: RawZone[] }>('/v1/map/map_anchor/list', { map_id: mapId, lang })
  const zone = (z: RawZone, areaId: number): MapZone => {
    const area = Number(z.area_id) > 0 ? Number(z.area_id) : areaId
    return {
      id: Number(z.id),
      name: z.name,
      area_id: area,
      map_id: Number(z.map_id),
      l_x: Number(z.l_x),
      l_y: Number(z.l_y),
      r_x: Number(z.r_x),
      r_y: Number(z.r_y),
      children: (z.children ?? []).map((c) => zone(c, area))
    }
  }
  return (data.list ?? []).map((z) => zone(z, 0))
}

interface RawMapNode {
  id: number
  node_type: number
  name: string
  detail_v2?: { map_version?: string }
  children?: RawMapNode[]
}

/**
 * Ids of every map with tiles (`node_type` 2 = an actual map, 1 = a folder),
 * from HoYoLAB's own map catalogue. Untiled entries (internal test maps,
 * events not yet drawn) are left out.
 */
export async function fetchMapIds(lang: string): Promise<number[]> {
  const data = await get<{ all_map_list: RawMapNode[] }>('/v1/map/list', { map_id: TEYVAT_MAP_ID, lang })
  const ids: number[] = []
  const visit = (nodes: RawMapNode[]): void =>
    nodes.forEach((n) => {
      if (n.node_type === 2 && n.detail_v2?.map_version) ids.push(n.id)
      visit(n.children ?? [])
    })
  visit(data.all_map_list ?? [])
  return ids
}

interface RawPointInfo {
  info: { content: string; img: string; url_list: Array<string | { url?: string }>; author_name: string }
  correct_user_list: Array<{ name: string }>
}

/** Photo + note for one point — the list endpoint doesn't carry them. */
export async function fetchPointInfo(mapId: number, pointId: number, lang: string): Promise<PointInfo> {
  const data = await get<RawPointInfo>('/v1/map/point/info', { map_id: mapId, point_id: pointId, lang })
  const images = [data.info.img, ...(data.info.url_list ?? []).map((u) => (typeof u === 'string' ? u : u.url ?? ''))]
  return {
    id: pointId,
    content: data.info.content ?? '',
    images: [...new Set(images.filter(Boolean))],
    author: data.info.author_name ?? '',
    contributors: (data.correct_user_list ?? []).map((u) => u.name)
  }
}
