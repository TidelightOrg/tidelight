import "./research-beacon.css";

export default function ResearchBeacon() {
  return <svg className="research-beacon" viewBox="0 0 400 220" aria-hidden="true" fill="none">
    <g stroke="currentColor" opacity=".28" strokeWidth=".7">
      {[36, 52, 68, 84, 100, 116].map(r => <circle key={r} cx="264" cy="94" r={r} strokeDasharray={r === 100 ? "2 4" : undefined} />)}
      <path d="M264 0V177M70 94H395M172 2L356 186M356 2L172 186"/>
    </g>
    <path fill="var(--beam)" opacity=".3" d="M264 64L4 15V108Z"/>
    <path stroke="var(--beam)" d="M4 15L264 64 4 108M264 64L395 40"/>
    <circle cx="264" cy="64" r="15" fill="var(--beam)" opacity=".48"/>
    <g stroke="currentColor" strokeWidth="2" fill="var(--panel)">
      <path d="M244 157L255 77H273L284 157Z"/>
      <path fill="currentColor" d="M265 78H273L284 157H270ZM251 56L264 46 277 56ZM264 46V36M248 77H280V73H248Z"/>
      <path fill="var(--beam)" d="M256 56H272V73H256Z"/>
      <path d="M254 98H274M259 110V119M256 132V140"/>
    </g>
    <path fill="currentColor" d="M155 175L209 155 226 158 245 143 283 141 305 152 326 150 388 177Z"/>
    <g stroke="currentColor" strokeWidth="1.3">
      {Array.from({length: 13}, (_, i) => <path key={i} transform={`translate(0 ${i * 4})`} d={`M0 ${147+i} Q36 ${125+i*3} 92 158 T205 167 T314 168 T400 156`} />)}
    </g>
    <path stroke="var(--beam)" strokeWidth="2" d="M221 183H295M241 191H281M231 199H267M251 207H274"/>
  </svg>;
}
