# Credit Check

::: tip Em resumo
O Credit Check espera por novos pedidos de empréstimo, dá a cada um um score aleatório de 1 a 9 e acrescenta o score ao
stream do pedido. O KurrentDB entrega os eventos a ele e lembra até onde ele chegou. Esta página percorre o programa da
primeira linha até a confirmação no fim de cada evento, e depois mostra o que acontece quando um passo falha.
:::

## A segunda mesa {#the-second-desk}

No banco, as pastas novas caem numa bandeja na mesa de quem consulta o crédito. Essa pessoa pega a pasta de cima,
consulta o solicitante, acrescenta uma folha que diz "score: 6" com a data de hoje e devolve a pasta ao arquivo. Depois,
risca a pasta de uma lista, para que ninguém a entregue de novo.

O Credit Check é essa pessoa. A "consulta" é um número aleatório, porque o exemplo não tem um birô de crédito para
perguntar.

```mermaid
flowchart TB
  Req["$et-LoanRequested<br/>todo evento LoanRequested"]
  Group["Grupo credit-check<br/>o KurrentDB lembra a posição"]
  CC["Credit Check<br/>sorteia um score de 1 a 9"]
  Stream["loanRequest-{id}<br/>o stream do próprio pedido"]
  Req --> Group
  Group -->|"entrega um evento"| CC
  CC -->|"acrescenta CreditChecked"| Stream
  CC -.->|"ack ou estacionamento"| Group
```

`$et-LoanRequested` é um [stream que o KurrentDB preenche sozinho](/pt-BR/concepts/streams), com um link para cada evento
do tipo `LoanRequested`. O Credit Check lê só esse stream, por mais pedidos que existam.

## Como ele inicia {#how-it-starts}

```csharp
var builder = WebApplication.CreateBuilder(args);

builder.AddServiceDefaults();

builder.AddKurrentDBClient("eventstore");
builder.Services.AddSingleton(
    new KurrentDBPersistentSubscriptionsClient(KurrentDBClientSettings.Create(
        builder.Configuration.GetConnectionString("eventstore")!)));
builder.Services.AddHostedService<CreditCheckService>();

var app = builder.Build();
app.MapDefaultEndpoints();
app.Run();
```

O Credit Check não tem páginas nem API. Mesmo assim, tem um pequeno servidor web, porque `MapDefaultEndpoints()` dá a ele
um endereço `/health`, em que uma ferramenta num servidor pode perguntar "você está bem?".

Ele usa dois clientes do KurrentDB. O `KurrentDBClient` lê e acrescenta eventos. O `KurrentDBPersistentSubscriptionsClient`
cuida das [assinaturas persistentes](/pt-BR/concepts/persistent-subscriptions), em que o servidor lembra a posição de um
leitor. O pacote do Aspire registra só o primeiro, então o `Program.cs` monta o segundo à mão, com a mesma connection
string.

O trabalho em si está em [`CreditCheckService.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.CreditCheck/CreditCheckService.cs), um serviço em segundo plano. O
`ExecuteAsync` dele, o método que o .NET chama quando o programa inicia, é uma instrução só:

```csharp
protected override Task ExecuteAsync(CancellationToken stoppingToken) =>
    _subscriptionsClient.ConsumeAsync(
        StreamName, GroupName, CheckCreditScore, _logger, stoppingToken);
```

Em palavras: "leia `$et-LoanRequested` como o grupo `credit-check` e chame `CheckCreditScore` para cada evento". O
trabalho próprio dessa mesa é o `CheckCreditScore`. Pegar pastas da bandeja e riscá-las da lista é igual em toda mesa,
então isso fica num método que os dois workers compartilham, o `ConsumeAsync`, em
[`PersistentSubscriptionExtensions.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Shared/PersistentSubscriptionExtensions.cs).
As duas próximas seções passam por ele.

## Garantindo que o grupo existe {#making-sure-the-group-exists}

Uma assinatura persistente pertence a um **grupo** com nome, e alguém precisa criar esse grupo uma vez. O `ConsumeAsync`
tenta criá-lo toda vez que se conecta:

```csharp
try
{
    await client.CreateToStreamAsync(
        streamName,
        groupName,
        // The default start is the end of the stream, which skips events stored
        // before the group existed.
        new PersistentSubscriptionSettings(
            resolveLinkTos: true, startFrom: StreamPosition.Start),
        cancellationToken: cancellationToken);

    logger.LogInformation("Created group '{GroupName}' on '{StreamName}'.",
        groupName, streamName);
}
catch (RpcException exception) when (exception.StatusCode == StatusCode.AlreadyExists)
{
}
```

Num banco de dados novo, o KurrentDB cria o grupo, e o log diz
`Created group 'credit-check' on '$et-LoanRequested'.` Em todos os inícios seguintes, o grupo já está lá. O KurrentDB
então responde "já existe", e o `catch` vazio ignora só essa resposta. Depois disso o programa assina, e o KurrentDB
começa a entregar eventos.

O código escolhe duas configurações:

- **`resolveLinkTos: true`.** As entradas de `$et-LoanRequested` são links, e essa configuração manda o KurrentDB entregar
  o evento que está por trás de cada link.
- **`startFrom: StreamPosition.Start`.** Um grupo novo começa no primeiro evento do stream. Assim, um pedido enviado antes
  de o grupo existir também recebe o seu score.

Todo o resto fica com os padrões do cliente, listados em
[Eventos e streams](/pt-BR/reference/events#persistent-subscription-groups).

::: details Duas coisas a saber sobre o grupo
**O código não pergunta antes se o grupo existe.** Entre a pergunta e a criação, outra cópia do programa poderia criá-lo.
Tentar, e aceitar "já existe" como resposta, não tem essa brecha. Outros grupos no mesmo stream também não importam,
porque o código diz o nome do grupo que quer.

**As configurações só contam quando o grupo é criado.** O KurrentDB as guarda junto com o grupo. Se você as mudar no
código, um grupo que já existe continua com as antigas.
[Assinaturas persistentes](/pt-BR/concepts/persistent-subscriptions) explica o que acontece quando você apaga um grupo.
:::

## Lendo um evento {#reading-one-event}

O `ConsumeAsync` lê as mensagens do KurrentDB num laço, uma depois da outra. Isto é o que ele faz com um evento:

```csharp
case PersistentSubscriptionMessage.Event(var resolvedEvent, _):
    // Event is null when the link points to an event that was deleted.
    var source = resolvedEvent.Event ?? resolvedEvent.OriginalEvent;
    try
    {
        await handle(resolvedEvent, stoppingToken);
        await subscription.Ack(resolvedEvent);

        // Slows the sample down, so that you can follow the events on the screen.
        await Task.Delay(TimeSpan.FromSeconds(2), stoppingToken);
    }
    // ...
```

`source` só serve para o log. Ele aponta o evento do pedido ou, se alguém apagou esse evento, o link para ele.

`handle` é o método que o worker passou, aqui o `CheckCreditScore`. `Ack`, de "acknowledge" (confirmar), diz ao KurrentDB
que este evento está pronto. Só agora a posição do grupo avança para depois dele.

O `CheckCreditScore` começa transformando o JSON guardado de volta em um `LoanRequested`:

```csharp
var @event = resolvedEvent.Deserialize<LoanRequested>();
```

`Deserialize` lança uma exceção quando isso falha, por exemplo porque os metadados citam uma classe que não existe mais. O
Credit Check não a captura. [Quando algo falha](#when-something-fails) mostra quem captura.

## Sorteando o score {#drawing-the-score}

```csharp
var randomCreditScore = Random.Shared.Next(1, 10); // Credit score between 1 and 9
var creditChecked = new CreditChecked(
    @event.Id, randomCreditScore, @event.Customer.NationalId, DateTimeOffset.UtcNow);

await _kurrentDBClient.AppendToStreamAsync(
    $"loanRequest-{@event.Id:N}",
    StreamState.StreamRevision(resolvedEvent.Event.EventNumber),
    [creditChecked.Serialize()],
    cancellationToken: cancellationToken);

_logger.LogInformation("Credit checked for '{EventId}' with score '{CreditScore}'.",
    creditChecked.Id, creditChecked.Score);
```

1. **Sortear.** O limite superior de `Next(1, 10)` não entra, então o score vai de 1 a 9, todos com a mesma chance. O
   valor pedido e o solicitante não têm influência nenhuma.
2. **Montar o evento.** `CreditChecked` leva o id do pedido, o score, o documento de identidade e a hora.
3. **Acrescentar ao stream do próprio pedido**, com uma condição. O último evento do stream ainda precisa ser o
   `LoanRequested` que acabou de ser lido. `EventNumber` é a posição desse evento, 0 para o primeiro evento de um stream.
4. **Escrever no log.** Isso vem depois da gravação, então todo score que está no log também está no stream.

Depois o método termina, e o `ConsumeAsync` envia o ack. Essa ordem importa. Se o worker confirmasse primeiro e caísse em
seguida, o pedido ficaria sem score e ninguém tentaria de novo. Na ordem usada, uma queda só pode causar uma segunda
entrega, e a condição do passo 3 cuida dela. [Duplicatas, novas tentativas e estacionamento](/pt-BR/concepts/delivery) percorre os casos.

::: details Por que a condição importa mais aqui do que de costume
Suponha que o Credit Check grave o score 6 e caia antes do ack. O KurrentDB entrega o mesmo `LoanRequested` de novo, e o
programa sorteia outro número, digamos 2. Sem a condição, o stream teria dois scores diferentes para o mesmo pedido.

Com ela, o KurrentDB recusa a segunda gravação, porque o stream já passou da revisão 0. O 6 permanece, e o worker entende
a recusa como "já foi tratado".
:::

## Quando algo falha {#when-something-fails}

Uma exceção de `CheckCreditScore` termina em um de dois blocos `catch` do `ConsumeAsync`:

```csharp
catch (WrongExpectedVersionException)
{
    // The answer to this event is already in the stream, so this is a second delivery.
    logger.LogInformation("Event {EventNumber} in '{StreamId}' was already handled.",
        source.EventNumber, source.EventStreamId);
    await subscription.Ack(resolvedEvent);
}
catch (Exception exception) when (!stoppingToken.IsCancellationRequested)
{
    logger.LogError(exception,
        "Failed to handle event {EventNumber} in '{StreamId}'; parking it.",
        source.EventNumber, source.EventStreamId);
    await subscription.Nack(
        PersistentSubscriptionNakEventAction.Park, exception.Message, resolvedEvent);
}
```

**O primeiro é a gravação recusada.** O stream já passou da solicitação, então o score já está lá. O worker escreve uma
linha de informação, confirma o evento e pega o próximo, sem a pausa.

**O segundo é todo o resto.** O worker **estaciona** o evento: `Nack` quer dizer "não confirmado", e `Park` pede ao
KurrentDB que ponha o evento de lado, num stream separado, e siga com o próximo. Há uma tentativa por entrega. Um problema
curto de rede e um evento sem conserto recebem o mesmo tratamento: os dois são estacionados, com a mensagem da exceção
como motivo. O pedido fica então em **Submitted** até alguém
[reenviar o evento estacionado](/pt-BR/operations/parked-events).

Estacionar precisa do KurrentDB. Se o próprio KurrentDB sumiu, o nack também falha, o worker se conecta de novo, e o
evento volta.

| O que acontece | Para onde vai o evento | Como fica o pedido |
|---|---|---|
| Score gravado, ack enviado | Concluído | Credit checked |
| O KurrentDB recusa a gravação porque o stream avançou | Concluído, "already handled" | Bem, ele já tem um score |
| O evento não pode ser lido | Estacionado | Submitted, até o código conseguir lê-lo e alguém o reenviar |
| A gravação falha, mas o KurrentDB ainda responde | Estacionado | Submitted, até um reenvio |
| O KurrentDB sumiu | Entregue de novo depois da reconexão | Submitted, até o KurrentDB voltar |
| O programa para antes do ack | Entregue de novo | Depende de a gravação ter chegado ou não |

## A pausa de dois segundos {#the-two-second-pause}

Depois do ack, o `ConsumeAsync` espera com `await Task.Delay(TimeSpan.FromSeconds(2), stoppingToken)`. Não há razão
técnica para essa pausa. Ela deixa o exemplo mais lento, para você conseguir acompanhar os eventos na tela.

Como ela vem **depois** do ack, um pedido sozinho recebe o score assim que chega. Quando vários chegam juntos, cada um espera
as pausas dos que estão na frente, porque o cliente entrega um evento de cada vez. O Automated Applicants envia um pedido
por segundo e o Credit Check trata um a cada dois segundos, então se forma uma fila curta. Uma cópia do programa dá conta
de no máximo 30 pedidos por minuto.

::: details A pausa e o tempo limite do servidor
O KurrentDB envia ao cliente até 10 eventos adiantados, para que o próximo já esteja ali quando o atual terminar. Cada um
deles tem 30 segundos para ser confirmado. Depois disso, o KurrentDB supõe que ele se perdeu e o entrega de novo.

Com dois segundos por evento, o último de 10 eventos no buffer espera cerca de 20 segundos. Cabe. Com uma pausa de quatro
segundos não caberia: os eventos seriam entregues de novo enquanto a primeira cópia ainda esperava no buffer. Um trabalho
lento num handler precisa de um `messageTimeout` maior ou de um buffer menor. [Mais carga](/pt-BR/beyond/scaling) volta a
esse assunto.
:::

## O que acontece nos casos extremos {#what-happens-at-the-edges}

**O KurrentDB está fora do ar quando o programa inicia.** Criar o grupo falha. O worker registra o erro no log, espera
dois segundos e tenta de novo, até o KurrentDB responder. O AppHost só inicia o worker quando o KurrentDB está pronto,
então com o Aspire você raramente vê isso.

**A conexão cai mais tarde.** Tudo o que está acima roda dentro de um laço, e este é o fim dele:

```csharp
catch (Exception exception)
{
    logger.LogError(exception,
        "Subscription to '{StreamName}' in group '{GroupName}' dropped; resubscribing.",
        streamName, groupName);
}

await Task.Delay(RetryDelay, stoppingToken);
```

`RetryDelay` vale dois segundos. Depois o laço recomeça: cria o grupo se ele faltar, assina e lê. Os eventos que esperaram
nesse meio-tempo são entregues, e ninguém precisa reiniciar o programa. Um evento cujo ack se perdeu volta e termina como
"already handled" (já foi tratado). [O que acontece quando uma parte falha](/pt-BR/operations/failures) acompanha isso do
começo ao fim.

**O programa é parado.** Os eventos entregues e não confirmados voltam para o grupo e são entregues ao próximo assinante.
A parada também encerra a pausa de dois segundos, e o laço termina sem um erro no log.

<div class="deeper">

**Para ir mais fundo:** o [Decision Engine](/pt-BR/services/decision-engine) reage ao score.
[Chamar um birô de crédito de verdade](/pt-BR/beyond/real-credit-checks) troca o número aleatório por um serviço externo e
mostra por que isso é mais difícil do que parece.

</div>
