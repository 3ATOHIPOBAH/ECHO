/// <reference lib="es2022.intl" />
import {usePreferences} from '../hooks/preferences';

const styles = {normal:'Обычные', chrome:'Хром', retro:'ГТА 6'};
const segmenter = typeof Intl.Segmenter === 'function'
  ? new Intl.Segmenter('ru', {granularity:'grapheme'}) : null;
const emoji = /\p{Emoji_Presentation}|\uFE0F|\u20E3|[❤☀☺☹✌]/u;

export function styledEmoji(text:string, style:string) {
  if (!segmenter || !emoji.test(text) || (style!=='chrome' && style!=='retro')) return text;
  const parts = [];
  let start = 0;
  for (const {segment,index} of segmenter.segment(text)) {
    if (!emoji.test(segment)) continue;
    if (start<index) parts.push(text.slice(start,index));
    parts.push(<span key={index} style={{filter:'url(#echo-emoji-'+style+')'}}>{segment}</span>);
    start=index+segment.length;
  }
  parts.push(text.slice(start));
  return parts;
}

export function EmojiFilters(){
  return <svg aria-hidden="true" width="0" height="0" className="absolute pointer-events-none">
    <defs>
      <filter id="echo-emoji-chrome" colorInterpolationFilters="sRGB">
        <feColorMatrix type="saturate" values="0"/>
        <feComponentTransfer>
          <feFuncR type="table" tableValues=".03 .14 .42 .94 .30 .55 .92 1"/>
          <feFuncG type="table" tableValues=".05 .19 .52 .98 .38 .65 .96 1"/>
          <feFuncB type="table" tableValues=".12 .31 .69 1 .55 .81 1 1"/>
        </feComponentTransfer>
      </filter>
      <filter id="echo-emoji-retro" colorInterpolationFilters="sRGB">
        <feColorMatrix type="saturate" values="0"/>
        <feComponentTransfer>
          <feFuncR type="table" tableValues=".12 .32 .76 1 1 1 1"/>
          <feFuncG type="table" tableValues=".03 .06 .1 .19 .38 .68 .96"/>
          <feFuncB type="table" tableValues=".24 .65 .92 .78 .52 .38 .75"/>
        </feComponentTransfer>
      </filter>
    </defs>
  </svg>;
}

export function EmojiStyle({id}:{id:string}){
  const {values,save}=usePreferences(id);
  return <fieldset className="space-y-3 border-t border-white/10 pt-4">
    <legend className="text-sm font-semibold">Стиль смайликов</legend>
    <div className="grid gap-2 sm:grid-cols-3">
      {Object.entries(styles).map(([key,label])=>
        <label key={key} className="flex cursor-pointer flex-wrap items-center justify-between gap-2 rounded-2xl border border-violet-400/30 p-3 has-[:checked]:border-violet-400 has-[:checked]:bg-violet-500/15">
          <span className="flex items-center gap-2 text-sm"><input type="radio" name="emoji-style" className="accent-violet-500"
            checked={values.emoji===key} onChange={()=>save('emoji',key)}/>{label}</span>
          <span aria-hidden="true" className="text-xl">{styledEmoji('😂 ❤️ 🔥',key)}</span>
        </label>)}
    </div>
  </fieldset>;
}
