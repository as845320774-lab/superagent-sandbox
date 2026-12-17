import { createApp } from './app'

const port = Number(process.env.PORT || 4180)
const host = process.env.HOST || '127.0.0.1'
const app = createApp({ dataDir: process.env.DATA_DIR || 'data' })
app.listen(port, host, () => {
  const address = app.address()
  if (address && typeof address === 'object') console.log('猛鬼敲门 http://' + host + ':' + address.port)
})
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => app.close())
