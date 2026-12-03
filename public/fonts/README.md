# Caption fonts

Bundled so the preview and the export (libass, `fontsdir`) draw the same letters.

| Font | Licence |
|---|---|
| Anton, Archivo Black, Bangers, Bebas Neue, Lilita One, Poppins Black, Great Vibes | SIL Open Font License 1.1 (`OFL.txt`) |
| Inter Black | SIL Open Font License 1.1; static instance (wght 900, opsz 32) of the Inter variable font, renamed "Inter Black" so libass and the preview find it by name |
| Inter Bold | SIL Open Font License 1.1; static instance (wght 700, opsz 32) of the Inter variable font, renamed "Inter Bold" (small words in front of the person, "Frente (peito)" style) |
| Permanent Marker | Apache License 2.0 |
| Abril Fatface, Black Ops One, Bungee, DM Serif Display, Monoton, Pacifico, Poppins ExtraBold, Press Start 2P, Righteous, Russo One, Staatliches | SIL Open Font License 1.1 (each family's licence with its copyright line in `licences/`; Poppins ExtraBold: `OFL.txt`) |
| Cormorant Garamond Medium | SIL Open Font License 1.1 (`licences/CormorantGaramond-OFL.txt`); static instance (wght 500) of the Cormorant Garamond variable font, renamed so libass finds it by name |
| Cinemex Italic | SIL Open Font License 1.1 (`licences/PlayfairDisplay-OFL.txt`); static instance (wght 600) of Playfair Display Italic. "Playfair Display" is a Reserved Font Name, so this modified version carries another name |
| Montserrat SemiBold | SIL Open Font License 1.1 (`licences/Montserrat-OFL.txt`); static instance (wght 600) of the Montserrat variable font |
| Luckiest Guy | Apache License 2.0 (`licences/luckiestguy-LICENSE.txt`) |
| Bodoni Old Money, Bodoni Old Money Italic | SIL Open Font License 1.1 (`licences/BodoniModa-OFL.txt`, no Reserved Font Name); static instances of the Bodoni Moda variable fonts at opsz 28 (the 96 pt hairlines vanish in video), wght 800 / italic wght 700, renamed so libass finds them by name |
| Didact Gothic | SIL Open Font License 1.1 (`licences/DidactGothic-OFL.txt`) |

Source: github.com/google/fonts.

Not bundled: **Birds of Paradise** (Marta style) is a personal-use font. The app reads it from the
Windows font folders when it is installed (`electron/fonts.cjs`) and copies it only into the
temporary export folder; without it the Marta keyword uses Great Vibes.
