import { BedrockRuntimeClient, InvokeModelCommand } from "@aws-sdk/client-bedrock-runtime";
import { NextRequest, NextResponse } from "next/server";
import { search } from "duck-duck-scrape";
import { PDFParse } from "pdf-parse";

export const maxDuration = 60;

interface SearchResult {
  url: string;
  title: string;
  body: string;
  retrieved_at: string;
}

async function extractPdfText(buffer: Buffer): Promise<string> {
  const parser = new PDFParse({ data: buffer });
  const result = await parser.getText();
  return result.text;
}

async function searchWeb(query: string, maxResults: number = 5): Promise<SearchResult[]> {
  const results: SearchResult[] = [];

  try {
    const searchResults = await search(query, { safeSearch: 0 });
    const resultsArray = searchResults.results.slice(0, maxResults);

    for (const result of resultsArray) {
      results.push({
        url: result.url,
        title: result.title,
        body: result.description,
        retrieved_at: new Date().toISOString(),
      });
    }
  } catch (error) {
    console.error(`Search error for '${query}':`, error);
  }

  return results;
}

interface MemoData {
  thesis: string;
  founders: Array<Record<string, unknown>>;
  market: Record<string, unknown>;
  claims_audit: Array<Record<string, unknown>>;
  gaps: string[];
  hidden_competitors: Array<Record<string, unknown>>;
  sharp_questions: string[];
  sources: string[];
}

async function generateMemo(
  company: string,
  pitchContent: string,
  founderContent: string,
  searchResults: SearchResult[]
): Promise<MemoData> {
  const client = new BedrockRuntimeClient({
    region: process.env.AWS_REGION || "us-east-1",
    credentials: {
      accessKeyId: process.env.AWS_ACCESS_KEY_ID || "",
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || "",
    },
  });

  const searchContext = searchResults
    .map(
      (r) =>
        `Source: ${r.url}\nTitle: ${r.title}\nSnippet: ${r.body}`
    )
    .join("\n\n");

  const prompt = `You are a VC analyst. Generate a 1-page diligence memo for ${company}.

PITCH CONTENT:
${pitchContent}

FOUNDER BIO (if available):
${founderContent || "Not provided"}

WEB SEARCH RESULTS:
${searchContext}

Generate a structured JSON memo with these fields:

1. "thesis": 3-sentence neutral summary of what the company does (no marketing fluff)
2. "founders": Array of objects with: name, career_timeline, prior_exits, domain_years, public_trail (GitHub/papers/etc)
3. "market": Object with:
   - "funding_velocity": Last 12-month funding in adjacent space
   - "comparables": Array of 5 closest comparables with: name, stage, last_round, status (active/dead/acquired)
4. "claims_audit": Array of objects with: claim (text), status (verified/unverifiable/contradicted), source_url
5. "gaps": Array of strings - claims founder DIDN'T make that partner should ask (retention, churn, CAC, runway, hiring)
6. "hidden_competitors": Array of 3 objects with: name, threat_level (1-5), reasoning
7. "sharp_questions": Array of 5 strings - specific questions derived from gaps/audit
8. "sources": Array of all URLs used

CRITICAL RULES:
- Every fact must cite a source URL. No source = don't include the fact.
- Mark claims as "unverifiable" if you can't find contradicting or confirming evidence.
- Do not hallucinate. If info isn't in pitch or search results, say "not found in available data".
- Be direct and skeptical, not promotional.

Return ONLY valid JSON, no other text.`;

  try {
    const command = new InvokeModelCommand({
      modelId: "global.anthropic.claude-opus-4-7",
      body: JSON.stringify({
        anthropic_version: "bedrock-2023-05-31",
        max_tokens: 4096,
        messages: [{ role: "user", content: prompt }],
      }),
    });

    const response = await client.send(command);
    const responseBody = JSON.parse(new TextDecoder().decode(response.body));
    let content = responseBody.content[0].text;

    if (content.includes("```json")) {
      content = content.split("```json")[1].split("```")[0].trim();
    } else if (content.includes("```")) {
      content = content.split("```")[1].split("```")[0].trim();
    }

    const memoData = JSON.parse(content);
    return memoData;
  } catch (error) {
    throw new Error(`Bedrock call failed: ${error}`);
  }
}

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const pdfFile = formData.get("pdf") as File | null;
    const company = formData.get("company") as string;
    const founderBio = formData.get("founderBio") as string;

    if (!pdfFile || !company) {
      return NextResponse.json(
        { error: "Missing required fields: pdf and company" },
        { status: 400 }
      );
    }

    const pdfBuffer = Buffer.from(await pdfFile.arrayBuffer());
    const pitchContent = await extractPdfText(pdfBuffer);

    const searchQueries = [
      `${company} founders`,
      `${company} startup funding`,
      `${company} competitors`,
      `${company} market size`,
    ];

    const searchResults: SearchResult[] = [];
    for (const query of searchQueries) {
      const results = await searchWeb(query, 5);
      searchResults.push(...results);
    }

    const memoData = await generateMemo(
      company,
      pitchContent,
      founderBio || "",
      searchResults
    );

    const sources = searchResults.map((r) => ({
      url: r.url,
      snippet: r.body,
    }));

    return NextResponse.json({ memo: memoData, sources });
  } catch (error) {
    console.error("Error generating memo:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unknown error" },
      { status: 500 }
    );
  }
}
