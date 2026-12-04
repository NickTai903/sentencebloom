export type DiffOpKind = 'equal' | 'replace' | 'delete' | 'insert' | 'reorder';

export interface DiffToken {
  kind: DiffOpKind;
  originalText: string;
  correctedText: string;
}

export interface SentenceDiffResult {
  tokens: DiffToken[];
  hasChanges: boolean;
  summary: {
    replacements: number;
    deletions: number;
    insertions: number;
    reorders: number;
  };
}

function tokenizeWords(input?: string | null): string[] {
  const trimmed = (typeof input === 'string' ? input : String(input ?? '')).trim();
  if (!trimmed) return [];
  // Keep words and attached punctuation cleanly split so word-level replacement is readable
  return trimmed.match(/[A-Za-z0-9']+|[.,!?;:"()\-]+/g) ?? trimmed.split(/\s+/);
}

function isPunctuation(token: string): boolean {
  return /^[.,!?;:"()\-]+$/.test(token);
}

export function joinTokensForDisplay(tokens: string[]): string {
  let out = '';
  for (const tok of tokens) {
    if (!out) {
      out = tok;
    } else if (/^[.,!?;:)]+$/.test(tok)) {
      out += tok;
    } else if (out.endsWith('(')) {
      out += tok;
    } else {
      out += ' ' + tok;
    }
  }
  return out;
}

/**
 * Computes fine-grained word-level diff between original student sentence and corrected sentence.
 * Distinguishes replacements, deletions, insertions, and reordered tokens (never paints entire sentence red/green).
 */
export function computeWordDiff(original: string = '', corrected: string = ''): SentenceDiffResult {
  const origTokens = tokenizeWords(original);
  const corrTokens = tokenizeWords(corrected);

  const n = origTokens.length;
  const m = corrTokens.length;

  // DP table for LCS
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      if (origTokens[i].toLowerCase() === corrTokens[j].toLowerCase() && origTokens[i] === corrTokens[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  type RawOp = { type: 'equal' | 'delete' | 'insert'; text: string };
  const rawOps: RawOp[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (origTokens[i] === corrTokens[j]) {
      rawOps.push({ type: 'equal', text: origTokens[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      rawOps.push({ type: 'delete', text: origTokens[i] });
      i++;
    } else {
      rawOps.push({ type: 'insert', text: corrTokens[j] });
      j++;
    }
  }
  while (i < n) {
    rawOps.push({ type: 'delete', text: origTokens[i] });
    i++;
  }
  while (j < m) {
    rawOps.push({ type: 'insert', text: corrTokens[j] });
    j++;
  }

  // Detect reordered tokens (deleted word that appears as inserted word elsewhere in the sentence)
  const deletedLower = new Set(
    rawOps
      .filter((op) => op.type === 'delete' && !isPunctuation(op.text))
      .map((op) => op.text.toLowerCase())
  );
  const insertedLower = new Set(
    rawOps
      .filter((op) => op.type === 'insert' && !isPunctuation(op.text))
      .map((op) => op.text.toLowerCase())
  );
  const movedWords = new Set<string>();
  for (const w of deletedLower) {
    if (insertedLower.has(w)) movedWords.add(w);
  }

  // Group adjacent delete + insert blocks into replace or reorder tokens
  const merged: DiffToken[] = [];
  let idx = 0;
  while (idx < rawOps.length) {
    if (rawOps[idx].type === 'equal') {
      const equalBatch: string[] = [];
      while (idx < rawOps.length && rawOps[idx].type === 'equal') {
        equalBatch.push(rawOps[idx].text);
        idx++;
      }
      const joined = joinTokensForDisplay(equalBatch);
      merged.push({ kind: 'equal', originalText: joined, correctedText: joined });
      continue;
    }

    const delBatch: string[] = [];
    const insBatch: string[] = [];
    while (idx < rawOps.length && rawOps[idx].type !== 'equal') {
      if (rawOps[idx].type === 'delete') delBatch.push(rawOps[idx].text);
      else insBatch.push(rawOps[idx].text);
      idx++;
    }

    const delText = joinTokensForDisplay(delBatch);
    const insText = joinTokensForDisplay(insBatch);

    if (delBatch.length > 0 && insBatch.length > 0) {
      const delHasMoved = delBatch.some((t) => movedWords.has(t.toLowerCase()));
      const insHasMoved = insBatch.some((t) => movedWords.has(t.toLowerCase()));
      merged.push({
        kind: delHasMoved && insHasMoved ? 'reorder' : 'replace',
        originalText: delText,
        correctedText: insText,
      });
    } else if (delBatch.length > 0) {
      const isMoved = delBatch.some((t) => movedWords.has(t.toLowerCase()));
      merged.push({
        kind: isMoved ? 'reorder' : 'delete',
        originalText: delText,
        correctedText: '',
      });
    } else if (insBatch.length > 0) {
      const isMoved = insBatch.some((t) => movedWords.has(t.toLowerCase()));
      merged.push({
        kind: isMoved ? 'reorder' : 'insert',
        originalText: '',
        correctedText: insText,
      });
    }
  }

  const summary = {
    replacements: merged.filter((t) => t.kind === 'replace').length,
    deletions: merged.filter((t) => t.kind === 'delete').length,
    insertions: merged.filter((t) => t.kind === 'insert').length,
    reorders: merged.filter((t) => t.kind === 'reorder').length,
  };

  return {
    tokens: merged,
    hasChanges: merged.some((t) => t.kind !== 'equal'),
    summary,
  };
}
