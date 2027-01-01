import { useEffect, useRef, useState } from "react";
import { clearAllLocalData, exportSessionJson, importSessionJson, loadSession, maxSessionSize, sessionKey, type Session } from "@/lib/storage";

export function SessionControls({ session, restore, reset }: {
  session: Session;
  restore: (session: Session) => void;
  reset: () => void;
}) {
  const [notice, setNotice] = useState("");
  const [ready, setReady] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const request = useRef(0);
  const mounted = useRef(false);
  const wasActive = useRef(false);
  const active = !!(session.source || session.reply || session.claims.length || session.questions.length || session.audit.length);
  useEffect(() => {
    let cancelled = false;
    mounted.current = true;
    const saved = loadSession();
    queueMicrotask(() => {
      if (cancelled) return;
      if (saved?.ok) restore(saved.session);
      else if (saved) setNotice(saved.error);
      setReady(true);
    });
    return () => { cancelled = true; mounted.current = false; };
  }, [restore]);

  useEffect(() => {
    if (!ready) return;
    if (!active) {
      if (wasActive.current && !clearAllLocalData()) queueMicrotask(() => setNotice("Could not clear your saved draft. Allow browser storage and retry."));
      wasActive.current = false;
      return;
    }
    wasActive.current = true;
    try {
      localStorage.setItem(sessionKey, exportSessionJson(session));
    } catch {
      queueMicrotask(() => setNotice("Could not save this draft in your browser. Export a file to keep your work."));
    }
  }, [active, ready, session]);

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
      setNotice("Session imported. Quotes and approvals were checked again.");
    } catch {
      if (mounted.current && current === request.current) setNotice("Could not read this file. Choose a .briefready.json file and try again.");
    }
  }

  return <section className="session-controls actions" aria-label="Draft storage">
    <span className="muted">Drafts autosave on this device with detected contact details masked.</span>
    <button className="button secondary small" disabled={!active} onClick={download}>Export session</button>
    <input hidden ref={input} type="file" accept=".json" onChange={event => {
      const file = event.target.files?.[0];
      event.target.value = "";
      if (file) void read(file);
    }} />
    <button className="button secondary small" onClick={() => input.current?.click()}>Import session</button>
    <button className="button ghost small" onClick={() => {
      if (!window.confirm("Wipe the saved BriefReady draft and clear this workspace?")) return;
      if (clearAllLocalData()) reset();
      else setNotice("Could not wipe your draft. Allow browser storage and try again.");
    }}>Wipe Local Data</button>
    {notice && <div className="toast" role="alert">{notice}</div>}
  </section>;
}
