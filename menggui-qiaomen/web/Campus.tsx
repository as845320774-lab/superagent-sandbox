import { memo } from 'react'

const many = (n: number) => Array.from({ length: n }, (_, i) => i)
function scatter(n: number) {
  return (((Math.sin(n * 23.733 + 5) * 2017) % 1) + 1) % 1
}

// 立面逐层绘制。暖窗、廊灯和积水反射，给玩家视线留出中间的入口。
export const Campus = memo(function Campus({ tower = false }: { tower?: boolean }) {
  const p = tower ? 't' : 'd'
  const ink = (id: string) => 'url(#' + p + id + ')'
  return (
    <svg viewBox="0 0 400 390" preserveAspectRatio="xMidYMid slice" aria-hidden="true" className="campus">
      <defs>
        {Object.entries({
          sky: ['#061020', '#113254', '#287490', '#95e6e6'],
          wall: ['#051725', '#15405a', '#30617a', '#122e43'],
          wet: ['#215872', '#102e45', '#081525', '#051622'],
          glass: ['#68b1cc', '#347193', '#122a45', '#092235'],
          warm: ['#ffedaa', '#ffbb65', '#994240'],
          steps: ['#438298', '#1c495c', '#0b2334'],
          moon: ['#ecffff', '#8fdbf5'],
        }).map(([id, colors]) => (
          <linearGradient key={id} id={p + id} x2="0" y2="1">
            {colors.map((c, i) => (
              <stop key={c} offset={i / (colors.length - 1)} stopColor={c} />
            ))}
          </linearGradient>
        ))}
        {['#84edff', '#ffbe60', '#fc9947'].map((color, i) => (
          <radialGradient key={i} id={p + i}>
            <stop stopColor={color} stopOpacity=".81" />
            <stop offset="1" stopColor={color} stopOpacity="0" />
          </radialGradient>
        ))}
        <pattern id={p + 'brick'} patternUnits="userSpaceOnUse" width="21" height="9">
          <path d="M0 0H21M0 5H21M0 0V5M11 5V9" stroke="#041523" fill="none" strokeWidth=".6" opacity=".6" />
        </pattern>
        <pattern id={p + 'rails'} patternUnits="userSpaceOnUse" width="6" height="14">
          <path d="M0 0V14M1 0V14" stroke="#051728" />
          <path d="M2 0V14" stroke="#40809b" strokeWidth=".65" />
        </pattern>
        <g id={p + 'leaves'}>
          {many(30).map((i) => (
            <path
              key={i}
              d="M0 0Q-5 -5 0 -11Q6 -5 0 0"
              fill={['#0a2934', '#0c4651', '#146370', '#082335', '#041627'][i % 5]}
              transform={
                'translate(' +
                scatter(i + 11) * 34 +
                ' ' +
                scatter(i) * 24 +
                ') rotate(' +
                i * 57 +
                ') scale(' +
                (0.38 + scatter(i * 4)) +
                ')'
              }
            />
          ))}
        </g>
        <g id={p + 'bat'} fill="#061424">
          <path d="M-13 -4Q-5 -3 -2 1L-1 -3L1 -1L3 -3V0Q7 -5 15 -6Q9 -3 10 0Q5 -1 4 3L0 6L-3 3Q-4 0 -9 1Z" />
        </g>
        <g id={p + 'light'}>
          <ellipse rx="24" ry="26" fill={ink('2')} />
          <ellipse rx="9" ry="12" fill={ink('1')} />
          <rect x="-2" y="-4" width="4" height="8" rx="1" fill="#ffe59b" stroke="#501e17" />
          <path d="M-4 -4L0 -7L4 -4Z" fill="#161925" />
        </g>
      </defs>
      <rect width="400" height="390" fill={ink('sky')} />
      {many(87).map((i) => (
        <circle
          key={i}
          cx={400 * scatter(i * 9)}
          cy={scatter(i) * 156}
          r={0.3 + scatter(i * 15) * 0.8}
          fill="#cdfaff"
          opacity={scatter(i * 2)}
        />
      ))}
      <g transform={tower ? 'translate(188 75)' : 'translate(304 74)'}>
        <circle r="88" fill={ink('0')} />
        <circle r="32" fill={ink('moon')} stroke="#f1ffff" />
        <path
          d="M-29 -10L-16 -19L-7 -11L-10 -6L-3 -4L-16 1L-21 9L-30 0M12 21L13 9L27 6L22 17Z"
          fill="#8dc9e1"
          opacity=".52"
        />
        <use href={'#' + p + 'bat'} transform="translate(14 8) rotate(-11) scale(.86)" />
        <use href={'#' + p + 'bat'} transform="translate(-10 15) scale(.46)" />
      </g>
      {many(7).map((i) => (
        <path
          key={i}
          transform={
            'translate(' + (i * 83 - 125) + ' ' + (81 + scatter(i) * 66) + ') scale(' + (0.5 + scatter(i)) + ')'
          }
          d="M0 0Q14 -11 28 -6Q54 -31 82 -7Q93 -14 108 -3L150 0Z"
          fill="#80c2e1"
          opacity=".25"
        />
      ))}
      {many(21).map((i) => (
        <g key={i} transform={'translate(' + i * 20 + ' ' + (135 + scatter(i) * 96) + ')'}>
          <path d="M0 173V0H5V-4H15V0H24V173" fill={i % 2 ? '#193f58' : '#1c4c68'} />
          <path
            d="M3 5H17 M5 11H15 M3 17H17 M5 23H15"
            stroke="#ffde98"
            strokeWidth="3"
            strokeDasharray="3 5"
            opacity=".5"
          />
        </g>
      ))}
      <rect y="311" width="400" height="79" fill={ink('wet')} />
      <ellipse cx="200" cy="319" rx="124" ry="85" fill={ink('0')} opacity=".42" />
      <g stroke="#051422" strokeWidth="1.3" opacity=".7">
        {many(11).map((i) => (
          <path key={i} d={'M' + (i * 34 + 30) + ' 314L' + (i * 85 - 225) + ' 390'} />
        ))}
        {[320, 331, 346, 367].map((y) => (
          <path key={y} d={'M0 ' + y + 'H400'} />
        ))}
      </g>
      {many(94).map((i) => (
        <rect
          key={i}
          x={scatter(i + 12) * 350}
          width={1 + scatter(i) * 53}
          height={1.4 * scatter(i * 6)}
          y={316 + scatter(i * 4) * 65}
          fill={i % 3 ? '#8dd6ef' : '#f9d88f'}
          opacity={scatter(i * 12) * 0.5}
        />
      ))}
      {!tower ? (
        <g>
          <g stroke="#071a30" fill="#13334b" strokeWidth="2">
            <path d="M66 122V101H108V128M61 100H113M81 101V85M69 90H94M73 94H91M261 124V108H310V124M292 107V86M292 99L277 90M318 128V96" />
            <path
              d="M-8 65Q151 189 432 57M-8 75Q180 181 432 55M301 96Q352 128 420 110"
              fill="none"
              strokeWidth="1.1"
            />
          </g>
          <path d="M38 121H361V311H38Z" fill="#081825" />
          <path d="M31 121H367 M40 118H360" stroke="#071527" strokeWidth="6" />
          <path d="M30 118H369 M41 114H361" stroke="#5c9eb6" strokeWidth="2" />
          {many(5).map((f) => (
            <g key={f} transform={'translate(44 ' + (124 + f * 37) + ')'}>
              <rect width="312" height="37" fill={ink('wall')} />
              <rect width="312" height="37" fill={ink('brick')} />
              {many(8).map((i) => {
                const lit = [1, 6, 11, 17, 20, 23, 26, 29, 32, 35, 36, 38].includes(i + f * 8)
                return (
                  <g key={i} transform={'translate(' + (i * 39 + 5) + ' 6)'}>
                    {lit && <ellipse cx="14" cy="12" rx="39" ry="29" fill={ink('2')} opacity=".65" />}
                    <path d="M0 24V0H29V24Z" fill={ink(lit ? 'warm' : 'glass')} stroke="#051520" strokeWidth="3" />
                    <path d="M0 6H29M10 0V23M19 0V24" fill="none" stroke="#0a1a2a" strokeWidth="1.7" />
                    {(i + f) % 3 === 0 ? (
                      <path d="M0 0H8L6 12L10 23H0ZM27 2V22H21L23 11Z" fill="#132238" opacity=".86" />
                    ) : (
                      <path d="M1 6H11L1 17Z" fill="#ecffff" opacity=".19" />
                    )}
                    {i === 5 && f === 2 && (
                      <path d="M11 23Q9 14 13 13C9 5 21 5 17 13Q22 16 22 23" fill="#091624" />
                    )}
                    {(i * 2 + f) % 5 === 1 && (
                      <path
                        d="M15 9H31V19H15Z M17 12H29M17 15H29"
                        fill="#2e5369"
                        stroke="#0a2234"
                        strokeWidth="1.6"
                      />
                    )}
                  </g>
                )
              })}
              {f !== 4 && (
                <>
                  <rect y="21" width="312" height="12" fill={ink('rails')} />
                  <path d="M0 20H312M0 23H312" stroke="#06162b" strokeWidth="2" />
                  <path d="M0 19H312" stroke="#488ba7" />
                </>
              )}
              <path d="M-4 35H316" stroke="#091729" strokeWidth="6" />
              <path d="M-4 32H316" stroke="#407593" strokeWidth="2" />
              {many(5).map((i) => (
                <path key={i} d={'M' + i * 78 + ' 0v35'} stroke="#0c2336" strokeWidth="5" />
              ))}
            </g>
          ))}
          <path d="M41 123H51V300M353 140H347V302" fill="none" stroke="#47738a" strokeWidth="3" />
          <path d="M156 306V265H244V306" fill="#123649" stroke="#091e30" strokeWidth="3" />
          <rect x="174" y="273" width="52" height="32" fill={ink('warm')} />
          <path
            d="M182 273V305M218 273V305M200 274V305M174 280H226M143 267H257"
            stroke="#182533"
            strokeWidth="3"
          />
          <path d="M141 269L151 259H249L259 269Z" fill={ink('steps')} stroke="#0a1929" strokeWidth="3" />
          <path d="M144 266H256" stroke="#85cde4" strokeWidth="2" />
          <path d="M149 269V307M251 269V307" stroke="#1d3548" strokeWidth="8" />
          <ellipse cx="199" cy="296" rx="70" ry="46" fill={ink('1')} opacity=".7" />
          <path d="M146 305H254L276 321H124Z" stroke="#0a2638" fill={ink('steps')} />
          {[305, 310, 316, 321].map((y, i) => (
            <path
              key={i}
              d={'M' + (145 - i * 7) + ' ' + y + 'h' + (110 + i * 14)}
              stroke="#77a4af"
              strokeWidth="1.7"
            />
          ))}
          {[163, 237, 62, 339].map((x) => (
            <use key={x} href={'#' + p + 'light'} x={x} y={282} />
          ))}
          {[54, 114, 255, 327].map((x, i) => (
            <g key={i}>
              <path d={'M' + x + ' 118q-16 39 6 68t0 40'} fill="none" stroke="#061926" strokeWidth="3" />
              {many(i % 2 ? 4 : 7).map((j) => (
                <use
                  href={'#' + p + 'leaves'}
                  key={j}
                  transform={'translate(' + (x + 7 * Math.cos(j) - 10) + ' ' + (111 + j * 12) + ') scale(.7)'}
                />
              ))}
            </g>
          ))}
        </g>
      ) : (
        <g>
          <path d="M130 310L170 110L200 68L230 110L270 310Z" fill="#132b43" stroke="#52809f" strokeWidth="2" />
          {many(45).map((j) => (
            <path
              key={j}
              d={'M' + (194 + Math.sin(j / 3) * j * 1.75 - j - 4) + ' ' + (91 + j * 5.5) + 'h' + (12 + j * 2.2)}
              stroke={j % 3 ? '#91cee7' : '#3a7da4'}
              strokeWidth="5"
            />
          ))}
        </g>
      )}
      {[false, true].map((side) => (
        <g key={+side} transform={side ? 'translate(400 10) scale(-1 1)' : ''}>
          <path d="M0 350Q36 227 11 118L0 90L44 120Q121 86 139 32Q116 74 88 78Q58 78 27 92L0 42Z" fill="#041422" />
          <path d="M0 114Q45 66 89 65L155 19M0 207Q41 153 86 153" stroke="#061724" strokeWidth="5" fill="none" />
          {many(27).map((i) => (
            <use
              key={i}
              href={'#' + p + 'leaves'}
              transform={
                'translate(' +
                (-25 + scatter(i + 5) * 89) +
                ' ' +
                (i < 12 ? 252 + scatter(i * 11) * 115 : 15 + scatter(i * 15) * 125) +
                ') scale(' +
                (1 + scatter(i) * 0.5) +
                ')'
              }
            />
          ))}
          <path d="M0 303L21 309L36 326L68 321L71 339L108 361L145 390H0" fill="#031623" opacity=".9" />
          {many(12).map((i) => (
            <use key={i} href={'#' + p + 'leaves'} x={i * 9 - 22} y={318 + i * 5} />
          ))}
        </g>
      ))}
      <g className="motes">
        {many(20).map((i) => (
          <circle
            key={i}
            cx={scatter(i) * 398}
            cy={scatter(i * 3) * 280 + 69}
            r={i % 4 === 0 ? 1.4 : 0.8}
            fill="#fff4a7"
            opacity=".84"
          />
        ))}
      </g>
    </svg>
  )
})
