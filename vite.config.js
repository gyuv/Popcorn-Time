import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { readFileSync } from "fs";

const pkg = JSON.parse(
  readFileSync(new URL("./package.json", import.meta.url), "utf8"),
);

// Lets the "Font Size" setting scale text: every px font size in the stylesheets
// is multiplied by --text-scale (see applyFontSize).
const scalableText = {
  postcssPlugin: "scalable-text",
  Declaration: {
    "font-size": (decl) => {
      const px = /^(\d+(?:\.\d+)?px)$/.exec(decl.value);
      if (px) decl.value = `calc(${px[1]} * var(--text-scale, 1))`;
    },
  },
};

export default defineConfig(({ mode }) => {
  const isDist = process.env.ELECTRON_DIST === "1";
  return {
    plugins: [react()],
    base: "./",
    css: { postcss: { plugins: [scalableText] } },
    define: {
      __APP_VERSION__: JSON.stringify(pkg.version || "0.0.0"),
    },
    build: {
      target: "chrome64",
      cssTarget: "chrome64",
      minify: "terser",
      terserOptions: {
        ecma: 2018,
        compress: {
          drop_console: isDist,
          drop_debugger: isDist,
        },
      },
      rollupOptions: {
        output: {
          manualChunks: {
            react: ["react", "react-dom"],
            settings: ["./src/pages/SettingsPage"],
            movie: ["./src/pages/MoviePage"],
            tv: ["./src/pages/TVPage"],
            downloads: ["./src/pages/DownloadsPage"],
          },
        },
      },
    },
  };
});
