import { Download, Upload, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { clearAllLocalData, exportSessionJson, importSessionJson, loadSession, maxSessionSize, sessionKey, type Session } from "@/lib/storage";

export function SessionControls({ session, restore, reset, lastSavedRef }: {
  session: Session;
  lastSavedRef: React.RefObject<string | null>;
  restore: (session: Session) => void;
  reset: () => void;
}) {
  const [notice, setNotice] = useState("");
  const [ready, setReady] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const request = useRef(0);
  const mounted = useRef(false);
  const restoring = useRef(false);
  const wasActive = useRef(false);
  const active = !!(session.source || session.reply || session.claims.length || session.questions.length || session.audit.length);
  useEffect(() => {
    let cancelled = false;
    mounted.current = true;
    // A restored tab must not write its own restore event back to other tabs.
    try { lastSavedRef.current = localStorage.getItem(sessionKey); } catch { /* loadSession reports unavailable storage */ }
    const saved = loadSession();
    const changed = (event: StorageEvent) => {
      if (event.key !== sessionKey && event.key !== null) return;
      if (localStorage.getItem(sessionKey) === lastSavedRef.current) return;
      request.current++;
      reset();
    };
    window.addEventListener("storage", changed);
    queueMicrotask(() => {
      if (cancelled) return;
      if (saved?.ok) { restoring.current = true; restore(saved.session); }
      else if (saved) setNotice(saved.error);
      setReady(true);
    });
    return () => { cancelled = true; mounted.current = false; window.removeEventListener("storage", changed); };
  }, [restore, reset, lastSavedRef]);

  useEffect(() => {
    if (!ready) return;
    if (restoring.current) {
      restoring.current = false;
      wasActive.current = active;
      return;
    }
    // A write can precede delivery of the other tab's storage event.
    try {
      if (localStorage.getItem(sessionKey) !== lastSavedRef.current) {
        queueMicrotask(reset);
        return;
      }
    } catch {
      if (active) queueMicrotask(() => setNotice("Could not save this draft in your browser. Export a file to keep your work."));
      return;
    }
    if (!active) {
      if (wasActive.current && !clearAllLocalData()) queueMicrotask(() => setNotice("Could not clear your saved draft. Allow browser storage and retry."));
      else lastSavedRef.current = null;
      wasActive.current = false;
      return;
    }
    wasActive.current = true;
    try {
      const raw = exportSessionJson(session);
      if (raw !== lastSavedRef.current) {
        localStorage.setItem(sessionKey, raw);
        lastSavedRef.current = raw;
      }
    } catch {
      queueMicrotask(() => setNotice("Could not save this draft in your browser. Export a file to keep your work."));
    }
  }, [active, ready, session, lastSavedRef, reset]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 6000);
    return () => clearTimeout(timer);
  }, [notice]);

  function download() {
    try {
      const file = new Blob([exportSessionJson(session)], { type: "application/json" });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(file);
      link.download = "project.briefready.json";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    } catch {
      setNotice("Could not export this draft. Check its size and try again.");
    }
  }

  async function read(file: File) {
    const current = ++request.current;
    if (file.size > maxSessionSize) return setNotice("Choose a BriefReady file smaller than 4 MB.");
    try {
      const result = importSessionJson(await file.text());
      if (!mounted.current || current !== request.current) return;
      if (!result.ok) return setNotice(result.error);
      if (active && !window.confirm("Replace this review and its saved draft with the imported session?")) return;
      restore(result.session);
      setNotice("Session imported. Review imported commitments before approving them again.");
    } catch {
      if (mounted.current && current === request.current) setNotice("Could not read this file. Choose a .briefready.json file and try again.");
    }
  }

  return <section className="session-controls actions" aria-label="Draft storage">

    <button aria-label="Export session" className="button ghost small" disabled={!active} onClick={download}><Download size={14} aria-hidden />Export session</button>
    <input hidden ref={input} type="file" accept=".json" onChange={event => {
      const file = event.target.files?.[0];
      event.target.value = "";
      if (file) void read(file);
    }} />
    <button aria-label="Import session" className="button ghost small" onClick={() => input.current?.click()}><Upload size={14} aria-hidden />Import session</button>
    <button className="button ghost small danger" onClick={() => {
      if (!window.confirm("Wipe the saved BriefReady draft and clear this workspace?")) return;
      if (clearAllLocalData(lastSavedRef.current)) reset();
      else setNotice("Could not wipe your draft. Allow browser storage and try again.");
    }}><Trash2 size={14} aria-hidden />Wipe Local Data</button>
    {notice && <div className="toast" role="alert">{notice}</div>}
  </section>;
}
