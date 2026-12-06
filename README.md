# Picture Selector

Fotos sichten, bewerten, taggen und sortieren – direkt auf der eigenen Festplatte, im Browser (Edge oder Chrome). Kein Server, keine Cloud, nichts wird hochgeladen.

## Starten

1. In **Microsoft Edge** oder **Google Chrome** öffnen: https://nicor977.github.io/PictureSelector/ (oder lokal `index.html` per Doppelklick).
2. **Bilderordner öffnen** und den Zugriff erlauben (Lesen und Schreiben).
3. Person wählen, die bewertet (z.B. Nico oder Simone).

Der Ordner `lib/` muss neben `index.html` liegen (EXIF-Leser, HEIC-Decoder und Karte).

## Was Version 1 kann

- Liest alle Unterordner ein: `.jpg`, `.jpeg`, `.png`, `.heic`, `.heif`. Videos und andere Dateien werden ignoriert.
- Sortiert alle Bilder nach Aufnahmezeit (EXIF), über alle Kameras und Handys hinweg. Ohne EXIF zählt das Dateidatum. Zeitkorrektur pro Kamera unter *Einstellungen*.
- Raster mit Vorschaubildern: unten links die eigenen Sterne mit Anfangsbuchstaben (z.B. „N:“), darunter die Sterne der anderen (z.B. „S:“), unten rechts der Dateiname (bei Platzmangel wird der Ordner zu „…\“). Vorschaubilder (werden im Browser zwischengespeichert) und Einzelansicht.
- **Sterne pro Person** (1–5), **Tags gemeinsam**. Filter nach Ordner, Sternen jeder Person (z.B. „Nico ≥ 4 und Simone ≥ 4“) und Tags.
- **Sterne-Übersicht** unter den Filtern: wie viele Bilder es gibt, wie viele davon ohne Sterne und wie viele mit 1, 2, 3, 4 oder 5 Sternen – für die gewählte Person und passend zum Ordner-/Tag-Filter. Ein Klick auf eine Zahl zeigt genau diese Bilder, ein zweiter Klick hebt den Filter wieder auf. Im Sterne-Filter gibt es dafür zusätzlich „= 1 ★“ bis „= 4 ★“.
- **Drehen und Spiegeln** (⟲ ⟳ ⇋ ⇵ in der Auswahlleiste und Einzelansicht, Strg+← / Strg+→, H, V): Bei JPG ändert das Tool nur die EXIF-Dreh-Kennzeichnung (verlustfrei, Explorer und andere Programme sehen es); JPG ganz ohne EXIF (z.B. WhatsApp) bekommt einen kleinen EXIF-Block. PNG wird pixelgenau neu gespeichert (PNG ist verlustfrei). HEIC wird nur in der Anzeige gedreht und das in `pictureselector.json` gemerkt (`"orient"`).
- **Verschieben** in einen Zielordner innerhalb des Hauptordners (auch neu anlegen). Gibt es den Namen im Ziel schon, wird `_1`, `_2` … angehängt, nie überschrieben.
- **Kopieren nach …** (Knopf „Kopieren …“ oder Taste C): z.B. nach einem Tag filtern, mit Strg+A alle auswählen und kopieren. Ziel ist entweder ein Ordner im Hauptordner (die Kopien erscheinen im Raster und behalten Sterne und Tags) oder mit „Anderen Ordner wählen …“ ein beliebiger Ordner außerhalb, etwa ein USB-Stick oder ein Ordner für das Fotobuch (dort landen nur die Dateien). Optional wird im Ziel ein neuer Unterordner angelegt. Die Originale bleiben unverändert, gleiche Namen bekommen `_1`, `_2` …, es wird nie überschrieben. Bei HEIC-Bildern, die nur im Picture Selector gedreht wurden, fehlt die Drehung in der Kopie (das Tool weist darauf hin).
- **Löschen = Verschieben nach `_Papierkorb/`** mit Ursprungspfad. In der Papierkorb-Ansicht kann man Bilder wiederherstellen. Endgültig löschen macht man selbst im Explorer.
- **Export/Import**: „Exportieren“ speichert die eigenen Sterne und alle Tags in eine Datei (z.B. `bewertungen-simone-2026-11-08.json`). Auf dem anderen Computer „Importieren“: Die Bilder werden über ihren Fingerabdruck zugeordnet, die Ordnerstruktur darf abweichen. Ein Import ändert nur die Sterne der exportierenden Person; Tags werden ergänzt.
- **Wiedererkennung** umbenannter oder verschobener Bilder: über Dateigröße + Prüfsumme der ersten 64 KB, sonst über EXIF (Aufnahmezeit mit Sekundenbruchteil, Hersteller, Modell, Bildgröße). Passen mehrere Bilder, fragt das Tool nach.
- Oberfläche auf Deutsch und Englisch.

- **Umbenennen nach Aufnahmezeit**: Bilder auswählen, „Umbenennen …“ (oder Taste R). Neuer Name `YYYYMMDD_HHmmss` aus der EXIF-Aufnahmezeit inkl. Zeitkorrektur der Kamera, Bilder aus derselben Sekunde bekommen `_1`, `_2` …, vorhandene Dateien werden nie überschrieben. Vorher zeigt eine Vorschau alle neuen Namen. Bilder ohne EXIF-Zeit (z.B. WhatsApp, Screenshots) bleiben unverändert, Bilder mit passendem Namen werden übersprungen. Sterne und Tags wandern mit.

- **Ort (GPS)**: Die Koordinaten aus den EXIF-Daten (JPG und HEIC) stehen in der Einzelansicht, mit Links zu OpenStreetMap und Google Maps. Bilder ohne GPS (z.B. per WhatsApp verschickt) haben einfach keinen Ort.
- **Karte** (Knopf „🗺 Karte“ oder Taste K): links eine Karte mit allen Bildern der aktuellen Auswahl, nahe beieinander liegende werden zu einem Kreis mit Zahl zusammengefasst. Das Raster rechts zeigt nur die Bilder im sichtbaren Kartenausschnitt; ein Klick auf einen Kreis zoomt hinein und filtert damit weiter. Klick auf einen Punkt zeigt Vorschau und markiert das Bild im Raster. „Nur Ausschnitt zeigen“ schließt die Karte und lässt den Filter stehen (Chip „📍 Kartenausschnitt“ mit ✕), „✕“ schließt die Karte ohne Filter. In der Einzelansicht zeigt „🗺 Auf Karte“ (oder K) das Bild auf der Karte. Die Kartenkacheln kommen von OpenStreetMap, dafür braucht es Internet.
- **Ortsnamen** („📍 Ortsnamen ermitteln …“ in der Karte): erst nach Knopfdruck und Bestätigung werden auf ca. 1 km gerundete Koordinaten an OpenStreetMap Nominatim geschickt (höchstens eine Anfrage pro Sekunde, keine Bilder, keine Dateinamen). Das Ergebnis (z.B. „Split, Kroatien“) wird in `pictureselector.json` gespeichert und danach ohne Internet genutzt: Filter „Ort“ (Land oder Stadt), Anzeige in der Einzelansicht und als Tag-Vorschlag im Tag-Dialog. Beim Export werden die Ortsnamen mitgegeben, damit der andere Computer nicht erneut nachschlagen muss.

## Tastatur

| Taste | Wirkung |
|---|---|
| ← → ↑ ↓ | Bild wechseln (Shift = Bereich auswählen) |
| 1–5 / 0 | Sterne setzen / entfernen (für alle ausgewählten Bilder) |
| Enter, Doppelklick | Einzelansicht |
| T | Tags |
| M | Verschieben |
| C | Kopieren nach … |
| R | Nach Aufnahmezeit umbenennen |
| Strg+← / Strg+→ | Links / rechts drehen |
| H / V | Horizontal / vertikal spiegeln |
| Entf | In den Papierkorb |
| Strg+A | Alle angezeigten auswählen |
| K | Karte ein-/ausblenden (Einzelansicht: Bild auf der Karte zeigen) |
| L | Einzelansicht: Leiste mit allen Bildern ein-/ausblenden |
| Esc | Schließen / Auswahl aufheben |

## Datenablage

Alles steht in `pictureselector.json` im gewählten Hauptordner. Die Bilder selbst ändert das Tool nur, wenn du es ausdrücklich willst: Verschieben, Umbenennen, Drehen/Spiegeln. Vor jedem Speichern wird der vorige Stand nach `pictureselector.bak.json` gesichert.

Zusätzlich legt das Tool im Ordner `_Protokoll` für jede Sitzung (jedes Öffnen des Ordners) eine eigene Datei an, z.B. `_Protokoll/2026-11-29_20-15-30.json`. Sie entsteht erst bei der ersten Änderung und enthält alle Änderungen dieser Sitzung (wer welche Sterne von wie vielen auf wie viele geändert hat, Tags hinzu/weg, Drehen, Verschieben/Umbenennen, jeweils mit Uhrzeit) und den vollständigen Stand danach. So bleibt nachvollziehbar, wann sich etwas geändert hat, und jeder frühere Stand lässt sich zurückholen: den Teil `data` der Datei als `pictureselector.json` speichern. Die Dateien werden nie automatisch gelöscht; bei 6.000 bewerteten Bildern ist eine etwa 1 MB groß.

```json
{
  "version": 1,
  "people": ["Nico", "Simone"],
  "tags": ["Urlaub Kroatien 2025"],
  "cameraOffsets": { "Canon EOS 250D": 3600 },
  "places": { "43.51,16.44": { "city": "Split", "region": "Splitsko-dalmatinska", "country": "Kroatien", "cc": "HR" } },
  "images": {
    "2025/Kroatien/IMG_0042.heic": {
      "stars": { "Nico": 4, "Simone": 5 },
      "tags": ["Urlaub Kroatien 2025"],
      "id": { "exif": "2025-08-14T10:22:31.45|Apple|iPhone 13|4032x3024", "quick": "3481233|9f2c1a7e" }
    }
  }
}
```

## Technik

- Eine HTML-Datei mit reinem JavaScript, kein Build-Schritt.
- File System Access API (nur Edge/Chrome).
- `lib/exifr.umd.js` – [exifr](https://github.com/MikeKovarik/exifr) 7.1.3 (MIT) zum Lesen der EXIF-Daten.
- `lib/leaflet/` – [Leaflet](https://leafletjs.com) 1.9.4 (BSD-2-Clause) und [Leaflet.markercluster](https://github.com/Leaflet/Leaflet.markercluster) 1.5.3 (MIT) für die Karte. Werden erst beim Öffnen der Karte geladen. Kartenkacheln: © OpenStreetMap-Mitwirkende.
- `lib/libheif-bundle.js` – [libheif-js](https://github.com/catdad-experiments/libheif-js) 1.19.8 (LGPL-3.0) zum Anzeigen von HEIC. Wird nur geladen, wenn HEIC-Dateien vorkommen; falls die Datei fehlt, wird sie von jsDelivr geladen.

## Veröffentlichen

Jeder Merge nach `main` veröffentlicht `index.html` und `lib/` automatisch auf GitHub Pages (`.github/workflows/pages.yml`). Einmalig nötig: *Settings → Pages → Source: GitHub Actions*.

## Tests

```bash
pip install pillow pillow-heif
python3 tests/make_testdata.py   # erzeugt Testbilder in tests/data
node tests/e2e.mjs               # Browser-Test mit Playwright/Chromium
```
