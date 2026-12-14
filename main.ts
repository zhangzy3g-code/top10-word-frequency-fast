// Fastest Top-10 Word Frequency Sprint (make.fun, Node 22, standard library only).
//
// Reads the single /input/<id>.in file, counts lowercase a-z words separated by
// whitespace, and writes the ten most frequent words to /output/<id>.out as
// "<word> <count>" lines, count descending, ties in ascending lexicographic
// (byte) order. With no /input directory it falls back to stdin/stdout, which
// only matters for local checks; grading always uses the files.
//
// How it is fast:
//  * One pass over the raw bytes; no split/match array of every word, and no
//    string is allocated for a word of at most 12 letters.
//  * Such a word is encoded as two fixed-width base-27 numbers: the first six
//    letters and the next six, each right-padded with zero digits (letters are
//    digits 1..26). The pair identifies the word exactly, and comparing pairs
//    numerically is the same as comparing the words lexicographically,
//    because a padding zero sorts before every letter, so a word that is a
//    prefix of another comes first. That makes tie-breaking free of decoding.
//  * Counts live in a small open-addressing hash table over typed arrays,
//    keyed by the encoded pair (both halves are compared, so hash collisions
//    can never merge two different words). Words longer than 12 letters are
//    counted in a Map keyed by the word itself, which is also exact; a plain
//    object would miscount words like "constructor", a Map does not.
//  * The top ten are selected by first finding the 10th-highest count, then
//    keeping only the lexicographically smallest words tied at that count.
//    Nothing is sorted or decoded beyond the handful of finalists, which
//    matters when there are tens of thousands of distinct words.
//  * If a quick sample shows very long words on average, byte-at-a-time
//    scanning in JavaScript stops paying: the text is then split and counted
//    with native string operations instead. Both paths are exact; the sample
//    only chooses the faster one.

const fs = require('node:fs');
const path = require('node:path');

const POW27 = [1, 27, 729, 19683, 531441, 14348907, 387420489];

// Decode a fixed-width encoded pair back into its word (finalists only).
function decodePair(a, b) {
  let word = '';
  for (let p = 5; p >= 0; p--) {
    const d = (a / POW27[p]) | 0;
    if (d !== 0) word += String.fromCharCode(96 + d);
    a -= d * POW27[p];
  }
  for (let p = 5; p >= 0; p--) {
    const d = (b / POW27[p]) | 0;
    if (d !== 0) word += String.fromCharCode(96 + d);
    b -= d * POW27[p];
  }
  return word;
}

// Encode the first 12 letters of a long word the same way, for comparisons
// against encoded short words. If the pairs are equal, the short word is a
// prefix of the long one (or both are long with a shared 12-letter prefix),
// and the caller falls back to comparing the full strings.
function encodeFirst12(word) {
  let a = 0;
  const la = Math.min(6, word.length);
  for (let i = 0; i < la; i++) a = a * 27 + (word.charCodeAt(i) - 96);
  a *= POW27[6 - la];
  let b = 0;
  const lb = Math.min(6, Math.max(0, word.length - 6));
  for (let i = 0; i < lb; i++) b = b * 27 + (word.charCodeAt(6 + i) - 96);
  b *= POW27[6 - lb];
  return [a, b];
}

// A finalist/candidate is [a, b, count, word], where word is the full string
// for words over 12 letters and null for encoded short words.
function candidateWord(c) {
  return c[3] !== null ? c[3] : decodePair(c[0], c[1]);
}

// Lexicographic comparison of two candidates (see the encoding note above).
function compareCandidates(x, y) {
  if (x[0] !== y[0]) return x[0] - y[0];
  if (x[1] !== y[1]) return x[1] - y[1];
  const xw = candidateWord(x);
  const yw = candidateWord(y);
  return xw < yw ? -1 : xw > yw ? 1 : 0;
}

// Given every distinct word as a candidate, return the top ten in answer
// order. Only the counts are scanned to find the threshold; words tied at
// the threshold count compete for the remaining places by lexicographic
// order in a bounded list, so a huge tie group costs one comparison each.
function selectTopTen(candidates) {
  if (candidates.length <= 10) {
    candidates.sort((x, y) => y[2] - x[2] || compareCandidates(x, y));
    return candidates;
  }
  // The 10th-highest count. topCounts stays ascending; a new entry is
  // inserted by shifting the smaller ones left instead of re-sorting all
  // ten on every update (which is every candidate when counts arrive in
  // increasing order).
  const topCounts = [];
  for (const c of candidates) {
    const v = c[2];
    if (topCounts.length < 10) {
      topCounts.push(v);
      if (topCounts.length === 10) topCounts.sort((p, q) => p - q);
    } else if (v > topCounts[0]) {
      let k = 0;
      while (k < 9 && topCounts[k + 1] < v) {
        topCounts[k] = topCounts[k + 1];
        k++;
      }
      topCounts[k] = v;
    }
  }
  const threshold = topCounts[0];
  // One pass: collect the words above the threshold, and keep only the ten
  // lexicographically smallest words tied at it (at most ten can be needed,
  // since at most nine words are above the 10th-highest count). A tie group
  // can hold tens of thousands of words; materialising all of them just to
  // scan them again would allocate an array that size for nothing.
  const greater = [];
  const chosen = [];
  for (const c of candidates) {
    if (c[2] > threshold) {
      greater.push(c);
    } else if (c[2] === threshold) {
      if (chosen.length < 10) {
        chosen.push(c);
        if (chosen.length === 10) chosen.sort(compareCandidates);
      } else if (compareCandidates(c, chosen[9]) < 0) {
        // Insert into the sorted ten, dropping the previous largest.
        let k = 9;
        while (k > 0 && compareCandidates(c, chosen[k - 1]) < 0) {
          chosen[k] = chosen[k - 1];
          k--;
        }
        chosen[k] = c;
      }
    }
  }
  const need = 10 - greater.length;
  if (chosen.length > need) {
    chosen.sort(compareCandidates); // no-op cost when already sorted (<=10)
    chosen.length = need;
  }
  const out = greater.concat(chosen);
  out.sort((x, y) => y[2] - x[2] || compareCandidates(x, y));
  return out;
}

function formatAnswer(top) {
  let text = '';
  for (const c of top) text += candidateWord(c) + ' ' + c[2] + '\n';
  return text;
}

// Main path: byte scan + encoded-pair hash table (+ Map for long words).
function solveByScanning(buf) {
  const n = buf.length;
  let capacity = 1024;
  while (capacity < n / 8) capacity <<= 1;
  let keysA = new Uint32Array(capacity);
  let keysB = new Uint32Array(capacity);
  let counts = new Uint32Array(capacity);
  let mask = capacity - 1;
  // Fibonacci hashing: the slot is the TOP bits of the multiplicative hash,
  // not the low bits a mask would take. Encoded short words share large
  // powers of 27 as factors (a one-letter word's first half is a multiple of
  // 27^5), so their low bits are highly structured and would cluster under
  // masking; the top bits of the product depend on every input bit.
  let shift = 32 - Math.log2(capacity); // capacity is a power of two
  const usedSlots = [];
  const longWords = new Map();

  const growTable = () => {
    const oldA = keysA, oldB = keysB, oldCounts = counts, oldUsed = usedSlots.slice();
    capacity <<= 1;
    mask = capacity - 1;
    shift--;
    keysA = new Uint32Array(capacity);
    keysB = new Uint32Array(capacity);
    counts = new Uint32Array(capacity);
    usedSlots.length = 0;
    for (const slot of oldUsed) {
      const a = oldA[slot], b = oldB[slot];
      let s = Math.imul(a ^ Math.imul(b, 0x9e3779b1), 2654435761) >>> shift;
      while (counts[s] !== 0) s = (s + 1) & mask;
      keysA[s] = a;
      keysB[s] = b;
      counts[s] = oldCounts[slot];
      usedSlots.push(s);
    }
  };

  let i = 0;
  while (i < n) {
    let c = buf[i];
    if (c < 97 || c > 122) { i++; continue; } // whitespace between words
    const start = i;
    // First six letters, then the next six; each half is padded afterwards.
    let a = 0, la = 0;
    while (c >= 97 && c <= 122 && la < 6) {
      a = a * 27 + (c - 96);
      i++; la++;
      c = i < n ? buf[i] : 0;
    }
    let b = 0, lb = 0;
    while (c >= 97 && c <= 122 && lb < 6) {
      b = b * 27 + (c - 96);
      i++; lb++;
      c = i < n ? buf[i] : 0;
    }
    if (c >= 97 && c <= 122) {
      // Longer than 12 letters: finish the word and count it by string.
      while (c >= 97 && c <= 122) {
        i++;
        c = i < n ? buf[i] : 0;
      }
      const word = buf.toString('latin1', start, i);
      longWords.set(word, (longWords.get(word) || 0) + 1);
      continue;
    }
    a *= POW27[6 - la];
    b *= POW27[6 - lb];
    let slot = Math.imul(a ^ Math.imul(b, 0x9e3779b1), 2654435761) >>> shift;
    for (;;) {
      if (counts[slot] === 0) {
        keysA[slot] = a;
        keysB[slot] = b;
        counts[slot] = 1;
        usedSlots.push(slot);
        if (usedSlots.length * 10 > capacity * 7) growTable();
        break;
      }
      if (keysA[slot] === a && keysB[slot] === b) {
        counts[slot]++;
        break;
      }
      slot = (slot + 1) & mask;
    }
  }

  const candidates = new Array(usedSlots.length + longWords.size);
  let j = 0;
  for (const slot of usedSlots) {
    candidates[j++] = [keysA[slot], keysB[slot], counts[slot], null];
  }
  for (const [word, count] of longWords) {
    const pair = encodeFirst12(word);
    candidates[j++] = [pair[0], pair[1], count, word];
  }
  return formatAnswer(selectTopTen(candidates));
}

// Long-word path: native split + Map. Exact for every input, just slower
// than scanning when words are short, because it allocates a string per word.
function solveBySplitting(buf) {
  const parts = buf.toString('latin1').split(/[^a-z]+/);
  const counts = new Map();
  for (let i = 0; i < parts.length; i++) {
    const word = parts[i];
    if (word) counts.set(word, (counts.get(word) || 0) + 1);
  }
  const candidates = new Array(counts.size);
  let j = 0;
  for (const [word, count] of counts) {
    const pair = encodeFirst12(word);
    candidates[j++] = [pair[0], pair[1], count, word];
  }
  return formatAnswer(selectTopTen(candidates));
}

// Sample three small windows to estimate the average word length. Only used
// to pick between the two exact paths above.
function averageWordLength(buf) {
  const n = buf.length;
  let letters = 0, words = 0;
  const offsets = [0, (n / 2) | 0, Math.max(0, n - 4096)];
  for (const offset of offsets) {
    const end = Math.min(n, offset + 4096);
    let inWord = false;
    for (let i = offset; i < end; i++) {
      const c = buf[i];
      if (c >= 97 && c <= 122) {
        letters++;
        if (!inWord) { words++; inWord = true; }
      } else {
        inWord = false;
      }
    }
  }
  return words === 0 ? 0 : letters / words;
}

function solve(buf) {
  if (buf.length > 65536 && averageWordLength(buf) > 14) {
    return solveBySplitting(buf);
  }
  return solveByScanning(buf);
}

function main() {
  let inputName = null;
  try {
    for (const name of fs.readdirSync('/input')) {
      if (name.endsWith('.in')) { inputName = name; break; }
    }
  } catch {
    inputName = null; // no /input directory: local stdin fallback below
  }
  if (inputName !== null) {
    const answer = solve(fs.readFileSync(path.join('/input', inputName)));
    fs.mkdirSync('/output', { recursive: true });
    fs.writeFileSync(path.join('/output', inputName.slice(0, -3) + '.out'), answer);
  } else {
    process.stdout.write(solve(fs.readFileSync(0)));
  }
}

main();
