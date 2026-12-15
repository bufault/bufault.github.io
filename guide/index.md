---
title: 笔记总览
---
<script setup>
import data from './generated/data.json'
</script>

<div class="moon" style="--moon-art:url(/images/hutao-m3m98y.png)"><div>BUFAULT　/　学习手册</div><h1>笔记总览</h1><span>慢慢来，比较快。</span></div>

<div class="shelves">
<a v-for="(g,i) in data.groups" :key="g" :href="'#group-'+i"><small>0{{ i+1 }}</small><b>{{g}}</b>{{data.items.filter(n=>n.type===g).length}} 篇</a>
</div>

<div v-if="!data.items.length" class="opening">第一篇笔记从一个问题开始。<br><a href="https://bufault.github.io/write/" target="_self">写笔记 ↗</a>　<a href="./writing.html">查看写作指南 →</a></div>

## 知识点笔记 {#group-0}

<p v-if="!data.items.some(n=>n.type===data.groups[0])">记录概念、代码示例和自己的理解。</p>
<div v-else><a class="entry" v-for="n in data.items.filter(n=>n.type===data.groups[0])" :key="n.link" :href="'/docs'+n.link+'.html'"><span>{{n.topic}}</span>{{n.text}}</a></div>

## 错题记录 {#group-1}

<p v-if="!data.items.some(n=>n.type===data.groups[1])">留下出错的输入、原因和修正后的结果。</p>
<div v-else><a class="entry" v-for="n in data.items.filter(n=>n.type===data.groups[1])" :key="n.link" :href="'/docs'+n.link+'.html'"><span>{{n.topic}}</span>{{n.text}}</a></div>

## 阶段总结 {#group-2}

<p v-if="!data.items.some(n=>n.type===data.groups[2])">回顾能独立完成的练习，选出下一步要解决的问题。</p>
<div v-else><a class="entry" v-for="n in data.items.filter(n=>n.type===data.groups[2])" :key="n.link" :href="'/docs'+n.link+'.html'"><span>{{n.topic}}</span>{{n.text}}</a></div>

