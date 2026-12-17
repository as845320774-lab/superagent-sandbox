import { memo } from 'react'

export const Wall = memo(function Wall({ right = false }: { right?: boolean }) {
  return (
    <svg aria-hidden className={right ? 'side east' : 'side'} viewBox="0 0 60 310" preserveAspectRatio="none">
      <path d="M0 0H55V310H0" fill="#0d2334" />
      <path d="M2 0V272L16 284H49M45 310V284M28 0V19H51" stroke="#39596d" strokeWidth="5" fill="none" />
      <path d="M4 0V271L17 281H50M47 310V281M30 0V17H51" stroke="#678a99" strokeWidth="1.4" fill="none" />
      <path d="M-2 56H9M-2 244H9M-2 248H9M-2 60H9" stroke="#142932" strokeWidth="2" />
      <path
        d="M18 0Q42 38 21 85T35 153Q48 166 34 210M4 52Q21 78 16 145"
        stroke="#051321"
        fill="none"
        strokeWidth="3"
      />
      <path d="M23 185H48V229H23Z" fill="#1e3547" stroke="#041624" strokeWidth="3" />
      <path d="M27 191H44M27 195H44M27 199H44M27 203H44M27 207H44" fill="none" stroke="#071926" strokeWidth="2" />
      <circle cx="40" cy="220" r="2" fill="#eea361" />
      {Array.from({ length: right ? 18 : 28 }, (_, i) => (
        <path
          key={i}
          d="M0 0Q-12 3 -1 16Q9 3 0 0"
          fill={['#123641', '#0f494b', '#36625a', '#1d5352'][i % 4]}
          stroke="#071c2c"
          strokeWidth=".9"
          transform={
            'translate(' +
            (i < 14 ? 19 + Math.sin(i * 9) * 16 : 26 + Math.cos(i) * 9) +
            ' ' +
            (i < 14 ? i * 4 : 54 + (i - 14) * 6) +
            ') rotate(' +
            (i % 2 ? 46 : -54) +
            ')'
          }
        />
      ))}
      <path d="M0 293H37V310H0" fill="#193344" stroke="#061726" strokeWidth="3" />
      <path d="M0 295H35" stroke="#76909c" />
    </svg>
  )
})
