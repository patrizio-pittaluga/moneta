# Moneta 2.3.10 — Modifica degli anticipi ricevuti

Base: Moneta 2.3.9. Patch non distruttiva, senza nuove risorse AWS né nuove tabelle.

## Funzionalità

- **I miei conti → Anticipi per spese condivise → Modifica**: apre il modulo rapido già usato per il pulsante `+` e mostra importo, persona, causale, data e conto di accredito.
- **Movimenti → Modifica anticipo**: apre lo stesso editor; resta vietato eliminare direttamente la scrittura finanziaria o modificarla attraverso l'API ordinaria dei movimenti.
- Nuova rotta privata `PUT /advances/{id}` protetta con JWT Cognito, destinata solo al bilancio personale.
- Salvataggio atomico DynamoDB di due scritture **ADVANCE#** e **TX#advance-**, con controllo ottimistico della revisione. Cambiare il conto sposta il credito contabile da un conto all'altro senza creare altre entrate.
- Se l'anticipo è stato già associato a una spesa condivisa, l'importo nuovo non può essere inferiore alla quota già utilizzata; la data nuova non può essere successiva alla spesa già pagata. La correzione della persona viene riflessa anche nel riepilogo delle spese condivise.
- Gli anticipi restano esclusi dai redditi e dai consumi; liquidità, somma impegnata, liquidità libera e patrimonio vengono ricalcolati dopo il salvataggio.

## Limiti intenzionali

- Questa patch **non implementa eliminazione/storno** degli anticipi: non cancellare manualmente record DynamoDB. Lo storno contabile guidato rimane un possibile intervento successivo.
- La modifica si applica ai soli anticipi registrati nella sezione personale, non alle anticipazioni del fondo familiare condiviso (sono un concetto contabile diverso).
- Se una seconda sessione modifica o associa lo stesso anticipo contemporaneamente, l'operazione fallisce (409) e occorre aggiornare la pagina.

## Verifica prima di produrre modifiche reali

1. Esportare un backup dei dati Moneta e verificare l'account AWS con `aws sts get-caller-identity`.
2. Eseguire i controlli locali: `python3 scripts/security_check.py`, `python3 scripts/sync_lambda.py`, `python3 -m unittest discover -s tests -q`.
3. Se Chromium e Playwright sono disponibili: `python3 scripts/check_release2310_ui.py`.
4. Installare con `bash scripts/deploy.sh`; il deploy ricrea il bundle Lambda con il nuovo endpoint e pubblica il frontend aggiornato.
5. Chiudere e riaprire la PWA sul telefono per aggiornare la cache statica `moneta-static-v2.3.10`.
6. In ambiente AWS verificare: modificare importo, persona, data e conto di un anticipo non utilizzato; controllare saldi ed esclusione dagli Insights. Poi provare con un anticipo in parte utilizzato: non dev'essere possibile ridurlo sotto il già utilizzato.

Il deploy nell'account AWS reale **non è stato eseguito**. Non sono previste nuove sottoscrizioni o servizi AWS.
