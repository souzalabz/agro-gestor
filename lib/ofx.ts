export type OfxTransaction = {
  fitid: string;
  postedAt: string;
  amountCents: number;
  memo: string | null;
  type: string | null;
};

export type OfxParseResult = {
  transactions: OfxTransaction[];
  skipped: number;
};

function decodeEntities(value: string): string {
  return value
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, code: string) =>
      String.fromCharCode(Number(code)),
    );
}

function extractTag(block: string, name: string): string | null {
  const match = new RegExp(
    `<\\s*${name}\\s*>([^<\\r\\n]*)`,
    "i",
  ).exec(block);
  const value = match?.[1]?.trim();
  return value && value.length > 0 ? value : null;
}

export function parseOfxDate(value: string | null): string | null {
  if (!value) return null;
  const digits = value.replace(/[^0-9]/g, "");
  if (digits.length < 8) return null;

  const year = Number(digits.slice(0, 4));
  const month = Number(digits.slice(4, 6));
  const day = Number(digits.slice(6, 8));
  const date = new Date(year, month - 1, day);

  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }

  return `${String(year).padStart(4, "0")}-${String(month).padStart(
    2,
    "0",
  )}-${String(day).padStart(2, "0")}`;
}

export function parseOfxAmount(value: string | null): number | null {
  if (!value) return null;
  let normalized = value.trim().replace(/\s/g, "");
  if (normalized.length === 0) return null;

  if (normalized.includes(",") && normalized.includes(".")) {
    if (normalized.lastIndexOf(",") > normalized.lastIndexOf(".")) {
      normalized = normalized.replace(/\./g, "").replace(",", ".");
    } else {
      normalized = normalized.replace(/,/g, "");
    }
  } else if (normalized.includes(",")) {
    normalized = normalized.replace(",", ".");
  }

  const amount = Number(normalized);
  if (!Number.isFinite(amount)) return null;

  const cents = Math.round(amount * 100);
  return cents === 0 ? null : cents;
}

export function parseOfx(content: string): OfxParseResult {
  const blocks = content
    .split(/<\s*STMTTRN\s*>/i)
    .slice(1)
    .map((block) => block.split(/<\s*\/\s*STMTTRN\s*>/i)[0]);

  const transactions: OfxTransaction[] = [];
  const seen = new Set<string>();
  let skipped = 0;

  blocks.forEach((block, index) => {
    const postedAt = parseOfxDate(extractTag(block, "DTPOSTED"));
    const amountCents = parseOfxAmount(extractTag(block, "TRNAMT"));

    if (!postedAt || amountCents === null) {
      skipped += 1;
      return;
    }

    const memoValue =
      extractTag(block, "MEMO") ?? extractTag(block, "NAME");
    const memo = memoValue ? decodeEntities(memoValue).trim() : null;
    const fitidValue = extractTag(block, "FITID");
    let fitid = fitidValue
      ? decodeEntities(fitidValue).trim()
      : `ofx-${postedAt}-${amountCents}-${index}`;

    if (seen.has(fitid)) {
      fitid = `${fitid}-${index}`;
    }
    seen.add(fitid);

    transactions.push({
      fitid,
      postedAt,
      amountCents,
      memo,
      type: extractTag(block, "TRNTYPE"),
    });
  });

  return { transactions, skipped };
}
