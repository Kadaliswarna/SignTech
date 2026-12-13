import { useEffect, useState } from 'react'
import QRCode from 'qrcode'

export default function QrBadge({ certCode, size = 140 }) {
  const [src, setSrc] = useState('')
  const verifyUrl = `${window.location.origin}/verify/${encodeURIComponent(certCode)}`

  useEffect(() => {
    let dead = false
    QRCode.toDataURL(verifyUrl, {
      width: size,
      margin: 1,
      color: { dark: '#0B1F3A', light: '#FFFFFF' },
    })
      .then(url => { if (!dead) setSrc(url) })
      .catch(() => {})
    return () => { dead = true }
  }, [verifyUrl, size])

  if (!src) return <div style={{ width: size, height: size }} className="rounded-xl bg-mist animate-pulse" />
  return (
    <img
      src={src}
      alt={`QR code to verify certificate ${certCode}`}
      width={size}
      height={size}
      className="rounded-xl border border-navy/10 bg-white p-1.5"
    />
  )
}
