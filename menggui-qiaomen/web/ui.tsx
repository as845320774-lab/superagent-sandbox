import { useEffect, useRef, type ReactNode } from 'react'

const box = (color: string) => (
  <g fill={color}>
    <path d="M4 14L20 6L36 14V30L20 38L4 30Z" />
    <path
      d="M4 14L20 21L36 14M20 21V38M12 10L28 18V34M12 34V18L28 10"
      fill="none"
      stroke="#fde597"
      strokeWidth="3"
    />
    <path d="M8 9L5 2L15 4L20 10L26 3L35 2L32 9L20 13Z" fill="#ffc55c" />
  </g>
)
export const symbols = {
  dice: box('#b972ea'),
  diceCP: box('#84ca62'),
  meow: box('#88dcfc'),
  entrapment: (
    <g fill="#719bae">
      <path d="M3 33L14 6L25 6L37 33L29 29L20 35L12 29Z" />
      <path
        stroke="#ddedf8"
        fill="none"
        d="M10 29L24 9M17 31L29 16M30 29L16 9M23 31L11 16M8 24H32M12 16H28"
      />
      <ellipse cx="20" cy="6" rx="7" ry="4" fill="#ebac53" />
    </g>
  ),
  energyhood: (
    <g>
      <path d="M2 31Q4 3 20 4Q36 3 38 31Z" fill="#6fcffa" />
      <ellipse cx="20" cy="31" rx="18" ry="5" fill="#396097" />
      <path d="M10 21Q11 12 18 10M20 14L29 17Q28 26 20 30Q12 26 11 17Z" fill="#cdf9ff" />
    </g>
  ),
  spell: (
    <g transform="rotate(15 20 20)">
      <path d="M10 3H30V37L20 32L10 37Z" fill="#fbcd6d" />
      <path d="M15 9H25M17 15H24L16 23H24M20 11V28" stroke="#b63c3d" fill="none" strokeWidth="3" />
    </g>
  ),
  longrange: (
    <g>
      <path d="M10 36L20 20L30 36M20 20V36" stroke="#dca872" strokeWidth="4" />
      <path d="M2 18L31 4L37 19L5 26Z" fill="#95b3dd" />
      <ellipse cx="34" cy="11" rx="4" ry="9" transform="rotate(-20 34 11)" fill="#78e9fd" />
    </g>
  ),
  particlea: (
    <g fill="none" stroke="#82ddfc" strokeWidth="2.5">
      {[0, 60, 120].map((a) => (
        <ellipse key={a} cx="20" cy="20" rx="18" ry="7" transform={'rotate(' + a + ' 20 20)'} />
      ))}
      <circle cx="20" cy="20" r="5" fill="#ffd965" />
    </g>
  ),
  solenoid: (
    <g>
      <path d="M4 5H15V22Q20 32 25 22V5H36V22A16 16 0 0 1 4 22Z" fill="#ea6774" />
      <path d="M4 5H15V13H4ZM25 5H36V13H25Z" fill="#c8e0f4" />
    </g>
  ),
  guillotine: (
    <g>
      <path d="M7 4H33V36H28V9H12V36H7Z" fill="#c67c4d" />
      <path d="M12 10H28V16L12 26Z" fill="#bfd2df" />
      <path d="M3 33H37V38H3Z" fill="#92614d" />
    </g>
  ),
  splitter: <path d="M17 37V24L7 14L3 18V4H17L12 9L20 17L28 9L23 4H37V18L33 14L23 24V37Z" fill="#79eab4" />,
  doorLevUp: (
    <g>
      <rect x="6" y="2" width="28" height="36" rx="5" fill="#b9a2ff" />
      <path d="M10 21L20 9L30 21H24V31H16V21Z" fill="#ffe186" />
    </g>
  ),

  back: <path d="M18 8L7 19L18 30M8 19H33" fill="none" stroke="currentColor" strokeWidth="5" />,
  close: <path d="M10 10L30 30M10 30L30 10" stroke="currentColor" strokeWidth="5" />,
  pause: <path d="M14 10V30M26 10V30" stroke="currentColor" strokeWidth="6" />,
  lock: (
    <>
      <path d="M12 19V12C12 1 28 1 28 12V19" stroke="#8dabc3" strokeWidth="5" fill="none" />
      <rect x="7" y="15" width="26" height="20" rx="5" fill="#abbcce" />
      <path d="M10 18H30" stroke="#eaf5ff" strokeWidth="3" />
      <circle cx="20" cy="23" r="3" fill="#18253c" />
      <path d="M20 25V29" stroke="#18253c" strokeWidth="3" />
    </>
  ),
  coin: (
    <>
      <circle cx="20" cy="21" r="17" fill="#ae592c" />
      <circle cx="20" cy="19" r="16" fill="#f7b958" stroke="#ffdc97" />
      <circle cx="20" cy="19" r="12" fill="#a75e2f" />
      <path d="M10 26Q9 10 20 10Q31 10 30 26L25 23L21 27L16 23Z" fill="#ffdd92" />
      <path d="M15 16L19 20H15ZM25 16L21 20H25Z" fill="#813e2d" stroke="none" />
    </>
  ),
  gold: (
    <>
      <circle cx="20" cy="21" r="16" fill="#ad5921" />
      <circle cx="20" cy="19" r="15" fill="#ffb82f" stroke="#ffea85" />
      <circle cx="20" cy="19" r="11" fill="#ee9820" stroke="#ca7319" />
      <path d="M20 8L23 15L30 16L25 21L26 28L20 25L14 28L15 21L10 16L17 15Z" fill="#fff2a8" stroke="none" />
    </>
  ),
  gem: (
    <path
      d="M2 14L10 6H30L38 14L20 35Z M2 14H38M10 6L20 35L30 6L20 14L10 6"
      fill="#b560fb"
      stroke="#f4d9ff"
    />
  ),
  power: <path d="M16 2H33L22 16H32L8 38L15 22H7Z" fill="#48fdee" stroke="#d1ffff" />,
  trophy: (
    <>
      <path d="M11 8H3Q3 21 15 21M29 8H37Q37 21 25 21" fill="none" stroke="#efa649" strokeWidth="4" />
      <path d="M10 5H30Q31 22 23 24V30L31 33V36H9V33L17 30V24Q9 22 10 5" fill="#e99e37" />
      <path d="M12 6H24Q24 23 18 22Q12 20 12 6" fill="#ffe38a" stroke="none" />
      <path d="M10 5H30" stroke="#fff9d2" strokeWidth="3" />
    </>
  ),
  notice: (
    <>
      <path d="M10 19L13 34L20 33L18 19Z" fill="#f9bf73" />
      <rect x="3" y="12" width="16" height="14" rx="5" fill="#aacef6" />
      <path d="M13 12L30 4V32L13 25Z" fill="#f35869" />
      <ellipse cx="30" cy="18" rx="5" ry="14" fill="#812941" stroke="#ffba96" />
      <path d="M15 14L24 10" stroke="#ffc7b4" strokeWidth="3" />
    </>
  ),
  settings: (
    <>
      <path
        d="M17 2H23L25 7L31 6L35 11L33 15L38 18V23L33 25L34 31L29 35L24 33L22 38H17L15 33L10 35L5 30L7 25L2 23V17L7 14L5 10L10 5L15 7Z"
        fill="#adc5d3"
      />
      <circle cx="20" cy="20" r="8" stroke="#edfbff" strokeWidth="3" fill="#15304b" />
    </>
  ),
  store: (
    <>
      <path d="M6 14H34V35H6Z" fill="#dfa566" />
      <path d="M10 20H20V35H10ZM23 20H31V28H23Z" fill="#224566" />
      <path d="M7 5H33L38 14Q36 19 31 17L26 15Q21 20 15 15Q11 19 7 17L2 14Z" fill="#e95368" />
      <path d="M12 6H17L15 15Q12 20 8 16ZM23 6H28L31 16Q28 20 25 15Z" fill="#fff2c1" stroke="none" />
    </>
  ),
  wings: (
    <>
      <ellipse cx="20" cy="6" rx="12" ry="3.5" stroke="#ffe29b" fill="none" strokeWidth="3" />
      <path
        d="M19 25Q12 18 2 14Q4 31 16 30L19 33ZM21 25Q28 18 38 14Q36 31 24 30L21 33Z"
        fill="#e9efff"
        stroke="#91bbd4"
      />
      <path
        d="M20 14L23 21L30 22L24 27L26 35L20 31L14 35L16 27L10 22L17 21Z"
        fill="#ffb544"
        stroke="#fff5b4"
      />
    </>
  ),
  book: (
    <>
      <path d="M2 11L19 9L37 11L39 33L20 35L1 33Z" fill="#a24b40" />
      <path d="M3 28L6 7Q14 6 20 11Q25 6 34 7L37 28Q28 27 20 32Q13 27 3 28" fill="#ffdeb4" />
      <path d="M20 11V31M9 14L15 16M9 19L15 21M25 16L31 14M25 21L31 19" fill="none" stroke="#ae7a61" />
    </>
  ),
  castle: (
    <>
      <path d="M2 35L4 19H13V12L20 2L27 12V19H36L38 35Z" fill="#8562ac" />
      <path d="M3 19L8 9L14 19M26 19L32 8L37 19M11 12L20 1L29 12" fill="#fd7e91" />
      <path d="M8 23V27M32 23V27M20 15V20" stroke="#ffeb89" strokeWidth="4" />
      <path d="M16 35V28A4 4 0 0 1 24 28V35" fill="#27153d" />
    </>
  ),
  forest: (
    <>
      <circle cx="28" cy="11" r="9" fill="#fff3ae" />
      <path d="M10 7L2 20H6L0 31H20L13 20H18ZM30 12L23 22H26L21 32H39L34 22H37Z" fill="#2d8c87" />
      <path d="M20 3L11 19H15L6 34H33L25 19H29Z" fill="#4fc1a6" />
      <path d="M20 10V33" stroke="#155967" />
    </>
  ),
  clock: (
    <>
      <circle cx="20" cy="22" r="14" fill="#5e849b" stroke="#ffcd79" strokeWidth="3" />
      <path d="M20 13V22L27 26M17 3H23" fill="none" stroke="#fff8d0" strokeWidth="3" />
    </>
  ),
  home: <path d="M3 19L20 4L37 19H32V35H24V24H16V35H8V19Z" fill="currentColor" stroke="none" />,
  repair: (
    <>
      <rect x="3" y="12" rx="5" width="34" height="23" fill="#479c97" />
      <path d="M13 12V6H27V12" stroke="#afdbdc" strokeWidth="4" fill="none" />
      <path d="M20 17V30M14 23H26" stroke="#ccffea" strokeWidth="5" />
    </>
  ),
  ice: (
    <>
      <rect x="9" y="2" rx="4" width="22" height="36" fill="#8bcfff" />
      <path d="M10 16H30M15 8V12M15 21V26" stroke="#194365" strokeWidth="3" />
      <path d="M24 20V32M19 23L29 29M19 29L29 23" stroke="white" />
    </>
  ),
  smoney: (
    <>
      <path d="M6 35V5H32L35 35Z" fill="#5878ac" />
      <path d="M10 9H28V19H10Z" fill="#8ffac2" />
      <path d="M12 26H30" stroke="#13213c" strokeWidth="4" />
      <circle cx="29" cy="29" r="9" fill="#ffc645" stroke="#ffe494" />
      <path d="M29 25V33" stroke="#9f5211" strokeWidth="3" />
    </>
  ),
  barb: (
    <>
      <path d="M3 30L9 7L15 30L20 2L26 30L33 7L37 30" fill="#c1daee" />
      <path d="M2 28H38V36H2Z" fill="#944449" />
      <path d="M8 32H32" strokeDasharray="4 6" stroke="#ffdd99" strokeWidth="3" />
    </>
  ),
}
export type IconName = keyof typeof symbols
export function Icon({ name }: { name: IconName }) {
  return (
    <svg
      className="icon"
      aria-hidden="true"
      viewBox="0 0 40 40"
      stroke="#101929"
      strokeWidth="1.6"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      {symbols[name]}
    </svg>
  )
}

export function Modal({
  title,
  close,
  children,
  cls = '',
}: {
  title: string
  close: () => void
  children: ReactNode
  cls?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className={'panel ' + cls}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
    >
      <button className="round x" aria-label="关闭" onClick={close}>
        <Icon name="close" />
      </button>
      <h2>{title}</h2>
      {children}
    </dialog>
  )
}

export function Back({ onClick }: { onClick: () => void }) {
  return (
    <button className="round" aria-label="返回" onClick={onClick}>
      <Icon name="back" />
    </button>
  )
}

export function PageHead({ title, back }: { title: string; back: () => void }) {
  return (
    <header className="pageHead">
      <Back onClick={back} />
      <h2>{title}</h2>
    </header>
  )
}
