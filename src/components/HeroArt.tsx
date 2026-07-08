// Flat pop-art hero in the style of the illustrated prints on throttlehaus.ca:
// bold flat shapes, saturated complementary colors, big sun, silhouette skyline
// and a delivery rider. Pure SVG so it ships with the bundle (no image hosting).
export default function HeroArt() {
  return (
    <svg className="hero-art" viewBox="0 0 1600 560" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      {/* sky bands */}
      <rect x="0" y="0" width="1600" height="560" fill="#2f6bff" />
      <path d="M0 180 Q 400 120 800 180 T 1600 160 V560 H0 Z" fill="#4f8bff" />
      <path d="M0 300 Q 400 240 800 300 T 1600 280 V560 H0 Z" fill="#ff7a29" />
      <path d="M0 400 Q 400 350 800 400 T 1600 390 V560 H0 Z" fill="#ff4fa3" />
      {/* sun */}
      <circle cx="1180" cy="220" r="130" fill="#e3e0ac" />
      <circle cx="1180" cy="220" r="96" fill="#f7f2eb" opacity="0.65" />
      {/* clouds */}
      <g fill="#f7f2eb" opacity="0.9">
        <ellipse cx="420" cy="120" rx="90" ry="26" />
        <ellipse cx="500" cy="100" rx="60" ry="20" />
        <ellipse cx="1420" cy="90" rx="80" ry="22" />
      </g>
      {/* skyline silhouette */}
      <g fill="#181614">
        <rect x="0" y="330" width="90" height="230" />
        <rect x="100" y="290" width="70" height="270" />
        <rect x="180" y="350" width="110" height="210" />
        <rect x="300" y="300" width="60" height="260" />
        <rect x="370" y="360" width="90" height="200" />
        <rect x="470" y="320" width="70" height="240" />
        <rect x="1250" y="340" width="90" height="220" />
        <rect x="1350" y="300" width="70" height="260" />
        <rect x="1430" y="360" width="100" height="200" />
        <rect x="1540" y="320" width="60" height="240" />
        {/* windows */}
        <g fill="#e3e0ac" opacity="0.8">
          <rect x="115" y="310" width="12" height="12" /><rect x="140" y="310" width="12" height="12" />
          <rect x="115" y="340" width="12" height="12" /><rect x="140" y="340" width="12" height="12" />
          <rect x="315" y="320" width="10" height="10" /><rect x="335" y="320" width="10" height="10" />
          <rect x="1365" y="320" width="12" height="12" /><rect x="1390" y="320" width="12" height="12" />
        </g>
      </g>
      {/* road */}
      <rect x="0" y="470" width="1600" height="90" fill="#181614" />
      <g fill="#f7f2eb">
        <rect x="60" y="510" width="90" height="8" rx="4" />
        <rect x="240" y="510" width="90" height="8" rx="4" />
        <rect x="420" y="510" width="90" height="8" rx="4" />
        <rect x="600" y="510" width="90" height="8" rx="4" />
        <rect x="780" y="510" width="90" height="8" rx="4" />
        <rect x="960" y="510" width="90" height="8" rx="4" />
        <rect x="1140" y="510" width="90" height="8" rx="4" />
        <rect x="1320" y="510" width="90" height="8" rx="4" />
        <rect x="1500" y="510" width="90" height="8" rx="4" />
      </g>
      {/* delivery rider silhouette */}
      <g transform="translate(880 380)">
        <g fill="#181614">
          {/* wheels */}
          <circle cx="30" cy="86" r="26" />
          <circle cx="150" cy="86" r="26" />
          {/* body */}
          <path d="M18 62 Q 50 40 92 56 L 128 62 Q 150 66 152 84 L 118 84 Q 96 60 70 66 L 44 84 Z" />
          {/* rider */}
          <path d="M84 54 Q 88 30 106 26 L 118 28 Q 132 34 130 50 L 122 62 L 96 60 Z" />
          <circle cx="118" cy="16" r="12" />
          {/* delivery box */}
          <rect x="52" y="22" width="34" height="30" rx="4" />
        </g>
        <rect x="57" y="27" width="24" height="20" rx="2" fill="#ff7a29" />
      </g>
      {/* small car silhouette left */}
      <g transform="translate(300 424)" fill="#181614">
        <path d="M0 30 Q 4 12 26 10 L 46 8 Q 62 -4 84 -2 L 112 2 Q 130 4 136 18 L 140 30 Q 142 40 130 40 L 10 40 Q 0 40 0 30 Z" />
        <circle cx="34" cy="40" r="13" />
        <circle cx="106" cy="40" r="13" />
        <rect x="56" y="2" width="24" height="12" rx="3" fill="#4f8bff" />
      </g>
    </svg>
  );
}
