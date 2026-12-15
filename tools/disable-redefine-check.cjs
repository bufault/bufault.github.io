'use strict'

// The Redefine theme checks its version against a third-party endpoint on every
// Hexo run. In environments where that endpoint is unreachable the socket can
// keep Node alive after generation has finished. Fail that optional check
// immediately so builds do not hang.
const https = require('node:https')
const { EventEmitter } = require('node:events')

if (!https.__bfRedefineCheckDisabled) {
  const originalGet = https.get
  https.get = function (url, ...args) {
    if (String(url).includes('redefine-version.ohevan.com')) {
      const request = new EventEmitter()
      request.setTimeout = () => request
      request.destroy = () => {}
      process.nextTick(() => {
        if (request.listenerCount('error') > 0) {
          request.emit('error', new Error('Redefine version check skipped during build'))
        }
      })
      return request
    }
    return originalGet.call(this, url, ...args)
  }
  https.__bfRedefineCheckDisabled = true
}
