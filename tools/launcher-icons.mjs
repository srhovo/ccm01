// Build-time PNG renditions of the two original mascots for Home Screen icons.
// The WebP files stay embedded in the app. Only the launcher needs these PNGs.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const folder=fileURLToPath(new URL('../assets/',import.meta.url));
for(const [role,mascot,bg] of [['desk','peach','#ffede2'],['reader','sky','#e4f5ff']]){
    for(const [suffix,size] of [['touch',180],['icon',192],['large',512]]){
        const side=Math.round(size*.84);
        execFileSync('magick',[
            mascot+'.webp','-resize',side+'x'+side,'-background',bg,'-gravity','center',
            '-extent',size+'x'+size,'-alpha','remove','-alpha','off','-strip',
            'PNG24:'+role+'-'+suffix+'.png'
        ],{cwd:folder});
    }
}
