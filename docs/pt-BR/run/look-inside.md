# Olhe por dentro

::: tip Em resumo
Duas ferramentas mostram o que a aplicação web esconde. As páginas web do próprio KurrentDB deixam você ler os eventos
guardados e ver em que ponto do trabalho cada worker está. O painel do Aspire mostra o estado, as linhas de log e os
traces de cada programa. Esta página acompanha um pedido nas duas.
:::

## Por que olhar por dentro {#why-look-inside}

A página Applications é um quadro na parede: uma linha arrumada por pedido. As pastas em si ficam na sala do arquivo, e a
equipe guarda as próprias anotações sobre o que fez. Quando algo parece estranho no quadro, esses são os dois lugares
para ir.

| Ferramenta | O que você vê | Onde |
|---|---|---|
| [Páginas web do KurrentDB](#kurrentdb-the-stored-events) | Cada stream e evento, e a lista de tarefas de cada worker | `http://localhost:32113/web` |
| [Painel do Aspire](#the-aspire-dashboard) | O estado, os logs, os traces e as métricas de cada programa | O link que o `aspire start` mostra |

Antes, envie um pedido, como [Experimente](/pt-BR/run/try-it) mostra, e abra-o na aplicação web. Você precisa do nome do
stream dele, que está ao lado de **Event stream** no painel. É `loanRequest-` seguido do id do pedido sem os hifens.

## KurrentDB: os eventos guardados {#kurrentdb-the-stored-events}

O KurrentDB responde em `http://localhost:32113`. A versão 26.1 tem dois conjuntos de páginas web. A raiz desse endereço
abre o mais novo. Esta página usa o mais antigo, em `http://localhost:32113/web`, porque ele tem as duas abas que
importam aqui: **Stream Browser** e **Persistent Subscriptions**.

O navegador de streams lê os eventos por HTTP, um jeito de ler que o KurrentDB deixa desligado por padrão. O AppHost o
liga com `EVENTSTORE_ENABLE_ATOM_PUB_OVER_HTTP`.

### O stream de um pedido {#one-application-s-stream}

1. Abra **Stream Browser**.
2. Digite o nome do stream do seu pedido e abra-o.
3. Você vê os eventos: `LoanRequested` como número 0, depois `CreditChecked`, depois o que o Decision Engine decidiu. Há
   um quarto se você mesmo decidiu o pedido.

   ![O navegador de streams do KurrentDB mostra o stream de um pedido. O evento mais novo está no topo: número 2, LoanApproved, depois 1, CreditChecked, depois 0, LoanRequested](/images/kurrentdb-stream.png)

4. Abra um evento para ler o conteúdo. Um `CreditChecked` guardado é assim:

```json
{
  "Id": "5f1c2a6e-3b0d-4c7e-9a52-8d1f0e6b7c34",
  "Score": 6,
  "NationalId": "1618033988",
  "Timestamp": "2026-03-02T09:15:02.1903377+00:00"
}
```

É só isso. Nenhuma linha, em lugar nenhum, diz "Mia Tanaka, score 6, precisa de análise". A aplicação web calcula isso a
partir desses eventos cada vez que inicia.

Ao lado dos dados, um evento tem **metadados**, que são dados sobre o próprio evento. Aqui eles guardam
`EventClrTypeName`, o tipo .NET de que os programas precisam para transformar o JSON de volta num objeto. Em geral, eles
também têm `$traceId` e `$spanId`, que o cliente do KurrentDB acrescenta para que os
[traces](#follow-an-application-in-the-traces) possam continuar em outro programa.
[Como um evento é guardado](/pt-BR/concepts/storing-events) explica cada parte.

### Os streams que o KurrentDB cria sozinho {#the-streams-kurrentdb-makes-by-itself}

Nomes de stream que começam com `$` pertencem ao KurrentDB. Abra estes dois no navegador de streams:

| Stream | O que há nele |
|---|---|
| `$et-LoanRequested` | Um link para cada evento `LoanRequested`, de todos os pedidos |
| `$et-CreditChecked` | Um link para cada evento `CreditChecked`, de todos os pedidos |

As letras `et` significam "event type", tipo de evento. Um recurso que já vem no KurrentDB, a
[projeção](https://docs.kurrent.io/server/v26.1/features/projections/system.html) `$by_event_type`, observa cada evento
novo e põe um link para ele no stream do seu tipo. O evento em si continua onde está, no stream do próprio pedido.

Pense numa ficha na mesa de crédito que diz "pedido novo na pasta 5f1c". A ficha não é o pedido. Ela diz qual pasta
abrir. O Credit Check lê o primeiro desses streams, e o Decision Engine lê o segundo.

### As listas de tarefas dos workers {#the-workers-to-do-lists}

Abra **Persistent Subscriptions** e clique em **+** ao lado de cada stream para ver os grupos dele. Há um por worker:

| Stream | Grupo | Worker |
|---|---|---|
| `$et-LoanRequested` | `credit-check` | Credit Check |
| `$et-CreditChecked` | `decision-engine` | Decision Engine |

Uma [assinatura persistente](/pt-BR/concepts/persistent-subscriptions) é uma lista de trabalho que o KurrentDB mantém
para um worker. Em cada grupo você vê até onde ele leu e quantos workers estão conectados. Clique em **Simulate
application** várias vezes na aplicação web e olhe de novo: os grupos ficam para trás por alguns segundos e depois
alcançam o fim.

Um grupo também pode ter eventos **estacionados** (parked), os que o worker não conseguiu tratar. Normalmente não há
nenhum. [Eventos estacionados](/pt-BR/operations/parked-events) mostra o que fazer quando há.

A aplicação web não está nessa lista. Ela usa uma [assinatura catch-up](/pt-BR/concepts/catch-up-subscriptions), e o
KurrentDB não guarda anotações sobre essas.

## O painel do Aspire {#the-aspire-dashboard}

Abra o painel pelo link que o `aspire start` mostrou. [Rode com o Aspire](/pt-BR/run/aspire#the-dashboard) tem o
endereço. A primeira página lista o KurrentDB e os quatro programas, com os endereços de cada um. O ponto colorido em cada
linha é o estado, e você lê o nome do estado ao parar o mouse sobre o ponto. O ícone de casa, no topo, traz você de volta
a essa lista. Ao lado dele ficam as outras páginas:

- **Overview** mostra os detalhes do resource em que você clica na lista, como as variáveis de ambiente que o Aspire deu
  a ele. É por `ConnectionStrings__eventstore` que um programa descobre onde está o KurrentDB.
- **Console logs** mostra o que cada programa imprime, como num terminal.
- **Structured logs** mostra as mesmas linhas de log como registros com campos, de todos os programas ou de um só.
- **Traces** acompanha um trabalho de um passo a outro.
- **Metrics** mostra números ao longo do tempo, como quantas requisições a aplicação web respondeu e quanta memória usa.

Nos logs e nos traces, o nome de um programa pode terminar com algumas letras a mais, como em `credit-check-kpddymsk`. É
o mesmo programa.

### Linhas de log que vale a pena achar {#log-lines-worth-finding}

| Programa | Linha de log | O que significa |
|---|---|---|
| `automated-applicants` | `All loan requests have been appended to the stream.` | Os quatro pedidos estão guardados, e o programa para |
| `credit-check` | `Credit checked for '...' with score '6'.` | Um score foi sorteado e guardado |
| `underwriting-webapp` | `Read model caught up with 4 applications.` | A aplicação web leu todos os eventos guardados |
| `credit-check`, `decision-engine` | `Created group '...' on '...'.` | O primeiro início do worker num banco de dados novo |
| `credit-check`, `decision-engine` | `Event 0 in '...' was already handled.` | Um evento veio pela segunda vez. Nada a fazer |
| `credit-check`, `decision-engine` | `Subscription to '...' in group '...' dropped; resubscribing.` | O worker perdeu o KurrentDB e tenta de novo a cada dois segundos |
| `credit-check`, `decision-engine` | `Failed to handle event 0 in '...'; parking it.` | O evento foi posto de lado, e o pedido dele está parado |

A linha sobre a assinatura que caiu é um erro e parece alarmante, mas se resolve sozinha assim que o KurrentDB volta. Você
pode causá-la em [Quebre você mesmo](/pt-BR/run/break-it#_5-stop-kurrentdb).

A última é a que vale procurar. O pedido fica onde está até alguém enviar o evento de novo.
[Eventos estacionados](/pt-BR/operations/parked-events) mostra como.

### Acompanhe um pedido nos traces {#follow-an-application-in-the-traces}

Um [trace](https://opentelemetry.io/docs/concepts/signals/traces/) é o registro de um trabalho. Cada passo dentro dele é
um **span**, com nome, hora de início e duração.

1. Clique em **Simulate application** na aplicação web.
2. Abra **Traces** no painel e ache o mais novo com o nome `POST /api/applications/simulate`.
3. Abra-o e leia as linhas. O painel escreve `DATA kurrentdb` antes dos nomes que começam com `streams`.

![O trace de um pedido simulado no painel do Aspire: cinco linhas com barras. A aplicação web recebe o POST e grava o evento, depois a aplicação web e o Credit Check o recebem](/images/aspire-trace.png)

| Span | Programa | O que aconteceu |
|---|---|---|
| `POST /api/applications/simulate` | `underwriting-webapp` | O clique chegou |
| `streams.append` | `underwriting-webapp` | O `LoanRequested` foi guardado |
| `streams.subscribe` | `credit-check` | O KurrentDB entregou o evento ao Credit Check |
| `streams.subscribe` | `underwriting-webapp` | A aplicação web leu de volta o próprio evento |

Um trace passou de um programa para outro, embora eles nunca chamem uns aos outros. O cliente do KurrentDB escreveu o id
do trace nos metadados do evento, e o cliente no outro programa o encontrou ali. Você também pode ver linhas `POST` para
`eventstore`. São as chamadas HTTP que o cliente do KurrentDB faz por baixo.

O trace para nesse ponto. O score não está nele. Quando o Credit Check guarda `CreditChecked`, isso começa um segundo
trace, que o Decision Engine e a aplicação web continuam, e a decisão começa um terceiro. Um pedido é, portanto, vários
traces. Para juntá-los, use o id do pedido, que está nas linhas de log e no nome do stream.

::: details Por que o score começa um trace novo
O cliente abre o span `streams.subscribe` e o fecha antes de chamar o código do worker. Quando o worker acrescenta o seu
próprio evento, nenhum span está aberto, então o cliente não tem em que prender o novo.
[Observabilidade](/pt-BR/concepts/observability) trata disso e do que seria preciso para juntá-los.
:::

## Health checks {#health-checks}

O Credit Check, o Decision Engine e a aplicação web respondem a requisições simples de saúde, que você pode abrir num
navegador:

| Caminho | Responde `Healthy` quando |
|---|---|
| `/health` | O programa está rodando e alcança o KurrentDB |
| `/alive` | O programa está rodando. Só no ambiente `Development`, que os perfis de execução definem. |

Por exemplo, `http://localhost:5286/health` pergunta ao Credit Check. Uma resposta saudável diz menos do que você
gostaria. Ela conta que o KurrentDB pode ser alcançado, e não se os eventos estão sendo tratados. Um worker que estaciona
todos os eventos dá a mesma resposta.

<div class="deeper">

**Para ir mais fundo:** [Eventos e streams](/pt-BR/reference/events) lista cada campo de cada evento.
[O que vigiar em produção](/pt-BR/beyond/monitoring) diz quais desses sinais merecem um alerta.

</div>

## Saiba mais {#learn-more}

- KurrentDB, [Streams](https://docs.kurrent.io/server/v26.1/features/streams.html)
- Aspire, [Dashboard overview](https://aspire.dev/dashboard/overview/)
- OpenTelemetry, [Traces](https://opentelemetry.io/docs/concepts/signals/traces/)
