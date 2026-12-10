import { Icon } from './art'
import { badge, Button } from './ui'
import type { Project } from './studio'

const contextGroups = [
  { question:'Where are you creating?', choices:['Canva','Google Slides','PowerPoint','Figma','Adobe (Illustrator / InDesign)','Procreate','Other'] },
  { question:'What is this project for?', choices:['Personal / school project',"A brand, client or anything I'll sell or promote"] },
  { question:'Where will this be shown?', optional:true, choices:['My own device',"Someone else's computer",'Printed'] },
] as const

export function CreativeContext({prefs,change}:{prefs:Project['prefs'];change:(question:string,value:string)=>void}) {
  return <div className="grid gap-4">{contextGroups.map(group=><fieldset key={group.question} className="min-w-0">
    <legend className="mb-2 text-sm font-bold">{group.question}{'optional' in group&&<span className="ml-1 font-normal text-muted">(optional)</span>}</legend>
    <div className="flex flex-wrap gap-1.5">{group.choices.map(choice=>{
      const selected=prefs[group.question]===choice
      return <button key={choice} type="button" aria-pressed={selected} onClick={()=>change(group.question,selected?'':choice)} className={`inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-left text-sm leading-snug font-semibold transition-colors ${selected?'border-violet bg-soft text-violet':'border-line bg-bg text-ink hover:bg-soft'}`}>
        {selected&&<span className="shrink-0"><Icon name="check" size={15}/></span>}{choice}
      </button>
    })}</div>
  </fieldset>)}</div>
}

type Font = {name:string; family:'serif'|'sans-serif'}
const serif=(name:string):Font=>({name,family:'serif'})
const sans=(name:string):Font=>({name,family:'sans-serif'})
export type Pairing = {id:string; fonts:[Font,Font]; feeling:string; tags:string[]}
const pairings:Pairing[] = [
  {id:'fraunces',fonts:[serif('Fraunces'),sans('Manrope')],feeling:'Warm and crafted, with clear everyday type underneath.',tags:['warm','food','organic','heritage']},
  {id:'dm-serif',fonts:[serif('DM Serif Display'),sans('Source Sans 3')],feeling:'A confident editorial voice that still feels welcoming.',tags:['warm','food','heritage','editorial']},
  {id:'nunito',fonts:[sans('Nunito Sans'),sans('Nunito Sans')],feeling:'Soft, approachable and cohesive; use bold for headings and regular for body.',tags:['warm','food','playful']},
  {id:'space-grotesk',fonts:[sans('Space Grotesk'),sans('Inter')],feeling:'Precise and contemporary, with an energetic headline and quiet body text.',tags:['modern','playful','minimal']},
  {id:'playfair',fonts:[serif('Playfair Display'),sans('Source Sans 3')],feeling:'Polished and expressive without making longer text feel formal.',tags:['heritage','editorial']},
  {id:'manrope',fonts:[sans('Manrope'),sans('Manrope')],feeling:'Clean and grounded; use contrasting weights to set the hierarchy.',tags:['organic','minimal','modern']},
  {id:'quicksand',fonts:[sans('Quicksand'),sans('Inter')],feeling:'Rounded and upbeat up top, with a crisp, readable body.',tags:['playful','modern']},
]
const directionTags:Record<string,string[]> = {
  'Organic Minimalism':['organic','minimal'],
  'Playful Sustainability':['playful'],
  'Modern Heritage':['heritage','editorial'],
}
const signals:Record<string,RegExp> = {
  warm:/\b(warm|welcoming|cozy|cosy|homely|friendly|nostalgic)\b/i,
  food:/\b(food|restaurant|bakery|cafe|coffee|chocolate|beverage|menu|culinary|hospitality)\b/i,
  organic:/\b(organic|natural|earthy|environmentally|sustainable|sustainability|botanical)\b/i,
  minimal:/\b(minimal|minimalist|clean|simple|restrained)\b/i,
  playful:/\b(playful|bright|fun|bold|youthful|colourful|colorful)\b/i,
  modern:/\b(modern|contemporary|technical|tech|digital|futuristic)\b/i,
  heritage:/\b(heritage|traditional|vintage|classic|artisan|craft)\b/i,
  editorial:/\b(editorial|magazine|elegant|luxury|premium)\b/i,
}
export const typographyPairing=(id:string)=>pairings.find(pair=>pair.id===id)
const pairingName=(pair:Pairing)=>[...new Set(pair.fonts.map(font=>font.name))].join(' + ')
const fontStyle=(font:Font)=>({fontFamily:`"${font.name}", ${font.family}`})

function recommendations(project:Project,savedDirections:string[]) {
  const brief=project.nodes.find(item=>item.type==='Brief')?.text||project.original.text
  const cues=[brief,project.title,project.prefs['Preferred style'],project.prefs['Mood or tone'],project.prefs['Creative objective']].join(' ')
  const briefTags=Object.entries(signals).filter(([,test])=>test.test(cues)).map(([tag])=>tag)
  const matchedDirections=savedDirections.flatMap(title=>directionTags[title]||[])
  const score=(pair:Pairing)=>briefTags.filter(tag=>pair.tags.includes(tag)).length*2+(matchedDirections.some(tag=>pair.tags.includes(tag))?3:0)
  return [...pairings].sort((a,b)=>score(b)-score(a)).slice(0,3)
}

function TypeTips({prefs}:{prefs:Project['prefs']}) {
  const tool=prefs[contextGroups[0].question]
  const display=prefs[contextGroups[2].question]
  const tips:Record<string,string>={
    Canva:'Custom font uploads require Canva Pro, Education or Business. Without an eligible plan, search Canva’s library for Playfair Display (serif), Quicksand (rounded) or Open Sans (body).',
    'Google Slides':'Open the font menu, choose More fonts and search the built-in Google Fonts list for the family name.',
    PowerPoint:'Download the font file, install it on your computer, then reopen PowerPoint and select it from the font menu.',
    Figma:'Download and install the font file. In Figma in a browser, you may also need Figma’s local font installer.',
    'Adobe (Illustrator / InDesign)':'Download and install the font file, then choose the family in Illustrator or InDesign’s Character panel.',
    Procreate:'Download and unzip the font file, then use Import Font in Procreate’s text editor to install the .ttf or .otf file.',
    Other:'Download the font file and follow your app’s instructions for installing or importing it.',
  }
  return <div className="space-y-2 rounded-xl bg-soft p-3 text-sm text-ink">
    <p className="font-extrabold">How to add this font</p>
    <p>{tips[tool]||'Choose your tool in Your Creative DNA to see how to add the font.'}</p>
    {display==="Someone else's computer"&&<p><strong>Sharing tip:</strong> Choose a backup font, embed your fonts if the app and licence allow it, or export a PDF to preserve the layout.</p>}
    {display==='Printed'&&<p><strong>Print tip:</strong> Export a PDF with fonts embedded if allowed, and check a proof before printing.</p>}
  </div>
}

type PairAction = 'preview'|'save'|'dismiss'|'restore'|'unsave'
export function TypographyExploration({project,savedDirections,onAction}:{project:Project;savedDirections:string[];onAction:(pair:Pairing,action:PairAction)=>void}) {
  const saved=pairings.filter(pair=>project.decisions[`type:saved:${pair.id}`]==='yes')
  const current=recommendations(project,savedDirections)
  const dismissed=pairings.filter(pair=>project.decisions[`type:dismissed:${pair.id}`]==='yes')
  const visible=current.filter(pair=>!dismissed.includes(pair))
  const brand=project.prefs[contextGroups[1].question]===contextGroups[1].choices[1]
  return <div className="space-y-3 pb-2 text-sm">
    <p className="font-semibold text-ink">{savedDirections.length?`Based on your brief and ${savedDirections.join(' / ')}.`:'Based on your brief. Save a creative direction to tune these options.'}</p>
    <div className="border-b border-line pb-2"><p className="font-extrabold text-violet">Google Fonts</p><p className="text-muted">Free for personal and commercial use</p></div>
    {visible.map(pair=><section key={pair.id} aria-label={pairingName(pair)} className="space-y-2 rounded-xl border border-line bg-card p-2.5">
      {[...new Map(pair.fonts.map(font=>[font.name,font])).values()].map(font=><div key={font.name} className="flex flex-wrap items-center gap-x-2">
        <a href={`https://fonts.google.com/specimen/${font.name.replaceAll(' ','+')}`} target="_blank" rel="noreferrer" title={`Download ${font.name} from Google Fonts`} aria-label={`${font.name} — download from Google Fonts (opens in a new tab)`} className="inline-flex min-h-11 items-center gap-1.5 text-lg font-semibold text-violet underline decoration-1 underline-offset-4" style={fontStyle(font)}>{font.name}<Icon name="download" size={14}/></a>
        <span className={badge}>Free for any use</span>
      </div>)}
      <p className="text-muted">{pair.feeling}</p>
      <div className="flex flex-wrap gap-1.5"><Button className="px-3 text-violet" onClick={()=>onAction(pair,'preview')}>Preview on canvas</Button><Button className="px-3 text-violet" disabled={saved.includes(pair)} onClick={()=>onAction(pair,'save')}>{saved.includes(pair)?'Saved to my options':'Save to my options'}</Button><button type="button" className="min-h-11 rounded-lg px-2 font-bold text-violet hover:bg-soft" onClick={()=>onAction(pair,'dismiss')}>Dismiss</button></div>
    </section>)}
    {!visible.length&&<p className="text-muted">You’ve dismissed these suggestions. Restore any option to see it again.</p>}
    {saved.length>0&&<details className="rounded-xl border border-line px-2.5" open><summary className="flex min-h-11 items-center gap-2 font-extrabold text-violet"><Icon name="chevron" size={16}/> My options ({saved.length})</summary>{saved.map(pair=><div key={pair.id} className="border-t border-line pt-2"><p className="font-bold">{pairingName(pair)}</p><div className="flex flex-wrap gap-x-3"><button type="button" className="min-h-11 font-semibold text-violet hover:underline" onClick={()=>onAction(pair,'preview')}>Preview on canvas</button><button type="button" className="min-h-11 font-semibold text-violet hover:underline" onClick={()=>onAction(pair,'unsave')}>Remove from options</button></div></div>)}</details>}
    {dismissed.length>0&&<details className="rounded-xl border border-line px-2.5"><summary className="flex min-h-11 items-center gap-2 font-bold text-violet"><Icon name="chevron" size={16}/> Dismissed ({dismissed.length})</summary>{dismissed.map(pair=><button type="button" key={pair.id} className="block min-h-11 text-left font-semibold text-violet hover:underline" onClick={()=>onAction(pair,'restore')}>Restore {pairingName(pair)}</button>)}</details>}
    <TypeTips prefs={project.prefs}/>
    <details className="rounded-xl border border-line px-2.5"><summary className="flex min-h-11 items-center gap-2 font-bold text-violet"><Icon name="chevron" size={16}/> More expressive fonts</summary><p className="text-muted">{brand?"Check this font's licence before using it for a brand.":'DaFont includes personal-use-only fonts. Check each font’s licence before downloading.'}</p><a href="https://www.dafont.com/" target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center font-bold text-violet underline">Browse DaFont <span className="sr-only">(opens in a new tab)</span></a></details>
    <p className="font-extrabold text-violet">{brand?'Which feeling fits your brand best?':'Which feeling fits your project best?'}</p>
  </div>
}

export function TypographySpecimen({pair,title}:{pair:Pairing;title:string}) {
  const [heading,body]=pair.fonts
  return <figure className="space-y-2 rounded-xl bg-soft p-3 text-ink">
    <figcaption className="text-sm font-semibold text-violet">{pairingName(pair)} · Preview only</figcaption>
    <p className="text-2xl leading-tight font-bold break-words" style={fontStyle(heading)}>{title}</p>
    <p className="text-base leading-snug" style={fontStyle(body)}>A small detail can set the tone for the whole idea.</p>
  </figure>
}
