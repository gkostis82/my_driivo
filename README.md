# my_driivo

Ελληνική **Progressive Web App (PWA)** διαχείρισης οχημάτων στα πρότυπα του Drivvo, βελτιστοποιημένη για κινητό και Android tablet, με υποστήριξη **Light & Dark Mode** και **χωρίς διαφημίσεις**.

## Κατάσταση Υλοποίησης

- **Φάση 1 (Ολοκληρωμένη στο repo):**
  - Βασική δομή έργου (`React 19`, `TypeScript`, `Vite 6`, `Tailwind CSS v4`, `vite-plugin-pwa`)
  - Πετρόλ Light Mode & προσαρμοσμένο Dark Mode (επιλογή Φωτεινό / Σκοτεινό / Σύστημα)
  - Επάνω μπάρα με επιλογέα οχήματος (όνομα, μοντέλο, τρέχων χιλιομετρητής), αναζήτηση, συγχρονισμό & εξαγωγή
  - Κάτω μπάρα 4 καρτελών (`Ιστορικό`, `Αναφορές`, `Υπενθυμίσεις`, `Περισσότερα`) + κεντρικό `(+)` με 8 χρωματικές επιλογές (αριστερό rail σε Android tablet landscape)
  - Offline-first αποθήκευση σε **IndexedDB** (`Dexie.js`) με outbox `syncQueue`
  - **Συγχρονισμός Google Sheets** μέσω Google Apps Script (`google-apps-script/Code.gs`)
  - **Ιστορικό**: οριζόντιες κάρτες (εκτίμηση επόμενου ανεφοδιασμού & preview υπενθυμίσεων), κάθετο road-line timeline, μηνιαίες κάρτες Pro σύνοψης (σύνολο €, χλμ, `L/100km`, χλμ/ημέρα, σύγκριση αποδοτικότητας με προηγούμενο μήνα), κάρτες καταχωρήσεων
  - **Φόρμα Ανεφοδιασμού**: αυτόματος υπολογισμός 3ου πεδίου (`Τιμή/L` – `Κόστος` – `Λίτρα`), διακόπτης «Γεμίσατε τη δεξαμενή;», ένδειξη/προειδοποίηση τελευταίου χιλιομετρητή, επεξεργασία/διαγραφή
  - Εξαγωγή **JSON** (πλήρες backup) & **CSV** (συμβατό με Excel/Google Sheets, UTF-8)
  - Δοκιμαστικά (demo) δεδομένα 3 μηνών με επιλογή **εκκαθάρισης**

- **Φάση 2 (Επόμενη):** Δαπάνη, Έσοδο, Επισκευή, Διαδρομή, Καταγραφή χιλιομετρητή, Λίστα ελέγχου, Υπενθύμιση, πλήρης οθόνη Υπενθυμίσεων (μωβ header & πρότυπα) & Αναφορές (KPI κάρτες & 3 διαδραστικά γραφήματα).
- **Φάση 3:** Πολλαπλά οχήματα, προσαρμόσιμοι κατάλογοι, Import JSON & Drivvo CSV wizard.

## Τοπική εκτέλεση

```bash
npm install
npm test
npm run dev
```

Για production build (ρυθμισμένο για GitHub Pages `/my_driivo/`):

```bash
npm run build
npm run preview
```

## Σύνδεση Google Sheets (Apps Script)

1. Δημιουργήστε ένα νέο Google Sheet.
2. Ανοίξτε **Extensions → Apps Script** και επικολλήστε το [google-apps-script/Code.gs](google-apps-script/Code.gs).
3. *(Προαιρετικά)* Στο **Project Settings → Script Properties**, προσθέστε `SECRET_TOKEN` με ένα δικό σας μυστικό κωδικό.
4. Πατήστε **Deploy → New deployment → Web app**:
   - **Execute as:** Me
   - **Who has access:** Anyone
5. Αντιγράψτε το **Web App URL** μέσα από την εφαρμογή: **Περισσότερα → Συγχρονισμός Google Sheets**.

## Φιλοξενία στο GitHub Pages

Υπάρχει έτοιμο workflow στο [.github/workflows/deploy.yml](.github/workflows/deploy.yml). Στο GitHub repo ενεργοποιήστε **Settings → Pages → Source: GitHub Actions**. Μετά το push στο `main`, η εφαρμογή θα δημοσιευτεί στο:

`https://gkostis82.github.io/my_driivo/`