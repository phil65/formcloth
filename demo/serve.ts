import page from './index.html'
const server = Bun.serve({ hostname: '127.0.0.1', port: 3000, routes: { '/': page }, development: true })
console.log(server.url.href)
