// @ts-check
import { defineConfig } from 'astro/config';

// https://astro.build/config
export default defineConfig({
  site: 'https://learn.quintonjason.com',
  // Astro 7's default drops the space around some links ("github.comand create").
  compressHTML: true,
});
