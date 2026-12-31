import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const toolsDir = process.env.BUILD_TOOLS_DIR || "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/8bb1f37f-05eb-47bf-a21b-0bcd163243f3/scratch/build-tools";
const require = createRequire(path.join(toolsDir, "package.json"));

const babel = require("@babel/core");
const presetReact = require("@babel/preset-react");
const postcss = require("postcss");
const tailwindcss = require("tailwindcss");

const srcPath = path.join(root, "src", "app.source.html");
const outPath = path.join(root, "index.html");
const html = fs.readFileSync(srcPath, "utf8");

// 1. Pre-compile Tailwind CSS for exact classes used in src/app.source.html
const twResult = await postcss([
  tailwindcss({
    content: [{ raw: html, extension: "html" }],
    theme: { extend: {} },
    plugins: []
  })
]).process("@tailwind base;\n@tailwind components;\n@tailwind utilities;", { from: undefined });

const twCss = twResult.css
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .replace(/\s+/g, " ")
  .replace(/\s*([{}:;,>~])\s*/g, "$1")
  .trim();

// 2. Pre-compile JSX <script type="text/babel"> into plain fast React.createElement JS
const babelMatch = html.match(/<script type="text\/babel">([\s\S]*?)<\/script>/);
if (!babelMatch) throw new Error("No <script type=\"text/babel\"> block found");

const compiled = babel.transformSync(babelMatch[1], {
  presets: [[presetReact, { runtime: "classic" }]],
  compact: true,
  comments: false,
  minified: true
});

if (!compiled || !compiled.code) throw new Error("Babel compilation failed");

// 3. Inline pinned React 18.3.1 so BOTH Cloud Run & Cloudflare Workers work in 1 single HTTP request (zero 302s, zero CDN lag)
const reactJs = fs.readFileSync(path.join(root, "vendor", "react.production.min.js"), "utf8").replace(/<\/script/gi, "<\\/script");
const reactDomJs = fs.readFileSync(path.join(root, "vendor", "react-dom.production.min.js"), "utf8").replace(/<\/script/gi, "<\\/script");

let out = html
  .replace(/  <link rel="preload" href="\/vendor\/react(?:-dom)?\.production\.min\.js" as="script" \/>\n/g, "")
  .replace(/<script src="\/vendor\/react\.production\.min\.js"><\/script>/, () => `<script>${reactJs}</script>`)
  .replace(/<script src="\/vendor\/react-dom\.production\.min\.js"><\/script>/, () => `<script>${reactDomJs}</script>`);

// 4. Inject pre-compiled Tailwind CSS right before </head> (after custom <style>, matching Tailwind CDN cascade order)
out = out.replace(
  "</head>",
  `  <style id="tw-precompiled">${twCss}</style>\n</head>`
);
out = out.replace(
  babelMatch[0],
  () => `<script>${compiled.code}</script>`
);

// Guard: verify no runtime babel, tailwind CDN, or unpkg remains
if (out.includes("babel/standalone") || out.includes("cdn.tailwindcss.com") || out.includes("unpkg.com") || out.includes("/vendor/react")) {
  throw new Error("Unexpected external runtime dependency left in output");
}

fs.writeFileSync(outPath, out, "utf8");
console.log(
  `Built index.html cleanly! source=${(Buffer.byteLength(html)/1024).toFixed(1)}KB | ` +
  `out=${(Buffer.byteLength(out)/1024).toFixed(1)}KB | ` +
  `tailwindCSS=${(Buffer.byteLength(twCss)/1024).toFixed(1)}KB | ` +
  `compiledJS=${(Buffer.byteLength(compiled.code)/1024).toFixed(1)}KB`
);
