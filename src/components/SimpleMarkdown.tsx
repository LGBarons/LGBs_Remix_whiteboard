import React from 'react';

interface SimpleMarkdownProps {
  content: string;
}

export function SimpleMarkdown({ content }: SimpleMarkdownProps) {
  if (!content) return <p className="text-slate-400 italic">Keine Beschreibung hinterlegt.</p>;

  const lines = content.split('\n');
  const elements: React.ReactNode[] = [];
  let currentList: React.ReactNode[] = [];
  let tableRows: string[][] = [];
  let isInsideTable = false;

  const flushList = (key: string | number) => {
    if (currentList.length > 0) {
      elements.push(
        <ul key={`ul-${key}`} className="list-disc pl-5 mb-4 space-y-1.5 text-slate-700 leading-relaxed text-sm">
          {currentList}
        </ul>
      );
      currentList = [];
    }
  };

  const flushTable = (key: string | number) => {
    if (tableRows.length > 0) {
      const headers = tableRows[0];
      const rows = tableRows.slice(1);
      elements.push(
        <div key={`table-wrapper-${key}`} className="overflow-x-auto my-5 border border-slate-200/60 rounded-xl shadow-xs">
          <table className="min-w-full divide-y divide-slate-200 text-xs">
            <thead className="bg-slate-50/80">
              <tr>
                {headers.map((h, i) => (
                  <th key={i} className="px-4 py-3 text-left font-extrabold text-slate-600 uppercase tracking-wider">
                    {parseInline(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-slate-100">
              {rows.map((row, rIdx) => (
                <tr key={rIdx} className={rIdx % 2 === 1 ? 'bg-slate-50/30' : 'bg-white'}>
                  {row.map((cell, cIdx) => (
                    <td key={cIdx} className="px-4 py-2.5 text-slate-700 font-medium">
                      {parseInline(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      tableRows = [];
      isInsideTable = false;
    }
  };

  // Helper to parse bold (**text**) and italic (*text*) inline
  function parseInline(text: string): React.ReactNode {
    let parts: React.ReactNode[] = [text];

    // Parse Bold: **text**
    const boldRegex = /\*\*(.*?)\*\*/g;
    let boldMatch;
    let tempParts: React.ReactNode[] = [];
    for (const part of parts) {
      if (typeof part !== 'string') {
        tempParts.push(part);
        continue;
      }
      let lastIndex = 0;
      let match;
      boldRegex.lastIndex = 0;
      while ((match = boldRegex.exec(part)) !== null) {
        if (match.index > lastIndex) {
          tempParts.push(part.substring(lastIndex, match.index));
        }
        tempParts.push(<strong key={match.index} className="font-extrabold text-slate-900">{match[1]}</strong>);
        lastIndex = boldRegex.lastIndex;
      }
      if (lastIndex < part.length) {
        tempParts.push(part.substring(lastIndex));
      }
    }
    parts = tempParts;

    // Parse Italic: *text*
    const italicRegex = /\*(.*?)\*/g;
    tempParts = [];
    for (const part of parts) {
      if (typeof part !== 'string') {
        tempParts.push(part);
        continue;
      }
      let lastIndex = 0;
      let match;
      italicRegex.lastIndex = 0;
      while ((match = italicRegex.exec(part)) !== null) {
        if (match.index > lastIndex) {
          tempParts.push(part.substring(lastIndex, match.index));
        }
        tempParts.push(<em key={match.index} className="italic text-slate-800">{match[1]}</em>);
        lastIndex = italicRegex.lastIndex;
      }
      if (lastIndex < part.length) {
        tempParts.push(part.substring(lastIndex));
      }
    }
    parts = tempParts;

    return <>{parts}</>;
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();

    // Check Table
    if (line.startsWith('|') && line.endsWith('|')) {
      flushList(i);
      isInsideTable = true;
      // Parse table cells
      const cells = line
        .split('|')
        .slice(1, -1)
        .map((c) => c.trim());
      
      // Skip separator row (e.g. |---|---|)
      const isSeparator = cells.every((c) => /^:-*|-*:|:-*:|-+$/.test(c));
      if (!isSeparator) {
        tableRows.push(cells);
      }
      continue;
    } else {
      if (isInsideTable) {
        flushTable(i);
      }
    }

    // Headings
    if (line.startsWith('# ')) {
      flushList(i);
      elements.push(
        <h1 key={i} className="text-2xl font-black text-slate-900 tracking-tight mt-5 mb-3 border-b border-slate-100 pb-1.5 font-sans">
          {parseInline(line.substring(2))}
        </h1>
      );
    } else if (line.startsWith('## ')) {
      flushList(i);
      elements.push(
        <h2 key={i} className="text-lg font-extrabold text-slate-800 tracking-tight mt-4 mb-2 font-sans">
          {parseInline(line.substring(3))}
        </h2>
      );
    } else if (line.startsWith('### ')) {
      flushList(i);
      elements.push(
        <h3 key={i} className="text-base font-bold text-slate-800 tracking-tight mt-3 mb-1.5 font-sans">
          {parseInline(line.substring(4))}
        </h3>
      );
    } 
    // Unordered List Items
    else if (line.startsWith('- ') || line.startsWith('* ')) {
      currentList.push(
        <li key={i} className="leading-relaxed">
          {parseInline(line.substring(2))}
        </li>
      );
    } 
    // Empty Line
    else if (line === '') {
      flushList(i);
      elements.push(<div key={i} className="h-3" />);
    } 
    // Normal Paragraph
    else {
      flushList(i);
      elements.push(
        <p key={i} className="text-sm text-slate-600 font-medium leading-relaxed mb-3.5">
          {parseInline(line)}
        </p>
      );
    }
  }

  // Final flush
  flushList('final');
  if (isInsideTable) {
    flushTable('final');
  }

  return <div className="space-y-1">{elements}</div>;
}
