// The default dictionary: the Italian copy every component falls back to when
// neither a prop nor a configured provider overrides it. A value that depends
// on data is a function with the signature of the prop it feeds.
import { formatFileSize } from "./format"
import type { Messages } from "./types"

const avatarStatusLabels = {
  online: "online",
  offline: "non in linea",
  busy: "occupato",
}

function stepperStatusLabel(status: "complete" | "current" | "upcoming" | undefined) {
  return status === "complete"
    ? "Completato"
    : status === "current"
      ? "Passaggio corrente"
      : "Da completare"
}

export const itMessages: Messages = {
  attachmentModule: {
    downloadLabel: "Scarica",
  },
  checkoutModule: {
    legacyTitle: "Dati di pagamento",
    legacyDescription: "Descrizione",
    legacySuggestion: "Suggerito perché sei già cliente",
    noticeCodeLabel: "Codice avviso",
    amountLabel: "Importo",
    continueLabel: "Continua",
    editLabel: "Modifica",
  },
  identityProviderPicker: {
    closeLabel: "Chiudi",
  },
  paymentModule: {
    downloadLabel: "Scarica",
  },
  productModule: {
    actionLabel: "Aggiorna documenti",
    legacyStatusLabel: "Predefinito",
  },
  avatar: {
    statusLabel: (status) => `Stato: ${avatarStatusLabels[status]}`,
    selectedLabel: "Selezionato",
  },
  correctionTag: {
    validLabel: "EVENTO RETTIFICATO",
    notValidLabel: "EVENTO NON VALIDO",
  },
  image: {
    fallbackLabel: "Immagine non disponibile",
  },
  paymentProviderLogos: {
    label: "Prestatori di servizi di pagamento",
  },
  downloadCard: {
    downloadLabel: (fileName: string) => `Scarica ${fileName}`,
  },
  productCard: {
    actionLabel: "Scopri di più",
  },
  tableListItem: {
    actionFallbackLabel: "Apri",
  },
  tableList: {
    actionFallbackLabel: "Apri",
    emptyLabel: "Nessun risultato",
    emptyStateTitle: "Nessun risultato",
  },
  table: {
    selectionLabel: "Seleziona tutte le righe",
    notificationLabel: "Notifica non letta",
    actionsLabel: "Azioni",
    emptyLabel: "Nessun risultato",
    emptyStateTitle: "Nessun risultato",
    sortLabel: (column) => `Ordina per ${column}`,
    rowLabel: (label) => (label ? `Seleziona ${label}` : "Seleziona riga"),
  },
  timeline: {
    label: "Cronologia",
  },
  progressKpi: {
    valueLabel: (percentage) => `${percentage}%`,
  },
  banner: {
    dismissLabel: "Chiudi avviso",
  },
  errorState: {
    codeLabel: "Codice errore",
    copyLabel: (label) => `Copia ${label.toLowerCase()}`,
    copiedLabel: "Codice copiato",
    copyErrorLabel: "Impossibile copiare il codice. Copialo manualmente.",
  },
  headerAlert: {
    dismissLabel: "Chiudi avviso",
  },
  progressLoader: {
    label: "Avanzamento",
    indeterminateLabel: "Elaborazione in corso",
  },
  scrollToBottom: {
    label: "Vai in fondo",
  },
  snackbarErrorCode: {
    message: "Si è verificato un errore",
    copyLabel: "Copia codice",
    copiedLabel: "Codice copiato",
    copyErrorLabel: "Impossibile copiare il codice. Copialo manualmente.",
  },
  snackbar: {
    dismissLabel: "Chiudi notifica",
  },
  autocomplete: {
    emptyLabel: "Nessun risultato",
    clearLabel: "Svuota campo",
    counterLabel: (count) => `${count} selezionati`,
    removeValueLabel: (value) => `Elimina ${value}`,
    clearAllLabel: "Svuota tutti i valori",
    openLabel: "apri lista",
    closeLabel: "chiudi lista",
    loadingLabel: "Caricamento lista in corso",
    listLabel: (label) => (label ? `Lista ${label}` : "Lista"),
    selectedLabel: (values) => `hai selezionato ${values.join(", ")}`,
  },
  chip: {
    removeLabel: (label) => (label ? `Elimina ${label}` : "Elimina"),
  },
  datePicker: {
    label: "Seleziona data",
    selectionText: (formattedDate) => `Selezione: ${formattedDate}`,
    emptySelectionText: "Nessuna data selezionata",
    missingDateError: "Seleziona una data prima di salvare.",
    missingEndDateError: "Seleziona la data di fine prima di salvare.",
    cancelLabel: "Annulla",
    confirmLabel: "Salva",
  },
  dragAndDrop: {
    label: "Carica file",
    loadingLabel: "Caricamento in corso",
    loadingText: "Caricamento in corso...",
    filesLabel: "File selezionati",
    failedText: "Caricamento fallito",
    disabledText: "Caricamento non disponibile",
    draggingText: "Rilascia qui per caricare",
    idleText: "Trascina qui i file o selezionali",
    selectionHint: (multiple) => (multiple ? "Puoi selezionare più file" : "Seleziona un file"),
    uploadLabel: "Carica il file",
    uploadLogoLabel: "Carica il logo",
    cancelLabel: "Annulla",
    retryLabel: "Riprova",
    fileMeta: (file) => `${file.type || "File"} · ${formatFileSize(file.size)}`,
    removeFileLabel: (fileName) => `Rimuovi ${fileName}`,
    singleFileError: "Seleziona un solo file.",
    invalidFormatError: (fileName) => `Formato non consentito: ${fileName}.`,
  },
  errorSummary: {
    title: "Controlla i campi segnalati",
  },
  floatingFieldLabel: {
    requiredLabel: "(obbligatorio)",
  },
  fieldLabel: {
    requiredLabel: "(obbligatorio)",
  },
  dropdown: {
    emptyTitle: "Non ci sono corrispondenze",
    backLabel: "Indietro",
    loadingLabel: "Caricamento in corso",
  },
  menuDropdown: {
    accessibleLabel: "Apri menu",
  },
  authenticationCodeInput: {
    label: "Codice di autenticazione",
    slotLabel: ({ index, total }) => `Carattere ${index + 1} di ${total}`,
  },
  datePickerField: {
    panelLabel: "Seleziona data",
  },
  accordion: {
    ariaLabel: "Approfondimenti",
    label: "Caricamento in corso",
    loadingLabel: "Caricamento in corso",
  },
  carouselStepper: {
    label: "Seleziona contenuto",
    getControlLabel: (index, count) => `Contenuto ${index + 1} di ${count}`,
  },
  buttonGroup: {
    ariaLabel: "Azioni",
  },
  segmentedControl: {
    ariaLabel: "Selezione",
  },
  stickyButtonBar: {
    ariaLabel: "Azioni del modulo",
  },
  breadcrumb: {
    ariaLabel: "Percorso di navigazione",
  },
  cookies: {
    closeLabel: "Chiudi",
    label: "Preferenze cookie",
    learnMoreLabel: "Scopri di più",
    rejectLabel: "Rifiuta tutti",
    acceptLabel: "Accetta tutti",
  },
  footer: {
    brand: "PagoPA",
    columnsLabel: "Collegamenti del piè di pagina",
    // The legal identity of the company: the same words in every locale.
    companyInformation:
      "PagoPA S.p.A. - Società per azioni - Capitale sociale di euro 1,000,000 interamente versato - Sede legale in Roma, Piazza Colonna 370, CAP 00187 - N. di iscrizione a Registro Imprese di Roma, CF e P.IVA 15376371009",
  },
  pagination: {
    label: "Paginazione",
    previousLabel: "Pagina precedente",
    nextLabel: "Pagina successiva",
    pageLabel: (page) => `Pagina ${page}`,
  },
  preheader: {
    institution: "PagoPA S.p.A.",
    linksLabel: "Link istituzionali",
  },
  sideNav: {
    title: "In questa sezione",
    expandLabel: (label) => `Espandi ${label}`,
    collapseLabel: (label) => `Comprimi ${label}`,
  },
  skipToMainContent: {
    children: "Vai al contenuto principale",
  },
  stepper: {
    navigationLabel: "Avanzamento",
    completedLabel: "Completato:",
    statusLabel: (status) => stepperStatusLabel(status),
    indicatorLabel: (status) => `${stepperStatusLabel(status)}:`,
    stepLabel: ({ index, total, label, status }, statusLabel) =>
      `Passaggio ${index} di ${total}: ${label} — ${statusLabel(status)}`,
  },
  cameraView: {
    label: "Inquadra il codice",
    announcement: ({ label, active }) =>
      `${label}. ${active ? "Fotocamera attiva" : "Fotocamera non attiva"}`,
  },
  dialog: {
    closeLabel: "Chiudi finestra",
  },
  drawer: {
    closeLabel: "Chiudi pannello",
  },
  overlay: {
    label: "Caricamento",
  },
  popover: {
    label: "Informazione contestuale",
    closeLabel: "Chiudi popover",
  },
  popper: {
    dismissLabel: "Chiudi messaggio",
  },
  timelineDrawer: {
    title: "Cronologia",
    description: "Eventi in ordine cronologico",
  },
}
