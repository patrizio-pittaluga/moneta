# Moneta 2.3.8 — Report dettagliati delle spese

**Data:** 26 novembre 2026  
**Base:** Moneta 2.3.7 (prestiti, giroconti, filtri, mobile)  
**Stato:** implementazione e test locali completati; **deploy AWS reale non eseguito**.

## Funzionalità

La nuova sezione **Report spese** è disponibile dalla barra di navigazione desktop e dal menu **Altro** su mobile. Il pulsante **Analizza questi filtri** in **Movimenti** trasferisce al report periodo (compreso il mese selezionato con le frecce), categoria, conto, ricerca, ricorrenza e intervallo importi. Il report analizza **solo spese effettive**; un filtro “Solo entrate” della schermata Movimenti viene intenzionalmente ignorato, perché il report è dedicato ai consumi.

### Parametri

- Periodi: mese in corso, mese precedente, ultimi 90 giorni, anno in corso, tutto lo storico, **Dal / Al** personalizzato.
- Categoria A–Z, conto/carta, movimento ricorrente/singolo, descrizione/nota, importo minimo e massimo.
- Se la data finale è successiva a oggi, il report analizza i movimenti soltanto fino alla data corrente; il **confronto usa un periodo precedente dello stesso numero di giorni effettivamente trascorsi**, per non falsare la variazione.
- Gli aggiornamenti dei filtri non usano API: l'utente preme **Genera report**; i risultati precedenti vengono nascosti quando i filtri cambiano.

### Analisi

- Totale delle spese effettive, numero operazioni, media giornaliera, media per movimento, spese ricorrenti.
- Confronto con il periodo immediatamente precedente di pari durata; percentuale della variazione soltanto se la base precedente è diversa da zero.
- Ripartizione per categoria, quota sul totale, importo della stessa categoria nel periodo precedente.
- Distribuzione delle spese per metodo di pagamento, andamento temporale (giornaliero, settimanale, mensile o trimestrale in base all'ampiezza), 10 operazioni più grandi.
- Indicazioni descrittive su concentrazione delle spese, incidenza delle ricorrenze e aumenti del periodo. Sono regole trasparenti, non previsioni o consulenza personalizzata.

### Trattamento contabile

Sono **escluse** dal totale consumi: trasferimenti banca↔contanti↔deposito, uscite categorizzate *Risparmio* e *Investimenti*, denaro prestato, restituzioni e movimenti stornati/correttivi. Le **perdite effettive e definitive sui prestiti** sono invece incluse nei consumi senza sottrarre una seconda volta liquidità. Il report non modifica saldi o transazioni.

Il riepilogo segnala separatamente le movimentazioni escluse dai consumi. Nella vista di un bilancio condiviso il calcolo resta limitato ai movimenti autorizzati per quel bilancio. Il report non unisce automaticamente bilanci differenti.

### Esportazione

- **CSV Spese:** tutti i movimenti di consumo compresi nei filtri (non solo i primi 10). Separatore `;`, BOM UTF-8 per Excel, mitigazione CSV formula injection.
- **Report HTML:** copia autonoma stampabile e consultabile offline con dati, statistiche, categorie, metodi, andamento e lista **completa** dei movimenti. Contiene dati finanziari: conserva il file in modo sicuro.
- **Stampa / salva PDF:** il browser apre la versione impaginata; da qui scegli «Stampa» e «Salva come PDF». Non vengono create PDF lato Lambda. Se il browser blocca le finestre, usa «Report HTML».

## Infrastruttura, privacy, costi

- **Nessun cambiamento CloudFormation, API Gateway, Lambda, DynamoDB o IAM**; nessun nuovo servizio AWS o costo fisso.
- Il calcolo opera soltanto sulle informazioni che il frontend ha già caricato tramite `/state` e `/accounts`. **Generare e filtrare un report non effettua chiamate API aggiuntive**. Un refresh o cambio workspace conserva le normali chiamate esistenti.
- Il report viene mantenuto nella memoria della pagina; nessun salvataggio automatico in localStorage, sessionStorage, DynamoDB, S3 o servizi terzi. CSV/HTML/PDF vengono creati dal browser solo su azione esplicita dell'utente.
- La cache PWA passa a `moneta-static-v2.3.8`, comprendendo il solo nuovo file statico `/reporting.js`. Nessuna cache di API, token o report.
- I report sono accurati **nei limiti dello storico presente nella risposta API**. Non sostituiscono una verifica bancaria e non comprendono automaticamente spese non registrate.

## Installazione AWS CloudShell

Carica lo ZIP `moneta-2.3.8-report-spese.zip` nella tua sessione CloudShell, quindi:

```bash
mkdir -p ~/moneta-release-238
unzip -q moneta-2.3.8-report-spese.zip -d ~/moneta-release-238
cd ~/moneta-release-238/moneta-2.2-completa

aws sts get-caller-identity
python3 scripts/security_check.py
python3 -m unittest discover -s tests -q
node tests/verify_reports.cjs
bash scripts/deploy.sh
```

Per una reinstallazione non eliminare CloudFormation stack, Cognito o tabella DynamoDB; deploy.sh è progettato per aggiornare gli stack esistenti. Verifica sempre i parametri di deploy prima di eseguire. Chiudi e riapri la PWA sul telefono dopo la pubblicazione.

## Test locali completati

- **197 test Python** superati (193 della base 2.3.7 + 4 di regressione della nuova sezione).
- **Suite Node.js**: calcoli contabili, periodi equivalenti, somma in centesimi, categorie, conti, ricorrenze, prevenzione injection nell'HTML di stampa, fondi condivisi e dati non modificati.
- Suite JavaScript preesistenti: filtri 2.3.6, ottimizzazione API 2.3.5, 429.
- **Chromium reale** alle larghezze 320, 360, 390, 430, 768 e 1024px: filtri, aggiornamento, esportazione CSV e HTML e assenza di overflow orizzontale.
- `python3 scripts/security_check.py`: zero segnalazioni nei file operativi ispezionati.
- Test Linux statico layout mobile; template CloudFormation invariati.

**Non testato:** deploy CloudFormation reale, condizioni di traffico production, dimensioni di database molto grandi e comportamento della finestra stampa su ogni browser mobile. I test usano dati sintetici e non possono garantire corrispondenza a tutti i conti reali.

## Checklist post-deploy

1. Apri **Movimenti**, seleziona un intervallo personalizzato e una categoria, poi fai **Analizza questi filtri**.
2. Verifica che l'insieme e il periodo siano riproposti correttamente nel report.
3. Controlla con movimenti di prova che spese ordinarie e perdita su prestito siano conteggiate, e che risparmio/deposito e prestito con restituzione non siano spese.
4. Filtra per conto/carta e ricorrenze; confronta i totali con lo storico.
5. Esporta CSV, HTML e usa «Stampa / salva PDF». Verifica che la stampa non contenga elementi della UI app.
6. Cambia bilancio personale ↔ condiviso: verifica che il report non riutilizzi i dati del bilancio precedente.
7. Apri la PWA da smartphone e controlla la navigazione «Altro → Report spese».
