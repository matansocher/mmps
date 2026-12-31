// A tuxedo cat, so it is always dressed for the occasion.
export function Cat() {
  return (
    <svg className="tuxedo" viewBox="0 0 300 290" aria-hidden="true">
      <path className="tail" d="M212 262 C275 262 292 214 268 172 C262 160 246 168 252 180 C266 212 250 236 208 232Z" fill="#1c1216" />
      <path d="M150 128 C90 128 66 214 74 290 L226 290 C234 214 210 128 150 128Z" fill="#1c1216" />
      <path d="M150 150 C118 158 112 206 130 244 Q150 262 170 244 C188 206 182 158 150 150Z" fill="#ffffff" />
      <path d="M88 104 L82 36 Q84 26 94 34 L128 58 Q150 52 172 58 L206 34 Q216 26 218 36 L212 104 C214 146 184 166 150 166 C116 166 86 146 88 104Z" fill="#1c1216" />
      <path d="M96 62 L95 48 L112 60Z M204 62 L205 48 L188 60Z" fill="#f7a8b8" />
      <path d="M150 104 C142 122 116 128 118 144 C122 160 138 164 150 164 C162 164 178 160 182 144 C184 128 158 122 150 104Z" fill="#ffffff" />
      <g className="eyes">
        <ellipse cx="120" cy="106" rx="15" ry="16" fill="#ffd400" />
        <ellipse cx="180" cy="106" rx="15" ry="16" fill="#ffd400" />
        <ellipse cx="120" cy="106" rx="4.5" ry="13" fill="#1c1216" />
        <ellipse cx="180" cy="106" rx="4.5" ry="13" fill="#1c1216" />
      </g>
      <path d="M143 130 h14 l-7 8Z" fill="#f2849b" />
      <path d="M150 138 q-6 9 -14 5 M150 138 q6 9 14 5" fill="none" stroke="#1c1216" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M116 136 l-46 -6 M116 144 l-44 6 M184 136 l46 -6 M184 144 l44 6" fill="none" stroke="#ffffff" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M150 178 L124 164 V192Z M150 178 L176 164 V192Z" fill="#d9141e" />
      <circle cx="150" cy="178" r="6" fill="#a50d16" />
      <path d="M106 290 q0 -22 21 -22 q21 0 21 22Z M152 290 q0 -22 21 -22 q21 0 21 22Z" fill="#ffffff" />
    </svg>
  );
}
