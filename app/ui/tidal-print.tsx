export function TidalPrint() {
  return (
    <svg aria-hidden="true" viewBox="0 0 1440 246" fill="none" stroke="currentColor">
      <g opacity=".36" strokeWidth=".8">
        {[47, 65, 88, 116].map(r => <circle key={r} cx="720" cy="127" r={r} strokeDasharray={r === 116 ? "1 5" : undefined} />)}
        <path d="M720 0v241M516 127h408" />
      </g>
      {Array.from({ length: 34 }, (_, i) => (
        <path key={i} opacity={.28 + i * .016} strokeWidth="1.25"
          d={`M-10 ${13 + i * 5} C290 ${-25 + i * 9} 364 ${272 - i * 6} 720 127 S1190 ${-6 + i * 8} 1450 ${48 + i * 5}`} />
      ))}
      <g stroke="var(--foil)">
        {Array.from({ length: 13 }, (_, i) => (
          <path key={i} opacity={.45 + i * .04}
            d={`M-10 ${205 - i * 5} C340 ${152 - i * 11} 445 ${30 + i * 14} 720 127 S1110 ${64 + i * 15} 1450 ${12 + i * 6}`} />
        ))}
        <circle cx="720" cy="127" r="26" fill="var(--panel)" strokeWidth="1.5" />
        <circle cx="720" cy="127" r="12" fill="var(--foil)" />
      </g>
    </svg>
  );
}
