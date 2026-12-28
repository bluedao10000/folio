const packUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

function packId(params: URLSearchParams, key: string) {
  const values = params.getAll(key)
  if (values.length !== 1) return
  const pack = values[0].toLowerCase()
  if (packUuid.test(pack)) return pack
}

export function landingPack(search: string) {
  return packId(new URLSearchParams(search), 'utm_content')
}

// Draft identity survives login without carrying a prompt or enabling attribution.
export function invitationDraftScope(search: string) {
  const params = new URLSearchParams(search)
  if (params.get('ops_preview') === '1') return 'preview:' + (packId(params, 'ops_draft') ?? '')
  return packId(params, 'utm_content')
}
