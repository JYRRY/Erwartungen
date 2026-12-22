// Deutsche Texte. Gleiche Schlüssel wie in texts.js.
import { CHANNEL_LINK, MAX_FILE_MB, MAX_PROOFS } from './config.js';
import { esc } from './texts.js';

const CHANNEL_HTML = `<a href="${CHANNEL_LINK}">JYRY GROUP</a>`;
const QUESTIONS =
  '1- Wie hieß dein Thema in <b>Teil 1</b>?\n' +
  '2- Wie hieß dein Thema in <b>Teil 2</b>?\n' +
  '3- Welche <b>Version der Leitpunkte (Fragen)</b> hattest du, besonders in <b>Teil 2</b>?\n\n' +
  'Wenn du die Version nicht kennst, bitte den Admin, dir alle Versionen zu zeigen, und wähle deine aus.';

export const de = {
  b: {
    subscribed: '✅ Ich bin beigetreten',
    noUsername: '❓ Kein Benutzername? Hier klicken',
    usernameDone: '✅ Benutzername erstellt',
    resume: '▶️ Offene Anfrage fortsetzen',
    new: '➕ Prüfungstermin melden',
    change: '🔄 Institut hat verschoben/abgesagt',
    status: '📋 Meine Termine',
    why: '💡 Warum ist das wichtig?',
    whyThis: '💡 Warum machen wir das?',
    prev: '◀️ Zurück',
    next: 'Weiter ▶️',
    otherBranch: '✍️ Mein Standort fehlt in der Liste',
    backToCountries: '↩️ Zurück zu den Ländern',
    openDate: '📅 Datum eingeben',
    cancel: '❌ Abbrechen',
    submit: '✅ An den Admin senden',
    restart: '✏️ Neu beginnen',
    postpone: '📅 Auf neues Datum verschoben',
    cancelExam: '🚫 Termin abgesagt',
    contactAdmin: '✉️ Admin kontaktieren',
    newRequest: '🔁 Neue Anfrage',
  },
  commands: [
    ['start', 'Hauptmenü'],
    ['termin', 'Prüfungstermin melden'],
    ['change', 'Institut hat verschoben oder abgesagt'],
    ['status', 'Meine Termine'],
    ['warum', 'Warum ist deine Erfahrung wichtig?'],
    ['email', 'E-Mail ändern'],
    ['arabic', 'العربية – Arabisch'],
    ['deutsch', 'Deutsch'],
  ],
  description: 'Der Bot von JYRY GROUP für Prüfungstermine Goethe B2 Schreiben.\n\nMelde deinen Termin mit Nachweis, ' +
    'dann erscheinen deine Erwartungen rechtzeitig.\n\nTippe auf START 👇',
  shortDescription: 'Prüfungstermine Goethe B2 Schreiben – JYRY GROUP',
  languageSet: '✅ Sprache des Bots: <b>Deutsch</b>\n\nللعربية: /arabic',

  // ── Beitritt und Registrierung ──
  subscribe: (name) =>
    `Hallo ${esc(name)} 👋\n\nIch bin der Bot <b>JYRY ERWARTUNGEN</b>. Ich sammle Prüfungstermine für ` +
    '<b>Goethe B2 Schreiben</b>, damit die Erwartungen für deinen Termin rechtzeitig erscheinen.\n\n' +
    '<b>Zuerst</b> tritt bitte beiden Kanälen bei und tippe dann auf «✅ Ich bin beigetreten»:',
  notSubscribed: 'Du bist noch nicht beiden Kanälen beigetreten. Bitte tritt bei und tippe dann noch einmal.',
  subscriptionBroken: '⚙️ Die Mitgliedschaft kann gerade nicht geprüft werden. Der Admin ist informiert. ' +
    'Bitte versuche es später noch einmal: /start',
  askEmail: '📧 Gib deine E-Mail-Adresse ein (<b>nur Gmail</b>).\n\nBeispiel: <code>name@gmail.com</code>\n\n' +
    '<i>🔒 Deine Daten und Dateien werden bei uns gespeichert. Nur der Admin sieht sie. Wir nutzen sie nur, um deinen ' +
    'Termin zu bestätigen und dich zu kontaktieren.</i>',
  badEmail: '❌ Nicht akzeptiert. Wir akzeptieren nur <b>Gmail</b>-Adressen, die mit <code>@gmail.com</code> enden.\n\n' +
    'Bitte gib deine Adresse noch einmal ein:',
  emailSaved: (e) => `✅ E-Mail gespeichert: <code>${esc(e)}</code>`,
  noUsername: '👤 <b>Du hast noch keinen Benutzernamen in Telegram</b>\n\nWir brauchen ihn, damit der Admin dich ' +
    'erreichen und nach deiner Prüfungserfahrung fragen kann.\n\nErstelle einen Benutzernamen, komm hierher zurück und ' +
    'tippe auf «✅ Benutzername erstellt».',
  usernameGuide: '📖 <b>So erstellst du einen Benutzernamen</b> (unter einer Minute)\n\n' +
    '1️⃣ Öffne in Telegram die <b>Einstellungen</b>.\n' +
    '2️⃣ Tippe auf <b>Benutzername (Username)</b>. Auf dem iPhone findest du ihn eventuell unter <b>Bearbeiten</b>.\n' +
    '3️⃣ Gib mindestens 5 Zeichen ein. Erlaubt sind <code>a-z</code>, <code>0-9</code> und <code>_</code>\n' +
    'Beispiel: <code>ahmad_b2_2026</code>\n' +
    '4️⃣ Ist der Name vergeben, ergänze eine Zahl oder einen Buchstaben.\n' +
    '5️⃣ Tippe auf <b>Fertig (✓)</b>.\n\nKomm dann hierher zurück und tippe auf «✅ Benutzername erstellt».',
  usernameStillMissing: 'Ich sehe noch keinen Benutzernamen. Hast du gespeichert? Bitte versuche es noch einmal.',
  usernameSaved: (u) => `✅ Benutzername gespeichert: @${esc(u)}`,

  // ── Termin ──
  menu: (name) => `Hallo ${esc(name)} 👋\nWas möchtest du tun?`,
  pickCountry: '🌍 In welchem <b>Land</b> machst du die Prüfung?',
  pickCity: (c) => `🏛 Wähle deinen <b>Goethe-Standort</b> in ${esc(c)}:`,
  typeBranch: '🏛 Schreib das <b>Land</b>, dann einen Bindestrich und dann die <b>Stadt</b> deiner Prüfung.\n\n' +
    'Beispiel: <code>Irak - Erbil</code>',
  badBranch: '❌ Das habe ich nicht verstanden. Schreib es so: <code>Land - Stadt</code>\n\nBeispiel: <code>Irak - Erbil</code>',
  askDate: (isNew, box) =>
    (isNew ? '📅 <b>Wann ist deine Prüfung im Modul Schreiben?</b>' : '📅 <b>Welches neue Datum hat das Institut festgelegt?</b>') +
    (box
      ? '\n\nTippe unten auf den großen Button 👇 und gib nur die Zahlen ein. Die Punkte kommen automatisch.'
      : '\n\nSchreib es nur in dieser Form: <code>05.09.2026</code>'),
  badDate: '❌ Dieses Datum ist ungültig. Es geht nur diese Form: Tag.Monat.Jahr\n\nBeispiel: <code>05.09.2026</code>',
  pastDate: '❌ Dieses Datum liegt in der Vergangenheit. Gib einen zukünftigen Termin ein.',
  farDate: '❌ Dieses Datum liegt zu weit in der Zukunft. Prüfe das Jahr und versuche es noch einmal.',
  sameDate: '❌ Das ist das alte Datum. Gib das neue Datum ein, das das Institut festgelegt hat.',
  duplicate: 'ℹ️ Diesen Termin hast du schon gemeldet. Du findest ihn unter /status',
  dateSaved: (d) => `✅ Datum: <b>${d}</b>`,

  // ── Nachweis ──
  askProofNew: '📎 <b>Schick den Nachweis für deinen Termin (Schreiben)</b>\n\nSende eine dieser Dateien <b>als PDF</b>, ' +
    'so wie du sie vom Goethe-Institut bekommen hast:\n' +
    '• <code>Buchungsbestätigung.pdf</code>\n• <code>Prüfungseinladung.pdf</code>\n\n' +
    'Das Datum für das Modul Schreiben muss in der Datei zu sehen sein.\nTippe auf 📎 und dann auf <b>Datei / File</b>.',
  askProofChange: '📎 <b>Schick den Nachweis vom Goethe-Institut</b>\n\nEin Screenshot der E-Mail reicht. ' +
    'Eine PDF-Datei ist optional.',
  needPdf: '❌ Wir brauchen eine <b>PDF-Datei</b> vom Institut (<code>Buchungsbestätigung.pdf</code> oder ' +
    '<code>Prüfungseinladung.pdf</code>). Bilder und andere Dateien gehen hier nicht.',
  needPdfOrPhoto: '❌ Sende ein Bild (Screenshot) oder eine PDF-Datei.',
  brokenPdf: '❌ Das ist keine gültige PDF-Datei. Sende die Originaldatei vom Institut.',
  tooBig: `❌ Die Datei ist größer als ${MAX_FILE_MB} MB. Sende die Originaldatei vom Institut.`,
  downloadFailed: '⚠️ Ich konnte die Datei nicht lesen. Bitte sende sie noch einmal.',
  tooManyProofs: `Du hast das Maximum erreicht (${MAX_PROOFS} Dateien). Tippe auf «✅ An den Admin senden».`,
  sendProofFirst: '📎 Sende zuerst den Nachweis als Datei in diesen Chat.',
  duplicateFile: 'ℹ️ Diese Datei hast du schon gesendet.',
  review: (file, summary) =>
    `✅ Datei erhalten: <code>${esc(file)}</code>\n\n<b>Prüfe deine Angaben:</b>\n${summary}\n\n` +
    'Du kannst noch eine Datei senden oder auf «✅ An den Admin senden» tippen.',

  // ── Nach dem Senden ──
  submitted: '✅ <b>Deine Anfrage ist beim Admin</b>\n\nBitte hab etwas Geduld, bis der Admin den Termin bestätigt. ' +
    'Ich schreibe dir dann hier.\n\n⚠️ <b>Bitte lösche diesen Chat nicht</b>, bis dein Termin bestätigt ist.',
  submittedChange: '✅ <b>Deine Anfrage ist beim Admin</b>\n\nDer Admin meldet sich so bald wie möglich bei dir. ' +
    'Bitte hab etwas Geduld. Danke für deine Hilfe 🙏',
  experience: '🙏 <b>Vielen Dank!</b>\n\n📝 <b>Hinweis:</b> Bitte erzähl dem Admin nach der Prüfung von deiner Erfahrung:\n\n' +
    `${QUESTIONS}\n\nWarum machen wir das? Tippe auf den Button oder sende /warum`,
  why: '💡 <b>Warum ist deine Erfahrung für uns so wertvoll?</b>\n\n' +
    'Wenn wir <b>genau</b> wissen, welche Version der Fragen du hattest, werden unsere Erwartungen immer besser.\n\n' +
    '🚀 Wir arbeiten an einer neuen Version des Systems. Sie soll noch vor Jahresende auch <b>Teil 2</b> abdecken.\n\n' +
    '📚 <b>Dein Vorteil:</b> Statt zwei oder drei Versionen zum selben Thema lernst du dann <b>nur eine Version</b>, ' +
    'nämlich die aus dem Land deiner Prüfung. Das spart sehr viel Zeit.\n\n' +
    '🤝 Jede Erfahrung verbessert das System spürbar und hilft Tausenden nach dir. Du bist ein großer Teil davon. ' +
    'Dank euch bleibt das System das ganze Jahr für alle verfügbar, <b>völlig kostenlos</b>.',
  followup: (exam) =>
    `👋 Wir hoffen, deine Prüfung lief gut!\n\n${exam}\n\n📝 <b>Schick dem Admin jetzt deine Erfahrung</b>, ` +
    `solange du dich noch gut erinnerst:\n\n${QUESTIONS}\n\nWarum? /warum`,

  // ── Entscheidung des Admins ──
  approvedNew: (exam) =>
    `🎉 <b>Dein Termin ist bestätigt!</b>\n\n${exam}\n\nDie Erwartungen erscheinen rechtzeitig im Hauptkanal ${CHANNEL_HTML}\n\n` +
    'Hat das Institut den Termin verschoben oder abgesagt? Melde es hier: /change',
  approvedPostpone: (exam) =>
    `✅ <b>Die Verschiebung ist bestätigt.</b> Neuer Termin:\n\n${exam}\n\nDie Erwartungen erscheinen rechtzeitig in ${CHANNEL_HTML}`,
  approvedCancel: (exam) =>
    `✅ <b>Die Absage ist bestätigt.</b>\n\n${exam}\n\nWenn du einen neuen Termin hast, melde ihn hier: /termin`,
  othersPostponed: (exam) =>
    `🔄 <b>Achtung: Das Institut hat deinen Termin verschoben.</b> Neuer Termin:\n\n${exam}\n\n` +
    'Falls sich dein eigener Termin nicht geändert hat, kontaktiere den Admin.',
  othersCancelled: (exam) =>
    `🚫 <b>Achtung: Das Institut hat diesen Termin abgesagt.</b>\n\n${exam}\n\n` +
    'Falls dein eigener Termin nicht abgesagt wurde, kontaktiere den Admin. Einen neuen Termin meldest du hier: /termin',
  rejected: (exam, reason) =>
    `❌ <b>Deine Anfrage wurde nicht angenommen</b>\n\n${exam}\n\n<b>Grund:</b> ${esc(reason)}\n\n` +
    'Du kannst das korrigieren und eine neue Anfrage senden.',

  // ── Verschiebung und Absage ──
  noChangeable: 'Du hast keinen bestätigten kommenden Termin, den man ändern kann.\n\n' +
    'Eine Änderung geht erst, wenn der Admin den Termin bestätigt hat. Deine Termine: /status',
  pickExam: '🔄 Welcher Termin hat sich geändert?\n\n⚠️ Nur wenn <b>das Institut</b> verschoben oder abgesagt hat, nicht du selbst.',
  pickChange: (exam) =>
    `${exam}\n\nWas hat das Institut gemacht?\n\n<i>Wenn es noch kein neues Datum gibt, wähle «Termin abgesagt» und melde ` +
    'den neuen Termin, sobald du ihn hast.</i>',

  // ── Allgemein ──
  noAppointments: 'Du hast noch keine Termine gemeldet. Starte mit /termin',
  tooManyPending: 'Mehrere deiner Anfragen werden noch geprüft. Bitte warte auf die Antwort des Admins.',
  expired: 'Dieser Schritt ist abgelaufen. Beginne neu mit /start',
  cancelled: 'Abgebrochen. Du kannst jederzeit neu beginnen: /start',
  fallback: 'Das habe ich nicht verstanden. Öffne das Menü mit /start',
  error: '⚠️ Es gab einen Fehler. Bitte versuche es noch einmal: /start',

  // ── Status ──
  statusTitle: '📋 <b>Deine Termine</b>',
  statusPending: '⏳ Wartet auf Bestätigung',
  statusRejected: (reason) => `❌ Abgelehnt: ${esc(reason)}`,
  statusCancelled: '🚫 Vom Institut abgesagt',
  statusDone: '🏁 Abgeschlossen',
  statusConfirmed: '✅ Bestätigt',
  summaryCancel: '🚫 Absage durch das Institut',
  summaryPostpone: '🔄 Verschiebung durch das Institut',
  summaryNewDate: (d) => `➡️ Neu: <b>${d}</b>`,

  rejectReasons: [
    'Der Nachweis ist unklar oder nicht lesbar',
    'Die Datei stammt nicht vom Goethe-Institut',
    'Das Datum stimmt nicht mit dem Nachweis überein',
    'Der Nachweis gehört nicht zum Modul Schreiben',
    'Der Termin steht nicht auf der Goethe-Website',
  ],
};
