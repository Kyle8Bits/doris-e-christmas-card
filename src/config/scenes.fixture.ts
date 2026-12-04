// FROZEN CONTENT FIXTURE — do not edit to make a test pass.
//
// These nine strings are the messages exactly as the brief specifies them. The
// brief forbids translating, rewriting, shortening, or correcting them. If a
// test fails against this file, the change in scenes.ts is the bug.
//
// Scene 08 is stored as its two parts joined by a single space, matching the
// `message` field of that scene; its two-part reveal lives in text.parts.

export const CANONICAL_MESSAGES: readonly string[] = [
  "Chào bạn,",
  "tuy tôi không biết bạn là ai...",
  "Cũng chẳng biết một năm vừa qua, cuộc sống đã dịu dàng với bạn hay chưa.",
  "Nhưng dù năm qua có thế nào, hy vọng bạn vẫn tự hào về bản thân vì đã đi được đến hôm nay.",
  "Mong những điều bạn đang chờ đợi sẽ đến, những điều khiến bạn muộn phiền sẽ dần qua đi.",
  "Mong bạn có thêm nhiều khoảnh khắc khiến mình bất giác mỉm cười và cảm thấy cuộc sống thật đáng yêu.",
  "Mọi người hay chúc giáng sinh vui vẻ",
  "có người thì chúc mừng năm mới",
  "Nhưng mình thì chúc bạn, một năm thật hạnh phúc.",
] as const;

export const CANONICAL_FINALE_PARTS: readonly [string, string] = [
  "Nhưng mình thì chúc bạn,",
  "một năm thật hạnh phúc.",
] as const;
