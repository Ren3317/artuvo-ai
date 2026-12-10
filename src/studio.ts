import type { AiConversationEntry, CreativeConsentState } from './ai/types'

export type Kind = 'music' | 'design'
export type Category = Kind | 'writing'
export type Asset = {id:string; name:string; type:string; category:Category; source:string; url?:string; isBrandKit?:boolean}
export type Draft = {task:number; text:string; link:string; files:Asset[]; prefs:Record<string,string>}
export type ImagePin = {id:string; number:number; xPct:number; yPct:number; note:string}
export type FixChecklistItem = {id:string; text:string; done:boolean}
export type BoardItem = {id:string; title:string; text:string; type:string; source:string; x:number; y:number; w:number; h:number; color?:string; colors?:string[]; palettes?:{title:string; colors:string[]}[]; asset?:Asset; activeColor?:string; typographyPreview?:string; pins?:ImagePin[]}
export type StorySection = {id:string; title:string; note:string; references:string[]}
export type AudioClip = {id:string; assetId:string; name:string; track:number; start:number; duration:number; trimStart:number; trimEnd:number; volume:number; fadeIn:number; fadeOut:number; speed:number; sourceDuration?:number; source:'Original upload'|'Your edit'|'User-edited clip'|'AI-suggested edit'}
export type PerformanceMarker = {id:string; time:number; label:string; source:'User'|'AI suggestion'}
export type RhymeSchemeOption = 'AABB' | 'ABAB' | 'ABCABC' | 'Sonnet'
export type PhaseCurvePoint = {id:string; section:string; intensity:number}
export type StoryboardToolState = {
  blockMapper?: string[]
  phaseCurve?: PhaseCurvePoint[]
  rhymeValidator?: {scheme:RhymeSchemeOption; lines:[string,string,string,string]}
  sensoryChecklist?: {checked:string[]; detail:string}
  hookHighlighter?: {lyrics:string; hook:string}
}
export type StoryboardCardKind =
  | 'hook-title'
  | 'lyrics'
  | 'voice-memo'
  | 'chords'
  | 'feeling'
  | 'reference'
  | 'sticky-note'
  | 'section-frame'
export type StoryboardFreeformCard = {
  id: string
  kind: StoryboardCardKind
  title: string
  text: string
  source?: string
  x: number
  y: number
  w?: number
  h?: number
  color?: string
  imageDataUrl?: string
  imageName?: string
  audioName?: string
  tags?: string[]
}
export type StoryboardArrowEdge = {
  id: string
  fromId: string
  toId: string
}
export type StoryboardCanvas = {
  id: string
  name: string
  freeformCards: StoryboardFreeformCard[]
  arrows: StoryboardArrowEdge[]
  cardPositions?: Record<string, { x: number; y: number }>
  toolState?: StoryboardToolState
  includeAutoTools?: boolean
}
export type MusicProjectData = {emotions:string[]; sections:StorySection[]; notes:string; clips:AudioClip[]; markers:PerformanceMarker[]; bpm:number; duration:number; bpmCustomized?:boolean; durationCustomized?:boolean; emotionsCustomized?:boolean; sectionsCustomized?:boolean; trackCount?:number; trackNames?:Record<number,string>; mutedTracks?:number[]; soloTrack?:number|null; soloTracks?:number[]; storyboardCardPositions?:Record<string,{x:number;y:number}>; storyboardCardNotes?:Record<string,string>; storyboardToolState?:StoryboardToolState; storyboardFreeformCards?:StoryboardFreeformCard[]; storyboardArrows?:StoryboardArrowEdge[]; storyboardCanvases?:StoryboardCanvas[]; activeStoryboardCanvasId?:string}
export type CanvasGroup = {id:string; name:string; nodeIds:string[]}
export type DesignCanvas = {id:string; name:string; nodes:BoardItem[]; edges:[string,string][]; groups:CanvasGroup[]; zoom:number; panX:number; panY:number; notes:string; decisions:Record<string,string>; myDirection?:string; fixChecklist?:FixChecklistItem[]}
export type Project = {id:string; title:string; kind:Kind; updated:number; original:Draft; prefs:Record<string,string>; nodes:BoardItem[]; edges:[string,string][]; messages:AiConversationEntry[]; decisions:Record<string,string>; history:string[]; music?:MusicProjectData; designCanvases?:DesignCanvas[]; activeCanvasId?:string; archived?:boolean; consent?:CreativeConsentState}
export const uid = () => crypto.randomUUID()
export function normalizeOwnershipSource(source?:string):string {
  if (source === 'User-edited concept') return 'Your work'
  if (source === 'User-edited clip') return 'Your edit'
  return source || 'Your work'
}
export const isBrandKitAsset = (asset:Asset):boolean => Boolean(asset.isBrandKit || asset.type==='Brand kit' || /brand[\s_-]?kit|style[\s_-]?guide|brand[\s_-]?guide/i.test(asset.name))
export function describeRoughPosition(xPct:number,yPct:number):string {
  const row=yPct<33.3?'top':yPct>66.6?'bottom':'middle'
  const col=xPct<33.3?'left':xPct>66.6?'right':'centre'
  if(row==='middle'&&col==='centre')return 'centre'
  return `${row}-${col}`
}
export const capital = (x:string) => x[0]?.toUpperCase()+x.slice(1)
export const defaultDraft = ():Draft => ({task:0,text:'',link:'',files:[],prefs:{}})
export const preferenceNames = ['Preferred style','Mood or tone','Creative objective','Intended audience','Elements to preserve','Elements to avoid']
export const assetTypes = ['Images','Audio','Documents','Sketches','Moodboards','Creative notes','Saved concepts']
export const accepts:Record<Kind,string> = {music:'.mp3,.wav,.m4a,.pdf,.txt,.docx',design:'.png,.jpg,.jpeg,.svg,.pdf,.docx,.txt'}
export const ext = (name:string) => name.split('.').pop()?.toUpperCase() || 'FILE'
const sessionFiles = new Map<string, File>()
const objectUrls = new Map<string, string>()

export function assetFrom(file:File, kind?:Category, persist = false):Asset {
  const suffix=ext(file.name)
  const type=['MP3','WAV','M4A'].includes(suffix)?'Audio':['PNG','JPG','JPEG','SVG'].includes(suffix)?'Images':'Documents'
  const asset:Asset = {id:uid(), name:file.name,type,category:kind || (type==='Audio'?'music':'design'),source:'Original upload'}
  sessionFiles.set(asset.id, file)
  const url = URL.createObjectURL(file)
  objectUrls.set(asset.id, url)
  asset.url = url
  if (persist) {
    void fileStore('put', asset.id, file)
  }
  return asset
}

async function fileStore(action:'get'|'put'|'delete', id:string, file?:File):Promise<File|boolean|undefined> {
  try {
    return await new Promise((resolve,reject)=>{
      const request=indexedDB.open('artuvo-local-files',1)
      request.onupgradeneeded=()=>request.result.createObjectStore('files')
      request.onerror=()=>reject(request.error)
      request.onsuccess=()=>{
        const db=request.result
        const tx=db.transaction('files',action==='get'?'readonly':'readwrite')
        const store = tx.objectStore('files')
        const query=action==='put'?store.put(file,id):action==='delete'?store.delete(id):store.get(id)
        tx.oncomplete=()=>{db.close();resolve(action==='get'?(query.result as File|undefined):true)}
        tx.onerror=()=>{db.close();reject(tx.error)}
      }
    })
  } catch {return action==='get'?undefined:false}
}
export async function getStoredFile(id:string):Promise<File|undefined> {
  const inSession = sessionFiles.get(id)
  if (inSession) return inSession
  return (await fileStore('get', id)) as File | undefined
}
export async function hasSessionFile(id:string):Promise<boolean> {
  return sessionFiles.has(id)
}
export async function isFilePersistedInIndexedDb(id:string):Promise<boolean> {
  const found = (await fileStore('get', id)) as File | undefined
  return Boolean(found)
}
export async function persistAssetFile(asset:Asset):Promise<boolean> {
  const file = await getStoredFile(asset.id)
  if (!file) return false
  const putOk = Boolean(await fileStore('put', asset.id, file))
  if (!putOk) return false
  return isFilePersistedInIndexedDb(asset.id)
}
export async function deletePersistedAssetFile(id:string):Promise<boolean> {
  sessionFiles.delete(id)
  const existingUrl = objectUrls.get(id)
  if (existingUrl) {
    URL.revokeObjectURL(existingUrl)
    objectUrls.delete(id)
  }
  const deleted = Boolean(await fileStore('delete', id))
  if (!deleted) return false
  const stillThere = await isFilePersistedInIndexedDb(id)
  return !stillThere && !sessionFiles.has(id) && !objectUrls.has(id)
}
export async function resolveFile(asset:Asset) {
  if(objectUrls.has(asset.id)) return objectUrls.get(asset.id)
  const file=await getStoredFile(asset.id)
  if(!file) return undefined
  const url=URL.createObjectURL(file)
  objectUrls.set(asset.id,url)
  return url
}
export const content = {
  music:{
    title:'Tell stories. Shape sound.', description:'Develop musical narratives or reshape audio through a human-led, AI-assisted creative process.',
    prompt:'What story do you want to tell through music?', hint:'Explore how emotions, melodies, rhythms and musical progression can bring your story to life.',
    placeholder:'Describe the story, emotion or musical direction you want to explore…',
    tasks:[
      ['Songwriting','Tell a story through sound, emotion and musical expression.','Develop a musical narrative','Explore moods and emotions','Shape your musical journey','Upload a melody or concept'],
      ['Remixing','Reimagine, arrange and synchronise sounds into your own creative composition.','Cut and trim audio clips','Sync beats and transitions','Layer and arrange sounds','Upload audio tracks'],
    ],
    suggestions:['Tell a story of anticipation turning into release.','Shape an intimate musical journey around an existing melody.','Arrange my clips into an energetic three-minute performance.'],
    loading:['Listening to your ideas…','Exploring musical directions…','Connecting your creative references…','Preparing your workspace…'],
    templates:[['Musical story development',0,'Shape a narrative through emotion, progression and sound.'],['Emotional journey',0,'Map how feeling develops across a composition.'],['Performance remix',1,'Arrange audio around movement and performance cues.'],['Multitrack arrangement',1,'Layer, trim and synchronise existing audio.']],
  },
  design:{
    title:'Give your ideas a shape.', description:'Explore visual possibilities, develop creative concepts and refine your work while staying true to your creative vision.',
    prompt:'What are you envisioning?', hint:'Start with a sketch, a brief or an idea you want to bring to life.',
    placeholder:'Describe your creative vision, design challenge or visual direction…',
    tasks:[
      ['Visual Exploration','Discover visual inspiration, aesthetics and creative directions.','Upload visual references','Explore visual styles','Start with an idea'],
      ['Concept Development','Develop early-stage ideas into structured visual concepts.','Upload a design brief','Upload sketches','Explore moodboards'],
      ['Design Refinement','Improve existing creative work while preserving the original artistic direction.','Upload an existing design','Upload a brand kit','Request creative feedback'],
    ],
    suggestions:['Explore visual directions for a sustainable brand.','Help me organise my references into a moodboard.','Suggest alternative colour palettes for my concept.'],
    loading:['Understanding your creative vision…','Exploring visual possibilities…','Organising your references…','Preparing your canvas…'],
    templates:[['Moodboard development',1,'Gather references into a clear visual direction.'],['Creative brief exploration',1,'Turn a brief into specific creative questions.'],['Brand direction comparison',2,'Compare distinct palettes, type and image styles.'],['Visual inspiration exploration',0,'Discover aesthetics worth exploring.']],
  }
} satisfies Record<Kind,{title:string;description:string;prompt:string;hint:string;placeholder:string;tasks:string[][];suggestions:string[];loading:string[];templates:[string,number,string][]}>

export type Direction={title:string; text:string; colors?:string[]}
export const directions:Record<Kind,Direction[]> = {
  music:[
    {title:'Intimate Acoustic',text:'Tender and close. Try fingerpicked guitar and a quiet room sound. Keep the verse bare, then add a soft harmony in the chorus.'},
    {title:'Dreamy Electronic',text:'Hazy and hopeful. Try warm synth pads, a muted drum machine and a slow-building bass. Leave space before the final hook.'},
    {title:'Atmospheric Indie-Pop',text:'Bittersweet with forward motion. Try chorus guitar, brushed drums and distant harmonies. Widen the production in the chorus.'},
  ],
  design:[
    {title:'Organic Minimalism',text:'Natural tones and clean typography. Pair Manrope with organic cutouts and generous negative space.',colors:['#EEE5D3','#A4AA8B','#536047','#BA825E']},
    {title:'Playful Sustainability',text:'Bright colour, expressive typography and approachable illustrations. Try a bold rounded sans with hand-drawn accents.',colors:['#F9BF45','#E98979','#B5C566','#503D73']},
    {title:'Modern Heritage',text:'Earthy colour and subtle traditional influences. Pair an editorial serif with a plain sans and tactile paper details.',colors:['#E2CBAB','#A56C56','#6A5546','#343E38']},
  ],
}
export function node(title:string,text:string,type:string,source:string,index:number, extra:Partial<BoardItem>={}):BoardItem {
  return {id:uid(),title,text,type,source,x:30+(index%2)*262,y:28+Math.floor(index/2)*204,w:238,h:178,...extra}
}
export function assetNode(asset:Asset,index:number) {
  const nodeSource = ['Images','Sketches'].includes(asset.type) ? 'Your work' : normalizeOwnershipSource(asset.source)
  return node(asset.name,'',asset.type,nodeSource,index,{asset})
}
export function makeProject(kind:Kind, original:Draft, example=false):Project {
  const title=example?(kind==='music'?'Midnight Memories':'Bloom – Sustainable Lifestyle Brand'):`Untitled ${kind} project`
  const nodes:BoardItem[]=[]
  if(kind==='music') {
    nodes.push(node('Original concept',original.text || 'Started with creative references.', 'Brief','Your original work',0))
  } else {
    nodes.push(node('Original design brief',original.text || 'Started with creative references.', 'Brief','Your original work',0))
  }
  if(original.link) nodes.push(node('Reference link',original.link,'Link','External reference',nodes.length))
  for(const file of original.files) nodes.push(assetNode(file,nodes.length))
  if(kind==='design') {
    nodes.push(node('Moodboard notes','','Sticky','Your work',nodes.length,{w:296,h:224,color:'gold'}))
  }
  let music:MusicProjectData|undefined
  if(kind==='music') {
    if(example) nodes.push(node('Original demo melody','Short original prototype audio','Sample audio','Sample reference',nodes.length))
    const rawBpm = Number(original.prefs['Preferred tempo or BPM'])
    const rawDuration = Number(original.prefs['Target duration'])
    const hasCustomBpm = Boolean(original.prefs['Preferred tempo or BPM']?.trim() && Number.isFinite(rawBpm) && rawBpm > 0)
    const hasCustomDuration = Boolean(original.prefs['Target duration']?.trim() && Number.isFinite(rawDuration) && rawDuration > 0)
    music={
      emotions:['Anticipation','Tension','Release'],
      sections:['Opening','Development','Turning Point','Climax','Resolution'].map(title=>({id:uid(),title,note:'',references:[]})),
      notes:'',
      clips:original.files.filter(file=>file.type==='Audio').map((file,index)=>({id:uid(),assetId:file.id,name:file.name,track:index,start:index*8,duration:24,trimStart:0,trimEnd:0,volume:85,fadeIn:0,fadeOut:0,speed:1,source:'Original upload'})),
      markers:[],
      bpm:hasCustomBpm?rawBpm:120,
      duration:hasCustomDuration?rawDuration:180,
      bpmCustomized:hasCustomBpm,
      durationCustomized:hasCustomDuration,
      emotionsCustomized:false,
      sectionsCustomized:false,
    }
    nodes.push(node('Musical direction','Develop the emotional arc one musical choice at a time. Keep every suggestion optional.','Direction','AI suggestion',nodes.length))
  }
  const overviewId=kind==='design'?uid():undefined
  const designCanvases=kind==='design'&&overviewId?[{id:overviewId,name:'Overview',nodes,edges:[] as [string,string][],groups:[],zoom:1,panX:0,panY:0,notes:'',decisions:{}}]:undefined
  return {id:example?`sample-${kind}`:uid(),title,kind,updated:Date.now(),original,prefs:{...original.prefs},nodes,edges:[],messages:[],decisions:{},history:['Original idea added to project'],music,designCanvases,activeCanvasId:overviewId}
}
export const sampleProjects = () => [
  makeProject('music',{...defaultDraft(),text:'A nostalgic indie-pop song about growing apart from someone.'},true),
  makeProject('design',{...defaultDraft(),text:'Develop a warm and contemporary visual identity for an environmentally conscious lifestyle brand.'},true),
]
export const sampleAssets:Asset[] = [
  {id:'a1',name:'Warm botanicals',type:'Moodboards',category:'design',source:'AI suggestion'},
  {id:'a2',name:'Midnight lyric fragments',type:'Creative notes',category:'music',source:'User-created content'},
  {id:'a3',name:'Indie-pop arrangement study',type:'Saved concepts',category:'music',source:'AI suggestion'},
  {id:'a4',name:'Bloom visual brief',type:'Documents',category:'design',source:'User-created content'},
]
