# Moneta 2.3.9 — Spese condivise, anticipi e registrazione unificata

**Data:** 16 dicembre 2026  
**Base:** Moneta 2.3.8 (report dettagliati, prestiti, filtri, responsive)  
**Stato:** test locali completati; deploy AWS reale e collaudo con conti veri **non eseguiti**.

## Principali novità

### 1. Anticipi ricevuti prima di una spesa

Dal form unificato **Nuovo movimento** (pulsante «+» Home, Movimenti o sezione Conti), seleziona **Anticipo ricevuto** e inserisci persona, causale, data, importo e conto di ricezione (contanti o conto corrente).

L'anticipo aumenta subito il saldo **reale** di quel conto; non è un'entrata personale e non compare come reddito negli Insights. Rimane una **passività da destinare** fino alla sua associazione a una spesa condivisa; nel riepilogo dei conti e nel box Home compaiono anticipi aperti e **liquidità libera da anticipi**. Il patrimonio netto degli Insights sottrae queste passività.

Un anticipo può essere utilizzato integralmente o solo parzialmente e può finanziare più spese condivise. Se nel frattempo spendi materialmente quei contanti, registri normalmente la spesa: l'anticipo rimane aperto, senza creare falsi movimenti di cassa. Moneta non blocca somme sul conto e non esegue bonifici.

### 2. Spese condivise e quote da recuperare

Dal form **Uscita** attiva **Questa è una spesa condivisa**. Inserisci il **totale effettivamente pagato** da un conto o carta, quindi puoi:

- Allocare liberamente uno o più **anticipi già incassati**, anche per importi inferiori al residuo.
- Aggiungere quote **non ancora incassate** con nome e importo della persona.

La quota personale viene calcolata come **totale pagato − anticipi allocati − altre quote da ricevere**. Il saldo del conto usato per il pagamento diminuisce dell'intero importo reale; spese personali, Home, Insights e report conteggiano soltanto la propria quota. Gli incassi successivi delle quote si registrano in **I miei conti → Spese condivise → Registra incasso**, scegliendo contanti o conto corrente; non diventano entrate personali.

Controlli server: somma quote <= totale pagato, anticipo non allocabile oltre il residuo, quota non incassabile oltre il credito residuo, protezione transazionale contro duplicazioni e aggiornamenti concorrenti. Le nuove operazioni sono isolate per singolo utente, come i conti personali; non alterano i fondi familiari separati già esistenti.

**Esempio completo:** saldo banca 500 €, contanti 0 €; ricevi anticipo zia 60 € in contanti → banca 500 €, contanti 60 €, reddito 0 €. Paghi bolletta 180 € dal conto, assegni 60 € di anticipo e 60 € di quota del familiare non ancora incassata → banca 320 €, contanti 60 €, spesa personale 60 €, credito da incassare 60 €, anticipo aperto 0 €. Quando incassi 60 € in contanti, contanti 120 €, credito da incassare 0 €, reddito 0 €.

### 3. Prestiti: conto di incasso indipendente

In **I miei conti → Prestiti da recuperare → Registra restituzione**, scegli **Ricevuto su** (contanti o conto corrente), indipendentemente dal conto da cui è partito il prestito. Una restituzione parziale riduce il credito residuo; quella completa chiude il prestito, senza aggiungere un'entrata nei report. Il backend già supportava questa separazione; è mantenuta e verificata nel nuovo rilascio.

### 4. Categoria suggerita dalla descrizione

Nel form di registrazione, Moneta suggerisce localmente la categoria leggendo le parole chiave della descrizione, per esempio «regalo Natale mamma» → **Regali**, «bolletta luce dicembre» → **Bollette** e «calcetto» → **Calcetto**.

Puoi sovrascrivere il suggerimento in qualsiasi momento. In **Altri dettagli** puoi aggiungere o eliminare fino a 50 associazioni personali parola chiave → categoria: sono conservate in DynamoDB nel tuo profilo e non condivise con altri account. Nessuna IA esterna né chiamate API durante la digitazione; il salvataggio/eliminazione di una regola usa la normale API protetta di Moneta.

### 5. Modulo unico e mobile-first

Il form compatto del **«+» nella Home** è usato anche da **Movimenti**, dalle modifiche ai movimenti ordinari e dalla creazione delle ricorrenze. Espone solo i campi necessari per entrata, uscita, prestito o anticipo e mantiene le opzioni aggiuntive nella sezione espandibile **Altri dettagli**. Le spese condivise si attivano da Uscita. Le schermate di configurazione di trasferimenti, rate carte, scadenze e registrazione rimborsi restano dedicate, perché non rappresentano un nuovo movimento ordinario.

L'interfaccia è stata verificata in Chromium alle larghezze 320, 360, 390, 430, 768 e 1024 px senza overflow orizzontale.

## Importante: storico, correzioni e limiti attuali

- Tutti i nuovi movimenti sono registrati nel registro contabile e sono rintracciabili con i filtri. Anticipi, quote incassate e prestiti non sono considerati reddito/consumo; le spese condivise contano **solo la propria quota**.
- Le **spese condivise e gli anticipi già contabilizzati non sono modificabili o eliminabili dal normale editor movimenti**: una modifica generica potrebbe corrompere le associazioni e i saldi. Non è ancora disponibile in questa release uno storno guidato di queste operazioni. **Controlla importo, persona, data, conto e allocazioni prima del salvataggio.** In caso di errore non creare una seconda operazione senza verificare prima il registro.
- Le quote ricevute **prima** del pagamento vanno registrate come **Anticipo ricevuto**. Le quote ancora da ricevere si specificano nella spesa condivisa e si incassano successivamente. Non registrare gli stessi soldi anche come Entrata ordinaria.
- Se l'anticipo è rimasto inutilizzato e deve essere restituito al pagatore, il flusso di restituzione/storno **non è ancora automatizzato** nella 2.3.9: evita di classificare la restituzione come normale spesa senza un adeguamento contabile.
- Dati già presenti sono conservati: **nessuna migrazione distruttiva** della tabella DynamoDB. Le nuove righe `ADVANCE#`, `SHARED#`, `CATRULE#` usano la tabella già esistente.
- Patrimonio netto e «liquidità libera da anticipi» non sono la stessa misura: la seconda sottrae gli anticipi aperti dalla liquidità operativa banca + contanti. I crediti per quote condivise pendenti sono considerati separatamente nel patrimonio netto.

## Infrastruttura, privacy e costi

Sono aggiunte **cinque rotte API Gateway HTTP JWT protette** (creazione anticipo, creazione spesa condivisa, incasso quota, creazione/eliminazione regola categoria) sulle infrastrutture esistenti. Non si aggiungono servizi AWS, Lambda dedicate, indici DynamoDB o risorse always-on. Le transazioni DynamoDB garantiscono l'atomicità, ma alcune operazioni comportano scritture aggiuntive rispetto a un movimento ordinario; i costi a consumo dipendono dall'utilizzo.

La PWA aggiorna la cache di file statici a `moneta-static-v2.3.9` e non mette in cache pubblica informazioni finanziarie né token di accesso.

## Deploy AWS CloudShell

Prima del deploy **salva un backup** della tabella DynamoDB o verifica che i backup disponibili siano aggiornati; un backup on-demand può avere un costo. Conserva lo ZIP precedente per eventuale rollback. Non cancellare stack, User Pool o database.

Carica `moneta-2.3.9-anticipi-spese-condivise.zip` in CloudShell, poi:

```bash
mkdir -p ~/moneta-release-239
unzip -q moneta-2.3.9-anticipi-spese-condivise.zip -d ~/moneta-release-239
cd ~/moneta-release-239/moneta-2.2-completa

aws sts get-caller-identity
python3 scripts/security_check.py
python3 -m unittest discover -s tests -q
node tests/verify_filters.cjs
node tests/verify_reports.cjs
node tests/verify_performance.cjs

bash scripts/deploy.sh
```

Lo script rigenera automaticamente i pacchetti Lambda e verifica i template CloudFormation prima di aggiornare gli stack. **Nessun deploy AWS è stato eseguito per preparare questo ZIP**. Dopo il deploy chiudi/riapri la PWA sul telefono per ottenere il nuovo service worker.

## Test locali effettuati

- **203 test Python** superati: conti, prestiti, sicurezza, CloudFormation, ricorrenze, spese condivise, anticipi, rimborsi parziali, cross-account e isolamento utenti.
- Suite Node.js `verify_429`, `verify_filters`, `verify_performance`, `verify_reports` tutte superate.
- Chromium real browser 320–1024 px: apertura/modifica da «+» Home e Movimenti, suggerimenti categoria, regole manuali, allocazioni, assenza di overflow, report visibili.
- `python3 scripts/security_check.py`: **0 segnalazioni** sui file operativi controllati; non equivale a un penetration test.
- Pacchetti Lambda sincronizzati e archivio ZIP verificato prima della pubblicazione.

## Collaudo consigliato nell'account reale

1. Verifica account AWS e backup. Accedi al bilancio personale; controlla i saldi di conto e contanti.
2. Registra **Anticipo ricevuto** di 5 € da una persona fittizia su Contanti. Verifica saldo +5 €, anticipo aperto +5 € e reddito invariato.
3. Registra una **Spesa condivisa** di 15 € dal conto con anticipo allocato 5 €, quota fittizia da recuperare 5 €, quota propria 5 €. Verifica saldo banca −15 € e report spese +5 €.
4. Incassa la quota di 5 € sul conto desiderato, verifica che il saldo aumenti senza incrementare le entrate personali.
5. Crea un piccolo prestito da banca e registra la restituzione su Contanti; verifica entrambi i saldi e la chiusura del credito.
6. Inserisci «Regalo Natale mamma» dal pulsante «+», verifica **Regali**, cambiala manualmente e verifica che la scelta rimanga invariata.
7. Confronta Home, report, filtri e sezione I miei conti; controlla anche la PWA su smartphone. **Attenzione:** le operazioni finanziarie di prova restano nel registro; evita test su dati veri senza possibilità di rettifica guidata.
