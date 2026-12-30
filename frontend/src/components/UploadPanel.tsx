"use client";

import { useRef, useState, type ChangeEvent, type SyntheticEvent } from "react";
import { uploadDocument, type UploadResponse } from "@/lib/api";

interface UploadPanelProps {
  onUploaded: (result: UploadResponse) => Promise<void> | void;
}

export default function UploadPanel({ onUploaded }: UploadPanelProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [threshold, setThreshold] = useState(0.55);
  const [nliThreshold, setNliThreshold] = useState(0.65);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<UploadResponse | null>(null);

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const selected = e.target.files?.[0] ?? null;
    setResult(null);
    if (selected && !selected.name.toLowerCase().endsWith(".pdf")) {
      setError("Only PDF files are supported.");
      setFile(null);
      return;
    }
    setError(null);
    setFile(selected);
  }

  async function handleSubmit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!file) {
      setError("Select a PDF file first.");
      return;
    }

    setIsUploading(true);
    setError(null);
    setResult(null);

    try {
      const uploadRes = await uploadDocument(file, threshold, nliThreshold);
      setResult(uploadRes);
      setFile(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      await onUploaded(uploadRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setIsUploading(false);
    }
  }

  return (
    <section className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-5">
      <form
        onSubmit={(e) => {
          void handleSubmit(e);
        }}
        className="space-y-4"
      >
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div className="flex-1">
            <label
              htmlFor="pdf-upload"
              className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-zinc-400"
            >
              Ingest PDF Document
            </label>
            <input
              ref={fileInputRef}
              id="pdf-upload"
              type="file"
              accept=".pdf,application/pdf"
              onChange={handleFileChange}
              className="block w-full cursor-pointer rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-300 file:mr-3 file:rounded-md file:border-0 file:bg-zinc-800 file:px-3 file:py-1 file:text-xs file:font-medium file:text-zinc-100 hover:file:bg-zinc-700"
            />
          </div>

          <button
            type="submit"
            disabled={isUploading || !file}
            className="rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:bg-zinc-800 disabled:text-zinc-500"
          >
            {isUploading ? "Analyzing PDF..." : "Upload & Verify"}
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 border-t border-zinc-800/80 pt-4 sm:grid-cols-2">
          <label className="block space-y-1.5">
            <div className="flex justify-between text-xs text-zinc-400">
              <span>Candidate Similarity (Bi-Encoder)</span>
              <span className="font-mono text-zinc-200">
                {threshold.toFixed(2)}
              </span>
            </div>
            <input
              type="range"
              min="0.30"
              max="0.95"
              step="0.05"
              value={threshold}
              onChange={(e) => setThreshold(Number(e.target.value))}
              className="w-full accent-indigo-500"
            />
          </label>

          <label className="block space-y-1.5">
            <div className="flex justify-between text-xs text-zinc-400">
              <span>NLI Confidence (Cross-Encoder)</span>
              <span className="font-mono text-zinc-200">
                {nliThreshold.toFixed(2)}
              </span>
            </div>
            <input
              type="range"
              min="0.40"
              max="0.95"
              step="0.05"
              value={nliThreshold}
              onChange={(e) => setNliThreshold(Number(e.target.value))}
              className="w-full accent-indigo-500"
            />
          </label>
        </div>

        {error && (
          <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-300">
            {error}
          </div>
        )}

        {result && (
          <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-300">
            Ingested <span className="font-medium">{result.title}</span>:{" "}
            {result.claims_extracted} claims extracted, {result.edges_created}{" "}
            edges created.
          </div>
        )}
      </form>
    </section>
  );
}