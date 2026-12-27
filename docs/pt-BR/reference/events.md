# Eventos e streams

::: tip Em resumo
Os cinco eventos do exemplo, campo por campo, com o JSON guardado para cada um. Depois, os streams em que eles ficam e as
assinaturas que os leem, com todas as configurações. Use esta página para consulta.
[Como um evento é guardado](/pt-BR/concepts/storing-events) explica as ideias.
:::

## Todos os eventos num relance {#all-events-at-a-glance}

| Evento | Significado | Gravado por | Lido por |
|---|---|---|---|
| `LoanRequested` | Alguém pediu um empréstimo | Automated Applicants, Underwriting (**Simulate application**) | Credit Check, Underwriting |
| `CreditChecked` | O score de crédito é conhecido | Credit Check | Decision Engine, Underwriting |
| `ManualApprovalRequired` | Uma pessoa precisa decidir: o pedido foi encaminhado para análise manual | Decision Engine | Underwriting |
| `LoanApproved` | O empréstimo foi aprovado | Decision Engine, Underwriting | Underwriting |
| `LoanDenied` | O empréstimo foi negado | Decision Engine, Underwriting | Underwriting |

As classes ficam em [`LoanApplication.EventSourcing.Shared/Events`](https://github.com/fredimachado/LoanApplication.EventSourcing/tree/main/src/LoanApplication.EventSourcing.Shared/Events). Cada uma é um
[record](https://learn.microsoft.com/dotnet/csharp/language-reference/builtin-types/record) do C# que implementa `IEvent`,
uma interface sem membros que marca uma classe como evento. Nenhum campo tem valor padrão.

## A ordem num stream {#the-order-in-a-stream}

O stream de um pedido contém três ou quatro eventos. A **revisão** é o número de um evento no seu stream, contado a partir
de 0.

| Revisão | Decidido automaticamente | Decidido por um analista |
|---|---|---|
| 0 | `LoanRequested` | `LoanRequested` |
| 1 | `CreditChecked` | `CreditChecked` |
| 2 | `LoanApproved` ou `LoanDenied` | `ManualApprovalRequired` |
| 3 | | `LoanApproved` ou `LoanDenied` |

Um stream com menos eventos é de um pedido que ainda está a caminho, ou preso. Nenhum evento vem depois de uma aprovação ou
de uma recusa.

## O que é guardado para cada evento {#what-is-stored-for-every-event}

[`EventStoreExtensions.Serialize`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Shared/EventStoreExtensions.cs) preenche estas partes:

| Parte | Valor |
|---|---|
| Id do evento | Um [UUID](https://en.wikipedia.org/wiki/Universally_unique_identifier) aleatório novo a cada chamada. Não é o id do pedido. |
| Tipo do evento | O nome da classe, como `LoanRequested` |
| Tipo de conteúdo | `application/json`, o padrão do cliente |
| Dados | O evento em JSON, em UTF-8 |
| Metadados | Um objeto JSON com a entrada `EventClrTypeName` |

O KurrentDB acrescenta o nome do stream, a revisão, a posição no log global e a hora da gravação.

### Metadados {#metadata}

```json
{
  "EventClrTypeName": "LoanApplication.EventSourcing.Shared.Events.LoanRequested, LoanApplication.EventSourcing.Shared, Version=1.0.0.0, Culture=neutral, PublicKeyToken=null"
}
```

`EventClrTypeName` é o nome .NET completo da classe, com o assembly dela. `Deserialize` usa só isso para decidir qual classe
criar. O tipo do evento não é consultado. Por isso, uma classe renomeada ou movida torna ilegíveis os eventos antigos.
[Mudar eventos](/pt-BR/beyond/changing-events) diz o que fazer a respeito.

Quando o rastreamento está ligado, o cliente do KurrentDB acrescenta mais duas entradas, `$traceId` e `$spanId`. Com elas,
o cliente consegue mostrar a entrega do evento no mesmo [trace](/pt-BR/concepts/observability) da gravação.

### Regras para os dados {#rules-for-the-data}

Os dados são escritos com as configurações padrão do
[System.Text.Json](https://learn.microsoft.com/dotnet/standard/serialization/system-text-json/overview). Isso dá estas
regras:

| Tipo .NET | No JSON guardado | Exemplo |
|---|---|---|
| Nomes das propriedades | Como no C#, com letra maiúscula | `"LoanAmount"` |
| `Guid` | Texto com hifens | `"5f0c1d8e-7a34-4d0b-9c55-2f1e6a7b8c90"` |
| `decimal`, `int` | Um número | `10000` |
| `DateTimeOffset` | Texto em [ISO 8601](https://en.wikipedia.org/wiki/ISO_8601), em UTC | `"2026-12-27T05:48:09.1265029+00:00"` |
| `DecisionType` | Um **número** | `0` para `Automatic`, `1` para `Manual` |
| `string` | Texto, com alguns caracteres escapados | `"Liam O\u0027Connor"` |

Quando um evento é lido de volta, um campo que falta no JSON vira `null`, `0` ou o outro valor vazio do tipo, sem erro.
Campos a mais são ignorados. Os nomes precisam ser exatamente iguais, inclusive em maiúsculas e minúsculas. Se o JSON está
quebrado ou a classe não é encontrada, `Deserialize` lança uma exceção. Os workers então estacionam o evento, e a aplicação
web o pula. Os dois registram um erro no log.

## LoanRequested {#loanrequested}

Um pedido novo. É sempre o primeiro evento do seu stream.

| Campo | Tipo | Conteúdo |
|---|---|---|
| `Id` | `Guid` | O id do pedido. O nome do stream é feito a partir dele. |
| `Customer.FullName` | `string` | O nome do solicitante |
| `Customer.NationalId` | `string` | O documento de identidade do solicitante, dez dígitos nos dados do exemplo |
| `Customer.Address.Street` | `string` | Rua e número |
| `Customer.Address.City` | `string` | Cidade |
| `Customer.Address.State` | `string` | Estado ou território |
| `LoanAmount` | `decimal` | O valor pedido. A página o mostra em dólares australianos. |
| `Timestamp` | `DateTimeOffset` | Quando o programa criou o evento |

```json
{
  "Id": "5f0c1d8e-7a34-4d0b-9c55-2f1e6a7b8c90",
  "Customer": {
    "FullName": "Alice Spencer",
    "NationalId": "1234567890",
    "Address": {
      "Street": "123 Some Street",
      "City": "Some City",
      "State": "Queensland"
    }
  },
  "LoanAmount": 10000,
  "Timestamp": "2026-12-27T05:48:09.1265029+00:00"
}
```

Os exemplos desta página estão espalhados em várias linhas. No event store, cada um é uma linha só, sem espaços.

[Código](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Shared/Events/LoanRequested.cs)

## CreditChecked {#creditchecked}

O score é conhecido. Gravado uma vez por pedido.

| Campo | Tipo | Conteúdo |
|---|---|---|
| `Id` | `Guid` | O id do pedido |
| `Score` | `int` | De 1 a 9, sorteado. A classe em si aceita qualquer número. |
| `NationalId` | `string` | Copiado de `LoanRequested`. Nenhum programa o lê daqui. |
| `Timestamp` | `DateTimeOffset` | Quando o Credit Check criou o evento |

```json
{
  "Id": "5f0c1d8e-7a34-4d0b-9c55-2f1e6a7b8c90",
  "Score": 6,
  "NationalId": "1234567890",
  "Timestamp": "2026-12-27T05:48:09.4410217+00:00"
}
```

[Código](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Shared/Events/CreditChecked.cs)

## ManualApprovalRequired {#manualapprovalrequired}

O score é 5 ou 6, e um analista precisa decidir.

| Campo | Tipo | Conteúdo |
|---|---|---|
| `Id` | `Guid` | O id do pedido |
| `DecisionType` | `DecisionType` | Sempre `Automatic`, já que foi um programa que encaminhou o pedido |
| `Responsible` | `string` | Sempre `DECISION_ENGINE` |
| `Reason` | `string` | `Score of {score} requires manual approval.` |
| `Timestamp` | `DateTimeOffset` | Quando o Decision Engine criou o evento |

```json
{
  "Id": "5f0c1d8e-7a34-4d0b-9c55-2f1e6a7b8c90",
  "DecisionType": 0,
  "Responsible": "DECISION_ENGINE",
  "Reason": "Score of 6 requires manual approval.",
  "Timestamp": "2026-12-27T05:48:09.6035518+00:00"
}
```

[Código](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Shared/Events/ManualApprovalRequired.cs)

## LoanApproved {#loanapproved}

O pedido foi aprovado, pela regra ou por uma pessoa.

| Campo | Tipo | Vindo do Decision Engine | Vindo do Underwriting |
|---|---|---|---|
| `Id` | `Guid` | O id do pedido | O id do pedido |
| `DecisionType` | `DecisionType` | `Automatic` | `Manual` |
| `Responsible` | `string` | `DECISION_ENGINE` | O nome que o analista digitou |
| `Reason` | `string` | `Score of {score} is high enough.` | O motivo que o analista digitou |
| `Timestamp` | `DateTimeOffset` | Quando o evento foi criado | Quando a requisição foi tratada |

```json
{
  "Id": "5f0c1d8e-7a34-4d0b-9c55-2f1e6a7b8c90",
  "DecisionType": 1,
  "Responsible": "Priya Shah",
  "Reason": "Stable income for ten years.",
  "Timestamp": "2026-12-27T05:51:33.0184406+00:00"
}
```

[Código](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Shared/Events/LoanApproved.cs)

## LoanDenied {#loandenied}

O pedido foi negado. Tem os mesmos campos de `LoanApproved`. O motivo automático é `Score of {score} is too low.`

```json
{
  "Id": "8a4b0e52-3c1f-4a86-b0d7-64e1f2a95d13",
  "DecisionType": 0,
  "Responsible": "DECISION_ENGINE",
  "Reason": "Score of 3 is too low.",
  "Timestamp": "2026-12-27T05:48:13.2297741+00:00"
}
```

[Código](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Shared/Events/LoanDenied.cs)

## Os mesmos dados no event store e na API {#the-same-data-in-the-store-and-in-the-api}

A aplicação web envia JSON ao navegador com outras configurações. Se você comparar os dois, não se espante:

| | Evento guardado | API HTTP e hub |
|---|---|---|
| Nomes das propriedades | `DecisionType` | `decisionType` |
| Valores de enum | `1` | `"Manual"` |
| O que descreve | Uma coisa que aconteceu | O pedido como está agora, com o histórico dele |

[API HTTP e hub](/pt-BR/reference/http-api) mostra a segunda forma.

## Streams {#streams}

| Stream | O que contém | Gravado por |
|---|---|---|
| `loanRequest-{id}` | Todos os eventos de um pedido. `{id}` é o id com 32 dígitos hexadecimais, sem hifens. | Os quatro programas |
| `$et-LoanRequested` | Um link para cada `LoanRequested` | KurrentDB |
| `$et-CreditChecked` | Um link para cada `CreditChecked` | KurrentDB |
| `$all` | Todos os eventos de todos os streams, na ordem de gravação | KurrentDB |
| `$persistentsubscription-{stream}::{group}-parked` | Links para os eventos que um grupo estacionou | KurrentDB |

Os streams `$et-` vêm da projeção de sistema
[`$by_event_type`](https://docs.kurrent.io/server/v26.1/features/projections/system.html#by-event-type) do KurrentDB. Ela
cria um para cada tipo de evento, então `$et-LoanApproved` e outros também existem. Nada no exemplo os lê.
[Streams e a ordem dos eventos](/pt-BR/concepts/streams) explica os links.

### Revisões esperadas {#expected-revisions}

Toda gravação diz em que estado espera encontrar o stream:

| Programa | Evento | Estado esperado |
|---|---|---|
| Automated Applicants | `LoanRequested` | `StreamState.Any`, sem verificação |
| Underwriting, simulação | `LoanRequested` | `StreamState.NoStream`, o stream não pode existir |
| Credit Check | `CreditChecked` | A revisão do `LoanRequested` que ele está tratando |
| Decision Engine | As três decisões | A revisão do `CreditChecked` que ele está tratando |
| Underwriting, decisão | `LoanApproved`, `LoanDenied` | A revisão na lista da aplicação web |

[Versões e conflitos](/pt-BR/concepts/concurrency) explica o que acontece quando o estado é outro.

## Grupos de assinatura persistente {#persistent-subscription-groups}

| | Credit Check | Decision Engine |
|---|---|---|
| Stream | `$et-LoanRequested` | `$et-CreditChecked` |
| Grupo | `credit-check` | `decision-engine` |
| Criado por | O programa, cada vez que se conecta, se o grupo não existe | Da mesma forma |
| Stream de estacionados | `$persistentsubscription-$et-LoanRequested::credit-check-parked` | `$persistentsubscription-$et-CreditChecked::decision-engine-parked` |

Os dois grupos são criados com
`new PersistentSubscriptionSettings(resolveLinkTos: true, startFrom: StreamPosition.Start)`. As outras configurações ficam
com os padrões do cliente do KurrentDB 1.6.1:

| Configuração | Valor | Significado |
|---|---|---|
| `ResolveLinkTos` | `true`, definido pelo código | Entrega o evento por trás de um link, e não o link |
| `StartFrom` | O começo do stream, definido pelo código | Um grupo novo também recebe os eventos guardados antes da criação dele |
| `MessageTimeout` | 30 segundos | Um evento sem ack até lá é entregue de novo |
| `MaxRetryCount` | 10 | Depois desse número de novas tentativas, o próprio KurrentDB estaciona o evento |
| `ConsumerStrategyName` | `RoundRobin` | Vários assinantes se revezam |
| `MaxSubscriberCount` | 0 | Sem limite |
| `LiveBufferSize` | 500 | Eventos mantidos na memória para um grupo que está em dia |
| `ReadBatchSize` | 20 | Eventos lidos por vez quando o grupo está atrasado |
| `HistoryBufferSize` | 500 | Eventos mantidos na memória enquanto o grupo está atrasado |
| `CheckPointAfter` | 2 segundos | Quanto o KurrentDB espera antes de salvar a posição do grupo |
| `CheckPointLowerBound` | 10 | No mínimo esse número de eventos antes de salvar |
| `CheckPointUpperBound` | 1000 | No máximo esse número antes de ter que salvar |
| `ExtraStatistics` | `false` | Sem números detalhados de latência |

Ao assinar, os programas mantêm o buffer padrão do cliente, de 10. O KurrentDB envia a um programa no máximo 10 eventos
ainda não confirmados.

As configurações ficam guardadas no KurrentDB, junto com o grupo. Mudá-las no código não tem efeito num grupo que já existe.
[Assinaturas persistentes](/pt-BR/concepts/persistent-subscriptions) explica as configurações que importam aqui.

## A assinatura catch-up da aplicação web {#the-web-app-s-catch-up-subscription}

| | |
|---|---|
| Lê | `$all`, filtrado pelo KurrentDB para os streams que começam com `loanRequest-` |
| Começa | No primeiro evento, toda vez que o programa inicia |
| Depois de uma queda | Continua depois do último evento que recebeu, dois segundos mais tarde |
| Lembra a posição | Só na memória |
| Ack, nova tentativa, estacionamento | Nenhum |

[Assinaturas catch-up](/pt-BR/concepts/catch-up-subscriptions) explica esse tipo de assinatura.
