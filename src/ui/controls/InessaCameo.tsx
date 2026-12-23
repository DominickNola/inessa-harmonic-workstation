import React from 'react';

interface InessaCameoProps {
  visible: boolean;
  quote: string;
}

/**
 * Hidden Easter Egg: Charming OLED-style vector cameo of Dr. Inessa Bazayev
 * peeking out briefly after long jamming sessions (or on secret triple-click of the INESSA logo).
 */
export const InessaCameo: React.FC<InessaCameoProps> = ({ visible, quote }) => {
  return (
    <div
      className={`inessa-cameo ${visible ? 'is-peeking' : ''}`}
      aria-hidden={!visible}
    >
      <div className="inessa-cameo-bubble">
        <span className="inessa-cameo-tag">DR. BAZAYEV</span>
        <span className="inessa-cameo-quote">{quote}</span>
      </div>

      {/* Crisp monochrome-cyan/emerald OLED vector chibi scholar portrait */}
      <svg viewBox="0 0 64 56" className="inessa-cameo-svg" aria-hidden="true">
        {/* Soft OLED halo behind portrait */}
        <circle cx="32" cy="34" r="21" fill="rgba(16, 185, 129, 0.14)" />

        {/* Stylish wavy shoulder-length scholar hair silhouette */}
        <path
          d="M15 44 C13 31 15 16 26 12 C34 9 46 12 49 23 C51 31 50 40 47 46 L42 46 C43 37 44 26 40 21 C34 19 25 20 22 25 C20 31 20 39 21 46 Z"
          fill="#0f2933"
          stroke="#34d399"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />

        {/* Shoulders / collar peeking over bezel */}
        <path
          d="M18 55 C20 46 25 43 32 43 C39 43 44 46 46 55"
          fill="#102330"
          stroke="#38bdf8"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <path d="M28 44 L32 49 L36 44" fill="none" stroke="#6ee7b7" strokeWidth="1.2" />

        {/* Face */}
        <ellipse
          cx="32"
          cy="29"
          rx="11"
          ry="12"
          fill="#122736"
          stroke="#6ee7b7"
          strokeWidth="1.5"
        />

        {/* Hair bangs framing forehead */}
        <path
          d="M21 24 C25 18 33 17 42 22 C37 21 31 21 26 24 Z"
          fill="#0f2933"
          stroke="#34d399"
          strokeWidth="1.2"
        />

        {/* Round professor glasses + glowing cyan lens glint */}
        <circle cx="27.2" cy="28.5" r="3.6" fill="rgba(56, 189, 248, 0.16)" stroke="#7dd3fc" strokeWidth="1.35" />
        <circle cx="36.8" cy="28.5" r="3.6" fill="rgba(56, 189, 248, 0.16)" stroke="#7dd3fc" strokeWidth="1.35" />
        <line x1="30.8" y1="28.5" x2="33.2" y2="28.5" stroke="#7dd3fc" strokeWidth="1.2" />

        {/* Friendly eyes + warm smile */}
        <circle cx="27.4" cy="28.6" r="1.15" fill="#e0f2fe" />
        <circle cx="37.0" cy="28.6" r="1.15" fill="#e0f2fe" />
        <path
          d="M28.5 34.2 Q32 37.2 35.5 34.2"
          fill="none"
          stroke="#6ee7b7"
          strokeWidth="1.4"
          strokeLinecap="round"
        />

        {/* Tiny conductor baton & floating treble sparkle */}
        <line x1="47" y1="45" x2="57" y2="27" stroke="#fbbf24" strokeWidth="1.5" strokeLinecap="round" />
        <circle cx="57.5" cy="26" r="1.8" fill="#fef08a" />
        <text x="51" y="18" fill="#34d399" fontSize="11" fontWeight="700" fontFamily="serif">
          ♪
        </text>
        <text x="8" y="18" fill="#38bdf8" fontSize="9" fontWeight="700" fontFamily="serif">
          ✦
        </text>
      </svg>
    </div>
  );
};
