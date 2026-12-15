// The Čert character: flat chunky toy shapes in the style A palette, drawn in parts so CSS can animate them.
// Faces RIGHT by default; the actor flips him with scaleX(-1). ViewBox 240 x 300, feet on y = 286.
// Part classes (see surprise.css): cert-bob, cert-tail, cert-leg-a/b, cert-arm-front/back, cert-chain, cert-sack,
// cert-head, cert-eye (blink), cert-hand (sooty black with the coal weapon), cert-mouth-open (fire breath).

export const CERT_VIEW_W = 240;
export const CERT_VIEW_H = 300;

const FUR = '#D7322A';
const FUR_DARK = '#9E1F19';
const CREAM = '#FFE9C7';
const HORN = '#FFC531';
const HORN_DARK = '#C98F00';
const NAVY = '#17325C';
const SACK = '#8A5A2B';
const SACK_DARK = '#5E3B17';
const LINK = '#C9D6E3';
const LINK_DARK = '#8497B0';

export function CertSvg() {
  return (
    <svg
      className="cert-svg"
      viewBox={`0 0 ${CERT_VIEW_W} ${CERT_VIEW_H}`}
      width="100%"
      height="100%"
      aria-hidden="true"
      focusable="false"
    >
      {/* ground shadow */}
      <ellipse cx="120" cy="288" rx="64" ry="9" fill="#0B1D3A" opacity=".2" />

      <g className="cert-hop">
        <g className="cert-bob">
          {/* tail with a spade tip, wags from the hip */}
          <g className="cert-tail">
            <path d="M88 214 C60 224 34 214 30 190 C28 174 38 166 46 172" fill="none" stroke={FUR_DARK} strokeWidth="9" strokeLinecap="round" />
            <path d="M88 214 C60 224 34 214 30 190 C28 174 38 166 46 172" fill="none" stroke={FUR} strokeWidth="5" strokeLinecap="round" />
            <path d="M46 150 L58 168 L46 180 L34 168 Z" fill={NAVY} />
            <path d="M46 150 L52 160 L46 164 L40 160 Z" fill="#2C4A70" />
          </g>

          {/* back arm: holds the sack strap */}
          <g className="cert-arm-back">
            <path d="M98 152 C84 150 74 138 70 124" fill="none" stroke={FUR_DARK} strokeWidth="17" strokeLinecap="round" />
            <circle className="cert-hand" cx="70" cy="122" r="10" fill={FUR_DARK} />
            <circle className="cert-hand-shine" cx="66" cy="118" r="3" fill="#fff" />
          </g>

          {/* sack on the back */}
          <g className="cert-sack">
            <path d="M44 112 C20 126 14 168 34 184 C52 196 80 190 90 170 C98 150 92 122 74 108 Z" fill={SACK} />
            <path d="M34 184 C52 196 80 190 90 170 C94 160 94 150 92 142 C82 172 58 186 34 184 Z" fill={SACK_DARK} opacity=".55" />
            {/* gifts poking out of the top */}
            <rect x="44" y="92" width="22" height="22" rx="4" fill="#22A45D" transform="rotate(-14 55 103)" />
            <rect x="52" y="86" width="5" height="22" fill={HORN} transform="rotate(-14 55 97)" />
            <circle cx="72" cy="98" r="9" fill="#FF5A5A" />
            <path d="M72 88 L74.6 94.4 L81 95 L76 99.4 L77.6 106 L72 102.4 L66.4 106 L68 99.4 L63 95 L69.4 94.4 Z" fill={HORN} transform="scale(.8) translate(18 24)" />
            {/* rope tie */}
            <path d="M42 112 C54 122 70 122 78 110" fill="none" stroke={HORN} strokeWidth="7" strokeLinecap="round" />
            <circle cx="60" cy="122" r="6" fill={HORN_DARK} />
            {/* patch */}
            <rect x="38" y="148" width="20" height="18" rx="3" fill="#C98F00" opacity=".75" transform="rotate(-8 48 157)" />
          </g>

          {/* legs: one cloven hoof, one furry paw */}
          <g className="cert-leg-a">
            <path d="M96 226 L96 262" stroke={FUR} strokeWidth="26" strokeLinecap="round" />
            <path d="M82 258 H112 V272 C112 280 104 286 96 286 C88 286 82 280 82 272 Z" fill={NAVY} />
            <path d="M97 262 V286" stroke="#2C4A70" strokeWidth="3" />
          </g>
          <g className="cert-leg-b">
            <path d="M144 226 L144 262" stroke={FUR} strokeWidth="26" strokeLinecap="round" />
            <path d="M126 262 H166 C170 262 172 270 170 276 C168 284 160 286 144 286 C130 286 122 284 120 278 C119 270 122 262 126 262 Z" fill={FUR_DARK} />
            <circle cx="132" cy="282" r="3" fill={FUR} />
            <circle cx="144" cy="283" r="3" fill={FUR} />
            <circle cx="156" cy="282" r="3" fill={FUR} />
          </g>

          {/* body: round and fluffy */}
          <g className="cert-body">
            <path
              d="M120 128 C160 128 176 160 172 196 C170 222 152 240 120 240 C88 240 70 222 68 196 C64 160 80 128 120 128 Z"
              fill={FUR}
            />
            {/* fluffy hem */}
            <path
              d="M76 226 L82 240 L92 230 L100 244 L110 232 L120 246 L130 232 L140 244 L148 230 L158 240 L164 226 C150 242 90 242 76 226 Z"
              fill={FUR_DARK}
            />
            {/* belly patch */}
            <ellipse cx="124" cy="194" rx="32" ry="38" fill={CREAM} />
            <path d="M112 178 l6 8 l6 -8 M126 192 l6 8 l6 -8 M108 204 l6 8 l6 -8" fill="none" stroke="#F2CFA0" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
            {/* chest tufts */}
            <path d="M92 142 L100 158 L108 142 L116 160 L124 142 L132 160 L140 142 L148 158 L156 142 C140 134 108 134 92 142 Z" fill={FUR_DARK} opacity=".55" />
          </g>

          {/* front arm: chain and cuff, also the waving arm */}
          <g className="cert-arm-front">
            <path d="M150 152 C162 160 170 178 172 196" fill="none" stroke={FUR} strokeWidth="18" strokeLinecap="round" />
            <rect x="162" y="190" width="22" height="9" rx="4.5" fill={LINK} transform="rotate(-8 173 195)" />
            <circle className="cert-hand" cx="174" cy="208" r="11" fill={FUR} />
            <circle className="cert-hand-dot" cx="170" cy="205" r="3" fill={FUR_DARK} opacity=".5" />
            <circle className="cert-hand-shine" cx="169" cy="203" r="3.2" fill="#fff" />
            <g className="cert-chain">
              <ellipse cx="174" cy="226" rx="5" ry="8" fill="none" stroke={LINK} strokeWidth="4" />
              <ellipse cx="174" cy="240" rx="4" ry="8" fill="none" stroke={LINK_DARK} strokeWidth="4" transform="rotate(8 174 240)" />
              <ellipse cx="176" cy="254" rx="5" ry="8" fill="none" stroke={LINK} strokeWidth="4" />
              <ellipse cx="176" cy="268" rx="4" ry="8" fill="none" stroke={LINK_DARK} strokeWidth="4" transform="rotate(-8 176 268)" />
              <path d="M170 276 a8 8 0 1 0 12 0" fill="none" stroke={LINK} strokeWidth="4" strokeLinecap="round" />
            </g>
          </g>

          {/* head: big and cute */}
          <g className="cert-head">
            {/* horns */}
            <path d="M94 62 C84 44 80 28 90 10 C98 26 108 40 112 56 Z" fill={HORN} />
            <path d="M90 10 C98 26 108 40 112 56 L104 56 C98 40 94 26 90 10 Z" fill={HORN_DARK} opacity=".6" />
            <path d="M156 60 C170 44 180 30 178 12 C166 24 152 38 144 54 Z" fill={HORN} />
            <path d="M178 12 C166 24 152 38 144 54 L152 56 C160 42 170 26 178 12 Z" fill={HORN_DARK} opacity=".6" />
            {/* ears */}
            <path d="M70 96 L48 82 L58 104 L66 112 Z" fill={FUR_DARK} />
            <path d="M178 96 L200 82 L190 104 L182 112 Z" fill={FUR} />
            <path d="M62 94 L54 90 L58 100 Z" fill="#FF8A7A" />
            {/* head shape with fur cheeks */}
            <path
              d="M128 44 C170 44 188 70 188 96 L196 106 L186 108 L192 122 L178 118 C170 138 150 148 128 148 C106 148 86 138 78 118 L64 122 L70 108 L60 106 L68 96 C68 70 86 44 128 44 Z"
              fill={FUR}
            />
            {/* hair tuft */}
            <path d="M112 48 L118 30 L124 46 L132 26 L138 48 L148 34 L148 52 C136 44 122 44 112 48 Z" fill={FUR_DARK} />
            {/* muzzle */}
            <ellipse cx="140" cy="116" rx="34" ry="24" fill={CREAM} />
            {/* eyes */}
            <g className="cert-eye" style={{ transformOrigin: '110px 92px' }}>
              <ellipse cx="110" cy="92" rx="15" ry="17" fill="#fff" />
              <circle cx="115" cy="94" r="8" fill={NAVY} />
              <circle cx="118" cy="90" r="3" fill="#fff" />
            </g>
            <g className="cert-eye" style={{ transformOrigin: '152px 92px' }}>
              <ellipse cx="152" cy="92" rx="15" ry="17" fill="#fff" />
              <circle cx="157" cy="94" r="8" fill={NAVY} />
              <circle cx="160" cy="90" r="3" fill="#fff" />
            </g>
            {/* mischievous brows */}
            <path d="M96 74 Q110 64 126 72" fill="none" stroke={FUR_DARK} strokeWidth="6" strokeLinecap="round" />
            <path d="M140 68 Q154 60 168 68" fill="none" stroke={FUR_DARK} strokeWidth="6" strokeLinecap="round" />
            {/* cheeks */}
            <circle cx="92" cy="116" r="8" fill="#FF8A7A" opacity=".75" />
            <circle cx="176" cy="116" r="8" fill="#FF8A7A" opacity=".75" />
            {/* nose */}
            <ellipse cx="146" cy="108" rx="9" ry="6" fill={NAVY} />
            <ellipse cx="143" cy="106" rx="3" ry="1.8" fill="#fff" opacity=".7" />
            {/* grin with fangs and a tongue */}
            <path d="M112 122 C126 142 158 142 172 122 C158 128 126 128 112 122 Z" fill={NAVY} />
            <path d="M126 130 L132 138 L138 130 Z" fill="#fff" />
            <path d="M148 130 L154 138 L160 130 Z" fill="#fff" />
            <path d="M138 134 C142 144 154 144 156 134 Z" fill="#FF7A9A" />
            {/* wide open mouth for the fire breath (hidden unless .is-breathing) */}
            <g className="cert-mouth-open">
              <ellipse cx="146" cy="130" rx="24" ry="16" fill="#0B1D3A" />
              <ellipse cx="149" cy="134" rx="15" ry="9" fill="#FF7A1A" />
              <ellipse cx="151" cy="135" rx="8" ry="4.5" fill="#FFE27A" />
              <path d="M128 120 L133 128 L138 120 Z M156 120 L161 128 L166 120 Z" fill="#fff" />
            </g>
            {/* where the flames come out (read by the controller; follows the head pose and the flip) */}
            <circle className="cert-mouth-pt" cx="168" cy="131" r="1.5" />
          </g>
        </g>
      </g>
    </svg>
  );
}
