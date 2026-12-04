import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, FileText, X } from 'lucide-react';

/**
 * Full-screen viewer for attached files (slips, card pictures).
 * files: [{ file_name, url, image }] · caption(file) adds text after the name.
 */
export function Lightbox({ files, index, onClose, onIndex, noun = 'รูป', caption }) {
  const file = files[index];
  useEffect(() => {
    const key = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight' && index < files.length - 1) onIndex(index + 1);
      if (e.key === 'ArrowLeft' && index > 0) onIndex(index - 1);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [index, files.length, onClose, onIndex]);
  if (!file) return null;
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={`${noun} ${file.file_name}`} className="fixed inset-0 z-50 grid grid-rows-[auto_1fr] bg-[rgb(20_28_14/0.92)] p-4 text-white" onClick={onClose}>
      <div className="flex items-center gap-3" onClick={(e) => e.stopPropagation()}>
        <span className="min-w-0 flex-1 truncate">
          {file.file_name}
          {caption?.(file)}
          {files.length > 1 && <span className="num text-cover-mute"> · {index + 1}/{files.length}</span>}
        </span>
        <a href={file.url} target="_blank" rel="noreferrer" className="rounded-md px-3 py-1.5 text-sm font-semibold hover:bg-white/10">
          เปิดไฟล์
        </a>
        <button type="button" onClick={onClose} aria-label="ปิด" className="grid size-10 place-items-center rounded-md hover:bg-white/10">
          <X size={22} />
        </button>
      </div>
      <div className="relative grid min-h-0 place-items-center" onClick={(e) => e.stopPropagation()}>
        {file.image ? (
          <img src={file.url} alt={`${noun} ${file.file_name}`} className="max-h-full max-w-full rounded-lg object-contain shadow-2xl" />
        ) : (
          <a href={file.url} target="_blank" rel="noreferrer" className="flex flex-col items-center gap-3 rounded-xl bg-white/10 px-10 py-8 hover:bg-white/15">
            <FileText size={44} className="text-gold" />
            เปิด {file.file_name}
          </a>
        )}
        {index > 0 && (
          <button type="button" onClick={() => onIndex(index - 1)} aria-label={`${noun}ก่อนหน้า`} className="absolute left-0 grid size-12 place-items-center rounded-full bg-white/10 hover:bg-white/20">
            <ChevronLeft size={26} />
          </button>
        )}
        {index < files.length - 1 && (
          <button type="button" onClick={() => onIndex(index + 1)} aria-label={`${noun}ถัดไป`} className="absolute right-0 grid size-12 place-items-center rounded-full bg-white/10 hover:bg-white/20">
            <ChevronRight size={26} />
          </button>
        )}
      </div>
    </div>,
    document.body,
  );
}
