import {build} from 'esbuild'
import {cpSync,readFileSync as read,writeFileSync as write,copyFileSync as copy} from 'node:fs'
const dst='app/src/main/assets/'
cpSync('src/modes',dst+'modes',{recursive:true})
for(const f of ['index.html','garden.svg']) copy('src/'+f,dst+f)
write(dst+'main.css',['main','v2','reader'].map(f=>read('src/'+f+'.css','utf8')).join('\n'))
const lib='node_modules/lucide-static/',font='node_modules/@fontsource-variable/nunito-sans/'
const ids=`house book-open notebook-tabs library-big camera scan-line gallery-horizontal-end image images sparkles settings-2 settings flame calendar-days plus minus check x chevron-down chevron-right chevron-left arrow-right arrow-up refresh-cw rotate-cw rotate-ccw search volume-2 folder-open clipboard-paste cloud-download download upload file-text file-up list-filter list-ordered shuffle play trophy circle-check circle-x circle-help circle-alert circle-plus target clock history pencil trash-2 badge-check bookmark bookmark-check list-restart message-circle key-round send lightbulb shield-check lock-keyhole book-open-check repeat-2 copy chart-no-axes-column star info list-checks eye eye-off eraser sliders-horizontal check-check brain-circuit pen-line wand-sparkles book-marked expand`.split(/\s+/)
const icons={}
ids.push(...'pause palette bookmark-plus panel-top type grip-horizontal headphones book-open-text book-a circle-user-round languages timer switch-camera external-link arrow-left-right'.split(' '))
for(const k of ids)icons[k]=read(lib+'icons/'+k+'.svg','utf8').split(/<svg[^>]*>/)[1].split('</svg>')[0].trim()
copy(font+'files/nunito-sans-latin-wght-normal.woff2',dst+'font.woff2')
write(dst+'CREDITS.txt',[lib,font].map(x=>read(x+'LICENSE','utf8')).join('\n\n'))
await build({entryPoints:['src/app.js'],bundle:true,format:'iife',outfile:dst+'app.js',target:'chrome74',define:{ICONS:JSON.stringify(icons)}})
