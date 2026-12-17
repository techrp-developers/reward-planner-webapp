import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import tailwindcss from '@tailwindcss/vite'

// CRM backend the dev server proxies /api/crm and /v1 to. Default: the local backend. Set
// CRM_PROXY_TARGET (not VITE_, so it never reaches the browser bundle) in .env.development.local,
// e.g. CRM_PROXY_TARGET=https://rewardplanners.com to use the live API. Restart `npm run dev` after.
const LOCAL_CRM = 'http://localhost:5000'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const crmTarget = (loadEnv(mode, process.cwd(), '').CRM_PROXY_TARGET || LOCAL_CRM).replace(/\/+$/, '')
  const crmIsLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(crmTarget)
  const crmProxy = {
    target: crmTarget,
    changeOrigin: true,
    secure: !crmIsLocal,
    // Cookies set by a remote host (e.g. the refresh cookie) must stay on localhost to be sent back.
    cookieDomainRewrite: crmIsLocal ? undefined : '',
    configure: (proxy: any) => {
      proxy.on('error', (_err: unknown, _req: unknown, res: any) => {
        if (!res.headersSent && typeof res.writeHead === 'function') {
          res.writeHead(503, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ error: `Backend server not reachable at ${crmTarget}` }))
        }
      })
    },
  }
  if (!crmIsLocal) console.log(`[vite] CRM API proxied to ${crmTarget}`)

  return {
    base: '/employee-login/',
    plugins: [react(), tailwindcss()],
    server: {
      open: true,
      watch: { ignored: ['**/.*-validation/**'] },
      port: 5173,
      strictPort: false,
      proxy: {
        // The live server serves these routes only under /api/crm (the local backend also at /v1).
        '/v1': crmIsLocal ? crmProxy : { ...crmProxy, rewrite: (path: string) => `/api/crm${path}` },
        '/api/policyplanner': {
          target: 'https://policyplanner.com',
          changeOrigin: true,
          secure: true,
          rewrite: (path) => path.replace(/^\/api\/policyplanner/, ''),
          configure: (proxy) => {
            // This is a server-to-server request to the public insurer API.
            proxy.on('proxyReq', (request) => request.removeHeader('origin'));
          },
        },
        '/api/crm': crmProxy,
        '/api/busbooking': {
          target: 'https://rewardplanners.com/api/crm',
          changeOrigin: true,
          secure: true,
        },
      },
    },
  }
})
