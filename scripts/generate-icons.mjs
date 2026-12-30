// Generates the app icon in each theme's colours: public/icons/<theme>.svg (favicon),
// <theme>-180.png (iOS home screen) and <theme>-512.png. Run with `npm run icons`
// after changing a theme's palette in src/index.css.
import { mkdirSync, writeFileSync } from "node:fs";
import { Resvg } from "@resvg/resvg-js";

/** Tile background, then the gradient across the "F" from its top-left to the full stop. */
const THEMES = {
  light: { bg: "#f6f6f3", from: "#5e4ceb", to: "#058d62" },
  dark: { bg: "#0b0b0f", from: "#a49aff", to: "#46d8a0" },
  liquid: { bg: "#06070d", from: "#a78bfa", to: "#50e8c4" },
  ocean: { bg: "#061420", from: "#38d6e6", to: "#4ae2a0" },
  forest: { bg: "#07140f", from: "#9cf5cf", to: "#34d38c" },
  plum: { bg: "#140a1c", from: "#f472b6", to: "#5eeabe" },
  espresso: { bg: "#16100c", from: "#f5b442", to: "#86dc96" },
};

// PNGs are full-bleed squares (iOS and Android apply their own corner mask); the favicon is rounded.
const svg = ({ bg, from, to }, radius = 0) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="g" gradientUnits="userSpaceOnUse" x1="128" y1="128" x2="400" y2="400">
      <stop offset="0" stop-color="${from}"/>
      <stop offset="1" stop-color="${to}"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="${radius}" fill="${bg}"/>
  <g fill="none" stroke="url(#g)" stroke-width="56" stroke-linecap="round" stroke-linejoin="round">
    <path d="M184 384 V152 H336"/>
    <path d="M184 264 H296"/>
  </g>
  <circle cx="348" cy="372" r="30" fill="${to}"/>
</svg>
`;

const out = new URL("../public/icons/", import.meta.url);
mkdirSync(out, { recursive: true });
for (const [name, colours] of Object.entries(THEMES)) {
  const source = svg(colours);
  writeFileSync(new URL(`${name}.svg`, out), svg(colours, 112));
  for (const size of [180, 512]) {
    const png = new Resvg(source, { fitTo: { mode: "width", value: size } }).render().asPng();
    writeFileSync(new URL(`${name}-${size}.png`, out), png);
  }
}
console.log(`Wrote icons for ${Object.keys(THEMES).length} themes to public/icons/`);
