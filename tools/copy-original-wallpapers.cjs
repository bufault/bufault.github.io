'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { createReadStream, createWriteStream } = require('node:fs');
const { Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const base = 'https://github.com/bufault/bufault.github.io/releases/download/wallpaper-originals-20261216/';
const manifest = Object.freeze({
  'elaina.mp4': [30534664, '12ae5fb8c304615687d4c95c50ec1812837d76c556f26ff88d55a4ad5f10d9c2'],
  'rain.mp4': [4218815, '8283978c2d36603b3868a97935ceac49e8ce9fd9e598a9273b706335cd5e2891'],
  'orcharda.mp4': [86631402, '857f76a9568cee3f551b3e713d9f642537d0d84c6013102738d9a8ad7ec655ff'],
  'elaina.jpg': [138204, '5ef4faaf1b5eb22c951102c203a00f1815dd0a28a3fde8a88f33817a937ecb6d'],
  'rain.jpg': [136226, 'b2596e60c4f2d17505bab321a59d509a473e8decb40891d516a9ea6e378ec68d'],
  'orcharda.jpg': [220243, '371d9106ab880eab8f3bd8181726c54d0e0a99814527d339d2bdfe4c7d9e37ff']
});
async function stageOriginals(target, request = fetch) {
  await fs.mkdir(target, { recursive: true });
  const stage = await fs.mkdtemp(path.join(target, '.originals-'));
  const files = Object.entries(manifest);
  try {
    for (const [name, [size, digest]] of files) {
      const res = await request(base + name, { signal: AbortSignal.timeout(120_000) });
      if (!res.ok || !res.body) throw new Error('Original asset unavailable: ' + name + ' (' + res.status + ')');
      const part = path.join(stage, name);
      await pipeline(Readable.fromWeb(res.body), createWriteStream(part, { flags: 'wx' }));
      const hash = createHash('sha256');
      for await (const chunk of createReadStream(part)) hash.update(chunk);
      if ((await fs.stat(part)).size !== size || hash.digest('hex') !== digest) {
        throw new Error('Original asset failed integrity verification: ' + name);
      }
      console.log('Verified original bytes: ' + name + ' (' + size + ')');
    }
    for (const [name] of files) await fs.rename(path.join(stage, name), path.join(target, name));
  } finally {
    for (const [name] of files) await fs.unlink(path.join(stage, name)).catch(e => { if (e.code !== 'ENOENT') throw e; });
    await fs.rmdir(stage);
  }
}
module.exports = { stageOriginals, manifest };
if (require.main === module && process.env.GITHUB_ACTIONS === 'true') {
  stageOriginals(path.resolve(__dirname, '..', 'public', 'media', 'wallpapers')).catch(e => {
    console.error(e);
    process.exitCode = 1;
  });
}
