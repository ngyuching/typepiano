import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ScoreDisplay, revealScoreLine, type ScoreLayout } from '../ScoreDisplay';
import { OpenSheetMusicDisplay } from 'opensheetmusicdisplay';
import { measureAtTick, type Assessment, type ImportedNotation, type PracticeScore, type ScoreEvent, type ScoreVoice, type SightReadingSettings } from './engine';
import type { GuidedGroup } from './guided';
import { exerciseMusicXML } from './musicxml';

type Position={id:string;tick:number;system:number;x:number;top:number;height:number;sounding:boolean};
type ScoreProps = {exercise:PracticeScore;hands:SightReadingSettings['hands'];tick:number;cursor:boolean;assessment:Assessment;result:boolean;guidedGroup?:GuidedGroup|null;wrong?:boolean;onReady?:(ready:boolean)=>void;voice?:ScoreVoice;earlyReleases?:ReadonlySet<string>;fullscreenControls?:ReactNode};
const positionKey = (hand: string, tick: number, voice?: number) => `${hand}/${tick}/${voice ?? ''}`;
export function Score(props: ScoreProps) {
  return props.exercise.imported ? <ImportedScoreView {...props} notation={props.exercise.imported}/> : <EngravedScore {...props}/>;
}

function ImportedScoreView({ notation, ...props }: ScoreProps & { notation: ImportedNotation }) {
  const { exercise, tick, assessment, result, guidedGroup, hands } = props;
  const visit = measureAtTick(exercise, result ? exercise.totalTicks : tick)!;
  const written = useMemo(() => ({ ...exercise, events: notation.writtenEvents }), [exercise, notation]);
  // Each printed measure shows the marks for its most recent pass.
  const visible = useMemo(() => {
    const bars = new Map<number, typeof visit>();
    for (const v of notation.visits) {
      if (v.start > visit.start) break;
      bars.set(v.bar, v);
    }
    return [...bars.values()].flatMap(v => v.events).filter(e => hands === 'both' || hands === e.hand);
  }, [notation, visit, hands]);
  const marks = useMemo(() => {
    const hits = new Map(assessment.matches.map(m => [m.id, m]));
    const attacks = new Map<string, Assessment['matches'][number]>();
    for (const e of visible) e.notes.forEach((n, i) => {
      const hit = hits.get(e.id + ':' + i);
      if (hit) attacks.set(e.tick + '/' + n.midi, hit);
    });
    const matches = visible.flatMap(e => e.notes.flatMap((n, i) => {
      const hit = attacks.get(e.tick + '/' + n.midi);
      return hit ? [{ ...hit, id: e.notationId + ':' + i }] : [];
    }));
    return { ...assessment, matches };
  }, [visible, assessment]);
  const group = useMemo(() => guidedGroup && { ...guidedGroup, notes: guidedGroup.notes.map(n => ({
    ...n, eventId: visit.events.find(e => e.id === n.eventId)!.notationId!,
  })) }, [guidedGroup, visit]);
  const writtenTick = tick < 0 ? (exercise.practiceRange ? visit.writtenStart : tick) : visit.writtenStart + tick - visit.start;
  return <EngravedScore {...props} exercise={written} tick={writtenTick} assessment={marks} guidedGroup={group} cursor={props.cursor && tick >= 0}/>;
}

function EngravedScore({ fullscreenControls, ...props }: ScoreProps) {
  const label = props.exercise.title ?? (props.exercise.staffHands?.length === 1 ? '同手二聲部樂譜' : '鋼琴視奏大譜表');
  return <div className="sight-score"><ScoreDisplay label={label} scrollClass="score-system-scroll" fullscreenControls={fullscreenControls}>
    {layout => <Engraving {...props} {...layout}/>}
  </ScoreDisplay></div>;
}

function Engraving({width,scale,expanded,exercise,hands,tick,cursor,assessment,result,guidedGroup=null,wrong=false,onReady,voice:activeVoice,earlyReleases}: ScoreProps & ScoreLayout) {
  const root=useRef<HTMLDivElement>(null);
  const hitHeads=useRef(new Map<string,Element[]>());const seenHits=useRef(new Set<string>());
  const targetBoxes=useRef(new Map<string,{x:number;y:number;width:number;height:number}>());
  const positions=useRef<Position[]>([]);const lastSystem=useRef(-1);
  const eventsById = useMemo(() => new Map(exercise.events.map(e => [e.id, e])), [exercise]);
  const [layoutVersion,setLayoutVersion]=useState(0);const [error,setError]=useState('');
  useLayoutEffect(()=>{
    const host=root.current;if(!host)return;
    let cancelled=false;onReady?.(false);targetBoxes.current.clear();positions.current=[];hitHeads.current.clear();seenHits.current.clear();setError('');delete host.dataset.renderedExercise;host.replaceChildren();
    const onsets = new Map<number, Set<number>>();
    const eventsAt = new Map<string, ScoreEvent>();
    const staffHands = exercise.imported?.staffHands ?? exercise.staffHands ?? ['right', 'left'];
    const hasVoices = exercise.events.some(event => event.voice !== undefined);
    let busiest = 0;
    for (const event of exercise.events) {
      const bar = onsets.get(event.bar) ?? new Set<number>();
      bar.add(event.tick); onsets.set(event.bar, bar); busiest = Math.max(busiest, bar.size);
      eventsAt.set(positionKey(event.hand, event.tick, event.voice), event);
    }
    const minimum = scale * Math.max(250, 125 + Math.abs(exercise.keyCount) * 11 + busiest * 21);
    const canvas=document.createElement('div');canvas.className='score-system-canvas';canvas.style.width=`${Math.ceil(Math.max(minimum,width))}px`;host.appendChild(canvas);
    const engraving=document.createElement('div');canvas.appendChild(engraving);
    const marker=document.createElement('div');marker.className='score-cursor';marker.style.display='none';canvas.appendChild(marker);
    const osmd=new OpenSheetMusicDisplay(engraving,{backend:'svg',autoResize:false,drawTitle:false,drawSubtitle:false,drawComposer:false,drawPartNames:false,drawPartAbbreviations:false,drawCredits:false,drawMetronomeMarks:true,autoBeam:false});
    osmd.EngravingRules.StretchLastSystemLine=true;
    void osmd.load(exercise.imported?.xml ?? exerciseMusicXML(exercise)).then(()=>{
      if(cancelled)return;
      osmd.Zoom = .9 * scale;
      osmd.render();osmd.cursor.hide();
      const systems=new Map<object,number>();const all:Position[]=[];const rectangles=new Map<number,{top:number;bottom:number}>();
      const bounds=canvas.getBoundingClientRect();
      osmd.GraphicSheet.MeasureList.forEach(staves=>staves.forEach((measure,staff)=>{
        const systemObject=measure.ParentMusicSystem;if(!systems.has(systemObject))systems.set(systemObject,systems.size);
        const system=systems.get(systemObject)!;
        for(const entry of measure.staffEntries){
          const at=Math.round(entry.getAbsoluteTimestamp().RealValue*1920);
          const hand = staffHands[staff];
          const nodes = new Map<SVGGElement, ScoreEvent>();
          for(const voice of entry.graphicalVoiceEntries)for(const note of voice.notes){
            const voiceId = hasVoices ? note.sourceNote.ParentVoiceEntry.ParentVoice.VoiceId : undefined;
            const event = eventsAt.get(positionKey(hand, at, voiceId));
            if (!event) continue;
            const graphical=note as typeof note & {getSVGGElement():SVGGElement;getNoteheadSVGs():HTMLElement[];vfnoteIndex:number};
            const node=graphical.getSVGGElement();if(node)nodes.set(node,event);
            const pitch=note.sourceNote.Pitch;
            if(pitch){const index=event.notes.findIndex(n=>n.midi===Math.round(69+12*Math.log2(pitch.Frequency/440)));
              if(index>=0){const heads=graphical.getNoteheadSVGs();const head=heads[graphical.vfnoteIndex]??heads[0];if(head)hitHeads.current.set(`${event.id}:${index}`,[head]);}
            }
          }
          for(const [node,event] of nodes){
            node.dataset.eventId=event.id;node.dataset.hand=event.hand;node.classList.add('score-note');
            if(event.voice) node.dataset.voice=String(event.voice);
            const box=node.getBoundingClientRect();const top=box.top-bounds.top;
            const old=targetBoxes.current.get(event.id);const x=Math.min(old?.x??Infinity,box.left-bounds.left),y=Math.min(old?.y??Infinity,top);
            targetBoxes.current.set(event.id,{x,y,width:Math.max(old?old.x+old.width:0,box.right-bounds.left)-x,height:Math.max(old?old.y+old.height:0,box.bottom-bounds.top)-y});
            const existing=rectangles.get(system);rectangles.set(system,{top:Math.min(existing?.top??top,top),bottom:Math.max(existing?.bottom??0,top+box.height)});
            all.push({id:event.id,tick:event.tick,system,x:box.left-bounds.left,top,height:box.height,sounding:!!event.notes.length});
          }
        }
      }));
      positions.current=all.map(p=>{const r=rectangles.get(p.system)!;return {...p,top:Math.max(0,r.top-24),height:r.bottom-r.top+48};});
      host.dataset.renderedExercise=exercise.id;
      seenHits.current=new Set(assessment.matches.map(m=>m.id));
      lastSystem.current=-1;setLayoutVersion(v=>v+1);onReady?.(true);
    }).catch(err=>{if(!cancelled)setError(err instanceof Error?err.message:'無法繪製樂譜');});
    return()=>{cancelled=true;osmd.clear();};
  },[exercise,width,scale,onReady]);
  useLayoutEffect(()=>{
    if(!root.current)return;
    const matched=new Set(assessment.matches.map(m=>m.id));
    if(!matched.size)seenHits.current.clear();
    for(const [id,heads] of hitHeads.current){
      for(const head of heads){head.classList.toggle('note-head-hit',matched.has(id));
        if(matched.has(id)&&!seenHits.current.has(id)&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches)head.animate([{filter:'drop-shadow(0 0 1px #00ad7c)',opacity:.65},{filter:'drop-shadow(0 0 8px #00d99b)',opacity:1},{filter:'drop-shadow(0 0 0px #00ad7c)',opacity:1}],{duration:380,easing:'ease-out'});
      }
    }
    seenHits.current=matched;
    root.current.querySelectorAll<SVGGElement>('.score-note').forEach(node=>{
      const id=node.dataset.eventId!;const event=eventsById.get(id)!;
      const range = exercise.practiceRange;
      const inRange = !range || (event.bar + 1 >= range.from && event.bar + 1 <= range.to);
      const active = inRange && (hands==='both'||hands===event.hand) && (!activeVoice || activeVoice===event.voice);
      const assessed=event.notes.length>0&&!event.tieFrom&&active;
      const hits=event.notes.filter((_,i)=>matched.has(`${id}:${i}`)).length;
      node.style.opacity = active ? '' : '.3';
      node.classList.toggle('matched',assessed&&hits===event.notes.length);node.classList.toggle('partial',assessed&&hits>0&&hits<event.notes.length);node.classList.toggle('missed',result&&assessed&&hits===0);
      node.classList.toggle('early-release',active && Boolean(earlyReleases?.has(`${id}:0`)));
    });
    root.current.querySelectorAll('.guided-target').forEach(node=>node.remove());
    const canvas=root.current.querySelector<HTMLElement>('.score-system-canvas');
    if(guidedGroup&&canvas){
      for(const id of new Set(guidedGroup.notes.map(n=>n.eventId))){
        const box=targetBoxes.current.get(id),event=eventsById.get(id);if(!box||!event)continue;
        const side=event.voice === 1 ? 'upper' : event.voice === 2 ? 'lower' : event.hand;
        const frame=document.createElement('div');frame.className=`guided-target guided-${side}${wrong?' guided-target-wrong':''}`;
        frame.dataset.eventId=id;frame.setAttribute('aria-hidden','true');
        Object.assign(frame.style,{left:`${Math.max(0,box.x-9)}px`,top:`${Math.max(0,box.y-8)}px`,width:`${box.width+18}px`,height:`${box.height+16}px`});
        const label=document.createElement('span');label.textContent=event.voice === 1 ? '上聲部' : event.voice === 2 ? '下聲部' : event.hand==='right'?'右手':'左手';frame.appendChild(label);canvas.appendChild(frame);
      }
    }
  },[assessment,result,layoutVersion,eventsById,hands,guidedGroup,wrong,activeVoice,earlyReleases,exercise.practiceRange]);
  useLayoutEffect(()=>{
    const marker=root.current?.querySelector<HTMLDivElement>('.score-cursor');if(!marker)return;
    marker.style.display='none';
    if (result) return;
    const current=positions.current.filter(p=>p.tick<=Math.max(0,tick)).sort((a,b)=>b.tick-a.tick||Number(b.sounding)-Number(a.sounding))[0];if(!current)return;
    marker.style.display=cursor&&tick>=0?'block':'none';marker.style.left=`${current.x-4}px`;marker.style.top=`${current.top}px`;marker.style.bottom='auto';marker.style.height=`${current.height}px`;
    const scroller = root.current!.closest<HTMLElement>('.score-viewport')!;
    if (lastSystem.current !== current.system) {
      lastSystem.current = current.system;
      revealScoreLine(scroller, current.system === 0 ? 0 : current.top, current.top + current.height);
      scroller.dataset.activeSystem = String(current.system);
    }
    if(current.x<scroller.scrollLeft||current.x>scroller.scrollLeft+scroller.clientWidth-40)scroller.scrollLeft=Math.max(0,current.x-60);
  },[tick,cursor,result,layoutVersion,expanded]);
  return <>{error && <p role="alert">樂譜繪製失敗：{error}</p>}<div className="score-system" data-exercise-id={exercise.id} ref={root}/></>;
}
