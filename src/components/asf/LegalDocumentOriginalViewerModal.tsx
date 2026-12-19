import { alertError } from '../../utils/toast';
import { originalPageImages } from '../../services/legalExtraction';
import { InterfaceText, translateInterfaceText } from '../../i18n/interfaceText';
import React, { useEffect, useState } from 'react';
import {
  FileText,
  Download,
  Printer,
  X,
  Eye,
  Layers,
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  Sparkles,
} from 'lucide-react';
import { ASFRegulatoryDocument, LegalSourceAttachment } from '../../types';
import { printDocument } from '../../utils/printUtils';
import { storageService } from '../../services/storageService';

interface LegalDocumentOriginalViewerModalProps {
  isOpen: boolean;
  onClose: () => void;
  document: ASFRegulatoryDocument | null;
  initialAttachment?: LegalSourceAttachment | null;
}

export const LegalDocumentOriginalViewerModal: React.FC<LegalDocumentOriginalViewerModalProps> = ({
  isOpen,
  onClose,
  document,
  initialAttachment,
}) => {
  const [currentPage, setCurrentPage] = useState(1);
  const [zoomLevel, setZoomLevel] = useState(100);
  const [viewMode, setViewMode] = useState<'extracted' | 'source_preview' | 'side_by_side'>('side_by_side');
  const [attachmentUrl, setAttachmentUrl] = useState('');
  const [attachmentError, setAttachmentError] = useState('');
  const [pageImages, setPageImages] = useState<string[]>([]);
  const attachment = initialAttachment || document?.sourceDocuments?.find(item => item.isCurrent) || document?.sourceDocuments?.[0];

  useEffect(() => {
    let active = true;
    setAttachmentUrl('');
    setAttachmentError('');
    if (!isOpen || !document || !attachment) return () => { active = false; };
    if (attachment.storagePath) {
      storageService.getLegalDocumentAttachmentUrl(document.id, attachment.id).then(url => {
        if (active) setAttachmentUrl(url);
      }).catch(error => {
        if (active) setAttachmentError(error instanceof Error ? error.message : 'Unable to open this legal source.');
      });
    } else if (attachment.url && attachment.url !== '/icon.svg') {
      setAttachmentUrl(attachment.url);
    }
    return () => { active = false; };
  }, [isOpen, document?.id, attachment?.id, attachment?.storagePath, attachment?.url]);

  useEffect(() => {
    if (isOpen) setCurrentPage(document?.importProvenance?.pages[0]?.pageNumber || 1);
  }, [isOpen, document?.id]);
  useEffect(() => {
    setPageImages([]); let alive = true;
    if (attachmentUrl && /docx|wordprocessingml|tiff/i.test(attachment?.fileType || attachment?.name || '')) {
      void fetch(attachmentUrl).then(async response => {
        if (!response.ok) throw new Error('Unable to load original page.');
        const images = await originalPageImages(new File([await response.blob()], attachment?.name || 'source'), currentPage);
        if (alive) setPageImages(images);
      }).catch(error => { if (alive) setAttachmentError(error.message); });
    }
    return () => { alive = false; };
  }, [attachmentUrl, attachment?.fileType, attachment?.name, currentPage]);

  if (!isOpen || !document) return null;

  const firstPage = document.importProvenance?.pages[0]?.pageNumber || 1;
  const pageText = document.importProvenance?.pages.find(page => page.pageNumber === currentPage)?.text;
  const scannedPageImages = attachment?.pageImageUrls || [];
  const scannedPageImage = scannedPageImages[currentPage - 1];
  const totalPages = Math.max(
    scannedPageImages.length,
    document.importProvenance?.pages.at(-1)?.pageNumber || document.articles?.reduce(
      (max, a) => Math.max(max, ...a.sections.map(s => Number(s.scannedPageRef) || 1)),
      1
    ) || 1,
  );

  // Sections on the current page
  const pageSections = document.articles?.flatMap(art =>
    art.sections.filter(s => (Number(s.scannedPageRef) || 1) === currentPage).map(s => ({
      ...s,
      articleTitle: art.articleTitle,
      articleNumber: art.articleNumber,
    }))
  ) || [];

  const handlePrint = () => {
    try {
      printDocument('legal-source');
    } catch (error) {
      alertError(error instanceof Error ? error.message : 'Unable to open the browser print dialog.');
    }
  };

  const handleDownload = () => {
    if (attachmentUrl) {
      const a = window.document.createElement('a');
      a.href = attachmentUrl;
      a.download = attachment.name || `${document.officialNumber}_original.pdf`;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.click();
    } else {
      alertError(attachmentError || 'No original source attachment is available for download.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/80 p-4 backdrop-blur-md">
      <div data-print-document="legal-source" className="flex h-[92vh] w-full max-w-6xl flex-col rounded-2xl bg-white shadow-2xl overflow-hidden border border-slate-200">
        
        {/* Header */}
        <div className="no-print flex items-center justify-between border-b border-slate-200 bg-slate-900 px-6 py-3.5 text-white">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-400">
              <FileText className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold flex items-center gap-2">
                <span>Original Document & Source Inspector</span>
                <span className="rounded bg-emerald-500/20 px-2 py-0.5 text-[11px] font-mono text-emerald-300">
                  {document.type}{" "}<InterfaceText source="No." />{" "}{document.officialNumber}
                </span>
              </h2>
              <p className="text-[11px] text-slate-400 truncate max-w-xl">
                {document.title}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* View Mode Switcher */}
            <div className="flex rounded-lg bg-slate-800 p-0.5 border border-slate-700">
              <button
                onClick={() => setViewMode('side_by_side')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                  viewMode === 'side_by_side' ? 'bg-emerald-600 text-white' : 'text-slate-300 hover:text-white'
                }`}
              >
                Split View
              </button>
              <button
                onClick={() => setViewMode('extracted')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                  viewMode === 'extracted' ? 'bg-emerald-600 text-white' : 'text-slate-300 hover:text-white'
                }`}
              >
                Structured Text
              </button>
              <button
                onClick={() => setViewMode('source_preview')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                  viewMode === 'source_preview' ? 'bg-emerald-600 text-white' : 'text-slate-300 hover:text-white'
                }`}
              >
                Original Source
              </button>
            </div>

            <button
              onClick={handleDownload}
              className="flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 transition-colors"
              title="Download Original"
            >
              <Download className="h-3.5 w-3.5" />
              <span><InterfaceText source="Download" /></span>
            </button>

            <button
              onClick={handlePrint}
              className="flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 transition-colors"
              title={translateInterfaceText("Print")}
            >
              <Printer className="h-3.5 w-3.5" />
              <span><InterfaceText source="Print" /></span>
            </button>

            <button
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Sub-bar: Pagination & Zoom */}
        <div className="no-print flex items-center justify-between border-b border-slate-200 bg-slate-50 px-6 py-2">
          <div className="flex items-center gap-2">
            <button
              disabled={currentPage <= firstPage}
              onClick={() => setCurrentPage(prev => Math.max(firstPage, prev - 1))}
              className="rounded p-1 text-slate-600 hover:bg-slate-200 disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="text-xs font-semibold text-slate-700"><InterfaceText source="Page" />{currentPage}{" "}<InterfaceText source="of" />{" "}{totalPages}
            </span>
            <button
              disabled={currentPage >= totalPages}
              onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
              className="rounded p-1 text-slate-600 hover:bg-slate-200 disabled:opacity-40"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <div className="flex items-center gap-3 text-xs text-slate-500">
            <span>Attachment: {attachment?.name || 'Digital Source Record'}</span>
            <div className="flex items-center gap-1 border-l border-slate-300 pl-3">
              <button
                onClick={() => setZoomLevel(prev => Math.max(70, prev - 10))}
                className="rounded p-1 hover:bg-slate-200"
              >
                <ZoomOut className="h-3.5 w-3.5 text-slate-600" />
              </button>
              <span className="font-mono text-[11px] font-bold text-slate-700">{zoomLevel}%</span>
              <button
                onClick={() => setZoomLevel(prev => Math.min(150, prev + 10))}
                className="rounded p-1 hover:bg-slate-200"
              >
                <ZoomIn className="h-3.5 w-3.5 text-slate-600" />
              </button>
            </div>
          </div>
        </div>

        {/* Content Area */}
        <div className="flex-1 overflow-hidden p-6 bg-slate-100">
          <div
            className={`grid h-full gap-6 ${
              viewMode === 'side_by_side'
                ? 'grid-cols-1 lg:grid-cols-2'
                : 'grid-cols-1'
            }`}
          >
            {/* Left: Original Source File / Scanned Page */}
            {(viewMode === 'side_by_side' || viewMode === 'source_preview') && (
              <div className="flex flex-col rounded-xl border border-slate-300 bg-white shadow-sm overflow-hidden">
                <div className="border-b border-slate-200 bg-slate-50 px-4 py-2 text-xs font-bold text-slate-700 flex items-center justify-between">
                  <span>Source Document / Scanned Page {currentPage}</span>
                  <span className="text-[10px] text-emerald-700 font-semibold bg-emerald-50 px-2 py-0.5 rounded">
                    {document.status === 'verified' ? 'Verified Source Attachment' : 'Source Not Verified'}
                  </span>
                </div>
                <div className="flex-1 overflow-auto p-6 flex items-start justify-center bg-slate-900/5">
                  {scannedPageImage ? (
                    <img
                      src={scannedPageImage}
                      alt={`Scanned page ${currentPage} of ${totalPages} — ${document.officialNumber}`}
                      style={{ width: `${zoomLevel}%` }}
                      className="max-w-none self-start rounded border border-slate-300 shadow-md"
                    />
                  ) : pageImages.length ? <div>{pageImages.map((url, i) => <img key={i} src={url} alt={`Original page ${currentPage}, image ${i + 1}`} className="w-full" />)}</div> : attachmentUrl && /^image\/(jpeg|png|webp)$/i.test(attachment?.fileType || '') ? (
                    <img
                      src={attachmentUrl}
                      alt="Scanned original page"
                      style={{ transform: `scale(${zoomLevel / 100})`, transformOrigin: 'top center' }}
                      className="max-h-[600px] w-auto shadow-md rounded border border-slate-300 transition-transform"
                    />
                  ) : attachmentUrl && attachment?.fileType === 'application/pdf' ? (
                    <iframe title={`Original ${document.officialNumber}`} src={`${attachmentUrl}#page=${currentPage}`} className="h-full min-h-[480px] w-full bg-white" />
                  ) : attachmentUrl ? (
                    <div className="p-6 text-center text-sm text-slate-700">
                      Original source is stored securely. Use Download to open it. {attachmentError}
                    </div>
                  ) : (
                    <div className="p-6 text-center text-sm text-slate-500">
                      {attachmentError || 'No original source file has been uploaded.'}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Right: Extracted Structured Sections & Metadata */}
            {(viewMode === 'side_by_side' || viewMode === 'extracted') && (
              <div className="flex flex-col rounded-xl border border-slate-300 bg-white shadow-sm overflow-hidden">
                <div className="border-b border-slate-200 bg-slate-50 px-4 py-2 text-xs font-bold text-slate-700 flex items-center justify-between">
                  <span>Structured Digital Extractions (Page {currentPage})</span>
                  <span className="text-[10px] text-blue-700 font-semibold bg-blue-50 px-2 py-0.5 rounded">
                    Queryable Database Records
                  </span>
                </div>
                <div className="flex-1 overflow-y-auto p-6 space-y-4">
                  {pageText !== undefined ? <p className="whitespace-pre-wrap text-xs leading-relaxed">{pageText}</p> : document.fullText && !document.articles?.length ? <p className="whitespace-pre-wrap text-xs">{document.fullText}</p> : pageSections.length === 0 ? (
                    <div className="text-center py-12 text-slate-400 text-xs">
                      No specific sections mapped to Page {currentPage}. Showing all document sections below:
                      <div className="mt-4 space-y-3 text-left">
                        {document.articles?.map(art => (
                          <div key={art.id} className="rounded-lg border border-slate-200 p-3">
                            <div className="font-bold text-slate-800 text-xs mb-2">{art.articleNumber}: {art.articleTitle}</div>
                            <div className="space-y-2">
                              {art.sections.map(s => (
                                <div key={s.id} className="text-xs text-slate-600 bg-slate-50 p-2 rounded">
                                  <strong>{s.sectionNumber} ({s.sectionTitle}):</strong> {s.content}
                                </div>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    pageSections.map((sec, idx) => (
                      <div key={idx} className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-emerald-900 bg-emerald-100 px-2.5 py-1 rounded-md">
                            {sec.sectionNumber}
                          </span>
                          <span className="text-[11px] font-semibold text-slate-500">
                            {sec.articleNumber}
                          </span>
                        </div>
                        <h4 className="text-xs font-bold text-slate-800">{sec.sectionTitle}</h4>
                        <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-wrap bg-white p-3 rounded-lg border border-slate-200">
                          {sec.content}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

      </div>
    </div>
  );
};
