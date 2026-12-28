import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 3000,
    proxy: {
      '/api': {
        target: process.env.VITE_BACKEND_URL || 'http://127.0.0.1:5001',
        changeOrigin: true,
        secure: false,
      },
    },
  },
  preview: {
    port: 4173,
    proxy: {
      '/api': {
        target: process.env.VITE_BACKEND_URL || 'http://127.0.0.1:5001',
        changeOrigin: true,
        secure: false,
      },
    },
  },
  build: {
    target: 'esnext',
    minify: 'oxc',
    cssCodeSplit: true,
    chunkSizeWarningLimit: 1000,
    rolldownOptions: {
      output: {
        manualChunks(id) {
          const normId = id.replace(/\\/g, '/');
          if (normId.includes('/node_modules/')) {
            if (normId.includes('/node_modules/recharts/')) {
              return 'vendor-recharts';
            }
            if (normId.includes('/node_modules/lucide-react/')) {
              return 'vendor-lucide';
            }
            if (normId.includes('/node_modules/firebase/')) {
              return 'vendor-firebase';
            }
            if (normId.includes('/node_modules/leaflet/')) {
              return 'vendor-leaflet';
            }
            if (normId.includes('/node_modules/framer-motion/')) {
              return 'vendor-motion';
            }
            if (
              normId.includes('/node_modules/socket.io-client/') ||
              normId.includes('/node_modules/engine.io-client/') ||
              normId.includes('/node_modules/socket.io-parser/') ||
              normId.includes('/node_modules/engine.io-parser/')
            ) {
              return 'vendor-socket';
            }
            return 'vendor';
          }
        }
      }
    }
  }
})
