# Website (Entwurf)

Statische Seite für „Rising Spin“. Konzept, Kosten und Livegang-Schritte: [docs/marketing/website.md](../docs/marketing/website.md).

- Ansehen: `python tools/website_serve.py` → http://localhost:8080/
- Links (App Store, Google Play, Steam, Discord, YouTube, Trailer-ID, GoatCounter): nur in `js/site.js` (`LINKS`) eintragen.
- Bilder/Schriften/Intros/Pressekit-ZIP neu erzeugen: `python tools/website_assets.py` (`--no-video`, `--no-fonts`). Die Intro-MP4s sind gitignored und müssen beim Upload mit.
- Presse & Let's Plays: Eintrag in `data/presse.json` ergänzen, dann `python tools/website_presse.py` (`--check` prüft die URLs). Schreibt `presse/berichte/` und `en/press/coverage/`, lädt YouTube-Vorschaubilder nach `img/presse/`.
- Platzhalter vor dem Livegang finden: `grep -rn "\[\[" website`
- QR-Pfade: `f1/`, `f2/`, `e1/`, `flyer/` (Weiterleitung mit UTM). Neue Variante = Ordner kopieren.

| Pfad | Inhalt |
|---|---|
| `index.html`, `en/index.html` | Startseite DE/EN |
| `presse/`, `en/press/` | Pressekit, Dateien und ZIPs in `presse/kit/` |
| `presse/berichte/`, `en/press/coverage/` | Presse & Let's Plays (aus `data/presse.json`) |
| `sitemap.xml` | Sitemap mit hreflang, in der Search Console einreichen |
| `impressum/` | Impressum (ausgefüllt) |
| `css/site.css` | Design „Goldene Stunde“ aus `scripts/ui_style.gd` |
| `img/`, `fonts/`, `video/` | erzeugt von `tools/website_assets.py` |

## Kauf-Push (`hooks/kauf.php`)

Meldet Käufe/Erstattungen der Vollversion per ntfy aufs Handy. Geheimnisse liegen nur auf dem Server in `~/rs-kauf/config.php` (außerhalb von `public_html`, sonst löscht der rsync-Deploy sie):
`<?php return ['token' => '…', 'ntfy_topic' => '…'];`

- Google Play: Pub/Sub-Push-Abo auf `https://rising-spin.com/hooks/kauf.php?k=<token>&q=google`
- Apple: Server Notifications V2, Production- und Sandbox-URL `https://rising-spin.com/hooks/kauf.php?k=<token>&q=apple`
- Apple-Signatur wird geprüft (x5c-Kette bis Apple Root CA G3), Google über den Token. Gespeichert werden nur Hashes der letzten 500 Meldungs-IDs (`~/rs-kauf/gesehen.txt`).
