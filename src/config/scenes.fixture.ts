// FROZEN CONTENT FIXTURE — do not edit to make a test pass.
//
// These nine strings are the V2 English messages exactly as the brief specifies
// them. If a test fails against this file, the change in scenes.ts is the bug.
//
// Scene 08 is stored as its four lines joined by spaces, matching the `message`
// field of that scene. Those four lines are the content; how they are grouped
// into boxes is presentation and lives in text.parts, which currently reveals
// lines 0-2 together and line 3 alone.

export const CANONICAL_MESSAGES: readonly string[] = [
  "Dear friend, Christmas is here again.",
  "And just like that, you've made it through another year.",
  "Some days were filled with laughter, while others may have asked a little more of you.",
  "But take a moment to look back. Look how far you've come, how much you've grown, and how much you've overcome.",
  "Be proud of everything you've accomplished, no matter how big or small. Every little step counts.",
  "And for all the effort you put in, even when no one was watching, you deserve to be celebrated.",
  "Now that Christmas is here, give yourself a little time to rest, smile, and enjoy the beautiful things around you.",
  "May the coming year be kinder to you, filled with more laughter, beautiful moments, and dreams coming true.",
  "Somebody might wish you a Merry Christmas. Someone else might wish you a Happy New Year. But as for me, I wish you... A truly happy year.",
] as const;

/** The four canonical closing lines, in order. Not the box grouping. */
export const CANONICAL_FINALE_PARTS: readonly [string, string, string, string] = [
  "Somebody might wish you a Merry Christmas.",
  "Someone else might wish you a Happy New Year.",
  "But as for me, I wish you...",
  "A truly happy year.",
] as const;
