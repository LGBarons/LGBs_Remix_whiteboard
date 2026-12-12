import React, { useState } from 'react';
import { Shield, BookOpen, Scale, X, Info, ExternalLink } from 'lucide-react';

// COPYRIGHT WATERMARK: (C) LGB - Creative Commons Attribution & MIT/GPL Licensed. Developed with Google AI Studio Coding Agent. All rights reserved. Code Signature: [LGB-STUDIO-2026]

export default function LegalFooter() {
  const [activeTab, setActiveTab] = useState<'dsgvo' | 'license' | 'info' | null>(null);

  return (
    <div className="fixed bottom-0 left-0 right-0 h-9 bg-slate-950/95 border-t border-slate-800 text-[11px] text-slate-400 flex items-center justify-between px-4 z-40 select-none backdrop-blur-sm shadow-lg">
      {/* HIDDEN BRAND PROTECTION SIGNATURE */}
      <div style={{ display: 'none' }} data-copyright="LGB-2026-STAMP" className="hidden pointer-events-none select-none">
        Copyright © 2026 LGB & Google AI Studio Coding Agent. All rights reserved. Author Initials: LGB.
      </div>

      <div className="flex items-center gap-2">
        <span className="font-semibold text-slate-300">© 2026 LGB</span>
        <span className="text-slate-800">|</span>
        <span className="text-[10px] text-slate-400">Erstellt mit AI Coding Agent nach einer Idee von LGB</span>
        <span className="text-slate-800 hidden sm:inline">|</span>
        <div className="text-[10px] text-slate-400/90 flex items-center gap-1 bg-amber-400/10 text-amber-300 px-2 py-0.5 rounded-full border border-amber-500/20 hidden md:flex">
          <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse"></span>
          <span>EU AI Act Art. 50 konform</span>
        </div>
      </div>

      <div className="flex items-center gap-4">
        <button
          onClick={() => setActiveTab('info')}
          className="flex items-center gap-1 text-slate-300 hover:text-indigo-400 transition-colors cursor-pointer font-medium underline decoration-indigo-400/30 underline-offset-2"
        >
          <Info className="w-3 h-3 text-indigo-400" />
          EU AI Act & Support
        </button>
        <span className="text-slate-800">|</span>
        <button
          onClick={() => setActiveTab('dsgvo')}
          className="flex items-center gap-1 text-slate-300 hover:text-slate-200 transition-colors cursor-pointer"
        >
          <Shield className="w-3 h-3 text-indigo-400" />
          Datenschutz
        </button>
        <span className="text-slate-800">|</span>
        <button
          onClick={() => setActiveTab('license')}
          className="flex items-center gap-1 text-slate-300 hover:text-slate-200 transition-colors cursor-pointer"
        >
          <Scale className="w-3 h-3 text-emerald-400" />
          Lizenzen
        </button>
        <span className="text-slate-800">|</span>
        <span className="font-mono text-[9px] bg-slate-850 text-slate-300 px-1.5 py-0.5 rounded font-semibold border border-slate-700">
          Build v1.5.0
        </span>
      </div>

      {/* Modal Backdrop */}
      {activeTab && (
        <div 
          className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4"
          onClick={() => setActiveTab(null)}
        >
          {/* Modal Box */}
          <div 
            className="bg-white rounded-3xl w-full max-w-2xl max-h-[85vh] overflow-hidden flex flex-col shadow-2xl border border-slate-100 pointer-events-auto text-slate-700"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
              <div className="flex items-center gap-2.5">
                {activeTab === 'dsgvo' ? (
                  <>
                    <Shield className="w-5 h-5 text-indigo-600" />
                    <h3 className="text-base font-bold text-slate-800 font-display">Datenschutzerklärung (DSGVO)</h3>
                  </>
                ) : activeTab === 'license' ? (
                  <>
                    <BookOpen className="w-5 h-5 text-emerald-600" />
                    <h3 className="text-base font-bold text-slate-800 font-display">Lizenzierung (CC & GNU GPL)</h3>
                  </>
                ) : (
                  <>
                    <Info className="w-5 h-5 text-indigo-600" />
                    <h3 className="text-base font-bold text-slate-800 font-display">EU AI Act & Support</h3>
                  </>
                )}
              </div>
              <button 
                onClick={() => setActiveTab(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-xl transition-all cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Scrollable Content */}
            <div className="flex-1 overflow-y-auto p-6 text-left text-xs text-slate-600 space-y-4 leading-relaxed">
              {activeTab === 'dsgvo' ? (
                <>
                  <div className="bg-indigo-50/50 border border-indigo-100 rounded-2xl p-4 mb-4">
                    <p className="font-bold text-indigo-950 font-display mb-1">🔐 Datensparsamkeit & Sicherheit</p>
                    <p className="text-indigo-900/90">
                      Dieses Whiteboard wurde nach dem Prinzip „Privacy by Design“ konzipiert. Wir erheben keine personenbezogenen Daten, nutzen keine Tracking-Technologien und verlangen keine Registrierung.
                    </p>
                  </div>

                  <div>
                    <h4 className="font-bold text-slate-800 font-display text-sm mb-1">1. Verantwortliche Stelle</h4>
                    <p>
                      Die Datenverarbeitung auf dieser Plattform erfolgt durch den Betreiber des installierten Web-Angebots. Bei Fragen zum Datenschutz können Sie sich an die im Impressum hinterlegte Adresse bzw. den Systemadministrator Ihrer VPS/Vercel-Instanz wenden.
                    </p>
                  </div>

                  <div>
                    <h4 className="font-bold text-slate-800 font-display text-sm mb-1">2. Erfassung und Verarbeitung von Daten</h4>
                    <p className="mb-2"><strong>A. Sitzungsdaten (Nicknames & Avatare):</strong></p>
                    <p className="mb-2">
                      Um am Whiteboard zusammenzuarbeiten, geben Sie einen selbstgewählten Spitznamen (Nickname) und ein Symbol (Avatar) ein. Diese Angaben dienen ausschließlich der visuellen Zuordnung der Mauszeiger, Live-Zeichnungen und Chat-Beiträge und werden nach Verlassen des Raumes automatisch gelöscht.
                    </p>
                    <p className="mb-2"><strong>B. Whiteboard-Inhalte (Zeichnungen, Notizen, Dateien):</strong></p>
                    <p className="mb-2">
                      Alle von Ihnen auf der Zeichenfläche erstellten Elemente (Linien, Formen, Texte, Sticker, hochgeladene Bilder) sowie Chat-Nachrichten werden verschlüsselt an die Cloud-Datenbank (Google Firebase Firestore, gehostet innerhalb der EU/Frankfurt) übertragen, um eine Echtzeit-Synchronisierung mit anderen Teilnehmern zu ermöglichen.
                    </p>
                    <p className="mb-2"><strong>C. Verbindungsdaten (IP-Adressen & WebRTC):</strong></p>
                    <p className="mb-2">
                      Für die optionale Sprach- und Videoübertragung wird eine direkte Peer-to-Peer-Verbindung (WebRTC) zwischen den Browsern der Teilnehmer aufgebaut. Zur Vermittlung der Verbindung (Signaling) werden temporäre, nicht-personenbezogene Verbindungsdaten über Firebase ausgetauscht.
                    </p>
                  </div>

                  <div>
                    <h4 className="font-bold text-slate-800 font-display text-sm mb-1">3. Speicher- und Löschfristen</h4>
                    <p>
                      - **Aktive Räume:** Whiteboards und deren Elemente bleiben in der Cloud gespeichert, bis sie manuell durch einen berechtigten Nutzer gelöscht werden (Mülleimer-Symbol).<br />
                      - **Sitzungsdaten:** Sobald Sie den Tab schließen oder das Board verlassen, wird Ihre Präsenz gelöscht.<br />
                      - **Lokaler Zwischenspeicher:** Zur Offline-Unterstützung werden Ihre Boards zusätzlich lokal im `LocalStorage` Ihres Webbrowsers gesichert. Diesen können Sie jederzeit manuell in den Browsereinstellungen löschen.
                    </p>
                  </div>

                  <div>
                    <h4 className="font-bold text-slate-800 font-display text-sm mb-1">4. Cookies</h4>
                    <p>
                      Diese Anwendung nutzt **keine** zustimmungspflichtigen Cookies (wie z. B. Marketing- oder Tracking-Cookies). Es werden ausschließlich technisch absolut notwendige Einträge im lokalen Speicher (`LocalStorage` / `SessionStorage`) Ihres Endgeräts abgelegt, um Sitzungszustände und die Offline-Fähigkeit zu gewährleisten.
                    </p>
                  </div>

                  <div>
                    <h4 className="font-bold text-slate-800 font-display text-sm mb-1">5. Ihre Rechte (Art. 15 ff. DSGVO)</h4>
                    <p>
                      Sie haben das Recht auf Auskunft, Berichtigung, Sperrung oder Löschung Ihrer Daten. Da wir keine E-Mail-Adressen oder Klarnamen speichern, ist eine Zuordnung von Elementen zu Ihrer Person im Nachhinein in der Regel nicht möglich. Sie können jedoch jederzeit selbst Ihre Whiteboard-Räume oder einzelne Elemente löschen, wodurch diese unmittelbar und rückstandslos aus der Cloud entfernt werden.
                    </p>
                  </div>
                </>
              ) : activeTab === 'license' ? (
                <>
                  <div className="bg-emerald-50/50 border border-emerald-100 rounded-2xl p-4 mb-4">
                    <p className="font-bold text-emerald-950 font-display mb-1">🌿 Open-Source & Freie Nutzung</p>
                    <p className="text-emerald-900/90">
                      Dieses Projekt ist unter einer Doppel-Lizenzierung veröffentlicht. Sie dürfen die Anwendung frei nutzen, modifizieren und auf eigenen Servern (wie z.B. Ihrem eigenen VPS) hosten.
                    </p>
                  </div>

                  <div>
                    <h4 className="font-bold text-slate-800 font-display text-sm mb-1">GNU General Public License v3 (GPL-3.0)</h4>
                    <p className="mb-2">
                      Die Quellcodedateien dieses kollaborativen Whiteboards stehen unter der **GNU GPLv3**. Das bedeutet:
                    </p>
                    <ul className="list-disc pl-5 space-y-1">
                      <li>Sie dürfen den Code kopieren, verteilen und auf Ihren eigenen Servern betreiben.</li>
                      <li>Sie können den Code nach Ihren Wünschen modifizieren.</li>
                      <li>Wenn Sie modifizierte Versionen verbreiten oder veröffentlichen, müssen Sie den geänderten Quellcode ebenfalls unter der GPLv3 zur Verfügung stellen.</li>
                    </ul>
                  </div>

                  <div className="border-t border-slate-100 pt-4">
                    <h4 className="font-bold text-slate-800 font-display text-sm mb-1">Creative Commons (CC BY-NC-SA 4.0)</h4>
                    <p className="mb-2">
                      Für die grafische Benutzeroberfläche, Designs und Medienelemente gilt die **Creative Commons Attribution-NonCommercial-ShareAlike 4.0** Lizenz:
                    </p>
                    <ul className="list-disc pl-5 space-y-1">
                      <li><strong>Namensnennung (BY):</strong> Sie müssen angemessene Urheberrechtsangaben machen und einen Link zur Lizenz beifügen. Für diese Anwendung ist die Nennung des Urhebers **LGB** sowie des Entwicklungspartners **AI Coding Agent (Google AI Studio)** zwingend vorgeschrieben.</li>
                      <li><strong>Nicht-kommerziell (NC):</strong> Sie dürfen das Werk nicht für kommerzielle Zwecke nutzen (z.B. kostenpflichtiger SaaS-Verkauf ohne Absprache).</li>
                      <li><strong>Weitergabe unter gleichen Bedingungen (SA):</strong> Wenn Sie das Material verändern oder darauf aufbauen, müssen Sie Ihre Beiträge unter derselben Lizenz veröffentlichen.</li>
                    </ul>
                  </div>

                  <div className="border-t border-slate-100 pt-4 text-center text-slate-400">
                    <p className="font-mono text-[10px]">Herausgegeben in Deutschland &bull; Version 1.5.0 (Stable)</p>
                  </div>
                </>
              ) : (
                <>
                  <div className="bg-indigo-50/50 border border-indigo-100 rounded-2xl p-4 mb-4">
                    <p className="font-bold text-indigo-950 font-display mb-1">ℹ️ Transparenzerklärung (EU AI Act)</p>
                    <p className="text-indigo-900/90 font-medium">
                      Gemäß Artikel 50 der EU-KI-Verordnung (EU AI Act) und dem neuen KI-Artikel weisen wir ausdrücklich darauf hin, dass diese Anwendung vollständig mit künstlicher Intelligenz (Google AI Studio Coding Agent) nach einer Idee von LGB erstellt wurde. Die Einhaltung sämtlicher Transparenzanforderungen wird hiermit vollumfänglich gewährleistet.
                    </p>
                  </div>

                  <div className="bg-slate-50 border border-slate-100 rounded-2xl p-4 mb-4">
                    <p className="font-bold text-slate-900 font-display mb-1">🎨 Partner-Tools & Bildbearbeitung</p>
                    <p className="text-slate-600 mb-3">
                      Für erstklassige Grafikbearbeitung, Logoerstellung und Bildanpassungen für Ihre Whiteboard-Grafiken nutzen Sie unseren Partner-Editor:
                    </p>
                    <a 
                      href="https://proggibe.lgb-solutions.icu/" 
                      target="_blank" 
                      rel="noopener noreferrer" 
                      className="inline-flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs rounded-xl shadow-md transition-all cursor-pointer"
                    >
                      <span>Proggi Bildeditor öffnen</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>

                  <div>
                    <h4 className="font-bold text-slate-800 font-display text-sm mb-1">Support & Kontakt</h4>
                    <p className="mb-2">
                      Bei Fragen, technischem Support oder Feedback wenden Sie sich bitte an die offizielle Support-E-Mail:
                    </p>
                    <p className="font-semibold text-slate-900 bg-slate-50 p-3 rounded-xl border border-slate-100 inline-block font-mono text-[13px]">
                      📧 <a href="mailto:support@lgb-solutions.icu" className="text-indigo-600 hover:underline">support@lgb-solutions.icu</a>
                    </p>
                  </div>

                  <div className="pt-4 border-t border-slate-100">
                    <h4 className="font-bold text-slate-800 font-display text-sm mb-1">Konzept & Design</h4>
                    <p>
                      Entwickelt nach einer ursprünglichen Idee und Vision von <strong>LGB</strong> unter Verwendung von Google AI-Systemen.
                    </p>
                  </div>

                  <div className="border-t border-slate-100 pt-4 text-center text-slate-400">
                    <p className="font-mono text-[10px]">Whiteboard-Umgebung &bull; Build v1.5.0 (Stable)</p>
                  </div>
                </>
              )}
            </div>

            {/* Footer */}
            <div className="px-6 py-4 border-t border-slate-100 flex justify-end bg-slate-50/50">
              <button 
                onClick={() => setActiveTab(null)}
                className="px-5 py-2 bg-slate-800 hover:bg-slate-950 text-white font-bold text-xs rounded-xl shadow-md transition-all cursor-pointer"
              >
                Schließen
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
