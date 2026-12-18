import { memo, useId } from 'react'

type Pose = 'face'|'stand'|'win'|'scared'|'sleep'
type HeroProps = {who:number, skin?:number, pose?:Pose}

const ink='#26192c'
const hairTones=[
  ['#4b394d','#191627','#af432d'],['#3d3b56','#0d1021','#4b739a'],['#a46743','#4e2c26','#c1693e'],
  ['#fff9f3','#c3acc1','#5893bb'],['#ffab65','#bc482d','#a33d28'],['#dfd7d6','#716978','#6a6577']
]
const uniforms=[
  ['#44608a','#ed3452'],['#303049','#8bafcf'],['#a26844','#59b9ae'],
  ['#b28dae','#ffd5cb'],['#3c7c7c','#ffb95e'],['#655050','#982e3d']
]

const fringe=[
  'M23 77Q9 61 23 34C37 4 95 8 101 48L95 76L88 66L78 42L79 57L57 57L53 39L49 58L39 58L38 52Z',
  'M23 79L17 64L9 66L16 49L5 52L21 30L14 22L35 23L45 6L45 16L72 11L69 17L98 19L91 26L111 38L98 38L112 58L104 57L100 71L94 65L93 78L77 46L73 56L66 49L55 66L45 43L38 54L33 49Z',
  'M26 77L14 64L19 59L8 49L14 48L11 38L20 39Q14 19 35 20L41 7L49 17Q81 7 94 27L108 29L101 36L111 51L104 51L99 73L86 53L79 57L72 40L51 57L49 49L38 58L37 47Z',
  'M21 89Q5 93 6 70C7 38 24 15 56 16Q58 9 43 6Q61 3 64 16C100 16 111 55 113 71Q114 93 89 91Q102 80 85 46L86 55L73 55L71 45L69 55H52L50 43L48 55L36 53Q22 76 34 89Z',
  'M22 80C6 54 21 16 56 15Q48 7 40 9Q58 0 63 15Q110 21 97 76L89 68L78 42Q77 48 73 53L65 44Q60 58 47 59L50 49L33 63L34 55Z',
  'M22 76L12 65L19 63L5 55L19 51L6 44L20 39L13 33Q27 34 34 23C45 12 61 10 73 19Q93 11 99 35L112 49L101 49L108 60L98 62L97 75L88 63L79 39L68 55L65 38Q52 55 33 53Z',
]
const symmetry=[0,1]
const mirror=(side:number)=>side?'translate(120) scale(-1 1)':undefined

function Bow({color}:{color:string}) {
  return <g fill={color} stroke={ink} strokeWidth="2.5">
    <path d="M57 15Q29 -8 29 15Q24 43 58 25L64 25Q96 41 91 15Q92 -9 63 15Z"/>
    <path d="M41 15L57 20L43 21M78 15L63 20L78 21" fill={ink} stroke="none" opacity=".48"/>
    <rect x="54" y="13" width="13" height="15" rx="5"/>
    <path stroke="#fff2be" strokeWidth="2" d="M33 13L35 9L39 9M58 17H60"/>
  </g>
}

function Pupils({who,pose,eye}:{who:number,pose:Pose,eye:string}) {
  const worried=pose==='scared', stern=who===1||who===5
  return symmetry.map(side=>
    <g key={side} transform={mirror(side)}>
      <ellipse cx="34" cy="79" rx="9" ry="4.5" opacity=".46" fill="#f9797d"/>
      <path d="M31 78L30 81M35 78L34 81M39 78L38 81" stroke="#c46162" strokeWidth="1.3" opacity=".6"/>
      {worried && <path d="M34 60Q40 61 48 56" stroke={ink} strokeWidth="2" fill="none"/>}
      {worried ? <path d="M35 61L50 76M50 61L35 76" stroke={ink} strokeWidth="6"/> : pose==='sleep' || (pose==='win' && side) || (who===4 && side && !worried)
        ? <path d={pose==='sleep'?'M33 69Q40 77 50 70':'M33 72Q37 60 50 69'} fill="none" stroke={ink} strokeWidth="4"/>
        : <g transform={worried?'translate(0 -8) scale(1 1.11)':stern||who===3?'translate(0 20) scale(1 .72)':undefined}>
          <ellipse cx="43" cy="69" rx="10" ry="10.5" fill="white"/>
          <ellipse cx="44" cy="69" rx="8" ry="10" fill={eye} stroke={ink} strokeWidth="1.4"/>
          <ellipse cx="44" cy="66" rx="5.4" ry="7" fill={ink}/>
          <circle cx={side?47:41} cy="64" r="3.1" fill="#fff"/>
          <circle cx={side?40:48} cy="73" r="1.6" fill="#fff9de"/>
          <path d={who===3?'M31 58H53L54 67L32 66Z':stern&&!worried?'M30 57L54 64L55 55Z':'M30 57Q34 63 36 60Q48 54 53 65Q41 56 34 69Z'}
            fill={who===3?'#ffdfbe':ink}/>
          <path d={who===3?'M31 65L52 66':stern&&!worried?'M31 58L53 65':'M33 68Q36 55 49 61'} stroke={ink} strokeWidth="2.8" fill="none"/>
        </g>}
    </g>)
}

function Expression({pose,who}:{pose:Pose,who:number}) {
  const open=pose==='win'||who===0||who===4
  return <g stroke="#632f3b" fill="none" strokeWidth="2.2">
    {who===5&&<path d="M59 79Q51 78 42 87L54 85L60 82L68 85L78 87Q71 79 61 79M51 94L60 91L70 94L61 99Z" fill="#a299a1" stroke="none"/>}
    {pose==='sleep'?<path d="M56 85Q60 88 64 85"/>:
      pose==='scared'?<ellipse cx="60" cy="88" rx="5" ry="4" fill="#883648"/>:
      open?<g><path d="M51 83Q60 85 69 83Q69 94 60 94Q51 94 51 83" fill="#883044"/>
        <path d="M54 90Q60 85 66 90Q60 96 54 90" stroke="none" fill="#ff91a2"/></g>:
      who===1||who===3?<path d="M56 85L64 85"/>:<path d="M55 86Q60 90 65 86"/>}
    {(who===2||who===5)&&<g strokeWidth="3" stroke={ink}>
      <path d="M56 68Q60 65 64 68M29 66L20 63M91 66L100 63"/>
      {[43,77].map(x=><g key={x}>
        <rect x={x-14} y={who===2?55:59} width="28" rx={who===2?14:4} height={who===2?28:19} fill="#b4e8fc" fillOpacity=".1"/>
        <path d={'M'+(x-7)+' 63l4 -3'} stroke="#fff" strokeWidth="1.8"/>
      </g>)}
    </g>}
  </g>
}

function Body({pose,shirt,trim,who,skin}:{pose:Pose,shirt:string,trim:string,who:number,skin:number}){
  const raised=pose==='win', scared=pose==='scared', shorts=who===1||who===2||who===5
  return <g stroke={ink} strokeWidth="2.6" fill={shirt}>
    {symmetry.map(i=><g key={i} transform={mirror(i)}>
      <g transform={raised?'rotate(18 50 119)':undefined}>
        <path fill={shorts?'#353549':'#fff6ef'} d="M40 119L43 147H56L59 119Z"/>
        <path fill="#492b41" d="M56 145Q47 140 37 147Q31 155 38 156L55 155Z"/>
        <path d="M39 151L46 148" stroke="#f9c6ac"/>
      </g>
      <g transform={raised?'rotate(113 42 92)':scared?'rotate(-20 42 92)':undefined}>
        <circle cx="28" cy="117" r="7" fill="#ffdec2"/>
        <path d="M45 87Q29 89 20 110L35 117L46 104Z"/>
        <path d="M24 106L36 111" stroke={trim} strokeWidth="4"/>
      </g>
    </g>)}
    {!shorts&&<><path d="M41 114L32 130Q60 136 88 130L79 114Z" fill={trim}/>
      <path d="M47 116L43 130M55 116L54 131M64 116L65 131M73 116L77 130" opacity=".5"/></>}
    <path d="M43 85L38 117Q61 124 82 117L77 85Z"/>
    <path d="M41 115Q60 119 79 115" stroke={trim}/>
    <path d="M42 91L48 86L60 93L73 86L78 91L67 102L60 96L53 102Z" fill="#fff1d9"/>
    <path d="M53 97L60 94L67 97L63 100L65 107L60 111L55 107L57 100Z" fill={trim} strokeWidth="1.6"/>
    {skin>=3&&<path d="M38 108Q55 114 80 97M42 96L70 116" fill="none" stroke={trim} strokeWidth="3"/>}
    {scared&&<g>
      <path d="M29 101Q60 106 92 101L88 115L94 135Q58 131 27 135L32 116Z" fill="#efe1f5"/>
      <path d="M33 107L39 115M88 129L83 122" stroke="#ad97c8"/>
      {[31,89].map(x=><ellipse key={x} cx={x} cy="114" rx="7" ry="8" fill="#ffd2ae"/>)}
    </g>}
  </g>
}

export const Hero=memo(function Hero({who,skin=0,pose='face'}:HeroProps) {
  const key=useId()
  const [top,low,eye]=hairTones[skin===4?3:who]
  const [shirt,trim]=skin===0?uniforms[who]:dyes(who,skin)
  const hair='url(#'+key+'h)'
  const full=pose!=='face'&&pose!=='sleep'
  const tilt=pose==='win'?'-8':pose==='scared'?'5':'0'
  const twin=who===0 || who===4
  return <svg viewBox={full?'0 0 120 160':pose==='face'?'0 0 120 120':'0 0 120 110'} width="100%" height="100%" aria-hidden strokeLinecap="round" strokeLinejoin="round">
    <defs>
      <linearGradient id={key+'h'} x2=".32" y2="1">
        <stop stopColor={top}/><stop offset=".77" stopColor={low}/><stop offset="1" stopColor={top}/>
      </linearGradient>
      <linearGradient id={key+'s'} x2=".15" y2="1">
        <stop stopColor="#ffb990"/><stop offset=".5" stopColor="#ffe0c9"/><stop offset="1" stopColor="#ffdfbd"/>
      </linearGradient>
    </defs>
    <g transform={(full?'translate(6 0) scale(.9) ':'')+'rotate('+tilt+' 60 56)'} strokeWidth="2.7" stroke={ink} fill={hair}>
      <ellipse cx="60" cy="55" rx="43" ry="40" fill={low}/>
      {twin&&symmetry.map(i=><g transform={mirror(i)} key={i}>
        {who===0?<><path d="M26 36Q6 28 6 61Q9 79 2 88Q22 88 23 72Q24 61 32 47Z"/>
          <path d="M11 55Q11 44 16 43" fill="none" stroke={top}/>
          <path d="M23 52Q12 40 27 27L36 33Z" fill={trim}/></>:<>
          <circle cx="21" cy="34" r="17"/><path d="M11 28Q18 14 31 29M7 35L11 40" fill="none" stroke="#ffd191"/>
        </>}
      </g>)}
    </g>
    {pose!=='sleep'&&<g transform={full?undefined:'translate(-12 -10) scale(1.2)'}>
      <Body who={who} pose={pose} skin={skin} trim={trim} shirt={shirt}/>
    </g>}
    <g transform={(full?'translate(6 0) scale(.9) ':'')+'rotate('+tilt+' 60 56)'}>
      <path d="M23 62Q13 60 16 73Q19 81 27 82Q34 96 60 99Q86 96 93 82Q101 81 104 73Q107 60 97 62Q97 23 60 26Q23 23 23 62Z"
        stroke={ink} strokeWidth="2.6" fill={'url(#'+key+'s)'}/>
      <path d="M20 70L23 74M100 70L97 74" stroke="#de8e78" strokeWidth="3"/>
      <Pupils who={who} pose={pose} eye={skin===4?'#457cce':eye}/>
      <path d={fringe[who]} fill={hair} stroke={ink} strokeWidth="2.5"/>
      <path d="M23 44Q34 22 56 22M84 27L93 36" fill="none" stroke="#ffe1c5" opacity=".35" strokeWidth="2.6"/>
      <path d="M29 43L36 31L37 35L44 29L43 37L37 40L37 37ZM69 30L81 33L76 36L66 35Z" fill="#fff4e9" opacity=".25"/>
      <Expression pose={pose} who={who}/>
      {skin===0&&who===0&&<Bow color={trim}/>}
      {skin===0&&who===4&&<Flower x={30} y={49} color="#fadc59"/>}
      {skin>0&&<Hat who={who} skin={skin} trim={trim} shirt={shirt}/>}
    </g>
  </svg>
})

function Flower({x,y,color}:{x:number,y:number,color:string}){
  return <g transform={'translate('+x+' '+y+')'} stroke="#692840" strokeWidth="1.2">
    {[0,72,144,216,288].map(a=><ellipse key={a} cy="-5" transform={'rotate('+a+')'} rx="4.5" ry="6" fill={color}/>)}
    <circle r="4" fill="#ffe585"/>
  </g>
}

const costumes=[
  ['#ea8c46','#fff1db','#26325f','#ecb94a','#e58740','#ffe66c'],
  ['#ef563a','#fff8d8','#467d6b','#fff4d1','#6992a2','#f5c96d'],
  ['#ce284c','#fffbd6','#405dc0','#fc7043','#292651','#fac460'],
  ['#8a677f','#f9cfc4','#cf7197','#ffe9cc','#4a8179','#ffd999'],
  ['#e95f72','#fffbe3','#00a591','#ffcd4e','#74437d','#e78757'],
  ['#e9bd5d','#383648','#ed723b','#fff79c','#f6604e','#fff294']
]
function dyes(who:number,skin:number){
  if(skin===4) return ['#4286bd','#d9fdff']
  if(skin===5) return ['#c62039','#ffc346']
  if(skin===6) return ['#a7283e','#ffdc6a']
  return costumes[who].slice(skin*2-2, skin*2)
}

function Hat({who,skin,shirt,trim}:{who:number,skin:number,shirt:string,trim:string}){
  const hood=who===0&&(skin===1||skin===3)
  const santa=who===2&&skin===1
  return <g stroke={ink} strokeWidth="2.4" fill={shirt}>
    {hood?<g>
      <path d="M15 46L13 6L40 23M105 46L107 6L80 23"/>
      <path d="M21 38L17 13L36 29M99 38L103 13L84 29" fill="#ffe5b9" stroke="none"/>
      <path d="M25 90C0 79 0 12 60 11C120 12 120 79 95 90Q113 52 60 27Q8 54 25 90Z"/>
      <path d="M25 90Q3 57 60 23Q118 57 95 90" stroke="#ffefd3" strokeWidth={skin===3?5:9} fill="none"/>
      <path d="M58 18L60 20L62 18Z" stroke="#482629"/>
      <circle cx="49" cy="20" r="2" fill={ink}/><circle cx="71" cy="20" r="2" fill={ink}/>
      {skin===3&&<Flower x={90} y={39} color="#ffb21a"/>}
    </g>:skin===6?<g>
      <path d="M10 53Q15 5 59 14Q105 5 110 53L91 45Q73 24 60 50Q41 24 29 45Z" fill="#246181"/>
      {Array.from({length:7},(_,i)=><circle key={i} cx={15+i*15} cy={13+(3-i)**2*2.6} r="9" fill={i%2?'#fcf1e1':'#bd233c'}/>)}
      <path d="M60 9L72 24L60 43L48 24Z" fill={trim}/>
      <circle cx="60" cy="25" r="6" fill="#6ae4ee"/>
      {[16,104].map(x=><g key={x}>
        <path d={'M'+x+' 47v40'} stroke={trim} strokeWidth="4"/>
        <circle cx={x} cy="49" r="8" fill="#29b7d2"/>
        <circle cx={x} cy="85" r="5" fill="#ea4453"/>
      </g>)}
      <path d="M60 54L64 62L60 69L56 62Z" fill="#bd1e37" stroke="none"/>
    </g>:skin===5?<g>
      <path d="M27 34Q60 23 94 34L87 24Q59 12 32 23Z" fill={trim}/>
      <path d="M19 37V84M102 37V84" stroke={trim} strokeWidth="4"/>
      <Flower color="#d72447" x={21} y={36}/><Flower color="#d72447" x={99} y={36}/>
      <Flower color="#f95038" x={60} y={22}/>
      <circle cx="19" cy="84" r="4"/><circle cx="101" cy="84" r="4"/>
    </g>:skin===4?<g>
      <path d="M14 50C18 -8 102 -8 106 50Q52 17 14 50Z" fill="#eeefff"/>
      <path d="M19 46Q57 12 101 46" fill="none" stroke="#448bbc" strokeWidth="6"/>
      <path d="M60 5L64 17L75 11L70 24L78 30L65 31L60 43L55 31L42 30L50 24L45 11L56 17Z" fill="#c4fbff" stroke="#5682d7"/>
      <circle cx="60" cy="24" r="6" fill={shirt}/>
      {[16,104].map(x=><circle key={x} cx={x} cy="51" r="10" fill="white"/>)}
    </g>:santa?<g>
      <path d="M19 44Q38 -18 94 14L109 26L92 24L96 39Z"/>
      <path d="M18 39Q53 16 97 36" fill="none" stroke="#fff8ec" strokeWidth="13"/>
      <circle cx="106" cy="28" r="10" fill="white"/>
      <path d="M34 86Q45 96 60 87Q76 96 86 86Q80 100 60 106Q40 100 34 86Z" fill="#fff6eb"/>
    </g>:skin===3||who===0?<g>
      <path d="M10 51L35 28L47 12H72L84 28L110 51Q82 39 60 43Q33 39 10 51Z"/>
      <path d="M22 41Q57 30 98 41M43 21H77" fill="none" stroke={trim} strokeWidth="4"/>
      <path d="M60 13L70 27L60 43L50 27Z" fill={trim}/>
      {who===0&&<path d="M99 4C64 9 78 50 107 28Q83 27 99 4Z" fill="#fcc667"/>}
      {who===5&&<Flower color="#ff4164" x={33} y={30}/>}
    </g>:<>
      <path d="M17 46Q57 23 101 45L99 33Q56 10 18 33Z"/>
      <path d="M20 38Q53 18 98 38" fill="none" stroke={trim} strokeWidth="3"/>
      {who===1?<g><circle cx="87" cy="30" r="13" fill={skin===1?'#e57939':'#f8f7ef'}/>
        <path d={skin===1?'M87 18V42M75 30H99M80 21Q86 29 79 38M94 21Q88 29 95 38':'M81 29L87 24L94 29L91 36H84Z'} fill={skin===1?'none':ink} strokeWidth="1.8"/>
      </g>:who===4||who===3?<Flower x={88} y={31} color={trim}/>:
      <path d="M60 17L64 27L75 28L66 35L69 45L60 39L51 45L54 35L45 28L56 27Z" fill={trim}/>}
    </>}
  </g>
}
