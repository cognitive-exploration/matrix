import { defineConfig } from 'vite';

// GitHub Pages のサブパスでも動くよう相対パスで出力する
export default defineConfig({
  base: './',
  build: { target: 'es2022', cssMinify: true, assetsInlineLimit: 100_000 },
});
