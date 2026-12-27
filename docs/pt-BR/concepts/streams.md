# Streams e a ordem dos eventos

::: tip Em resumo
Todo pedido de empréstimo tem o próprio stream, e todo evento dentro dele tem um número que começa em 0. O KurrentDB
também mantém um log longo com tudo, o `$all`, e listas de links por tipo de evento, como `$et-LoanRequested`. Esta
página explica essas três formas de olhar para os mesmos eventos e com qual ordem você pode contar em cada uma.
:::

## Pastas, um livro de registro e um índice {#folders-a-journal-and-an-index}

Volte ao banco com as suas [pastas de papel](/pt-BR/concepts/event-sourcing). Três coisas no arquivo ajudam a equipe a
achar uma folha:

- **A pasta.** Uma por pedido. As folhas dentro dela são numeradas na ordem em que entraram.
- **O livro de registro na recepção.** Toda folha que entra no arquivo também ganha uma linha num livro grosso, por
  ordem de chegada, seja qual for a pasta dela.
- **As caixas de índice.** Uma caixa por tipo de folha. Quando uma folha "crédito verificado" é arquivada, um cartãozinho
  vai para a caixa "crédito verificado": "veja a folha 1 na pasta de Olivia". O cartão não é uma cópia. Ele só diz onde
  olhar.

O KurrentDB, o banco de dados que guarda os eventos, funciona do mesmo jeito:

| No arquivo | No KurrentDB | Usado aqui por |
|---|---|---|
| Pasta | O stream `loanRequest-<id>` | Todos os serviços, para acrescentar |
| Livro de registro | O log `$all` | Underwriting, para ler tudo |
| Caixa de índice | `$et-LoanRequested`, `$et-CreditChecked` | Credit Check e Decision Engine, para ler um tipo de evento |

## Um stream por pedido {#one-stream-per-application}

Um [stream](https://docs.kurrent.io/server/v26.1/features/streams.html) é uma lista ordenada de eventos com um nome.
Este exemplo dá a cada um o nome do pedido:

```csharp
await client.AppendToStreamAsync(
    $"loanRequest-{request.Id:N}",
    StreamState.NoStream,
    [request.Serialize()],
    cancellationToken: ct);
```

[Código](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/Applications/ApplicationEndpoints.cs)

`:N` escreve o id como 32 dígitos hexadecimais sem hifens, então um stream se chama algo como
`loanRequest-0f8fad5bd9cb469fa16570867728950e`. A primeira escrita cria o stream. Nada precisa ser preparado antes.

Todos os serviços precisam concordar com esse nome. O Credit Check o monta com o `Id` que vem em `LoanRequested`, o
Decision Engine com o `Id` que vem em `CreditChecked`, e os dois precisam chegar ao mesmo texto. Com outro formato, como
o id com hifens, eles dariam o nome de um stream que não existe, e o KurrentDB recusaria a escrita.

::: details Por que um stream por pedido e não um stream grande
A ordem e os conflitos são verificados por stream. Com um stream por pedido, dois pedidos nunca se atrapalham, e uma
verificação como "nada aconteceu com este pedido desde então" sai barata.

Um stream para todos os pedidos faria cada escrita verificada disputar com todas as outras. Um stream por evento perderia a ordem.
O conselho usual é um stream para cada coisa que tem vida própria, e aqui essa coisa é o pedido.
:::

## Revisões: o número de uma folha {#revisions-the-number-of-a-sheet}

Cada evento num stream tem um **número de evento**, também chamado de **revisão**. O primeiro é 0, e cada escrita soma
um. Um pedido decidido por uma pessoa termina assim:

| Revisão | Evento |
|---|---|
| 0 | `LoanRequested` |
| 1 | `CreditChecked` |
| 2 | `ManualApprovalRequired` |
| 3 | `LoanApproved` ou `LoanDenied` |

A revisão do último evento é a versão do stream. Um serviço pode dizer "acrescente isto só se o stream ainda estiver na
revisão 2", e é assim que o exemplo impede dois analistas de crédito de decidirem o mesmo pedido.
[Versões e conflitos](/pt-BR/concepts/concurrency) trata dessa verificação.

## O log $all: tudo por ordem de chegada {#the-all-log-everything-in-order-of-arrival}

O KurrentDB escreve todo evento de todo stream num único log, chamado
[`$all`](https://docs.kurrent.io/server/v26.1/features/streams.html). Ali, um evento tem uma **posição**. Ela não é um
0, 1, 2 arrumado, e sim um par de números grandes, commit e prepare, que crescem com o log.

O Underwriting lê o `$all`, porque precisa de todos os pedidos e não existe uma lista deles em nenhum outro lugar. O log
também guarda os eventos do próprio KurrentDB, cujos streams começam com `$`, então a aplicação web pede só os streams
que começam com `loanRequest-`:

```csharp
await using var subscription = client.SubscribeToAll(start,
    filterOptions: new SubscriptionFilterOptions(StreamFilter.Prefix(StreamPrefix)),
    cancellationToken: stoppingToken);
```

[Código](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/UnderwritingService.cs)

O KurrentDB aplica esse filtro no servidor, então o resto nunca passa pela rede.

## Listas por tipo de evento: streams $et- e links {#lists-by-event-type-et-streams-and-links}

O Credit Check só se interessa por `LoanRequested`, onde quer que ele tenha sido guardado. O KurrentDB consegue manter
uma lista por tipo de evento. Um pequeno programa dentro do banco, chamado de
[projeção de sistema](https://docs.kurrent.io/server/v26.1/features/projections/system.html), lê o log e acrescenta uma
entrada em `$et-<tipo do evento>` para cada evento. Esta se chama `$by_event_type`.

```mermaid
flowchart TB
  A["loanRequest-aaa<br/>0 LoanRequested"] --> P["projeção<br/>$by_event_type"]
  B["loanRequest-bbb<br/>0 LoanRequested<br/>1 CreditChecked"] --> P
  P --> L["$et-LoanRequested<br/>0: link para 0@loanRequest-aaa<br/>1: link para 0@loanRequest-bbb"]
  P --> C["$et-CreditChecked<br/>0: link para 1@loanRequest-bbb"]
```

As entradas são **eventos de link**. Um link tem o tipo `$>`, e os dados dele são só um endereço, como
`0@loanRequest-aaa`: o evento 0 daquele stream. O evento de verdade fica onde está, uma vez só.

Quem lê pode pedir o próprio link ou o evento para o qual ele aponta. Os dois workers querem o evento, então criam as
suas [assinaturas](/pt-BR/concepts/persistent-subscriptions) com `resolveLinkTos: true`. Sem isso, eles receberiam o
texto `0@loanRequest-aaa`, que não traz solicitante nem valor.

::: details Dois eventos em um: Event, Link e OriginalEvent
Com os links resolvidos, o cliente entrega um `ResolvedEvent` que traz os dois:

| Propriedade | O que é | O número dela |
|---|---|---|
| `Event` | O evento de verdade, como `LoanRequested` | A revisão em `loanRequest-<id>` |
| `Link` | O link que levou até ele | A revisão em `$et-LoanRequested` |
| `OriginalEvent` | O link, se houver um, senão o evento | O número na lista que você assinou |

Os dois workers usam `resolvedEvent.Event.EventNumber` como revisão esperada da escrita, e esse é o certo.
`OriginalEvent.EventNumber` seria o lugar em `$et-LoanRequested`. Para o quinto pedido já feito, ele seria 4, enquanto o
stream do próprio pedido está em 0, e a escrita seria recusada.

A confirmação funciona ao contrário. `Ack(resolvedEvent)` envia o id do `OriginalEvent`, porque a assinatura controla os
links que entregou.
:::

::: details A projeção precisa estar rodando
As projeções de sistema existem em todo banco KurrentDB, mas vêm paradas. A integração do Aspire que inicia o contêiner
define `KURRENTDB_RUN_PROJECTIONS=All` e `KURRENTDB_START_STANDARD_PROJECTIONS=true`, e
[`.kedgr/compose/kurrentdb.yml`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/.kedgr/compose/kurrentdb.yml)
define as mesmas duas. Num KurrentDB sem elas, `LoanRequested` é guardado, `$et-LoanRequested` continua vazio, e o
Credit Check espera para sempre sem nenhum erro.

A projeção trabalha depois da escrita, e não como parte dela. Por isso um link aparece um instante depois do evento.

A mesma configuração inicia a `$by_category`, que preenche `$ce-loanRequest` com um link para cada evento de cada stream
cujo nome começa com `loanRequest-`. Este exemplo não o lê. Ele também serviria para a aplicação web, no lugar do `$all`
com filtro.
:::

::: details Versões mais novas do KurrentDB têm outro caminho
Desde a versão 25.1, o KurrentDB tem
[índices secundários](https://docs.kurrent.io/server/v26.1/features/indexes/secondary.html) embutidos por categoria e
por tipo de evento. Eles dão as mesmas listas sem escrever um evento de link para cada evento, e a documentação do
KurrentDB os recomenda no lugar das duas projeções em trabalhos novos. O exemplo usa os streams `$et-`, que continuam
funcionando.
:::

## Com qual ordem você pode contar? {#which-order-can-you-count-on}

| Onde você lê | A ordem que recebe |
|---|---|
| Um stream | A ordem das escritas, sempre |
| `$all` | A ordem de chegada entre todos os streams, sempre |
| `$et-LoanRequested` | A mesma ordem do log, mas com um pequeno atraso |
| Uma assinatura persistente | Em geral essa ordem, mas sem promessa |

A última linha importa. Uma [assinatura persistente](/pt-BR/concepts/persistent-subscriptions) distribui eventos para um
ou mais workers e envia alguns de novo depois de uma falha, então um evento posterior pode ser tratado primeiro. Este
exemplo convive com isso, porque o Credit Check e o Decision Engine só se interessam por um evento de um pedido de cada
vez. Tanto faz para eles se é Olivia ou Liam quem recebe o score primeiro.

Dentro de um pedido, a ordem se mantém por outro motivo: cada etapa reage ao evento anterior. `CreditChecked` não pode
existir antes de `LoanRequested`, porque o Credit Check o escreve em resposta àquele evento.

Não use o relógio para ordenar. Todo evento tem um `Timestamp`, mas quem o preencheu foi o programa que o escreveu, e os
relógios de duas máquinas diferem. Use a revisão dentro de um stream e a posição entre streams.

<div class="deeper">

**Para ir mais fundo:** [Como um evento é guardado](/pt-BR/concepts/storing-events) abre um evento, e
[Eventos e streams](/pt-BR/reference/events) lista todos os nomes de stream do exemplo.

</div>

## Saiba mais {#learn-more}

- KurrentDB, [Event streams](https://docs.kurrent.io/server/v26.1/features/streams.html)
- KurrentDB, [Projeções de sistema](https://docs.kurrent.io/server/v26.1/features/projections/system.html)
- KurrentDB, [Assinaturas catch-up e filtros](https://docs.kurrent.io/clients/dotnet/v1.4/subscriptions.html)
