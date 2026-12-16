// Ilustrações vetoriais locais: carregamento previsível no balcão e sem fotos de terceiros.
export function FoodArt({ kind }: { kind: string }) {
  return (
    <svg
      viewBox="0 0 240 140"
      role="presentation"
      aria-hidden="true"
      className={`food-art art-${kind}`}
    >
      <ellipse cx="123" cy="119" rx="68" ry="8" fill="currentColor" opacity=".08" />
      {kind === 'bread' && (
        <>
          <ellipse cx="99" cy="91" rx="37" ry="28" fill="#daa44f" />
          <ellipse cx="100" cy="84" rx="37" ry="26" fill="#f6cf82" />
          <ellipse cx="145" cy="81" rx="33" ry="29" fill="#dda650" />
          <ellipse cx="144" cy="75" rx="32" ry="27" fill="#ffe0a0" />
          <path
            d="m79 80 7-6m16 17 9-6m29-23 6 6m5 18 8-5"
            stroke="#d39a43"
            strokeWidth="4"
            strokeLinecap="round"
          />
        </>
      )}
      {kind === 'juice' && (
        <>
          <path d="m94 38 8 78h43l8-78" fill="#ffcc67" stroke="#eaa93e" strokeWidth="3" />
          <path d="m99 55 6 57h37l6-57" fill="#ffac31" />
          <path
            d="m132 72 9-49 20-9"
            stroke="#447c61"
            strokeWidth="5"
            fill="none"
            strokeLinecap="round"
          />
          <ellipse cx="123" cy="38" rx="30" ry="7" fill="#ffe9b0" />
          <path d="m132 53 4-20" stroke="#447c61" strokeWidth="5" />
          <circle cx="160" cy="98" r="19" fill="#f8a83b" />
          <circle cx="160" cy="98" r="14" fill="#ffe0a1" />
          <path
            d="m160 85 0 26m-13-13h26m-22-9 18 18m-18 0 18-18"
            stroke="#fff8df"
            strokeWidth="2"
          />
        </>
      )}
      {kind === 'sandwich' && (
        <>
          <path d="m67 105 52-67 55 67z" fill="#c48d4a" />
          <path d="m66 97 53-66 55 66z" fill="#f6d895" />
          <path
            d="m70 94 48-14 51 14"
            fill="none"
            stroke="#73a769"
            strokeWidth="10"
            strokeLinejoin="round"
          />
          <path d="m72 83 47-60 50 60z" fill="#fff1c8" stroke="#deba75" strokeWidth="4" />
          <path d="m85 82 34-40 34 40" fill="none" stroke="#e8ce96" strokeWidth="2" />
        </>
      )}
      {kind === 'cake' && (
        <>
          <path d="m70 77 85-26 28 40-77 29z" fill="#eda64b" />
          <path d="m70 77 36 17v26L70 102z" fill="#d98d37" />
          <path d="m70 74 85-27 28 39-77 27z" fill="#704235" />
          <path d="m71 75 35 16 76-25" stroke="#93604b" strokeWidth="3" fill="none" />
          <path
            d="M89 83v14m35-13v16m24-23v13"
            stroke="#704235"
            strokeWidth="7"
            strokeLinecap="round"
          />
        </>
      )}
      {kind === 'fruit' && (
        <>
          <path d="M67 72h110l-14 43H82z" fill="#d0e5ef" />
          <ellipse cx="122" cy="72" rx="55" ry="12" fill="#edf5f7" />
          <circle cx="101" cy="66" r="15" fill="#e7796a" />
          <path d="m120 49 22 4-6 22-21-3z" fill="#f3c65a" />
          <circle cx="147" cy="68" r="13" fill="#8ebc6b" />
          <circle cx="116" cy="75" r="12" fill="#f3a362" />
          <path d="m147 52 4-9" stroke="#528350" strokeWidth="4" strokeLinecap="round" />
        </>
      )}
      {kind === 'soda' && (
        <>
          <rect x="94" y="30" width="53" height="88" rx="12" fill="#a1b8d1" />
          <path d="M94 58h53v36H94z" fill="#6385ab" />
          <ellipse cx="120.5" cy="33" rx="24" ry="6" fill="#d8e2ec" />
          <ellipse cx="120" cy="33" rx="7" ry="3" fill="#8eabc6" />
          <path d="m118 68-8 13h14l-5 10 16-17h-13l5-6" fill="#eaf2f9" />
        </>
      )}
    </svg>
  )
}
