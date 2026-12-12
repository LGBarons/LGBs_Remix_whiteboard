import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  X, 
  ChevronLeft, 
  ChevronRight, 
  Edit, 
  Play, 
  Save, 
  FileText, 
  Image as ImageIcon, 
  Grid, 
  Upload, 
  Eye, 
  Sparkles,
  HelpCircle,
  Bold,
  Italic,
  List,
  Check
} from 'lucide-react';
import { WhiteboardElement, SlideContent } from '../types.js';
import { SimpleMarkdown } from './SimpleMarkdown.jsx';
import { compressImage } from '../lib/imageCompressor.js';

interface SlideModalProps {
  isOpen: boolean;
  onClose: () => void;
  element: WhiteboardElement | null;
  initialNodeIndex: number; // For mindmaps, 0 for center, 1+ for branches
  onSave: (elementId: string, nodeIndex: number, slide: SlideContent) => void;
  isViewer: boolean;
}

export function SlideModal({
  isOpen,
  onClose,
  element,
  initialNodeIndex,
  onSave,
  isViewer,
}: SlideModalProps) {
  const [activeNodeIndex, setActiveNodeIndex] = useState<number>(0);
  const [isEditMode, setIsEditMode] = useState<boolean>(false);
  
  // Slide Content State
  const [title, setTitle] = useState<string>('');
  const [markdown, setMarkdown] = useState<string>('');
  const [imageUrl, setImageUrl] = useState<string>('');
  const [tableData, setTableData] = useState<string>('');

  const [uploadLoading, setUploadLoading] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Sync state when activeNodeIndex, element, or isOpen changes
  useEffect(() => {
    if (isOpen) {
      setActiveNodeIndex(initialNodeIndex);
      setIsEditMode(false);
    }
  }, [isOpen, initialNodeIndex]);

  useEffect(() => {
    if (!element) return;
    
    // Retrieve current slide
    const slide = element.nodeSlides?.[activeNodeIndex.toString()];
    
    // Default title fallback
    let defaultTitle = '';
    if (element.type === 'mindmap') {
      const lines = (element.text || '').split('\n');
      defaultTitle = lines[activeNodeIndex] || (activeNodeIndex === 0 ? 'Hauptthema' : `Zweig ${activeNodeIndex}`);
    } else {
      defaultTitle = element.text || 'Element';
    }

    setTitle(slide?.title || defaultTitle);
    setMarkdown(slide?.markdown || '');
    setImageUrl(slide?.imageUrl || '');
    setTableData(slide?.tableData || '');
  }, [element, activeNodeIndex, isOpen]);

  if (!isOpen || !element) return null;

  // Mindmap nodes list for presentation slideshow
  const lines = element.type === 'mindmap' ? (element.text || '').split('\n') : [element.text || 'Element'];
  const hasMultipleSlides = element.type === 'mindmap' && lines.length > 1;

  const handleNext = () => {
    if (activeNodeIndex < lines.length - 1) {
      setActiveNodeIndex(prev => prev + 1);
      setIsEditMode(false);
    }
  };

  const handlePrev = () => {
    if (activeNodeIndex > 0) {
      setActiveNodeIndex(prev => prev - 1);
      setIsEditMode(false);
    }
  };

  const handleSave = () => {
    if (isViewer) return;
    onSave(element.id, activeNodeIndex, {
      title,
      markdown,
      imageUrl,
      tableData,
    });
    setIsEditMode(false);
  };

  // Image Upload handler with compression
  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadLoading(true);
    try {
      const compressedBase64 = await compressImage(file, 800, 800, 0.7);
      setImageUrl(compressedBase64);
    } catch (err) {
      console.error('Failed to compress or upload image:', err);
    } finally {
      setUploadLoading(false);
    }
  };

  // Template Helpers
  const insertTemplate = (type: 'list' | 'table' | 'formatting') => {
    let textToInsert = '';
    if (type === 'list') {
      textToInsert = '\n- Erster wichtiger Punkt\n- Zweiter wichtiger Punkt\n- Dritter wichtiger Punkt\n';
    } else if (type === 'table') {
      textToInsert = '\n| Spalte A | Spalte B | Spalte C |\n|---|---|---|\n| Zeile 1 Wert | Zeile 1 Wert | Zeile 1 Wert |\n| Zeile 2 Wert | Zeile 2 Wert | Zeile 2 Wert |\n';
    } else if (type === 'formatting') {
      textToInsert = '\nDies ist **fetter Text** und dies ist *kursiver Text*.\n';
    }

    setMarkdown(prev => prev + textToInsert);
  };

  return (
    <AnimatePresence>
      <div 
        className="fixed inset-0 bg-slate-900/60 backdrop-blur-md z-50 flex items-center justify-center p-4 select-text"
        onPointerDown={(e) => e.stopPropagation()}
        onPointerUp={(e) => e.stopPropagation()}
        onPointerMove={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
        onMouseUp={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
        onKeyUp={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Window Container */}
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 15 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 15 }}
          className="bg-white rounded-3xl shadow-2xl w-full max-w-4xl h-[85vh] flex flex-col overflow-hidden border border-slate-100"
        >
          {/* Modal Header */}
          <div className="bg-slate-50/50 border-b border-slate-100 px-6 py-4 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="bg-indigo-50 text-indigo-600 p-2 rounded-xl border border-indigo-100/60">
                <Play className="w-5 h-5 fill-indigo-600 stroke-none" />
              </div>
              <div>
                <h3 className="text-sm font-black text-slate-800 tracking-tight font-sans">Interactive Slide Presentation</h3>
                <p className="text-[10px] text-slate-400 font-extrabold uppercase tracking-wider">
                  {element.type === 'mindmap' ? `Mindmap: ${lines[0] || 'Unbenannt'}` : 'Element Details'}
                </p>
              </div>
            </div>

            {/* Middle slide navigator */}
            {hasMultipleSlides && (
              <div className="flex items-center gap-3 bg-white px-3.5 py-1.5 rounded-full border border-slate-200/80 shadow-xs">
                <button
                  onClick={handlePrev}
                  disabled={activeNodeIndex === 0}
                  className="p-1 text-slate-500 hover:text-indigo-600 disabled:opacity-30 disabled:hover:text-slate-500 transition-all cursor-pointer"
                  title="Vorheriges Element (Pfeiltaste links)"
                >
                  <ChevronLeft className="w-4 h-4 stroke-[3px]" />
                </button>
                <span className="text-xs font-bold text-slate-700 font-mono select-none min-w-[70px] text-center">
                  {activeNodeIndex === 0 ? '📌 Start' : `🌿 ${activeNodeIndex} / ${lines.length - 1}`}
                </span>
                <button
                  onClick={handleNext}
                  disabled={activeNodeIndex === lines.length - 1}
                  className="p-1 text-slate-500 hover:text-indigo-600 disabled:opacity-30 disabled:hover:text-slate-500 transition-all cursor-pointer"
                  title="Nächstes Element (Pfeiltaste rechts)"
                >
                  <ChevronRight className="w-4 h-4 stroke-[3px]" />
                </button>
              </div>
            )}

            {/* Actions: Edit Mode Toggle & Close */}
            <div className="flex items-center gap-2">
              {!isViewer && (
                <button
                  onClick={() => setIsEditMode(!isEditMode)}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-extrabold uppercase tracking-wider transition-all flex items-center gap-1.5 border cursor-pointer ${
                    isEditMode 
                      ? 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200' 
                      : 'bg-indigo-50 text-indigo-700 border-indigo-100 hover:bg-indigo-100'
                  }`}
                >
                  {isEditMode ? (
                    <>
                      <Eye className="w-3.5 h-3.5" />
                      <span>Präsentieren</span>
                    </>
                  ) : (
                    <>
                      <Edit className="w-3.5 h-3.5" />
                      <span>Bearbeiten</span>
                    </>
                  )}
                </button>
              )}
              <button
                onClick={onClose}
                className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-xl transition-all cursor-pointer"
                title="Schließen"
              >
                <X className="w-4 h-4 stroke-[2.5px]" />
              </button>
            </div>
          </div>

          {/* Modal Main Workspace */}
          <div className="flex-1 overflow-y-auto p-6 bg-slate-50/20">
            {isEditMode ? (
              /* --- EDIT MODE WORKSPACE --- */
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 h-full max-h-[65vh]">
                {/* Inputs side */}
                <div className="space-y-4 overflow-y-auto pr-1">
                  {/* Title */}
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">Folie-Überschrift</label>
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      className="w-full px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-800 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                      placeholder="Geben Sie eine Überschrift für diese Folie ein..."
                    />
                  </div>

                  {/* Markdown Content */}
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">Beschreibung (Markdown)</label>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => insertTemplate('formatting')}
                          className="px-2 py-0.5 text-[9px] font-bold bg-slate-100 text-slate-600 hover:bg-indigo-50 hover:text-indigo-600 rounded transition-all cursor-pointer border border-slate-200"
                          title="Fett / Kursiv Vorlage einfügen"
                        >
                          Formatierung
                        </button>
                        <button
                          type="button"
                          onClick={() => insertTemplate('list')}
                          className="px-2 py-0.5 text-[9px] font-bold bg-slate-100 text-slate-600 hover:bg-indigo-50 hover:text-indigo-600 rounded transition-all cursor-pointer border border-slate-200"
                          title="Liste Vorlage einfügen"
                        >
                          Liste
                        </button>
                        <button
                          type="button"
                          onClick={() => insertTemplate('table')}
                          className="px-2 py-0.5 text-[9px] font-bold bg-slate-100 text-slate-600 hover:bg-indigo-50 hover:text-indigo-600 rounded transition-all cursor-pointer border border-slate-200"
                          title="Tabelle Vorlage einfügen"
                        >
                          Tabelle
                        </button>
                      </div>
                    </div>
                    <textarea
                      value={markdown}
                      onChange={(e) => setMarkdown(e.target.value)}
                      rows={8}
                      className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-white text-slate-800 text-xs font-medium leading-relaxed font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                      placeholder="Schreiben Sie hier Details... Unterstützt Markdown:
# Überschrift
- Aufzählung
**Fetter Text**
| Spalte 1 | Spalte 2 |"
                    />
                  </div>

                  {/* Image Path */}
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">Bebilderung (Bild)</label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={imageUrl}
                        onChange={(e) => setImageUrl(e.target.value)}
                        className="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-800 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                        placeholder="Bild-URL einfügen..."
                      />
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={uploadLoading}
                        className="px-3.5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl border border-slate-200 font-bold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>{uploadLoading ? 'Komprimierung...' : 'Hochladen'}</span>
                      </button>
                      <input
                        type="file"
                        ref={fileInputRef}
                        onChange={handleImageUpload}
                        accept="image/*"
                        className="hidden"
                      />
                    </div>
                  </div>
                </div>

                {/* Live Preview Side */}
                <div className="flex flex-col border border-slate-200/80 rounded-2xl bg-slate-50/50 p-4 overflow-y-auto">
                  <span className="text-[9px] font-extrabold uppercase tracking-wider text-slate-400 mb-2">Live-Vorschau der Folie:</span>
                  <div className="bg-white rounded-xl border border-slate-100 p-5 shadow-xs flex-1 flex flex-col">
                    <h1 className="text-xl font-black text-slate-900 mb-3 tracking-tight font-sans border-b border-slate-100 pb-2">{title || 'Unbenannt'}</h1>
                    <div className="flex-1 flex flex-col md:flex-row gap-4">
                      <div className="flex-1">
                        <SimpleMarkdown content={markdown} />
                      </div>
                      {imageUrl && (
                        <div className="w-full md:w-1/3 shrink-0 rounded-xl overflow-hidden border border-slate-100 shadow-2xs max-h-[160px] relative bg-slate-50">
                          <img src={imageUrl} alt="Slide illustration" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              /* --- PRESENT MODE WORKSPACE --- */
              <div className="h-full flex flex-col md:flex-row gap-8 py-4 px-2 items-stretch">
                {/* Left side: Slide content (Title + Markdown) */}
                <div className="flex-1 flex flex-col justify-start min-w-0 pr-2">
                  <motion.div
                    key={activeNodeIndex + "-content"}
                    initial={{ opacity: 0, x: 20 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.25 }}
                    className="flex flex-col h-full"
                  >
                    {/* Big Slide Title */}
                    <h1 className="text-3xl font-black text-slate-900 font-sans tracking-tight leading-none mb-1">
                      {title}
                    </h1>
                    
                    {/* Subline badge */}
                    <div className="flex items-center gap-1.5 mt-2.5 mb-6">
                      <span className="text-[9px] font-extrabold uppercase tracking-widest bg-indigo-50 text-indigo-700 px-2.5 py-0.5 rounded-full border border-indigo-100/50">
                        {activeNodeIndex === 0 ? 'Hauptthema' : `Zweig ${activeNodeIndex}`}
                      </span>
                    </div>

                    {/* Markdown Body */}
                    <div className="flex-1 prose max-w-none overflow-y-auto pr-1">
                      <SimpleMarkdown content={markdown} />
                    </div>
                  </motion.div>
                </div>

                {/* Right side: Large styled Image */}
                {imageUrl && (
                  <motion.div
                    key={activeNodeIndex + "-image"}
                    initial={{ opacity: 0, scale: 0.98 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ duration: 0.3, delay: 0.1 }}
                    className="w-full md:w-2/5 shrink-0 rounded-2xl overflow-hidden shadow-lg border border-slate-100 flex items-center justify-center relative bg-slate-950/2 md:max-h-[50vh] min-h-[220px]"
                  >
                    <img
                      src={imageUrl}
                      alt={title}
                      className="w-full h-full object-cover transition-transform duration-300 hover:scale-102"
                      referrerPolicy="no-referrer"
                    />
                    {/* Visual gradient overlay */}
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-950/20 via-transparent to-transparent pointer-events-none" />
                  </motion.div>
                )}
              </div>
            )}
          </div>

          {/* Modal Footer (Control & Save Actions) */}
          <div className="border-t border-slate-100 px-6 py-4 flex items-center justify-between bg-slate-50/50">
            <div className="text-[10px] text-slate-400 font-bold flex items-center gap-1.5 select-none">
              <HelpCircle className="w-3.5 h-3.5" />
              <span>Tipp: Folien werden in Echtzeit für das Board und alle Teilnehmer synchronisiert.</span>
            </div>

            <div className="flex items-center gap-3">
              {isEditMode ? (
                <>
                  <button
                    onClick={() => setIsEditMode(false)}
                    className="px-4 py-2 text-xs font-bold text-slate-500 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-all cursor-pointer"
                  >
                    Abbrechen
                  </button>
                  <button
                    onClick={handleSave}
                    className="px-5 py-2.5 bg-indigo-600 text-white rounded-xl text-xs font-extrabold uppercase tracking-wider shadow-md shadow-indigo-600/15 hover:bg-indigo-700 transition-all flex items-center gap-1.5 cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Folie Speichern</span>
                  </button>
                </>
              ) : (
                <button
                  onClick={onClose}
                  className="px-5 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-xs font-extrabold uppercase tracking-wider shadow-sm transition-all cursor-pointer"
                >
                  Schließen
                </button>
              )}
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
