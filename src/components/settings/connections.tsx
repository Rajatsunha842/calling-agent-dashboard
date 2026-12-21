"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { saveConnectionAction, testConnectionAction } from "@/lib/settings-actions";
import { cn } from "@/lib/utils";

const plain = "inline-flex h-9 items-center rounded-md border bg-card px-3 text-sm font-medium hover:bg-accent disabled:opacity-50";
const field = "h-9 min-w-0 flex-1 rounded-lg border bg-card px-2 text-sm";

type Result = { ok: boolean; message: string } | null;
const Note = ({ result }: { result: Result }) => (result ? <p role="status" className={cn("text-sm", result.ok ? "text-foreground" : "text-destructive")}>{result.message}</p> : null);

function Row({ title, status, children }: { title: string; status: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2 border-b pb-4 last:border-0 last:pb-0">
      <div>
        <h4 className="text-sm font-semibold">{title}</h4>
        <p className="text-sm text-muted-foreground">{status}</p>
      </div>
      {children}
    </div>
  );
}

export function Connections({ status }: { status: { elevenLabs: { set: boolean; hint: string }; appsScript: { linkSet: boolean; secretSet: boolean } } }) {
  const router = useRouter();
  const [key, setKey] = useState("");
  const [link, setLink] = useState("");
  const [secret, setSecret] = useState("");
  const [results, setResults] = useState<Record<string, Result>>({});
  const [pending, startTransition] = useTransition();
  const run = (name: string, action: () => Promise<{ ok: boolean; message: string }>, after?: () => void) =>
    startTransition(async () => {
      setResults((r) => ({ ...r, [name]: null }));
      const done = await action();
      setResults((r) => ({ ...r, [name]: done }));
      if (done.ok) after?.();
      router.refresh();
    });

  return (
    <div className="flex flex-col gap-4">
      <Row title="ElevenLabs API key" status={status.elevenLabs.set ? `A key is saved (${status.elevenLabs.hint}). It is never shown again.` : "No key saved yet."}>
        <div className="flex flex-wrap gap-2">
          <input type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} placeholder={status.elevenLabs.set ? "Paste a new key to replace it" : "Paste your ElevenLabs API key"} aria-label="ElevenLabs API key" className={field} />
          <button type="button" disabled={pending || !key.trim()} onClick={() => run("el", () => saveConnectionAction("elevenlabs", key), () => setKey(""))} className={plain}>Save</button>
          <button type="button" disabled={pending || !status.elevenLabs.set} onClick={() => run("el", () => testConnectionAction("elevenlabs"))} className={plain}>Test</button>
        </div>
        <Note result={results.el ?? null} />
      </Row>

      <Row
        title="Google Sheet, through your Apps Script"
        status={
          status.appsScript.linkSet && status.appsScript.secretSet
            ? "A link and a secret are saved. They are never shown again."
            : status.appsScript.linkSet
              ? "A link is saved. The secret is still missing."
              : status.appsScript.secretSet
                ? "A secret is saved. The link is still missing."
                : "Nothing saved yet. The setup guide explains how to create the Apps Script."
        }
      >
        <div className="flex flex-wrap gap-2">
          <input type="url" autoComplete="off" value={link} onChange={(e) => setLink(e.target.value)} placeholder={status.appsScript.linkSet ? "Paste a new link to replace it" : "Paste the web app link, ending in /exec"} aria-label="Apps Script link" className={field} />
          <button type="button" disabled={pending || !link.trim()} onClick={() => run("link", () => saveConnectionAction("apps-script-link", link), () => setLink(""))} className={plain}>Save</button>
        </div>
        <Note result={results.link ?? null} />
        <div className="flex flex-wrap gap-2">
          <input type="password" autoComplete="off" value={secret} onChange={(e) => setSecret(e.target.value)} placeholder={status.appsScript.secretSet ? "Paste a new secret to replace it" : "Paste the secret"} aria-label="Secret" className={field} />
          <button type="button" disabled={pending || !secret.trim()} onClick={() => run("secret", () => saveConnectionAction("apps-script-secret", secret), () => setSecret(""))} className={plain}>Save</button>
          <button type="button" disabled={pending || !status.appsScript.linkSet || !status.appsScript.secretSet} onClick={() => run("secret", () => testConnectionAction("apps-script"))} className={plain}>Test</button>
        </div>
        <Note result={results.secret ?? null} />
      </Row>
    </div>
  );
}
