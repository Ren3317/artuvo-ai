import { useId } from 'react'

const keycaps = [
  {letter:'A',x:62,y:91,rotate:15,face:'#FFBF26',edge:'#D38315'},
  {letter:'R',x:231,y:65,rotate:-13,face:'#DDBDFB',edge:'#9668D4'},
  {letter:'T',x:404,y:103,rotate:13,face:'#AA87F0',edge:'#7048B3'},
  {letter:'U',x:47,y:260,rotate:12,face:'#C8A9F9',edge:'#895DC1'},
  {letter:'V',x:230,y:242,rotate:-9,face:'#FFCF50',edge:'#DF931B'},
  {letter:'O',x:411,y:275,rotate:16,face:'#F7EEE2',edge:'#CDA6EE'},
] as const

const facePath='M22 0h96c13 0 21 9 21 21v69c0 13-8 22-21 22H21C8 112 0 104 0 91V22C0 9 8 0 22 0Z'
const extrudedPath='M22 0h96C127.09 0 133.73 4.4 136.91 11.15L144.91 28.15C146.28 31.05 147 34.39 147 38v69c0 13-8 22-21 22H29c-9.07 0-15.7-3.89-18.89-10.66L2.11 101.34C.73 98.41 0 94.93 0 91V22C0 9 8 0 22 0Z'
const rimPath='M144.91 28.15C146.28 31.05 147 34.39 147 38v69c0 13-8 22-21 22H29c-9.07 0-15.7-3.89-18.89-10.66'

export function KeycapArt() {
  const grid=useId(),shadow=useId()
  return <svg viewBox="0 0 600 480" className="block h-full w-full" role="img" aria-label="Six oversized keyboard keys spelling ARTUVO" preserveAspectRatio="xMidYMid meet">
    <defs>
      <pattern id={grid} width="32" height="32" patternUnits="userSpaceOnUse"><path d="M32 0H0v32" fill="none" stroke="var(--key-grid)" strokeWidth="1.25"/></pattern>
      <filter id={shadow} x="-25%" y="-25%" width="170%" height="190%" colorInterpolationFilters="sRGB"><feDropShadow dx="4" dy="8" stdDeviation="4.5" floodColor="#20132e" floodOpacity=".24"/></filter>
    </defs>
    <path d="M0 0h600v480H0z" fill={`url(#${grid})`}/>
    <g stroke="#20132e" strokeWidth="2.6" strokeLinejoin="round">
      <g transform="translate(123 35) rotate(-14)">
        <path d="M8-31C10-10 14-6 34 1 14 7 11 13 8 34 3 14-2 8-23 2-3-4 2-11 8-31Z" fill="#7651A8" transform="translate(5 7)"/>
        <path d="M8-31C10-10 14-6 34 1 14 7 11 13 8 34 3 14-2 8-23 2-3-4 2-11 8-31Z" fill="#F7EEE2"/>
      </g>
      <g transform="translate(461 8) rotate(15)">
        <rect x="7" y="9" width="92" height="49" rx="12" fill="#7651A8"/>
        <rect width="92" height="49" rx="12" fill="#F7EEE2"/>
        <path d="M33 15 22 24l11 9m29-18 11 9-11 9M53 13 41 36" fill="none" strokeWidth="3.5" strokeLinecap="round"/>
      </g>
      {keycaps.map(({letter,x,y,rotate,face,edge})=><g key={letter} transform={`translate(${x} ${y}) rotate(${rotate} 69 56) skewX(-9)`}>
        <g filter={`url(#${shadow})`} className="motion-safe:transition-transform motion-safe:duration-200 hover:translate-x-[3px] hover:translate-y-[7px]">
          <path d={facePath} transform="translate(10 27)" fill="#20132e" opacity=".72"/>
          <path d={extrudedPath} fill={edge}/>
          <path d="M118 112l8 17" fill="none" strokeLinecap="round"/>
          <path d={rimPath} fill="none" stroke="#20132e" strokeOpacity=".36" strokeWidth="1.5" strokeLinecap="round"/>
          <path d={facePath} fill={face}/>
          <path d="M12 35V22c0-7 5-11 12-11h46" stroke="#fff" strokeOpacity=".64" strokeWidth="2" fill="none" strokeLinecap="round"/>
          <text x="69" y="60" textAnchor="middle" dominantBaseline="central" fill="#20132e" stroke="none" fontSize="61" fontWeight="750" fontFamily="var(--font-sans)">{letter}</text>
        </g>
      </g>)}
      <g transform="translate(177 191) rotate(-17)">
        <path d="m4 4 11 78 16-25 24 26 10-10-24-26 30-9z" fill="#8f61d4"/>
        <path d="m0 0 8 76 16-25 24 26 10-10-23-26 29-9z" fill="#F7EEE2"/>
      </g>
      <g transform="translate(542 219) rotate(11)">
        <path d="M14-27C17-8 21-3 39 3 21 8 18 13 14 33 9 13 4 8-13 3 4-3 9-9 14-27Z" fill="#FFBF26"/>
      </g>
      <g transform="translate(98 410) rotate(11)">
        <path d="M21 5h104a24 24 0 0 1 0 48H45L28 66V53h-7a24 24 0 0 1 0-48Z" fill="#20132e"/>
        <path d="M18 0h104a22 22 0 0 1 0 44H39L22 57V44h-4a22 22 0 1 1 0-44Z" fill="#F7EEE2"/>
        {[39,70,101].map(cx=><circle key={cx} cx={cx} cy="22" r="6" fill="none" strokeWidth="2"/>)}
      </g>
      <g transform="translate(363 438) rotate(-12)">
        <path d="M0 12 16 0h147l38 15-38 17H9Z" fill="#20132e"/>
        <path d="M0 12 16 0h147l-7 15H6Z" fill="#FFCF50"/>
        <path d="m6 15 150 0 7 17H9Z" fill="#D38315"/>
        <path d="m163 0 38 15-38 17-7-17Z" fill="#F7EEE2"/>
        <path d="m187 9 14 6-14 7Z" fill="#20132e"/>
      </g>
    </g>
  </svg>
}
