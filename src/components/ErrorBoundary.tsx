"use client";

import { clearAllLocalData } from "@/lib/storage";
import { Component, type ReactNode } from "react";

export class ErrorBoundary extends Component<{ children?: ReactNode }, { failed: boolean; wipeFailed: boolean }> {
  state = { failed: false, wipeFailed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return <main className="shell main">
      <section className="panel stack" role="alert">
        <h1>We couldn&apos;t display your workspace.</h1>
        <p>Reset to start a fresh review. This clears the current draft.</p>
        {this.state.wipeFailed && <p>Could not clear your draft. Allow browser storage and retry.</p>}
        <button className="button primary" onClick={() => { const failed = !clearAllLocalData(); this.setState({ failed, wipeFailed: failed }); }}>Reset Workspace</button>
      </section>
    </main>;
  }
}
