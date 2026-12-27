import { BarChart3, Bell, CheckCircle2 } from 'lucide-react';

interface PlaceholderPageProps {
  variant: 'reports' | 'reminders';
}

export function PlaceholderPage({ variant }: PlaceholderPageProps) {
  const isReminders = variant === 'reminders';

  const features = isReminders
    ? [
        'Μωβ header με γρήγορη προβολή εκκρεμοτήτων',
        'Κόκκινη προειδοποίηση καθυστέρησης σε χλμ ή μέρες',
        'Έτοιμα πρότυπα: Αλλαγή λαδιών, Τακτικό σέρβις, Ελαστικά, Ασφάλεια, Τέλη, Άδεια/ΚΤΕΟ',
        'Επαναλαμβανόμενες υπενθυμίσεις & συγχρονισμός με τις κάρτες του Ιστορικού',
      ]
    : [
        '6 υποκαρτέλες: Γενικά, Ανεφοδιασμός, Δαπάνη, Έσοδο, Επισκευή, Διαδρομή',
        'Φίλτρο ημερομηνιών & 4 κάρτες KPI (Υπόλοιπο, Απόσταση, Κόστος, Έσοδο)',
        'Μηνιαίο stacked bar chart εξόδων/εσόδων',
        'Donut chart σύγκρισης κόστους & line/area chart εξέλιξης χιλιομετρητή',
      ];

  return (
    <div className="max-w-3xl mx-auto pb-28 lg:pb-12">
      {isReminders && (
        <div
          className="px-5 py-6 text-white mb-4 shadow-sm"
          style={{ backgroundColor: 'var(--brand-purple)' }}
        >
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-white/15 flex items-center justify-center">
              <Bell className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold leading-tight">Υπενθυμίσεις</h1>
              <p className="text-xs text-white/80 mt-0.5">
                Έλεγχος συντήρησης & προθεσμιών οχήματος
              </p>
            </div>
          </div>
        </div>
      )}

      <div className="px-3.5 sm:px-5 pt-4">
        <div className="bg-card rounded-3xl border border-subtle p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div
              className={`w-12 h-12 rounded-2xl flex items-center justify-center text-white shrink-0 ${
                isReminders ? 'bg-[#5E35B1]' : 'bg-petrol'
              }`}
            >
              {isReminders ? <Bell className="w-6 h-6" /> : <BarChart3 className="w-6 h-6" />}
            </div>
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-muted">
                Προγραμματισμένο για Φάση 2
              </span>
              <h2 className="text-lg font-bold text-primary">
                {isReminders ? 'Οθόνη Υπενθυμίσεων' : 'Αναφορές & Γραφήματα'}
              </h2>
            </div>
          </div>

          <p className="text-sm text-secondary leading-relaxed">
            Στη <strong>Φάση 1</strong> εστιάζουμε στη βασική δομή, το Dark Mode, το Ιστορικό, τη φόρμα Ανεφοδιασμού και τη σύνδεση αποθήκευσης. Τα παρακάτω χαρακτηριστικά θα υλοποιηθούν αμέσως στη <strong>Φάση 2</strong>:
          </p>

          <ul className="space-y-2.5">
            {features.map((f) => (
              <li key={f} className="flex items-start gap-2.5 text-sm text-primary">
                <CheckCircle2 className="w-4 h-4 text-[#006978] dark:text-[#4dd0e1] shrink-0 mt-0.5" />
                <span>{f}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
