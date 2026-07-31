import { TEYVAT_MAP_ID, type AreaLabel, type MapInfo, type MapLabelNode, type MapPoint } from '../shared/mapTypes'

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
