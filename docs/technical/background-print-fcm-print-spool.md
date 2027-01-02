# Impressão em segundo plano — acordar pelo Firebase (FCM `print-spool`)

> Espelho versionado da wiki canônica: https://github.com/ControleOnline/app-community/wiki/Impressao-Background-FCM-Print-Spool (issue #2339, CON-1735). Em caso de divergência, vale a wiki.

> **Resumo em uma frase:** ao entrar um job na fila de impressão, a API manda uma mensagem **FCM só de dados** (`type=print-spool`, sem conteúdo do trabalho) para o tablet da impressora; o app, mesmo fechado, acorda o serviço de segundo plano, que busca `/spools` e imprime — o WebSocket continua existindo como caminho paralelo para quando o app está aberto.

Documentação técnica do fluxo de **impressão em segundo plano acordada pelo Firebase** no `app-community` (serviço nativo Android + plugin Expo), com os contratos das peças de API que completam o fluxo.

**Issue de origem:** [ControleOnline/app-community#2339](https://github.com/ControleOnline/app-community/issues/2339) · **Paperclip:** CON-1735
**Produção (lado app):** `app-community` **v1.10.326** (tag `4591dd73`, RC `rc/1.10.326-rc.1`, PR #2346) — delta do PR #2340 conferido por *range-diff* pelo DevOps ([comentário](https://github.com/ControleOnline/app-community/issues/2339#issuecomment-8166890254)). As peças de API/`ui-common` estão em `master` nos seus repositórios (ver "Publicação por camada" abaixo).

> **Atenção:** a prova física — etiqueta saindo no tablet com o app fechado, sem reabrir — **continua pendente** (não é gate de publicação do DevOps; é acompanhamento operacional). Até ela ser registrada, trate o fluxo como publicado mas não comprovado em aparelho.

## Antes de começar (pré-requisitos)

- App Android atualizado para build ≥ **1.10.326** (o serviço `BackgroundRuntimePrintWakeService` só existe a partir do PR #2340).
- O aparelho da impressora precisa ter um **token FCM Android registrado** no slot `print` (ver "Contratos") — sem token, o despertar pelo Firebase é pulado e vale só o WebSocket.
- Impressora configurada como device gerenciado (`PRINT`/`PRINTER`) ou de rede, conforme o setup do tenant (fluxo de impressão em si: [Impressão térmica — job raw em base64 duplo](https://github.com/ControleOnline/ui-common/wiki/Impressao-Termica-Raw-Base64)).

## O problema (sintoma)

Com o app fechado, o Android derruba o WebSocket. O job entrava no spool, o push por WebSocket (`PrintService::addToSpool` → `WebsocketClient::push`) não encontrava ninguém escutando, e o tablet só imprimia ao reabrir o app. A fila continuava correta (`/spools`); faltava **acordar** o aparelho.

## Fluxo

Resumo: spool criado → API enfileira o evento `print.spool` → worker de integração envia FCM só de dados → serviço nativo do app acorda e consulta `/spools` na hora → imprime pelo caminho já existente (rede/Bluetooth/USB).

```mermaid
sequenceDiagram
  participant API as "API (PrintService::addToSpool)"
  participant WS as "WebSocket (caminho atual)"
  participant INT as "Worker de integração (PushNotification)"
  participant FCM as "Firebase (FCM)"
  participant APP as "App fechado (PrintWakeService)"
  participant SVC as "BackgroundRuntimeService"
  participant PRN as "Impressora"

  API->>WS: push do spool (se o app estiver aberto)
  API->>INT: evento print.spool (spoolId, device da impressora)
  INT->>FCM: mensagem só de dados, HIGH, TTL 120s<br/>type=print-spool
  FCM->>APP: acorda o processo
  APP->>SVC: start(pollSpoolsNow=true)
  SVC->>API: GET /spools (sessão/registrations do próprio aparelho)
  SVC->>PRN: imprime (rede/Bluetooth/USB)
```

### Passos

1. **API grava o spool e dispara os dois caminhos.** `PrintService::addToSpool` mantém o push por WebSocket como está e **também** enfileira o evento `print.spool` (`spoolId` + identificador do device da impressora) para o device de notificação responsável. Falha nessa segunda parte é logada como *warning* e **nunca** bloqueia a criação do spool.
2. **Worker de integração traduz para FCM.** `PushNotificationService` recebe `print.spool`, resolve os tokens Android do device (slot `print` primeiro, depois os demais slots, sem repetir) e envia **mensagem só de dados** via `FirebaseCloudMessagingService::sendDataToToken` (prioridade `HIGH`, TTL padrão 120 s). Sem token, ele apenas registra e sai — o WebSocket segue sendo o único caminho, sem erro e sem retry.
3. **App acorda pelo Firebase.** `BackgroundRuntimePrintWakeService` (prioridade **0**, acima do serviço do `expo-notifications`, que usa −1) recebe `type=print-spool` e chama `BackgroundRuntimeService.start(..., pollSpoolsNow = true)`. **Qualquer outra mensagem** é devolvida ao `expo-notifications` via `super.onMessageReceived` — comportamento anterior intacto.
4. **Serviço busca a fila na hora.** Com `pollSpoolsNow`, o serviço consulta `/spools` imediatamente para cada registration ativa (usando a sessão/registrations já salvas no aparelho), em vez de esperar o próximo ciclo de polling (10 s). Se o *start* em segundo plano for recusado pelo Android (ex.: quota de `dataSync` no Android 15+), a recusa é engolida e reportada — nunca derruba o app.
5. **Impressão pelo caminho existente.** O job é impresso pelo mesmo caminho de sempre (rede TCP ou Bluetooth/USB acoplado, [app-community#2328](https://github.com/ControleOnline/app-community/issues/2328)) — este fluxo só muda **como o aparelho acorda**, não o formato nem o destino do job.

## Contratos e regras

| Regra | Detalhe |
| --- | --- |
| Conteúdo do push | Mensagem **só de dados**: `{type: "print-spool", spoolId, device}`. Nenhum conteúdo do trabalho vai no push — o aparelho busca em `/spools` com a própria sessão; nada do push entra no fluxo de impressão (revisão de Security, 28/12/2026). |
| Prioridade/TTL no FCM | `android.priority = HIGH`, TTL padrão **120 s** (`sendDataToToken`). |
| Serviço no Android | `BackgroundRuntimePrintWakeService` com `android:priority="0"` na intent `com.google.firebase.MESSAGING_EVENT` (o do `expo-notifications` é −1; por isso o Firebase entrega primeiro aqui). `exported=false`. |
| Demais mensagens FCM | Devolvidas ao `expo-notifications` (`super.onMessageReceived`) — notificações visíveis continuam como antes. |
| Ativação no build | O plugin `withBackgroundRuntime` declara o serviço uma única vez no manifest e adiciona `implementation("com.google.firebase:firebase-messaging:24.0.1")` ao `build.gradle` uma única vez. O módulo nativo expõe a constante **`printWake: true`** para o JS. |
| Registro do token (`ui-common`) | Com `printWake` presente no APK, Android e impressão habilitada, o `BackgroundRuntimeBridge` registra o token do aparelho em `PUT /notifications/push-token` com `app: "print"`, uma vez por token (`shouldRegisterPrintWake` em `printRouting.js`). **Sem pedido de permissão** (mensagem só de dados não exibe nada). Erro no registro não quebra nada: segue o WebSocket. |
| Componente acordado | `BackgroundRuntimeService.start(context, pollSpoolsNow=true)` injeta `EXTRA_POLL_SPOOLS_NOW`; ao subir, após `refreshRuntime()`, ele chama `pollRegistrationSpools` na hora. Sem o extra, o polling periódico de 10 s continua como estava. |
| Falha do wake-up | Nunca bloqueia o spool nem derruba o app: API loga *warning*; worker sem token só registra; *start* recusado pelo Android é capturado. |
| WebSocket | Intacto: continua sendo o caminho quando o app está aberto (e o único quando não há token). |

## Localização no código

| Camada | Peça | Caminho |
| --- | --- | --- |
| `app-community` (plugin) | Declaração do serviço no manifest + dependência Gradle | `withBackgroundRuntime.js` → `ensurePrintWakeService`, `ensureFirebaseMessagingDependency` |
| `app-community` (nativo) | Serviço que acorda com `type=print-spool` | `plugins/background-runtime/templates/BackgroundRuntimePrintWakeService.kt.template` |
| `app-community` (nativo) | `start(..., pollSpoolsNow)` + polling imediato | `plugins/background-runtime/templates/BackgroundRuntimeService.kt.template` (`EXTRA_POLL_SPOOLS_NOW`, ~l.859–963) |
| `app-community` (nativo) | Constante `printWake` para o JS | `plugins/background-runtime/templates/BackgroundRuntimeModule.kt.template` |
| `app-community` (teste) | Contrato do wake-up (5 casos) | `src/tests/plugins/backgroundRuntime.test.js`, *describe* "Firebase wake-up for printing (app-community#2339)" |
| `api-platform-common` | `PrintService::addToSpool` enfileira `print.spool` (além do WebSocket) | `src/Service/PrintService.php` → `queuePrintEvent`/`PRINT_SPOOL_EVENT` |
| `api-platform-integration` | Envio FCM só de dados + resolução de tokens do slot `print` | `src/Service/FirebaseCloudMessagingService.php` → `sendDataToToken`; `src/Service/PushNotificationService.php` → `sendPrintSpool`; `IntegrationPureHelpers::extractPrintAndroidPushTokens` |
| `ui-common` | Registro do token no slot `print` | `src/react/utils/printRouting.js` (`PRINT_WAKE_APP_KEY`, `shouldRegisterPrintWake`); `src/react/components/BackgroundRuntimeBridge.js` |

## Visões de app (`APP_TYPE`) e tipos de device — papel de cada módulo

Referência de fronteiras: `MODOS_OPERACAO.md` do `app-community`. Este fluxo é do **runtime nativo em segundo plano**, não de uma tela.

| Visão / tipo | Papel neste fluxo |
| --- | --- |
| **PPC** (produção/expedição) | Consumidora típica do tablet de impressão (etiquetas de produção/expedição). O wake-up complementa a fila exibida; não muda a leitura de itens. |
| **POS** | Pode ter impressora acoplada; o mesmo serviço imprime com o app fechado. Não deve reimplementar o despertar. |
| **Device `PRINT`/`PRINTER`** (tipo operacional) | É o device cujo token (slot `print`) recebe o FCM e cuja registration o serviço usa para buscar `/spools`. |
| **MANAGER / ADMIN** | Configura devices/impressoras e o setup do token; não participa do wake-up em tempo de execução. |
| **SHOP / CRM / DELIVERY / SERVICE** | Sem papel específico; se um device dessas visões imprimir como `PRINT`, reaproveita o mesmo serviço nativo. |

**Limites:** nenhuma tela, rota ou texto novo visível (Design/UX aprovou com dispensa de protótipo — sem notificação nova); o conteúdo do job nunca trafega no push; o serviço não imprime por conta própria — ele só **busca** `/spools` e delega ao caminho de impressão existente.

## Operação e troubleshooting

| Sintoma | Verificação |
| --- | --- |
| Etiqueta só sai ao reabrir o app | Build < 1.10.326 (sem `BackgroundRuntimePrintWakeService`), ou token não registrado no slot `print` (conferir `PUT /notifications/push-token` com `app: "print"` no aparelho), ou *start* em segundo plano recusado pelo Android (quota `dataSync`/restrição de bateria — o serviço reporta a recusa sem cair). |
| Imprime com o app aberto, mas não fechado | O caminho WebSocket está ok; falta o FCM: conferir se o worker processou `print.spool` (sem token ele só loga *skip*) e se o device tem token Android em `pushTokens.print`. |
| Outras notificações pararam de aparecer | Não deveria acontecer: o wake service devolve tudo que não é `print-spool` ao `expo-notifications`. Se sumirem, verifique o pacote `expo-notifications`/a prioridade no manifest gerado (esperado: wake = `0`, expo = `−1`). |
| Job duplicado | O wake-up só **consulta** `/spools`; quem imprime é o caminho normal de spool (com o seu controle de job já impresso). Duplicação indica caminho de impressão, não o despertar — ver a página de impressão térmica. |

## Testes (CI)

- `app-community`: o job `baseline-checks` do `pull-request-checks.yml` roda `src/tests/plugins/backgroundRuntime.test.js` (passo *"Verify background print runtime and Firebase wake-up (app-community#2339)"* — 13/13, incluindo os 5 casos do wake-up: serviço declarado uma vez acima do `expo-notifications`, dependência Gradle uma vez, delegação das demais mensagens, constante `printWake`, polling imediato).
- `api-platform-integration`: `tests/Service/PrintSpoolPushTest.php` roda no `php-checks.yml` (slot `print` primeiro, sem repetição de token, envio só de dados).
- `ui-common`: `printRouting.test.mjs` cobre `shouldRegisterPrintWake`.

## O que este fluxo **não** faz

- Não coloca conteúdo do trabalho (job, etiqueta, pedido) dentro do push — só um gatilho com `spoolId`/`device`.
- Não cria tela, menu, notificação visível nem pedido de permissão novo.
- Não substitui o WebSocket nem o polling de 10 s — soma um terceiro caminho de despertar.
- Não muda formato/decodificação do job ESC/POS (isso é a [página de impressão térmica do `ui-common`](https://github.com/ControleOnline/ui-common/wiki/Impressao-Termica-Raw-Base64)).

## Publicação por camada

| Camada | Origem | Estado verificado em 28/12/2026 |
| --- | --- | --- |
| `app-community` | PR #2340 → `dev` (merge `3517c25c`); RC `rc/1.10.326-rc.1` (PR #2346) | **Em produção: v1.10.326** (tag `4591dd73` em `master`), builds Android de `v1.10.327`/`v1.10.328` também aprovados (DevOps, [categoria](https://github.com/ControleOnline/app-community/issues/2339#issuecomment-8166890254)) |
| `api-platform-common` | PR #193 (issue #192) → `dev` | Código presente em `master` (`PrintService::queuePrintEvent`, evento `print.spool`) |
| `api-platform-integration` | PR #587 (issue #586) → `dev` | Código presente em `master` (`sendDataToToken`, `sendPrintSpool`) |
| `ui-common` | PR #364 (issue #363) / base #355 | `shouldRegisterPrintWake` + registro do token presentes em `master` (`printRouting.js`, `BackgroundRuntimeBridge.js`) |
| Prova física em tablet | — | **Pendente**: etiqueta com o app fechado (acompanhamento operacional, não gate de publicação) |

## Módulos relacionados

- [Impressão térmica — job raw em base64 duplo (`ui-common`)](https://github.com/ControleOnline/ui-common/wiki/Impressao-Termica-Raw-Base64) — o que é impresso (decodificação ESC/POS, rede/Bluetooth/USB).
- [Wiki da API (`api-community`)](https://github.com/ControleOnline/api-community/wiki) — contexto do spool no backend.
- [Home do app (`app-community`)](https://github.com/ControleOnline/app-community/wiki) · [Smoke helpers — device-configuracao](https://github.com/ControleOnline/app-community/wiki/Smoke-Helpers-Device-Configuracao) (setup de device `PRINT` em smoke).
- Issues do bloco: [app-community#2339](https://github.com/ControleOnline/app-community/issues/2339) (este fluxo), [app-community#2328](https://github.com/ControleOnline/app-community/issues/2328) (impressão Bluetooth/USB em segundo plano), [api-platform-common#192](https://github.com/ControleOnline/api-platform-common/issues/192), [api-platform-integration#586](https://github.com/ControleOnline/api-platform-integration/issues/586), [ui-common#363](https://github.com/ControleOnline/ui-common/issues/363) (slot `print`).

---

Voltar para a [Home da wiki](https://github.com/ControleOnline/app-community/wiki).
