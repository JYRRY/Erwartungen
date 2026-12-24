// Deutsche Texte. Gleiche Schlüssel wie in texts.js.
import { CHANNEL_LINK, MAX_FILE_MB, MAX_PROOFS } from './config.js';
import { esc } from './texts.js';

const CHANNEL_HTML = `<a href="${CHANNEL_LINK}">JYRY GROUP</a>`;
const QUESTIONS =
  '1️⃣ Wie hieß dein Thema in <b>Teil 1</b>?\n' +
  '2️⃣ Wie hieß dein Thema in <b>Teil 2</b>?\n' +
  '3️⃣ Welche <b>Version der Leitpunkte (Fragen)</b> hattest du, besonders in <b>Teil 2</b>?\n\n' +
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
    sendExperience: '✉️ Erfahrung an den Admin senden',
    newRequest: '🔁 Neue Anfrage',
    ask: '🔎 Wann kommen meine Erwartungen?',
    askAgain: '🔎 Anderen Termin abfragen',
    branches: '🏛 Verfügbare Standorte',
    faq: '❓ Häufige Fragen',
    register: '➕ Diesen Termin mit Nachweis melden',
    backToFaq: '↩️ Alle Fragen',
    channel: '📢 Kanal JYRY GROUP',
  },
  commands: [
    ['start', 'Hauptmenü'],
    ['termin', 'Prüfungstermin melden'],
    ['frage', 'Wann kommen meine Erwartungen?'],
    ['filialen', 'Standorte mit Erwartungen'],
    ['change', 'Institut hat verschoben oder abgesagt'],
    ['status', 'Meine Termine'],
    ['faq', 'Häufige Fragen'],
    ['warum', 'Warum ist deine Erfahrung wichtig?'],
    ['email', 'E-Mail ändern'],
    ['arabic', 'Arabisch (العربية)'],
    ['deutsch', 'Deutsch'],
  ],
  description: 'Der Bot von JYRY GROUP für Prüfungstermine Goethe B2 Schreiben.\n\nDer Bot postet keine Erwartungen, ' +
    'sondern erfasst schnell deinen Termin. Die Erwartungen erscheinen rechtzeitig im Kanal JYRY GROUP.\n\nTippe auf START 👇',
  shortDescription: 'Prüfungstermine Goethe B2 Schreiben – JYRY GROUP',
  languageSet: '✅ Sprache des Bots: <b>Deutsch</b>\n\n\u200Fللعربية: \u200E/arabic',

  // Antwort auf eine Erwähnung in der Diskussionsgruppe
  groupReply: (name) =>
    `👋 <b>Hallo ${esc(name)}!</b>\n\nMöchtest du wissen, wann die Erwartungen für deinen Termin im Modul <b>Schreiben</b> ` +
    'kommen, oder möchtest du einen Prüfungstermin melden?\n\n' +
    '🔒 Schreib mir dafür bitte im <b>privaten Chat</b>. Tippe einfach auf einen Button 👇',

  // ── Beitritt und Registrierung ──
  subscribe: (name) =>
    `Hallo ${esc(name)} 👋\n\nIch bin der Bot <b>JYRY ERWARTUNGEN</b>. Ich erfasse schnell Prüfungstermine für ` +
    '<b>Goethe B2 Schreiben</b> und helfe dem Admin, nach der Prüfung von deiner Erfahrung zu hören. So wird das System besser.\n\n' +
    'ℹ️ <b>Die Erwartungen erscheinen nicht hier</b>, sondern rechtzeitig im Kanal ' + CHANNEL_HTML + '.\n\n' +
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
  askProofChange: '📎 <b>Schick den Nachweis vom Goethe-Institut</b>\n\nDu hast zwei Möglichkeiten:\n\n' +
    '📄 <b>PDF-Datei</b> vom Institut (am besten lesbar)\n🖼 <b>Klares Bild</b> (Screenshot) der E-Mail\n\n' +
    '⚠️ Der Name des Instituts und das Datum müssen gut lesbar sein. Unklare Nachweise werden abgelehnt.',
  needPdf: '❌ Wir brauchen eine <b>PDF-Datei</b> vom Institut (<code>Buchungsbestätigung.pdf</code> oder ' +
    '<code>Prüfungseinladung.pdf</code>). Bilder und andere Dateien gehen hier nicht.',
  needPdfOrPhoto: '❌ Sende den Nachweis als PDF-Datei oder als klares Bild (Screenshot).',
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
  followup: (exam, admin) =>
    `👋 <b>Wir hoffen, deine Prüfung lief gut!</b>\n\n${exam}\n\n📝 <b>Bitte vergiss nicht, dem Admin von deiner Erfahrung zu erzählen</b>, ` +
    `solange du dich noch gut erinnerst:\n\n${QUESTIONS}\n\n✉️ Schick sie dem Admin privat: @${esc(admin)}\nTippe unten auf den Button, dann öffnet sich der Chat direkt 👇\n\n` +
    'Warum ist das wichtig? /warum',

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

  // ── Standorte und Anfrage ──
  branchesTitle: '🏛 <b>Standorte, für die wir Erwartungen veröffentlichen</b>',
  branchesNote: `📢 Die Erwartungen erscheinen im Kanal ${CHANNEL_HTML}, nicht hier.\n\n` +
    'Dein Standort fehlt? Melde deinen Termin und wähle ' +
    '«✍️ Mein Standort fehlt in der Liste». Der Admin prüft ihn.',
  noBranches: 'Es sind noch keine Standorte eingetragen. Bitte versuche es später.',
  askCountry: '🔎 <b>Termin abfragen</b>\n\n🌍 Wähle das <b>Land</b>:',
  askInquiryDate: (box) =>
    '📅 <b>Um welches Datum geht es?</b>' +
    (box
      ? '\n\nTippe unten auf den großen Button 👇 und gib nur die Zahlen ein. Die Punkte kommen automatisch.'
      : '\n\nSchreib es nur in dieser Form: <code>05.09.2026</code>'),
  askBranchMissing: '🏛 Für diesen Standort veröffentlichen wir zurzeit keine Erwartungen (/filialen).\n\n' +
    'Wenn du dort einen Termin hast, melde ihn mit Nachweis. Der Admin prüft ihn dann.',
  inquiryUnknown: '❗️ <b>Dieser Termin ist bei uns nicht eingetragen.</b>\nWenn es dein Termin ist, melde ihn jetzt mit Nachweis, ' +
    'damit er in die Reihenfolge kommt.',
  inquiryUnconfirmed: '❗️ <b>Dieser Termin ist bei uns noch nicht bestätigt.</b>\nWenn es dein Termin ist, melde ihn jetzt mit ' +
    'Nachweis, damit der Admin ihn bestätigen kann.',
  inquiryNotYours: '📝 Du hast diesen Termin nicht unter deinem Namen gemeldet. Wenn es dein Termin ist, melde ihn mit Nachweis, ' +
    'damit wir nach der Prüfung von deiner Erfahrung lernen.',
  inquiryYours: '✅ Deine Anfrage für diesen Termin ist eingetragen. Den Stand siehst du unter /status',
  inquiryReminder: (exam, started) =>
    `👋 <b>${started ? 'Du hast deinen Termin noch nicht fertig gemeldet' : 'Ist das dein Prüfungstermin?'}</b>\n\n${exam}\n\n` +
    `${started ? 'Es fehlt nur noch der Nachweis. Tippe danach auf «✅ An den Admin senden».' : 'Du hast danach gefragt, ihn aber noch nicht gemeldet. Das dauert eine Minute, du brauchst nur den Nachweis vom Institut.'}\n\n` +
    '📌 <b>Warum solltest du deinen Termin melden?</b>\n• Der Termin wird bestätigt und kommt in die Reihenfolge.\n' +
    '• Du bekommst eine Nachricht bei der Bestätigung und wenn das Institut den Termin verschiebt oder absagt.\n\n' +
    'Ist es nicht dein Termin? Dann ignoriere diese Nachricht. Wir senden sie nicht noch einmal.',
  inquiryDone: `🏁 Dieser Termin ist abgeschlossen. Die Erwartungen findest du im Kanal ${CHANNEL_HTML}`,
  inquiryWait: (city) =>
    `⏳ <b>Bitte hab etwas Geduld.</b> Am Standort <b>${esc(city)}</b> gibt es Termine vor diesem Datum. Deren Erwartungen ` +
    `müssen zuerst im Kanal ${CHANNEL_HTML} erscheinen.` + '\n\nDie Erwartungen erscheinen an jedem Standort nach Datum. Kein Termin wird vorgezogen.',
  inquiryIn: (city, days) =>
    (days
      ? `⏳ <b>Die Erwartungen für diesen Termin kommen in etwa ${days}</b> (ab heute).\n\nVorher gibt es am Standort ` +
        `<b>${esc(city)}</b> noch einen anderen Termin. Wenn er vorbei ist und die Erfahrungen eingetragen sind, ist dieser ` +
        'Termin an der Reihe. Die Zeit ist geschätzt und kann sich ändern.'
      : `⏳ <b>Die Erwartungen für diesen Termin kommen bald</b>.\n\nDer vorherige Termin am Standort <b>${esc(city)}</b> ist ` +
        'vorbei. Wir tragen gerade die Erfahrungen ein.') +
    `\n\n📢 Die Erwartungen erscheinen im Kanal ${CHANNEL_HTML}, an jedem Standort nach Datum.`,
  inquiryNext: (city) =>
    `📣 <b>Dieser Termin ist der nächste am Standort ${esc(city)}</b>. Vor ihm gibt es keinen anderen.\n\n` +
    `Die Erwartungen erscheinen rechtzeitig im Kanal ${CHANNEL_HTML}.`,
  statusIn: (days) => (days ? `⏳ Erwartungen in etwa ${days}` : '⏳ Erwartungen kommen bald'),

  // ── Häufige Fragen: [Frage, Antwort] ──
  faqTitle: '❓ <b>Häufige Fragen</b>\n\nWähle deine Frage:',
  faq: [
    ['Was macht dieser Bot?',
      'Der Bot <b>veröffentlicht keine Erwartungen</b>. Er ist dafür da:\n\n• Prüfungstermine schnell und mit Nachweis zu erfassen.\n' +
      '• dem Admin zu helfen, nach der Prüfung von deiner Erfahrung zu hören. So wird das System schneller besser.\n\n' +
      `Die Erwartungen erscheinen im offiziellen Kanal ${CHANNEL_HTML}`],
    ['Wo und wann kommen meine Erwartungen?',
      `Rechtzeitig im offiziellen Kanal ${CHANNEL_HTML}.\n\nMeistens ist das, wenn der vorherige Termin vorbei ist und die ` +
      'Erfahrungen eingetragen sind. Dann ist der nächste Termin an der Reihe.'],
    ['Warum sind meine Erwartungen noch nicht da?',
      'Die Erwartungen erscheinen an jedem Standort <b>nach Datum</b>. Kein Termin wird vorgezogen. Gibt es an deinem Standort ' +
      'einen früheren Termin, kommt er zuerst.\n\nSo prüfst du deinen Termin: /frage'],
    ['Für welche Standorte gibt es Erwartungen?', 'Alle verfügbaren Standorte findest du hier: /filialen'],
    ['Mein Standort fehlt. Was nun?',
      'Melde deinen Termin mit /termin und wähle «✍️ Mein Standort fehlt in der Liste». Schreib dann Land und Stadt und sende ' +
      'den Nachweis. Der Admin prüft ihn und antwortet dir hier.'],
    ['Welchen Nachweis braucht ihr?',
      'Eine PDF-Datei vom Goethe-Institut, in der das Datum für das Modul Schreiben steht:\n\n' +
      '• <code>Buchungsbestätigung.pdf</code>\n• oder <code>Prüfungseinladung.pdf</code>\n\n' +
      'So vermeiden wir Termine, die es gar nicht gibt.'],
    ['Wann wird mein Termin bestätigt?',
      'Der Admin prüft jeden Nachweis selbst. Du bekommst hier eine Nachricht mit der Bestätigung oder dem Grund der Ablehnung. ' +
      'Bitte lösche den Chat nicht.\n\nStand deiner Anfrage: /status'],
    ['Termin verschoben oder abgesagt?',
      'Melde es mit /change und sende den Nachweis vom Institut: am besten eine PDF-Datei oder ein klares Bild (Screenshot) der E-Mail.\n\n' +
      'Das geht, sobald der Admin deinen Termin bestätigt hat.'],
    ['Warum Gmail und Benutzername?',
      'Damit der Admin dich nach der Prüfung erreichen und nach deiner Erfahrung fragen kann. Nur der Admin sieht deine Daten und Dateien.'],
    ['Was mache ich nach der Prüfung?',
      'Schick dem Admin deine Erfahrung:\n\n' + QUESTIONS + '\n\nWarum ist das so wichtig? /warum'],
    ['Ist das kostenlos?', 'Ja, die Erwartungen und der Bot sind für alle kostenlos. Dein Beitrag ist deine Erfahrung nach der Prüfung.'],
  ],

  rejectReasons: [
    'Der Nachweis ist unklar oder nicht lesbar',
    'Die Datei stammt nicht vom Goethe-Institut',
    'Das Datum stimmt nicht mit dem Nachweis überein',
    'Der Nachweis gehört nicht zum Modul Schreiben',
    'Der Termin steht nicht auf der Goethe-Website',
  ],
};
