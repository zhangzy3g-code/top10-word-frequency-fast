# Top-10 Word Frequency: Fast Node Kernel

[![make.fun competition](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![rank](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/zhangzy3g-code/top10-word-frequency-fast/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![reward](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/zhangzy3g-code/top10-word-frequency-fast/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)

Finds the ten most frequent lowercase words in a text stream, in pure
Node.js (standard library only). Entry for the
[make.fun competition](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636).

Approach: one pass over the raw bytes. Words of at most 12 letters are
encoded as two fixed-width base-27 numbers (first six letters, next six,
zero-padded), so the encoded pair identifies the word exactly and numeric
pair order is lexicographic word order. Counts live in an open-addressing
hash table over typed arrays keyed by that pair; longer words are counted
in a `Map` by string. The top ten are selected by count threshold plus a
bounded lexicographic tie-break, without sorting or decoding every distinct
word. When a sample shows very long words on average, the program switches
to a native split-and-`Map` path instead.
