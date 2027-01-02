/** Decorative paper fold shared by the masthead and brand mark. */
export function Flight({compact = false}: {compact?: boolean}) {
  const id = compact ? "logo" : "flight";
  return <svg aria-hidden="true" className={id} viewBox={compact ? "0 0 195 153" : "0 0 560 180"}>
    <defs>
      <linearGradient id={id+"Wing"} x2=".25" y2="1">
        <stop stopColor="#97beff"/><stop offset="1" stopColor="#3458ef"/>
      </linearGradient>
      <linearGradient id={id+"Fold"} x1="0" y1="1" x2="1" y2=".1">
        <stop stopColor="#3c2fd5"/><stop offset=".5" stopColor="#526dff"/><stop offset="1" stopColor="#8fb6ff"/>
      </linearGradient>
    </defs>
    {!compact && <>
      <g fill="none" stroke="#fff" opacity=".56">
        {[100,138,182,232,290].map(r=><circle key={r} cx="375" cy="68" r={r}/>)}
      </g>
      <path d="M4 133C85 56 201 53 192 112C181 166 89 111 179 116Q249 121 320 77" stroke="#6279e4" strokeWidth="2" strokeDasharray="5 8" strokeLinecap="round" fill="none"/>
      <g fill="#fff"><path d="M267 28q2 13 14 15-12 2-14 15-2-13-14-15 12-2 14-15M464 113q2 12 13 14-11 2-13 14-2-12-13-14 11-2 13-14"/><circle cx="119" cy="47" r="4"/></g>
      <g fill="#6983f7"><circle cx="506" cy="54" r="4"/><circle cx="238" cy="148" r="3"/><path d="m82 114 3 8 8 3-8 3-3 8-3-8-8-3 8-3z"/></g>
    </>}
    <g transform={compact ? "" : "translate(289 14) rotate(-4 96 75)"} strokeLinejoin="round">
      <path d="M5 55 188 5 72 83Z" fill={"url(#"+id+"Wing)"}/>
      <path d="M72 83 188 5 82 143Z" fill="#2536ad"/>
      <path d="M82 143 99 96 188 5Z" fill="#bcd8ff"/>
      <path d="M82 143 99 96 131 116Z" fill="#2945cd"/>
      <path d="M99 96 188 5 150 136Z" fill={"url(#"+id+"Fold)"}/>
      <path d="M5 55 188 5 99 96" fill="none" stroke="#fff" strokeOpacity=".65" strokeWidth="1.4"/>
    </g>
  </svg>;
}
