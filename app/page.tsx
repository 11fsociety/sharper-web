"use client";

import { useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

type Status = "idle" | "extracting" | "searching" | "drafting" | "done" | "error";

interface MemoData {
  thesis: string;
  founders: Array<{
    name: string;
    career_timeline: string;
    prior_exits: string;
    domain_years: number;
    public_trail: string;
  }>;
  market: {
    funding_velocity: string;
    comparables: Array<{
      name: string;
      stage: string;
      last_round: string;
      status: string;
    }>;
  };
  claims_audit: Array<{
    claim: string;
    status: string;
    source_url: string;
  }>;
  gaps: string[];
  hidden_competitors: Array<{
    name: string;
    threat_level: number;
    reasoning: string;
  }>;
  sharp_questions: string[];
  sources: string[];
}

interface Source {
  url: string;
  snippet: string;
}

export default function Home() {
  const [status, setStatus] = useState<Status>("idle");
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [company, setCompany] = useState("");
  const [founderBio, setFounderBio] = useState("");
  const [memoData, setMemoData] = useState<MemoData | null>(null);
  const [sources, setSources] = useState<Source[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files[0];
    if (file && file.type === "application/pdf") {
      setPdfFile(file);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setPdfFile(e.target.files[0]);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!pdfFile || !company) {
      setError("Please provide a PDF and company name");
      return;
    }

    setError(null);
    setStatus("extracting");

    try {
      const formData = new FormData();
      formData.append("pdf", pdfFile);
      formData.append("company", company);
      if (founderBio) {
        formData.append("founderBio", founderBio);
      }

      setStatus("searching");
      await new Promise((resolve) => setTimeout(resolve, 500));
      setStatus("drafting");

      const response = await fetch("/api/diligence", {
        method: "POST",
        body: formData,
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || "Failed to generate memo");
      }

      const data = await response.json();
      setMemoData(data.memo);
      setSources(data.sources);
      setStatus("done");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error");
      setStatus("error");
    }
  };

  const renderMemoMarkdown = () => {
    if (!memoData) return "";

    let markdown = `# Diligence Memo: ${company}\n\n`;
    markdown += `## Thesis\n\n${memoData.thesis}\n\n`;

    markdown += `## Founders\n\n`;
    if (memoData.founders.length > 0) {
      memoData.founders.forEach((founder) => {
        markdown += `**${founder.name}**\n`;
        markdown += `- Career: ${founder.career_timeline}\n`;
        markdown += `- Prior exits: ${founder.prior_exits}\n`;
        markdown += `- Domain experience: ${founder.domain_years} years\n`;
        markdown += `- Public trail: ${founder.public_trail}\n\n`;
      });
    } else {
      markdown += "Not found in available data\n\n";
    }

    markdown += `## Market\n\n`;
    markdown += `**Funding velocity:** ${memoData.market.funding_velocity}\n\n`;
    markdown += `**Comparables:**\n\n`;
    if (memoData.market.comparables.length > 0) {
      memoData.market.comparables.forEach((comp) => {
        markdown += `- **${comp.name}** - ${comp.stage}, ${comp.last_round} (${comp.status})\n`;
      });
    } else {
      markdown += "Not found in available data\n";
    }
    markdown += "\n";

    markdown += `## Claims Audit\n\n`;
    if (memoData.claims_audit.length > 0) {
      memoData.claims_audit.forEach((audit) => {
        const icon =
          audit.status === "verified"
            ? "✅"
            : audit.status === "contradicted"
            ? "❌"
            : "⚠️";
        markdown += `${icon} **${audit.claim}** (${audit.status})\n`;
        markdown += `Source: [${audit.source_url}](${audit.source_url})\n\n`;
      });
    } else {
      markdown += "No claims to audit\n\n";
    }

    markdown += `## Gaps\n\n`;
    if (memoData.gaps.length > 0) {
      memoData.gaps.forEach((gap) => {
        markdown += `- ${gap}\n`;
      });
    } else {
      markdown += "None identified\n";
    }
    markdown += "\n";

    markdown += `## Hidden Competitors\n\n`;
    if (memoData.hidden_competitors.length > 0) {
      memoData.hidden_competitors.forEach((comp) => {
        markdown += `- **${comp.name}** (Threat: ${comp.threat_level}/5) - ${comp.reasoning}\n`;
      });
    } else {
      markdown += "Not found in available data\n";
    }
    markdown += "\n";

    markdown += `## Sharp Questions\n\n`;
    if (memoData.sharp_questions.length > 0) {
      memoData.sharp_questions.forEach((q, idx) => {
        markdown += `${idx + 1}. ${q}\n`;
      });
    } else {
      markdown += "None generated\n";
    }
    markdown += "\n";

    markdown += `## Sources\n\n`;
    if (sources.length > 0) {
      sources.forEach((source) => {
        markdown += `- [${source.url}](${source.url})\n`;
      });
    } else {
      markdown += "None\n";
    }

    return markdown;
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col items-center py-12 px-4">
      <div className="max-w-4xl w-full">
        <div className="mb-12 text-center no-print">
          <h1 className="text-4xl font-bold mb-2 text-white">Sharper</h1>
          <p className="text-zinc-400">VC diligence memo generator</p>
        </div>

        {status === "idle" || status === "error" || status === "extracting" || status === "searching" || status === "drafting" ? (
          <form onSubmit={handleSubmit} className="bg-zinc-900 rounded-lg p-8 border border-zinc-800 no-print">
            <div className="mb-6">
              <label className="block text-sm font-medium mb-2 text-zinc-300">
                Pitch Deck PDF
              </label>
              <div
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                className={`border-2 border-dashed rounded-lg p-8 text-center transition-colors ${
                  isDragging
                    ? "border-zinc-400 bg-zinc-800"
                    : "border-zinc-700 bg-zinc-900/50"
                }`}
              >
                {pdfFile ? (
                  <div>
                    <p className="text-zinc-300 mb-2">{pdfFile.name}</p>
                    <button
                      type="button"
                      onClick={() => setPdfFile(null)}
                      className="text-sm text-zinc-500 hover:text-zinc-300"
                    >
                      Remove
                    </button>
                  </div>
                ) : (
                  <div>
                    <p className="text-zinc-400 mb-2">Drag and drop PDF here</p>
                    <p className="text-sm text-zinc-500 mb-4">or</p>
                    <input
                      type="file"
                      accept="application/pdf"
                      onChange={handleFileChange}
                      className="hidden"
                      id="pdf-upload"
                    />
                    <label
                      htmlFor="pdf-upload"
                      className="inline-block px-4 py-2 bg-zinc-800 text-zinc-200 rounded cursor-pointer hover:bg-zinc-700 transition-colors"
                    >
                      Choose file
                    </label>
                  </div>
                )}
              </div>
            </div>

            <div className="mb-6">
              <label htmlFor="company" className="block text-sm font-medium mb-2 text-zinc-300">
                Company Name
              </label>
              <input
                type="text"
                id="company"
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                className="w-full px-4 py-2 bg-zinc-800 border border-zinc-700 rounded text-zinc-100 focus:outline-none focus:border-zinc-500"
                placeholder="e.g., Acme Corp"
              />
            </div>

            <div className="mb-6">
              <label htmlFor="founderBio" className="block text-sm font-medium mb-2 text-zinc-300">
                Founder Bio (optional)
              </label>
              <textarea
                id="founderBio"
                value={founderBio}
                onChange={(e) => setFounderBio(e.target.value)}
                rows={4}
                className="w-full px-4 py-2 bg-zinc-800 border border-zinc-700 rounded text-zinc-100 focus:outline-none focus:border-zinc-500"
                placeholder="Additional founder background information..."
              />
            </div>

            {error && (
              <div className="mb-6 p-4 bg-red-900/20 border border-red-800 rounded text-red-400 text-sm">
                {error}
              </div>
            )}

            {(status === "extracting" || status === "searching" || status === "drafting") && (
              <div className="mb-6 p-4 bg-zinc-800 border border-zinc-700 rounded text-zinc-300 text-sm">
                {status === "extracting" && "Extracting deck content..."}
                {status === "searching" && "Searching web for company info..."}
                {status === "drafting" && "Drafting diligence memo..."}
              </div>
            )}

            <button
              type="submit"
              disabled={status === "extracting" || status === "searching" || status === "drafting"}
              className="w-full px-6 py-3 bg-zinc-100 text-zinc-900 rounded font-medium hover:bg-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {status === "extracting" || status === "searching" || status === "drafting"
                ? "Generating..."
                : "Generate Memo"}
            </button>
          </form>
        ) : null}

        {status === "done" && memoData && (
          <div className="bg-zinc-900 rounded-lg p-8 border border-zinc-800 memo-content">
            <div className="flex justify-between items-center mb-6 no-print">
              <h2 className="text-2xl font-bold text-white">Generated Memo</h2>
              <button
                onClick={() => window.print()}
                className="px-4 py-2 bg-zinc-800 text-zinc-200 rounded hover:bg-zinc-700 transition-colors"
              >
                Print / Save PDF
              </button>
            </div>
            <div className="prose prose-invert prose-zinc max-w-none">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>
                {renderMemoMarkdown()}
              </ReactMarkdown>
            </div>
            <div className="mt-8 pt-6 border-t border-zinc-800 no-print">
              <button
                onClick={() => {
                  setStatus("idle");
                  setPdfFile(null);
                  setCompany("");
                  setFounderBio("");
                  setMemoData(null);
                  setSources([]);
                }}
                className="px-4 py-2 bg-zinc-800 text-zinc-200 rounded hover:bg-zinc-700 transition-colors"
              >
                Generate Another
              </button>
            </div>
          </div>
        )}
      </div>

      <style jsx global>{`
        @media print {
          body {
            background: white;
          }
          .no-print {
            display: none !important;
          }
          .memo-content {
            background: white;
            border: none;
            color: black;
          }
          .prose-invert {
            color: black;
          }
          .prose-invert a {
            color: #0066cc;
          }
          .prose-invert h1,
          .prose-invert h2,
          .prose-invert h3,
          .prose-invert strong {
            color: black;
          }
        }
      `}</style>
    </div>
  );
}
