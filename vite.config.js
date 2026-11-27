import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' porque o Electron abre o build via file://
export default defineConfig({
  plugins: [react()],
  base: './',
  // 127.0.0.1 fixo (com "localhost" o Node escuta só em ::1 e o wait-on não libera o Electron).
  // Porta 5174 pra não colidir com o FocoAprova Desktop (5173).
  server: { host: '127.0.0.1', port: 5174, strictPort: true },
  // duas páginas: a pílula (index.html) e a janela de Configurações
  build: {
    rollupOptions: {
      input: { main: 'index.html', configuracoes: 'configuracoes.html' },
    },
  },
});
