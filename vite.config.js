import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base: './' يسمح بتشغيل الحزمة النهائية (dist/) من أي مساري استضافةٍ ثابتةٍ
// (بما فيها Telegram Mini App عبر Cloudflare Pages) بلا تعديلٍ إضافيٍّ.
export default defineConfig({
  base: './',
  plugins: [react()]
});
