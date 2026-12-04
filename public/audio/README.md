# Audio

This directory ships **empty on purpose**.

The experience uses one looping instrumental track, loaded as `ambient.m4a`, played through a plain
`HTMLAudioElement`. It is **muted by default** and only starts after the user's first tap.

A missing file here is a normal, fully-handled state: `AudioController` swallows the 404, the mute
control stays hidden, and all nine scenes remain reachable. Audio can never block a release.

To enable sound, drop a file named `ambient.m4a` here. Requirements:

| Property | Value |
| --- | --- |
| Format | AAC in an `.m4a` container (best iOS Safari support). An `.ogg` sibling is optional. |
| Length | 60-120 s, seamless loop |
| Bitrate | ~96 kbps mono — keep the file under 900 KB |
| Character | Soft Christmas instrumental. No sudden transients; it must sit under the story, not on top of it. |
| Licence | **Must be explicitly cleared for public web use.** This is the project owner's call; nothing in the build downloads or bundles a track. |

See `docs/SPECS.md` section 11 for the full audio specification.
