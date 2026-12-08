<template>
  <div class="hero-card" aria-hidden="true">
    <div class="hero-card-bar"><i /><i /><i /></div>
    <pre><code><span class="c">// main.lask</span>
npm = <span class="s">#node:24.21.0-alpine3.24</span>{
  egress: [<span class="s">"registry.npmjs.org:443"</span>] }

<span class="c">// Off the host, no secret, npm only.</span>
<span class="f">within</span> { runs: [<span class="s">"container"</span>],
  secrets: false,
  outbound: [<span class="s">"registry.npmjs.org:443"</span>] }

<span class="f">test</span>() = <span class="s">$[npm]</span> npm ci &amp;&amp; npm test

<span class="p">$</span> lask check
<span class="p">$</span> lask run test</code></pre>
  </div>
</template>
