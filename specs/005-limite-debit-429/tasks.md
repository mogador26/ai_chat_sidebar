# Tâches : Limite de débit (HTTP 429)

- [x] T001 Test `llm.test.js` : 429 → `status`, `retryAfterMs` (secondes et date), message avec conseil
- [x] T002 `lib/llm.js` : `parseRetryAfter`, `LLMError.retryAfterMs`, conseil dans `describeError`
- [x] T003 [P] Réglages par défaut `rateLimitWaitSec`, `rateLimitAutoRetry`
- [x] T004 Test `sidebar.test.js` : attente, compte à rebours, bouton « Relancer », question non dupliquée
- [x] T005 `sidebar.js` : `showRateLimit` / `clearRateLimit`, branchement dans `runTurn`
- [x] T006 Test et implémentation de la relance automatique (3 max) et de « Annuler »
- [x] T007 [P] Options : durée (1–3600 s) et case de relance automatique
- [x] T008 README et index des specs
- [ ] T009 Vérifier avec une vraie API limitée (ex. quota gratuit) dans Firefox — **non vérifié automatiquement**
- [ ] T010 *(évolution possible)* Poursuivre l'attente quand la vue est fermée (déléguer au script de fond) ; reprise automatique des échecs 5xx/529
## Dépendances
T001 → T002 ; T004 → T005 ; T006 après T005.
