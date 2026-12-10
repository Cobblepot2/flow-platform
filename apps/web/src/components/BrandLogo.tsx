export function BrandLogo({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true" className="shrink-0">
      <rect width="32" height="32" rx="8" fill="#0F2942" />
      <rect x="0.75" y="0.75" width="30.5" height="30.5" rx="7.25" stroke="rgba(74, 222, 128, 0.34)" strokeWidth="1.5" />
      <path d="M7.5 22.2V9.8H11.1L16 16.5L20.9 9.8H24.5V22.2H21.3V14.8L16 21.8L10.7 14.8V22.2H7.5Z" fill="#4ADE80" />
    </svg>
  )
}
