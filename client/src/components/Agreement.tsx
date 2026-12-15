import {useRef} from 'react';
import documents from '../assets/legal.json';
import archive from '../assets/echo-legal-documents.zip?url';

export function Agreement() {
  const panel = useRef<HTMLDialogElement>(null);
  return <>
    <button type="button" aria-haspopup="dialog" className="flex w-full items-center justify-between gap-2 rounded-xl border border-violet-300/30 bg-violet-400/10 px-4 py-3 text-left text-sm"
      onClick={() => panel.current?.showModal()}>
      Пользовательское соглашение <span aria-hidden="true">↗</span>
    </button>
    <dialog ref={panel} aria-label="Пользовательское соглашение ECHO"
      className="echo-glass-settings m-auto max-h-[88dvh] w-[min(94vw,46rem)] overflow-hidden text-white backdrop:bg-black/70">
      <div className="flex max-h-[86dvh] flex-col">
        <header className="flex items-center justify-between gap-3 border-b border-violet-300/20 p-4">
          <h2 className="font-semibold">Документы ECHO · 16+</h2>
          <button type="button" className="rounded-xl px-3 py-2 text-sm" onClick={()=>panel.current?.close()}>Закрыть</button>
        </header>
        <div className="min-h-0 space-y-3 overflow-y-auto p-4 text-left">
          {documents.map(doc=><details key={doc.title} className="rounded-2xl bg-violet-400/10 px-4">
            <summary className="cursor-pointer py-3 text-sm font-semibold">{doc.title}</summary>
            <div className="space-y-3 pb-4 text-sm leading-relaxed">
              {doc.paragraphs.map((text,i)=><p key={i} className={i===0?'font-semibold':''}>{text}</p>)}
            </div>
          </details>)}
        </div>
        <a className="mx-4 mb-4 rounded-xl bg-[#664bcb] px-4 py-3 text-center text-sm text-white"
          href={archive} download="ECHO-documents.zip">Скачать все документы · ZIP</a>
      </div>
    </dialog>
  </>;
}
