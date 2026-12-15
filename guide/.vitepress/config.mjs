import {defineConfig} from 'vitepress'
import fs from 'node:fs'
const {sidebar}=JSON.parse(fs.readFileSync('guide/generated/data.json','utf8'))
export default defineConfig({
 base:'/docs/',lang:'zh-CN',title:'bufault · 学习手册',outDir:'../public/docs',
 srcExclude:['**/node_modules/**'],head:[['link',{rel:'icon',href:'/images/avatar.jpg'}]],
 themeConfig:{
 sidebar,nav:[{text:'博客首页',link:'https://bufault.github.io/',target:'_self'},{text:'写笔记',link:'https://bufault.github.io/write/',target:'_self'}],
 outline:{level:[2,4],label:'本页目录'},docFooter:{prev:'上一篇',next:'下一篇'},
 sidebarMenuLabel:'笔记目录',returnToTopLabel:'返回顶部',darkModeSwitchLabel:'外观',
 search:{provider:'local',options:{translations:{button:{buttonText:'搜索笔记',buttonAriaLabel:'搜索笔记'},modal:{noResultsText:'没有找到相关笔记',resetButtonTitle:'清空',footer:{selectText:'选择',navigateText:'切换',closeText:'关闭'}}}}}
 }
})
