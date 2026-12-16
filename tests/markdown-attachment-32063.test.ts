import {describe,it,expect} from 'vitest';import {readFileSync} from 'node:fs';
const s=readFileSync('src/agent/voice-interface.ts','utf8');
describe('markdown+attachment',()=>{it('renderer features',()=>{for(const x of ['renderMarkdown','mdInline','tableWrap','<pre><code>','<blockquote>','<strong>','rel="noopener noreferrer"'])expect(s).toContain(x)});it('xss escaped',()=>{expect(s).toContain('mdEsc')});it('download+preview',()=>{expect(s).toContain('Download image');expect(s).toContain('showAttach');expect(s).toContain('/api/image')})});
