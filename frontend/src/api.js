const _envBase = (import.meta.env.VITE_API_URL || '').trim().replace(/\/$/, '')
const _originFallback =
  typeof window !== 'undefined' &&
  !['localhost', '127.0.0.1'].includes(window.location.hostname)
    ? window.location.origin
    : 'http://localhost:8000'
const API_BASE = (_envBase
  ? (_envBase.startsWith('http') ? _envBase : `https://${_envBase}`)
  : _originFallback
).replace(/\/$/, '')

export const wsUrl = (path) => API_BASE.replace(/^http/, 'ws') + path

export const getToken = () => localStorage.getItem('st_token') || sessionStorage.getItem('st_token')

export function setToken(token, remember = true) {
  clearToken()
  if (remember) localStorage.setItem('st_token', token)
  else sessionStorage.setItem('st_token', token)
}

export function clearToken() {
  localStorage.removeItem('st_token')
  sessionStorage.removeItem('st_token')
}

export async function api(path, { method = 'GET', body } = {}) {
  const headers = {}
  const token = getToken()
  if (token) headers.Authorization = `Bearer ${token}`
  if (body !== undefined) headers['Content-Type'] = 'application/json'

  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })

  const text = await res.text()
  let data = null
  if (text) {
    try { data = JSON.parse(text) } catch { data = { detail: text } }
  }
  if (!res.ok) {
    const msg = Array.isArray(data?.detail)
      ? data.detail.map(d => d.msg).join(', ')
      : (data?.detail || res.statusText || 'Request failed')
    throw new Error(msg)
  }
  return data
}

export async function openFile(fileId) {
  const { url } = await api(`/files/${fileId}/url`)
  window.open(url, '_blank', 'noopener,noreferrer')
}

export async function uploadFile(file, { kind, class_request_id = null, consent_share = false }) {
  const { file_id, upload_url } = await api('/files/upload-url', {
    method: 'POST',
    body: {
      kind,
      filename: file.name,
      content_type: file.type || 'application/octet-stream',
      size_bytes: file.size,
      class_request_id: class_request_id || null,
      consent_share: Boolean(consent_share),
    },
  })

  const put = await fetch(upload_url, {
    method: 'PUT',
    headers: { 'Content-Type': file.type || 'application/octet-stream' },
    body: file,
  })
  if (!put.ok) throw new Error('File upload failed')

  return api(`/files/${file_id}/confirm`, { method: 'POST' })
}

export function openAttachment(ref) {
  if (!ref) return
  if (ref.startsWith('file-id:')) return openFile(ref.slice(8))
  window.open(ref, '_blank', 'noopener,noreferrer')
}

export async function uploadPublicFile(file, kind) {
  const { file_id, upload_url } = await api('/public/applicant-upload-url', {
    method: 'POST',
    body: {
      kind,
      filename: file.name,
      content_type: file.type || 'application/octet-stream',
      size_bytes: file.size,
    },
  })
  const put = await fetch(upload_url, {
    method: 'PUT',
    headers: { 'Content-Type': file.type || 'application/octet-stream' },
    body: file,
  })
  if (!put.ok) throw new Error('Applicant file upload failed')
  return api(`/public/applicant-files/${file_id}/confirm`, { method: 'POST' })
}
