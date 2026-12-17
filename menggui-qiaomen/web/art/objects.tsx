import {memo,useId} from 'react'
import type {Kind} from '../../game'

export const Ghost = memo(function Ghost(){
  const key=useId()
  return <svg viewBox="0 0 100 100" width="100%" height="100%" aria-hidden>
    <defs>
      <radialGradient id={key} cy=".15" r=".85">
        <stop stopColor="#bc85ed"/><stop offset=".44" stopColor="#7141b4"/><stop offset="1" stopColor="#301857"/>
      </radialGradient>
      <linearGradient id={key+'w'} x2="0" y2="1">
        <stop stopColor="#9e58ff"/><stop offset="1" stopColor="#fca7ff"/>
      </linearGradient>
    </defs>
    <ellipse cx="51" cy="95" rx="24" ry="4" fill="#010414" opacity=".6"/>
    <g stroke="#170b31" strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round">
      <path fill={'url(#'+key+'w)'} d="M44 61Q42 87 63 85T84 70Q84 79 71 75T51 56Z"/>
      <path fill={'url(#'+key+')'} d="M45 56Q31 66 16 54L13 65L25 63L23 69L39 66L36 79L43 75L56 83L59 70L69 75L65 67L82 67L86 58Q66 63 63 51Z"/>
      <path fill={'url(#'+key+')'} d="M16 45Q22 28 31 20Q46 5 64 12Q78 19 87 14L78 26Q84 35 82 45Q81 52 58 55L46 63L39 58Q10 56 16 45Z"/>
      <path fill="#140c25" d="M20 45Q26 25 35 27L67 43Q64 53 43 55Q18 53 20 45Z"/>
      <path fill="none" stroke="#dfaafa" d="M20 38Q36 5 60 13M66 21L75 32"/>
      <path stroke="#96208b" strokeWidth="1.5" fill="#ff91fa" d="M25 38L37 44Q28 52 25 38M43 44L57 37Q53 52 43 44"/>
      <path stroke="#ff87e8" strokeWidth="1" d="M38 49Q41 51 43 48"/>
    </g>
    <path fill={'url(#'+key+'w)'} d="M17 58Q2 59 3 50T14 40Q6 49 12 49T17 58M83 62Q100 62 94 49Q94 57 90 52T83 62M8 34L6 26L12 30ZM86 35L89 29L92 35L89 40ZM28 82L31 76L34 82L31 87Z"/>
  </svg>
})

const colors = [
  ['#d8f4ff','#6a96b8','#283952'],
  ['#9afad6','#24bead','#1f4160'],
  ['#efdfff','#ac71ef','#4b2c85'],
  ['#fff5a8','#efa433','#903841'],
]
export const Building = memo(function Building({kind,level=1}:{kind:Kind,level?:number}){
  const id=useId()
  const tier=Math.min(3,Math.floor((level-1)/(kind==='mine'?1:3)))
  // 每三个等级变化一次主材质，组内增加结构件。振金末级使用额外的高光。
  const grade=kind==='mine'?0:(level-1)%3
  const [light,base,dark]=colors[tier]
  const lamp=tier===3?'#fff5a8':'#acffef'
  const metal='url(#'+id+'m)', cloth= 'url(#'+id+'c)'
  const star='M0 -7L2 -2L7 -2L3 1L4 6L0 3L-4 6L-3 1L-7 -2L-2 -2Z'
  return <svg width="100%" height="100%" viewBox="0 0 100 100" aria-hidden strokeLinejoin="round" strokeLinecap="round">
    <defs>
      <linearGradient id={id+'m'} x2="0" y2="1">
        <stop stopColor={base}/><stop offset=".22" stopColor={light}/><stop offset=".35" stopColor={base}/><stop offset=".7" stopColor={dark}/><stop offset=".88" stopColor={base}/><stop offset="1" stopColor={dark}/>
      </linearGradient>
      <linearGradient id={id+'c'} x2=".35" y2="1">
        <stop stopColor={light}/><stop offset=".48" stopColor={base}/><stop offset="1" stopColor={dark}/>
      </linearGradient>
    </defs>
    <ellipse cx="49" cy="90" rx="44" ry="7" fill="#000817" opacity=".56"/>
    <g stroke="#081123" strokeWidth="3">
      {kind==='bed'&&<>
        <path d="M14 89L18 14Q50 0 82 14L86 89Z" fill={tier>1?metal:'#9c593f'}/>
        <path d="M23 15Q50 6 77 15" stroke="#ffe3ae" fill="none"/>
        {grade>0&&<path d="M19 24V14M81 24V14" stroke={light} strokeWidth="7"/>}
        <path d="M14 73L20 34Q48 27 80 34L86 73V84H14Z" fill="#d9b492"/>
        <path d="M25 38Q28 28 26 21Q47 15 74 21L73 34L76 39Q48 36 25 38" fill="#fff5da" strokeWidth="2"/>
        <path d="M28 33L38 30L33 35H72L65 31L73 33V37H28" fill="#dfbd9d" stroke="none"/>
        <path d="M19 40Q50 35 81 40L87 71V81H13V70Z" fill={cloth}/>
        <path d="M15 46Q48 39 85 46L81 36Q53 31 19 36Z" fill="#fff1ce" strokeWidth="2"/>
        <g stroke="none" fill="#ffdc8e">{[0,1,2].map(i=><path key={i} d={star} transform={'translate('+(28+22*i)+' '+(54+(i%2)*8)+') rotate(16)'}/>)}</g>
        {grade===2&&<path d="M18 48Q50 43 83 48M17 67Q50 65 84 67" stroke={lamp} strokeWidth="3" fill="none"/>}
        <path d="M14 74Q51 65 86 74V85H14Z" fill={tier>1?metal:'#995139'}/>
        <path d="M20 76Q50 71 79 76" stroke="#ffc085" fill="none"/>
        {[11,78].map(x=><g key={x}><rect x={x} y="67" rx="3" width="11" height="25" fill={tier?metal:'#ac684b'}/><path d={'M'+(x+3)+' 71v9'} stroke="#ffddae" strokeWidth="2"/></g>)}
      </>}
      {kind==='door'&&<>
        <path fill={metal} d="M13 92V14L20 7H80L87 14V92Z"/>
        <rect x="21" y="16" width="58" height="73" rx="4" fill={cloth}/>
        <path d="M25 83V22H73" fill="none" stroke={light} strokeWidth="2"/>
        <rect x="30" y="25" width="40" height="17" fill="#061326" rx="3"/>
        <path d="M37 27V40M45 27V40M53 27V40M61 27V40" stroke={base}/>
        <path fill={dark} d="M15 31H26V39H15ZM15 67H26V75H15Z"/>
        <rect x="59" y="52" width="15" height="23" rx="6" fill="#22334e" strokeWidth="2"/>
        <circle cx="66" cy="59" r="7" fill="#f6aa4b"/>
        <circle cx="64" cy="57" r="3" fill="#fffcc3" stroke="none"/>
        <path d="M66 67V70"/>
        {grade>0&&<path d="M26 49H56M26 76H56" stroke={dark} strokeWidth="5"/>}
        {grade===2&&<path d="M27 25V41M73 25V41" stroke={lamp} strokeWidth="3"/>}
        {tier>0&&<path d="M26 48H53V62Q53 71 40 76Q27 69 27 62Z" fill={metal}/>}
        {[21,47,81].flatMap(y=>[17,83].map(x=><circle key={x+'l'+y} cx={x} cy={y} r="2" fill={light} strokeWidth="1.3"/>))}
      </>}
      {kind==='at'&&<>
        <path fill={metal} d="M11 78L18 63Q45 49 73 63L81 78Q77 98 19 88Z"/>
        <ellipse cx="45" cy="65" rx="28" ry="8" fill={dark}/>
        <path d="M24 59V66Q44 73 63 66V43H43Z" fill={cloth}/>
        <g transform="rotate(-22 48 40)">
          <rect x="5" y="27" width="21" height="24" rx="10" fill={metal}/>
          <rect x="13" y="20" width="73" height="37" rx="14" fill={metal}/>
          <path d="M57 21Q44 40 58 57H65Q53 37 65 21Z" fill={tier?'#ffce64':base} strokeWidth="2"/>
          <ellipse cx="82" cy="39" rx="13" ry="21" fill={metal}/>
          <ellipse cx="84" cy="39" rx="8" ry="15" fill="#091124"/>
          <path d="M81 31Q88 30 88 41" stroke={tier?light:'#324958'} fill="none"/>
          {grade>0&&<path d="M27 21L32 12H47L45 20Z" fill={metal}/>}
          {grade===2&&<path d="M69 23Q60 38 69 55M84 35V43" stroke={lamp} strokeWidth="4" fill="none"/>}
        </g>
        <path d="M26 67V48C26 30 51 30 51 48V68Z" fill={cloth}/>
        <circle cx="38.5" cy="48" r="6" fill={metal}/>
        {[21,38,56,72].map((x,i)=><circle key={x} cx={x} cy={i===0||i===3?77:82} r="2.3" strokeWidth="1" fill="#ffdc7c"/>)}
      </>}
      {kind==='game'&&<>
        <path fill={tier?cloth:'#5e4380'} d="M11 62L22 49V24L19 21L23 8L76 5L91 17V84L72 94L11 89Z"/>
        <path fill="#362654" d="M72 93V62L78 49V23L75 6L90 16V83Z"/>
        <path d="M20 23L24 8L75 6L78 22Z" fill={tier?light:'#eb9464'}/>
        {[32,44,56,68].map(x=><circle key={x} cx={x} cy="15" r="4.5" fill="#fffbaf" strokeWidth="1.5"/>)}
        <path fill="#1d1541" d="M22 24H78L76 55L21 53Z"/>
        <path fill="#247bb9" d="M29 28H71L69 50L26 48Z"/>
        <path fill="#9efcff" stroke="none" d="M39 45V38H43V34H46V37H53V34H56V38H60V45H56V42H43V45ZM34 32H37V35H34ZM62 42H66V45H62Z"/>
        <path fill={tier?metal:'#bf94dd'} d="M9 64L21 52L77 54L72 68Z"/>
        <path d="M25 58V51"/>
        <circle cx="25" cy="50" r="5.4" fill="#ff4160"/>
        {[44,58].map(x=><ellipse key={x} cx={x} cy="60" rx="5" ry="3.4" fill="#ffe05d" strokeWidth="2"/>)}
        <path d="M21 86V72L61 75V90" fill="#3c2a55"/>
        <path d="M32 79L47 80"/>
        {grade>0&&<path d="M30 11H62L58 3H34Z" fill={lamp}/>}
        {grade===2&&<path d="M18 71V84M65 73V87" stroke={lamp} strokeWidth="4"/>}
        <path transform="translate(82 58)" fill="#ffc753" d={star} stroke="none"/>
      </>}
      {kind==='mine'&&<>
        <path d="M9 51L7 44L19 33L29 32L36 21L51 24L58 34L65 31L78 43L75 53Z" fill={['#ec7543','#acdcfc','#ffc746','#a2fbed','#bd7bec'][level-1]}/>
        <path d="M10 44L18 47L21 36L30 39L34 50L37 38L54 32L43 43L57 50L65 33L75 45L65 42L62 50M30 32L39 38L39 26" fill={level===1?'#893f29':dark} strokeWidth="1.5"/>
        <path d="M12 43L19 36M34 30L38 25L46 26M65 36L70 41" fill="none" stroke="#fff5bf"/>
        <path d="M9 52L15 78H66L75 52Z" fill={cloth}/>
        <path d="M19 63H66M22 69H62" stroke={dark}/>
        <rect x="5" y="49" width="73" height="9" rx="2" fill={metal}/>
        {[23,55].map(x=><g key={x}><circle cx={x} cy="82" r="10" fill={dark}/><circle cx={x} cy="82" r="5" fill={metal}/></g>)}
        <path d="M68 85L60 80L79 24L87 26Z" fill="#c38854"/>
        <path d="M49 15Q88 13 96 51L79 32L70 31L73 26Z" fill={metal}/>
        <path d="M64 18L80 23" stroke="#fff4ba" strokeWidth="2"/>
      </>}
      {tier>=2&&<path d="M85 3L89 13L98 16L89 20L85 31L81 20L72 16L81 13Z" fill="#fff4b9" stroke="#ffc952" strokeWidth="1.5"/>}
      {level===13&&<path d="M13 3L16 10L24 13L16 16L13 25L9 16L2 13L9 10Z" fill="#fff4b9" stroke="#ffc952" strokeWidth="1.5"/>}
    </g>
  </svg>
})
