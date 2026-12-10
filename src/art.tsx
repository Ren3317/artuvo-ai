import { useId } from 'react'

const icons: Record<string, string> = {
  arrow:'M4 12h15m-6-6 6 6-6 6', back:'M20 12H5m6-6-6 6 6 6', up:'M12 20V4m-6 6 6-6 6 6',
  moon:'M20.8 14a9 9 0 0 1-10.8-10.8A9 9 0 1 0 20.8 14Z', sun:'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5 M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
  play:'M8 5l12 7-12 7z', menu:'M4 6h16M4 12h16M4 18h16', close:'m6 6 12 12M18 6 6 18', plus:'M12 5v14M5 12h14',
  attach:'m8 13 6-6a3 3 0 0 1 4 4l-8 8a5 5 0 0 1-7-7l9-9m3 8-7 7', file:'M6 3h8l4 4v14H6zM14 3v5h4M9 12h6m-6 4h6',
  grid:'M4 4h6v6H4zm10 0h6v6h-6zM4 14h6v6H4zm10 0h6v6h-6z', list:'M8 5h12M8 12h12M8 19h12M4 5h.01M4 12h.01M4 19h.01',
  squarePen:'M12 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7m-2-8a2.12 2.12 0 0 1 3 3l-8 8-4 1 1-4z', home:'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z', card:'M3 6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zm0 3h18M7 15h3', user:'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM5 20v-1a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v1', monitor:'M3 4h18v12H3zm9 12v4m-4 0h8',
  more:'M5 12h.01m7 0h.01m7 0h.01', sparkle:'M12 2c1 6 4 9 10 10-6 1-9 4-10 10-1-6-4-9-10-10 6-1 9-4 10-10Z', chevron:'m6 9 6 6 6-6',
  undo:'M9 5 4 10l5 5m-5-5h10a5 5 0 0 1 0 10', redo:'m15 5 5 5-5 5m5-5H10a5 5 0 0 0 0 10', pointer:'m5 3 14 9-7 1-3 7z', hand:'M8 13V5a1 1 0 0 1 2 0v5-6a1 1 0 0 1 2 0v6-5a1 1 0 0 1 2 0v6-4a1 1 0 0 1 2 0v8c0 4-2 6-5 6-2 0-3-1-4-3l-3-5c0-2 2-2 4 0z', text:'M4 7V4h16v3M12 4v16m-4 0h8', note:'M4 4h16v11l-5 5H4zm11 16v-5h5', shape:'M4 4h16v16H4z', link:'M9 15l6-6m-5-2 3-3a5 5 0 0 1 7 7l-3 3m-3 3-3 3a5 5 0 0 1-7-7l3-3', minus:'M5 12h14', fit:'M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5', panel:'M3 5h18v14H3zm6 0v14', check:'m5 12 4 4L19 6', search:'M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0zm-1 5 5 5', download:'M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4',
  pause:'M8 5v14m8-14v14', stop:'M7 7h10v10H7z', restart:'M5 8V4m0 0h4M5 4a9 9 0 1 1-2 10', scissors:'m4 4 16 16M4 20 20 4M6 4a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm0 16a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z', copy:'M8 8h12v12H8zM4 16V4h12', trash:'M4 7h16m-10 4v5m4-5v5M7 7l1 14h8l1-14m-8-3h6l1 3H8Z', magnet:'M5 4v8a7 7 0 0 0 14 0V4m-4 0v5M5 9h4V4', fade:'M4 19h16M5 17c4 0 6-2 7-6s3-6 7-6', flag:'M6 21V4m0 1h11l-2 4 2 4H6',
  sliders:'M4 6h10m4 0h2M4 12h2m4 0h10M4 18h7m4 0h5M14 3v6M6 9v6m5 0v6',
  shield:'M12 3l7 3v5c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6l7-3Z',
  lock:'M7 11V7a5 5 0 0 1 10 0v4M5 11h14v9H5z',
  image:'M4 5h16v14H4zM8.5 9.5a1 1 0 1 0 0 .01M20 15l-4.5-4.5L9 17l-2-2-3 4',
  palette:'M12 3a9 9 0 0 0 0 18c1.1 0 2-.9 2-2 0-.5-.2-1-.5-1.3-.3-.3-.5-.8-.5-1.2 0-1.1.9-2 2-2h2.3A4.7 4.7 0 0 0 21 10.8C21 6.5 17 3 12 3Zm-4.5 7a1 1 0 1 1 0-2 1 1 0 0 1 0 2Zm3-3a1 1 0 1 1 0-2 1 1 0 0 1 0 2Zm4 0a1 1 0 1 1 0-2 1 1 0 0 1 0 2Zm3 3a1 1 0 1 1 0-2 1 1 0 0 1 0 2Z',
  pin:'M12 21s-6-5.4-6-10a6 6 0 1 1 12 0c0 4.6-6 10-6 10Zm0-8a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z',
}

export function Icon({ name, size = 20 }: { name:string; size?:number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill={name === 'play' ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={name === 'more' ? 4 : 1.8} strokeLinecap="round" strokeLinejoin="round"><path d={icons[name] || icons.sparkle}/></svg>
}

export function LogoMark({className = 'w-[43px] lg:w-[52px]'}:{className?:string}) {
  const id = useId()
  return <svg aria-hidden="true" className={className} viewBox="0 0 60 48"><defs><linearGradient id={id} x2="1" y2="1"><stop stopColor="#FFE088"/><stop offset="1" stopColor="#FFBF26"/></linearGradient></defs><path fill={`url(#${id})`} d="M28 3h8c2 0 3 1 4 3l19 34c1 3-1 5-4 5h-8c-2 0-3-1-4-3L26 12z"/><path fill="var(--logo)" d="M25 3h13L16 42c-1 2-2 3-4 3H4c-3 0-4-2-3-5L21 6c1-2 2-3 4-3z"/></svg>
}

export function HeroArt() {
  const i = useId(), ref = (s:string) => `url(#${i+s})`
  return <svg viewBox="0 0 760 460" className="w-full overflow-visible" role="img" aria-label="Floating artboard with layered violet hills and a golden sun">
    <defs>
      <linearGradient id={i+'blob'} x2=".8" y2="1"><stop stopColor="var(--blob)"/><stop offset="1" stopColor="var(--blob-end)" stopOpacity=".18"/></linearGradient>
      <linearGradient id={i+'sky'} x2=".12" y2="1"><stop stopColor="var(--sky)"/><stop offset="1" stopColor="var(--sky-end)"/></linearGradient>
      <linearGradient id={i+'sun'} x2="0" y2="1"><stop stopColor="var(--sun-start)"/><stop offset="1" stopColor="var(--sun-end)" stopOpacity=".12"/></linearGradient>
      <linearGradient id={i+'hill'} x2=".15" y2="1"><stop stopColor="var(--hill-top)"/><stop offset="1" stopColor="var(--hill-bottom)"/></linearGradient>
      <linearGradient id={i+'front'} x1=".35" y1="0" x2=".7" y2="1"><stop stopColor="var(--front-top)"/><stop offset="1" stopColor="var(--front-bottom)"/></linearGradient>
      <linearGradient id={i+'leaf'} x2=".84" y2="1"><stop stopColor="#FFE58D"/><stop offset="1" stopColor="#FFBA28"/></linearGradient>
      <linearGradient id={i+'tools'} x2="1" y2="1"><stop stopColor="var(--tool-start)"/><stop offset="1" stopColor="var(--tool-end)"/></linearGradient>
      <clipPath id={i+'clip'}><path d="M234 99 660 55Q698 51 687 86L613 333Q608 352 586 355L169 391Q128 395 143 357L206 129Q212 106 234 99Z"/></clipPath>
    </defs>
    <path fill={ref('blob')} d="M153 132C202 41 314-12 414 11c64 14 94 53 120 114 14 39 66 69 94 120 34 64-29 133-151 148L135 426C33 451-13 410 14 343c20-56 62-89 139-123z"/>
    <path fill={ref('blob')} d="m310 160 398-32c30-2 43 13 36 40l-54 230c-6 27-23 34-50 34l-409 5c-26 2-35-14-27-36l75-212q8-24 31-29Z"/>
    <g className="art-shadow">
      <g clipPath={ref('clip')}>
        <path fill={ref('sky')} d="M124 40h581v362H124z"/>
        <circle cx="516" cy="191" r="72" fill={ref('sun')} className="art-sun"/>
        <path fill={ref('hill')} d="M147 291c60-1 76-42 126-43 51-2 72-46 118-17 51 32 75 39 108 32l-59 112H136Z"/>
        <path fill={ref('hill')} d="M308 318c125 2 156-48 238-103 44-29 60-24 105 8l-35 135-328 24Z"/>
        <path fill="var(--mid-hill)" d="M373 333c120 36 168-48 254-43l-18 67-242 22Z"/>
        <path fill={ref('front')} d="M138 363c78-55 118-94 172-78 75 23 134 54 262 76l-409 39Z"/>
      </g>
      <path d="M234 99 660 55Q698 51 687 86L613 333Q608 352 586 355L169 391Q128 395 143 357L206 129Q212 106 234 99Z" fill="none" stroke="var(--art-frame)" strokeWidth="6"/>
    </g>
    <g className="art-shadow" transform="translate(147 119) skewX(-15)">
      <rect width="66" height="232" rx="17" fill={ref('tools')} stroke="var(--art-frame)" strokeWidth="2"/>
      <path fill="var(--logo)" d="m23 28 22 15q2 2-1 3l-10 1-4 8q-2 2-3-1l-7-23q-1-4 3-3Z"/>
      <path d="M23 81h21v21H23zm1 57v-5h20v5m-10-5v22m-5 0h10" fill="none" stroke="#21143b" strokeWidth="2"/>
      <circle cx="32" cy="194" r="11.5" fill="none" stroke="#21143b" strokeWidth="2"/>
    </g>
    <path fill={ref('leaf')} d="M698 318c-74-10-126 15-158 79 76 19 138 21 158-79Z"/>
    <path fill={ref('leaf')} d="M616 321c-53 14-91 66-113 123 51 1 103-47 113-123Z"/>
  </svg>
}

export function Artwork({ kind, className = '' }: { kind:string; className?:string }) {
  return <svg aria-hidden="true" viewBox="0 0 220 144" className={className} fill="none">
    {kind === 'music' ? <>
      <path d="M24 88a44 44 0 0 1 88 0" stroke="#7651A8" strokeWidth="2"/>
      <path d="M38 88a30 30 0 0 1 60 0" stroke="#FFBF26" strokeWidth="2"/>
      <path d="M52 88a16 16 0 0 1 32 0" stroke="#24212B" strokeWidth="2"/>
      <path d="M26 98h6v14h-6zm13-8h6v22h-6zm13 12h6v10h-6zm13-30h6v40h-6zm13 23h6v17h-6zm13-27h6v44h-6zm13 32h6v12h-6z" fill="#7651A8"/>
    </> : kind === 'design' ? <>
      <rect x="25" y="27" width="66" height="66" fill="#7651A8"/>
      <circle cx="87" cy="78" r="33" fill="#FFBF26"/>
      <path d="M24 111C44 72 77 59 119 76" stroke="#24212B" strokeWidth="2"/>
    </> : <>
      <rect x="22" y="26" width="92" height="88" fill="#FAF8F3"/>
      <path d="M34 42h67v6H34zm0 17h67v6H34zm0 17h54v6H34zm0 17h62v6H34z" fill="#7651A8"/>
      <path d="m80 106 35-62 12 7-35 62Z" fill="#FFBF26" stroke="#24212B" strokeWidth="2" strokeLinejoin="round"/>
      <path d="m115 44 6-11 12 7-6 11Z" fill="#7651A8" stroke="#24212B" strokeWidth="2" strokeLinejoin="round"/>
      <path d="m80 106-5 15 17-8Z" fill="#FAF8F3" stroke="#24212B" strokeWidth="2" strokeLinejoin="round"/>
      <path d="m75 121 7-3" stroke="#24212B" strokeWidth="2" strokeLinecap="round"/>
    </>}
  </svg>
}
