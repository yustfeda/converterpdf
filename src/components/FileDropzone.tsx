import React, { useRef, useState } from 'react';
import { FolderOpen, Upload } from 'lucide-react';

interface FileDropzoneProps {
  accept: string;
  multiple?: boolean;
  label: string;
  hint: string;
  onFilesSelected: (files: File[]) => void;
  compact?: boolean;
}

export function FileDropzone({
  accept,
  multiple = false,
  label,
  hint,
  onFilesSelected,
  compact = false,
}: FileDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const list = Array.from(e.dataTransfer.files);
    if (list.length > 0) {
      onFilesSelected(multiple ? list : [list[0]]);
    }
  };

  const handleInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const list = e.target.files ? Array.from(e.target.files) : [];
    if (list.length > 0) {
      onFilesSelected(multiple ? list : [list[0]]);
    }
    e.target.value = '';
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
      className={`rounded-2xl border-2 border-dashed transition-colors ${
        dragging
          ? 'border-[#1463FF] bg-[#EBF2FF]'
          : 'border-[#C2D3F5] bg-white hover:border-[#1463FF]'
      } ${compact ? 'p-5' : 'px-6 py-10 sm:py-14'}`}
    >
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        onChange={handleInput}
        className="hidden"
      />
      <div className="flex flex-col items-center text-center max-w-md mx-auto">
        <div className="w-12 h-12 rounded-xl bg-[#EBF2FF] text-[#1463FF] flex items-center justify-center mb-4">
          <Upload className="w-5 h-5" />
        </div>
        <h3 className="text-base sm:text-lg font-bold text-[#0B1D47]">{label}</h3>
        <p className="mt-1.5 text-xs sm:text-sm text-[#4B5F8A]">{hint}</p>

        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#1463FF] hover:bg-[#0D4ED1] rounded-xl transition-colors whitespace-nowrap"
        >
          <FolderOpen className="w-4 h-4" />
          Pilih Berkas
        </button>
      </div>
    </div>
  );
}
