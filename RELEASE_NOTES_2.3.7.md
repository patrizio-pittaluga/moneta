# Moneta 2.3.7 — Prestiti, risparmio tracciabile e movimenti mobile

**Data:** 26 novembre 2026  
**Base:** Moneta 2.3.6 (include miglioramenti API della 2.3.5 e filtri della 2.3.6).  
**Stato:** verifiche locali completate; **non distribuito automaticamente su AWS**.

## Cosa cambia

### 1. Prestiti personali senza falsi consumi

- Da **Nuovo movimento → Tipo: Prestito a una persona** inserisci persona, importo, data, conto corrente/contanti, nota facoltativa.
- La liquidità diminuisce al momento del prestito, ma gli Insights non lo contano come spesa: si crea un credito personale dello stesso importo.
- Nella sezione **I miei conti → Prestiti da recuperare** visualizzi credito, importo restituito e residuo, e registri restituzioni anche parziali su conto corrente o contanti.
- La restituzione aumenta il saldo del conto selezionato senza essere registrata come reddito.
- Il pulsante **Non recuperabile** registra una perdita per l'importo scelto (totale o parziale), senza sottrarre di nuovo denaro dal conto; per questo la perdita compare nelle spese effettive.
- Le operazioni vengono eseguite con scritture atomiche/idempotenti: gli importi residui sono protetti da verifiche condizionali e le transazioni dei prestiti non sono modificabili con le normali API dei movimenti.
- I prestiti appartengono solo al bilancio personale; non sono operazioni del fondo condiviso.

### 2. Risparmio e giroconti nello storico

- I trasferimenti tra **conto corrente, contanti e conto deposito** sono inclusi nella sezione **Movimenti** (senza creare false spese/entrate).
- I trasferimenti che coinvolgono il deposito sono classificati **Risparmio**; gli altri sono classificati **Trasferimento**.
- Puoi filtrarli per **categoria, tipo Trasferimenti, periodo personalizzato, conto di origine/destinazione, importo, testo**.
- La vista indica numero giroconti e risparmio netto sul deposito nel periodo selezionato (versamenti meno prelievi).
- Nella dashboard Insights compare il risparmio netto sul deposito del mese, separato dalla differenza tra entrate e spese.
- Le categorie **Risparmio** e **Investimenti** rimangono selezionabili e ricercabili ma, come spese manuali, non aumentano il consumo negli Insights. **Attenzione:** una normale uscita Risparmio continua a ridurre il conto; per spostare soldi tra conti usa sempre un giroconto, non due movimenti separati.

### 3. Trasferimenti programmati

- Nella sezione **I miei conti → Trasferimento** è possibile selezionare **Programma questo giroconto**.
- Frequenze: **una volta, settimanale, mensile, trimestrale, annuale**.
- Modalità predefinita **Con conferma**: appare nel calendario e aggiorna i saldi solo quando confermi che il denaro è stato effettivamente spostato.
- Modalità **Automatica nel registro**: la Lambda già utilizzata per le ricorrenze registra il giroconto alla scadenza, in modo idempotente. **Non esegue bonifici bancari**.
- Le programmazioni si possono terminare senza cancellare i trasferimenti già registrati. Le scadenze appaiono nel calendario.
- Nessun nuovo servizio AWS, EventBridge o tabella DynamoDB.

### 4. Esperienza mobile e categorie

- Sezione **Movimenti** con **schede mobile** (importo leggibile, categoria, data, conto e azioni) al posto della tabella orizzontale; tabella desktop conservata.
- Tutti i selettori categoria vengono ordinati automaticamente **dalla A alla Z (locale italiano)**, incluse categorie preesistenti e future; la voce *Tutte le categorie* resta in testa nei filtri.
- I filtri della 2.3.6 restano locali al browser: cambiare filtro non invia richieste API aggiuntive.
- La cache statica PWA passa a **moneta-static-v2.3.7**: dopo il deploy, chiudi e riapri l'app installata sul telefono.

## Compatibilità, costi e dati

- Nessuna migrazione distruttiva della tabella. Nuovi record con prefissi `LOAN#`, `LOANPAY#` e `XFER_RULE#` nella tabella DynamoDB esistente; `TX#` per prestiti/restituzioni e `XFER#` per giroconti.
- Nuove 6 rotte HTTP protette da Cognito JWT. Nessuna nuova risorsa AWS a pagamento o costo fisso aggiunto.
- Il deploy preserva i dati, le identità Cognito e le configurazioni degli stack esistenti. Non cancellare stack, User Pool o tabella.
- Esegui comunque uno snapshot/backup della tabella prima di aggiornare, valutandone i costi AWS.
- **Rollback:** la versione 2.3.6 non conosce i nuovi prestiti o trasferimenti programmati: se hai registrato queste operazioni, evita di usare una vecchia UI per correggerle; preserva i nuovi record e richiedi una procedura di riconciliazione se necessaria.

## Deploy da AWS CloudShell

Carica il file `moneta-2.3.7-prestiti-risparmio-mobile.zip` e decomprimilo in una directory nuova:

```bash
mkdir -p ~/moneta-release-237
unzip -q moneta-2.3.7-prestiti-risparmio-mobile.zip -d ~/moneta-release-237
cd ~/moneta-release-237/moneta-2.2-completa

aws sts get-caller-identity
python3 scripts/security_check.py
python3 -m unittest discover -s tests -q
bash scripts/deploy.sh
```

`deploy.sh` compila i pacchetti Lambda, verifica i template CloudFormation tramite AWS e aggiorna il frontend invalidando CloudFront. **Non eseguire `cleanup_legacy.py`** durante un aggiornamento normale.

## Test locali eseguiti

- **193 unit test Python** (inclusi prestiti, rimborsi parziali, perdite, risparmio, giroconti ricorrenti, autorizzazioni, protezioni dai duplicati).
- `node --check frontend/app.js` e 3 suite JavaScript su ottimizzazione API, filtri e gestione 429.
- `python3 scripts/security_check.py` (0 segnalazioni sui file controllati).
- `python3 scripts/mobile_layout_check.py` (320–768 px).
- `python3 scripts/check_movements_filters_ui.py` (320–1024 px).
- `python3 scripts/check_release237_ui.py` (320–1024 px: schede mobile, filtri dei giroconti, ordinamento A–Z, apertura modulo prestiti).

**Limiti delle verifiche:** i test backend usano un database simulato; il controllo di sicurezza è statico, non un penetration test. Restano da verificare il deploy e un giro completo con dati di prova nell'ambiente AWS reale.

## Checklist dopo il deploy

1. Crea un prestito di prova di €20 dal conto corrente; controlla diminuzione del saldo e aumento *Prestiti da recuperare* di €20, senza aumento delle spese.
2. Registra una restituzione di €5; controlla residuo €15 senza nuova entrata negli Insights.
3. Trasferisci €10 dal conto corrente al deposito; nella ricerca Movimenti seleziona *Categoria: Risparmio* e verifica il giroconto e il saldo deposito.
4. Imposta un intervallo libero *Dal / Al* e verifica che il giroconto compaia soltanto nel periodo corretto.
5. Registra una programmazione *Con conferma* di importo piccolo; verifica che non modifichi subito il saldo, confermala dal Calendario e verifica che non sia ripetibile.
6. Verifica su smartphone lo storico a schede e l'assenza di scorrimento orizzontale.
7. Verifica che **Risparmio, Investimenti e Prestiti** non vengano sommati ai consumi degli Insights.
