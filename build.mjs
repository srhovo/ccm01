// Keep the two audiences separate. The reader never ships the ledger or editor.
import { readFileSync, writeFileSync } from 'node:fs';
import { Script } from 'node:vm';
const url = path => new URL(path, import.meta.url);
const read = path => readFileSync(url(path), 'utf8');
const src = name => read('./src/' + name);
const inline = (name,mime) => 'data:' + mime + ';base64,' + readFileSync(url('assets/' + name)).toString('base64');
const iconPaths = JSON.parse(src('icons.json'));
const symbols = Object.entries(iconPaths).map(([name, path]) =>
    `<symbol id="i-${name}" viewBox="0 0 24 24"><path d="${path}"/></symbol>`
).join('\n');

const shared = ['ui','network','snow','appearance','journal','souvenir'];
const entry = ['storage','data','manager','receipt','scenery','poster', ...shared,
    'live-receipt','receipt-art','receipt-designs','sharing','studio','directory','schemes',
    'matching','order-reader','batch','settlement','order-panel','workbench','orders','backup',
    'dispatch','accounts','cloud-store','cloud-owner','desk','app'];
const base = ['base','workspace','dialogs','responsive'];
const art = Object.fromEntries(['peach','bell','sky'].map(id=>[id,inline(id+'.webp','image/webp')]));
function render(out, template, modules, css, parts) {
    const script = ["'use strict';", 'const themeArt = '+JSON.stringify(art)+';',
        ...modules.map(name => '// ' + name + '.js\n' + src(name + '.js'))].join('\n');
    new Script(script,{filename:out});
    for(const [,path] of src(template).matchAll(/<link [^>]*href="(assets\/[\w.-]+)"/g)){
        if(!readFileSync(url(path)).length)throw new Error('Missing launcher icon '+path);
    }
    const styles = [...css,'names','appearance','journal','souvenir','snow'].map(name => src(name + '.css')).join('\n')
        .replaceAll('@ROUNDFONT@', inline('round.woff2','font/woff2'));
    const blocks = { styles, symbols, script, shared:src('shared.html'), ...parts };
    const html = src(template).replace(/{{(\w+)}}/g, (_, key) => {
        if (!Object.hasOwn(blocks, key)) throw new Error('Unknown include ' + key);
        return blocks[key];
    }).replace(/\[icon:([\w-]+)\]/g, (_, name) => {
        if (!iconPaths[name]) throw new Error('Unknown icon ' + name);
        return `<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>`;
    });
    if (process.argv.includes('--check')) {
        if (read(out) !== html) throw new Error('Run node build.mjs to refresh '+out);
    } else writeFileSync(url(out), html);
}
if (!process.argv.includes('--reader')) render('index.html', 'page.html', entry, [...base,'workbench','studio','desk'], {
    studio:src('studio.html'), dialogs:src('dialogs.html')+src('workbench.html')+src('desk.html')
});
render('boss.html','boss.html',[...shared,'access','cloud-reader','reader'],[...base,'reader'],{});
