import { useEffect, useState } from 'react'
import api from '../../services/api'

/** Fetches an authenticated image endpoint as a Blob URL so JWT is sent safely. */
export default function AuthorizedImage({ url, alt, className = '' }) {
  const [src, setSrc] = useState('')

  useEffect(() => {
    let revoked = false
    let objectUrl = ''
    api.get(url, { responseType: 'blob' })
      .then((resp) => {
        if (revoked) return
        objectUrl = URL.createObjectURL(resp.data)
        setSrc(objectUrl)
      })
      .catch(() => {})
    return () => {
      revoked = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [url])

  if (!src) {
    return (
      <div className={`bg-[#FFF4D2] border border-[#FFC15C] rounded-xl flex items-center justify-center text-xs font-bold text-[#5B1A03] ${className}`}>
        Loading image...
      </div>
    )
  }

  return <img src={src} alt={alt} className={className} />
}
