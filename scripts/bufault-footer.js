hexo.extend.injector.register('head_end','<link rel="stylesheet" href="/bufault-footer.css">')
hexo.extend.filter.register('after_render:html', html => html.replace(/<footer class="footer [^>]*>[\s\S]*?<\/footer>/, () => `
<footer class="footer night-note" id="night-note">
  <img src="/images/footer-hutao.jpg" alt="月下的胡桃与小幽灵" width="1170" height="659" loading="lazy">
  <p><span aria-hidden="true">✦</span> 嘻嘻，月亮出来喽~咱也出门吧。 <span aria-hidden="true">✦</span></p>
  <small>© ${new Date().getFullYear()} <a href="/">bufault</a> · Powered by <a href="https://hexo.io/">Hexo</a> &amp; <a href="https://github.com/EvanNotFound/hexo-theme-redefine">Redefine</a></small>
</footer>`))
